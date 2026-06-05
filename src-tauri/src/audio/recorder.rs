/// cpal-based microphone recorder.
/// `cpal::Stream` is !Send on macOS, so the stream lives entirely inside a
/// dedicated std::thread. Communication with the command layer happens through
/// atomics and Arc<Mutex<_>> shared state stored in `RecorderHandle`.
use crate::error::{AppError, AppResult};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Sample, SampleFormat};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// All state shared between the recording thread and the command layer.
pub struct RecorderHandle {
    pub stop: Arc<AtomicBool>,
    pub samples: Arc<Mutex<Vec<f32>>>,
    pub meta: Arc<Mutex<(u32, u16)>>, // (sample_rate, channels)
    pub join: Option<JoinHandle<()>>,
}

/// Managed Tauri state wrapping an optional active handle.
pub struct RecorderState(pub Mutex<Option<RecorderHandle>>);

impl RecorderState {
    pub fn new() -> Self {
        RecorderState(Mutex::new(None))
    }
}

/// Spawn a recording thread and return its handle.
/// Returns an error if a recording is already active.
pub fn start(state: &RecorderState, app: AppHandle) -> AppResult<()> {
    let mut guard = state
        .0
        .lock()
        .map_err(|_| AppError::Audio("recorder state lock poisoned".to_string()))?;

    if guard.is_some() {
        return Err(AppError::Audio(
            "recording already in progress".to_string(),
        ));
    }

    let stop = Arc::new(AtomicBool::new(false));
    let samples: Arc<Mutex<Vec<f32>>> = Arc::new(Mutex::new(Vec::new()));
    let meta: Arc<Mutex<(u32, u16)>> = Arc::new(Mutex::new((44_100, 1)));

    let stop_t = Arc::clone(&stop);
    let samples_t = Arc::clone(&samples);
    let meta_t = Arc::clone(&meta);

    let join = thread::spawn(move || {
        recording_thread(stop_t, samples_t, meta_t, app);
    });

    *guard = Some(RecorderHandle {
        stop,
        samples,
        meta,
        join: Some(join),
    });

    Ok(())
}

/// Signal the recording thread to stop, join it, then return raw samples + metadata.
/// Clears the managed state so a new recording can start.
pub fn stop(state: &RecorderState) -> AppResult<(Vec<f32>, u32, u16)> {
    let mut guard = state
        .0
        .lock()
        .map_err(|_| AppError::Audio("recorder state lock poisoned".to_string()))?;

    let handle = guard
        .take()
        .ok_or_else(|| AppError::Audio("no recording in progress".to_string()))?;

    // Signal thread to stop then wait for it.
    handle.stop.store(true, Ordering::Release);
    if let Some(jh) = handle.join {
        let _ = jh.join();
    }

    let samples = handle
        .samples
        .lock()
        .map_err(|_| AppError::Audio("samples lock poisoned".to_string()))?
        .clone();

    let (sr, ch) = *handle
        .meta
        .lock()
        .map_err(|_| AppError::Audio("meta lock poisoned".to_string()))?;

    Ok((samples, sr, ch))
}

/// The recording thread body. Builds + runs a cpal input stream, parks in a
/// stop-polling loop, then drops the stream before returning.
fn recording_thread(
    stop: Arc<AtomicBool>,
    samples: Arc<Mutex<Vec<f32>>>,
    meta: Arc<Mutex<(u32, u16)>>,
    app: AppHandle,
) {
    let host = cpal::default_host();
    let device = match host.default_input_device() {
        Some(d) => d,
        None => return, // no mic available — leave samples empty
    };

    let config = match device.default_input_config() {
        Ok(c) => c,
        Err(_) => return,
    };

    let sample_rate = config.sample_rate().0;
    let channels = config.channels();

    if let Ok(mut m) = meta.lock() {
        *m = (sample_rate, channels);
    }

    let format = config.sample_format();
    let stream_config: cpal::StreamConfig = config.into();

    // Build the stream — each arm constructs a fresh error closure to avoid
    // move conflicts, and a fresh Arc clone for the samples buffer.
    let stream = match format {
        SampleFormat::F32 => {
            let s = Arc::clone(&samples);
            build_stream::<f32>(&device, &stream_config, s, make_err_fn())
        }
        SampleFormat::I16 => {
            let s = Arc::clone(&samples);
            build_stream::<i16>(&device, &stream_config, s, make_err_fn())
        }
        SampleFormat::U16 => {
            let s = Arc::clone(&samples);
            build_stream::<u16>(&device, &stream_config, s, make_err_fn())
        }
        _ => return,
    };

    let stream = match stream {
        Ok(s) => s,
        Err(_) => return,
    };

    if stream.play().is_err() {
        return;
    }

    // Park until stop is signalled, emitting a live input level (~12 fps) from the
    // tail of the buffer so the UI can show the mic is picking up the voice.
    while !stop.load(Ordering::Acquire) {
        thread::sleep(Duration::from_millis(80));
        let level = match samples.lock() {
            Ok(buf) => {
                let n = buf.len();
                let start = n.saturating_sub(2400); // ~0.1s window
                buf[start..].iter().fold(0f32, |m, &x| m.max(x.abs()))
            }
            Err(_) => 0.0,
        };
        let _ = app.emit("recording-level", level);
    }
    // Final zero so the meter resets when recording stops.
    let _ = app.emit("recording-level", 0.0_f32);

    // Explicit drop ends the stream before the thread exits.
    drop(stream);
}

/// Constructs a simple stream-error handler that logs to stderr.
fn make_err_fn() -> impl FnMut(cpal::StreamError) + Send + 'static {
    |err: cpal::StreamError| {
        eprintln!("cpal stream error: {err}");
    }
}

/// Generic helper that builds a cpal input stream converting `S` samples to f32.
fn build_stream<S>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    samples: Arc<Mutex<Vec<f32>>>,
    err_fn: impl FnMut(cpal::StreamError) + Send + 'static,
) -> Result<cpal::Stream, cpal::BuildStreamError>
where
    S: cpal::Sample + cpal::SizedSample + cpal::FromSample<f32> + Send + 'static,
    f32: cpal::FromSample<S>,
{
    device.build_input_stream(
        config,
        move |data: &[S], _: &cpal::InputCallbackInfo| {
            let converted: Vec<f32> = data.iter().map(|&s| f32::from_sample(s)).collect();
            if let Ok(mut guard) = samples.lock() {
                guard.extend_from_slice(&converted);
            }
        },
        err_fn,
        None,
    )
}

/// Stream-error handler for the permission probe (fn item is `Copy`, so it can
/// be reused across the sample-format match arms below).
fn probe_err(e: cpal::StreamError) {
    eprintln!("probe stream error: {e}");
}

/// Open the default input stream for a moment and drop it. The act of opening
/// triggers the macOS microphone (TCC) permission prompt, letting the app ask
/// for mic access up-front rather than on the first real recording. Captured
/// audio is discarded.
pub fn probe_microphone() -> AppResult<()> {
    let host = cpal::default_host();
    let device = host
        .default_input_device()
        .ok_or_else(|| AppError::Audio("no input device available".to_string()))?;
    let config = device
        .default_input_config()
        .map_err(|e| AppError::Audio(format!("default input config: {e}")))?;
    let format = config.sample_format();
    let stream_config: cpal::StreamConfig = config.into();

    let stream = match format {
        SampleFormat::F32 => device.build_input_stream(
            &stream_config,
            move |_: &[f32], _: &cpal::InputCallbackInfo| {},
            probe_err,
            None,
        ),
        SampleFormat::I16 => device.build_input_stream(
            &stream_config,
            move |_: &[i16], _: &cpal::InputCallbackInfo| {},
            probe_err,
            None,
        ),
        SampleFormat::U16 => device.build_input_stream(
            &stream_config,
            move |_: &[u16], _: &cpal::InputCallbackInfo| {},
            probe_err,
            None,
        ),
        _ => return Err(AppError::Audio("unsupported sample format".to_string())),
    }
    .map_err(|e| AppError::Audio(format!("build probe stream: {e}")))?;

    stream
        .play()
        .map_err(|e| AppError::Audio(format!("play probe stream: {e}")))?;
    thread::sleep(Duration::from_millis(250));
    drop(stream);
    Ok(())
}
