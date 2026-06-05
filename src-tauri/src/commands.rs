/// Tauri command implementations — thin glue between the frontend invoke calls
/// and the domain modules. All async commands use `AppResult<T>` which serialises
/// errors as plain strings to the frontend.
use crate::audio;
use crate::audio::recorder::RecorderState;
use crate::audio::wav::{
    encode_wav_16k_mono, encode_wav_mono, f32_to_i16, resample_linear, to_mono,
};
use crate::azure;
use crate::db;
use crate::error::{AppError, AppResult};
use crate::llm;
use crate::models::{Attempt, CredentialStatus, Recording, ScoreResult, Settings, Topic};
use crate::secrets;
use crate::settings;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use tauri::{AppHandle, Manager};

// ── helpers ────────────────────────────────────────────────────────────────

/// Return the app data directory, creating it if needed.
fn app_data(app: &AppHandle) -> AppResult<std::path::PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Io(format!("app_data_dir: {e}")))?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Return `Some(s)` when `s` is non-empty, `None` otherwise.
fn nonempty(s: String) -> Option<String> {
    if s.is_empty() { None } else { Some(s) }
}

/// Normalize the Azure region (lowercase, no spaces); fall back to the default
/// when unset so an empty field never blocks Azure calls.
fn resolve_region(settings: &Settings) -> String {
    let r = settings.azure_region.trim().to_lowercase().replace(' ', "");
    if r.is_empty() {
        "southeastasia".to_string()
    } else {
        r
    }
}

/// Append a debug line to a temp log file (and stderr) so record/score failures
/// can be diagnosed regardless of how the app was launched.
fn dbg_log(msg: String) {
    eprintln!("{msg}");
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open("/tmp/speakmate-debug.log")
    {
        let _ = writeln!(f, "{msg}");
    }
}

// ── settings & credentials ─────────────────────────────────────────────────

#[tauri::command]
pub fn get_settings(app: AppHandle) -> AppResult<Settings> {
    let dir = app_data(&app)?;
    Ok(settings::load(&dir))
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: Settings) -> AppResult<()> {
    let dir = app_data(&app)?;
    settings::save(&dir, &settings)
}

#[tauri::command]
pub fn get_credential_status(app: AppHandle) -> AppResult<CredentialStatus> {
    let dir = app_data(&app)?;
    Ok(CredentialStatus {
        azure: secrets::has_azure(&dir),
        claude: llm::client::claude_available(),
    })
}

/// Save credentials. Only `azureKey` is accepted now; the text model is the
/// local Claude CLI (no key). Frontend calls: `invoke("save_credentials", { azureKey })`.
#[tauri::command]
pub fn save_credentials(app: AppHandle, azure_key: Option<String>) -> AppResult<()> {
    let dir = app_data(&app)?;
    secrets::save_azure_key(&dir, azure_key)
}

/// Open the microphone briefly to trigger the macOS permission prompt up-front,
/// so the app asks once at onboarding instead of on the first recording.
#[tauri::command]
pub async fn request_microphone_permission() -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(audio::probe_microphone)
        .await
        .map_err(|e| AppError::Audio(format!("task join: {e}")))?
}

// ── practice flow ──────────────────────────────────────────────────────────

#[tauri::command]
pub async fn generate_topic(
    app: AppHandle,
    language: String,
    level: String,
) -> AppResult<Topic> {
    let dir = app_data(&app)?;
    let s = settings::load(&dir);
    let model = nonempty(s.claude_model.trim().to_lowercase());

    // run_structured is blocking (~10 s); move it off the async executor.
    tauri::async_runtime::spawn_blocking(move || {
        llm::generate_topic(model.as_deref(), &language, &level)
    })
    .await
    .map_err(|e| AppError::Llm(format!("task join: {e}")))?
}

/// Synthesize a model pronunciation of `text` via Azure TTS. Returns base64 MP3
/// so the frontend can play the sentence before the user reads it.
#[tauri::command]
pub async fn synthesize_sentence(
    app: AppHandle,
    language: String,
    text: String,
) -> AppResult<String> {
    let dir = app_data(&app)?;
    let s = settings::load(&dir);
    let azure_key = secrets::require_azure_key(&dir)?;
    let region = resolve_region(&s);

    let bytes =
        azure::synthesize(azure::DEFAULT_TTS_BASE_URL, &region, &language, &azure_key, &text)
            .await?;
    Ok(STANDARD.encode(&bytes))
}

#[tauri::command]
pub fn start_recording(
    app: AppHandle,
    recorder: tauri::State<'_, RecorderState>,
) -> AppResult<()> {
    audio::start(&recorder, app)
}

#[tauri::command]
pub fn stop_recording(recorder: tauri::State<'_, RecorderState>) -> AppResult<Recording> {
    let (raw_samples, sample_rate, channels) = audio::stop(&recorder)?;

    let peak = raw_samples.iter().fold(0f32, |m, &s| m.max(s.abs()));
    dbg_log(format!(
        "[rec] samples={} sample_rate={} channels={} peak={:.4}",
        raw_samples.len(),
        sample_rate,
        channels,
        peak
    ));

    if raw_samples.is_empty() {
        return Err(AppError::Audio(
            "No audio captured — the recorder didn't start. Grant SpeakMate microphone access in System Settings › Privacy & Security › Microphone, then relaunch.".to_string(),
        ));
    }
    if peak < 0.0015 {
        return Err(AppError::Audio(
            "Microphone captured only silence (mic permission likely denied). Enable SpeakMate in System Settings › Privacy & Security › Microphone, relaunch, then try again.".to_string(),
        ));
    }

    // Mix to mono, resample to 16 kHz, convert to i16, encode as WAV.
    let mono = to_mono(&raw_samples, channels);
    let resampled = resample_linear(&mono, sample_rate, 16_000);
    let pcm_i16 = f32_to_i16(&resampled);
    let wav_bytes = encode_wav_16k_mono(&pcm_i16)?;

    // DEBUG: dump raw-rate + 16k WAVs so audio quality can be inspected offline.
    {
        let raw_i16 = f32_to_i16(&mono);
        if let Ok(raw_wav) = encode_wav_mono(&raw_i16, sample_rate) {
            let _ = std::fs::write("/tmp/speakmate-raw.wav", &raw_wav);
        }
        let _ = std::fs::write("/tmp/speakmate-16k.wav", &wav_bytes);
        dbg_log(format!(
            "[rec] dumped wav raw={}Hz 16k_bytes={}",
            sample_rate,
            wav_bytes.len()
        ));
    }

    let duration_ms = (resampled.len() as u64 * 1000) / 16_000;
    let wav_base64 = STANDARD.encode(&wav_bytes);

    Ok(Recording {
        wav_base64,
        duration_ms,
    })
}

#[tauri::command]
pub async fn score(
    app: AppHandle,
    language: String,
    level: String,
    topic: String,
    wav_base64: String,
) -> AppResult<ScoreResult> {
    let dir = app_data(&app)?;
    let s = settings::load(&dir);

    let azure_key = secrets::require_azure_key(&dir)?;

    let region = resolve_region(&s);

    let wav_bytes = STANDARD
        .decode(&wav_base64)
        .map_err(|e| AppError::Audio(format!("base64 decode: {e}")))?;

    dbg_log(format!(
        "[score] lang={} level={} region='{}' key_len={} wav_bytes={} ref='{}'",
        language,
        level,
        region,
        azure_key.len(),
        wav_bytes.len(),
        topic
    ));

    // Scripted assessment: the learner reads `topic` (the AI-generated sentence),
    // passed as the reference text for accurate recognition + scoring.
    let (transcript, pron) = match azure::assess_pronunciation(
        azure::DEFAULT_BASE_URL,
        &region,
        &language,
        &azure_key,
        &topic,
        &wav_bytes,
    )
    .await
    {
        Ok(v) => v,
        Err(e) => {
            dbg_log(format!("[score] AZURE ERROR: {e}"));
            return Err(e);
        }
    };
    dbg_log(format!(
        "[score] azure ok: transcript='{}' pron={:.1}",
        transcript, pron.pronunciation
    ));

    // Read-aloud mode scores pronunciation only — no grammar/Claude pass needed.
    let combined = pron.pronunciation.round();

    Ok(ScoreResult {
        transcript,
        pron,
        feedback: None,
        combined,
    })
}

// ── history ────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn save_attempt(
    app: AppHandle,
    language: String,
    level: String,
    topic: String,
    result: ScoreResult,
) -> AppResult<i64> {
    let dir = app_data(&app)?;
    let conn = db::open(&dir)?;
    db::insert(&conn, &language, &level, &topic, &result)
}

#[tauri::command]
pub fn list_attempts(app: AppHandle, limit: i64) -> AppResult<Vec<Attempt>> {
    let dir = app_data(&app)?;
    let conn = db::open(&dir)?;
    db::list(&conn, limit)
}

#[tauri::command]
pub fn get_attempt(app: AppHandle, id: i64) -> AppResult<Attempt> {
    let dir = app_data(&app)?;
    let conn = db::open(&dir)?;
    db::get(&conn, id)
}
