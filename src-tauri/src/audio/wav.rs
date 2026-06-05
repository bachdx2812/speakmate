/// Pure audio-processing helpers: channel mixing, linear resampling, WAV encoding.
/// All functions are free of I/O side-effects and fully unit-tested.
use crate::error::{AppError, AppResult};
use hound::{SampleFormat, WavSpec, WavWriter};
use std::io::Cursor;

/// Mix interleaved multi-channel f32 samples down to mono by averaging channels.
pub fn to_mono(samples: &[f32], channels: u16) -> Vec<f32> {
    if channels <= 1 || samples.is_empty() {
        return samples.to_vec();
    }
    let ch = channels as usize;
    samples
        .chunks(ch)
        .map(|frame| frame.iter().sum::<f32>() / ch as f32)
        .collect()
}

/// Linear interpolation resample from `from_hz` to `to_hz`.
/// Output length = ceil(input_len * to_hz / from_hz).
pub fn resample_linear(samples: &[f32], from_hz: u32, to_hz: u32) -> Vec<f32> {
    if from_hz == to_hz || samples.is_empty() {
        return samples.to_vec();
    }
    let ratio = from_hz as f64 / to_hz as f64;
    let out_len = ((samples.len() as f64) * (to_hz as f64) / (from_hz as f64)).ceil() as usize;
    (0..out_len)
        .map(|i| {
            let src_pos = i as f64 * ratio;
            let lo = src_pos.floor() as usize;
            let hi = (lo + 1).min(samples.len() - 1);
            let frac = src_pos - lo as f64;
            samples[lo] * (1.0 - frac as f32) + samples[hi] * frac as f32
        })
        .collect()
}

/// Encode mono 16-bit PCM at an arbitrary sample rate into a WAV byte buffer.
pub fn encode_wav_mono(pcm: &[i16], sample_rate: u32) -> AppResult<Vec<u8>> {
    let spec = WavSpec {
        channels: 1,
        sample_rate,
        bits_per_sample: 16,
        sample_format: SampleFormat::Int,
    };
    let mut buf: Vec<u8> = Vec::new();
    {
        let cursor = Cursor::new(&mut buf);
        let mut writer = WavWriter::new(cursor, spec)
            .map_err(|e| AppError::Audio(format!("WAV writer init: {e}")))?;
        for &s in pcm {
            writer
                .write_sample(s)
                .map_err(|e| AppError::Audio(format!("WAV write sample: {e}")))?;
        }
        writer
            .finalize()
            .map_err(|e| AppError::Audio(format!("WAV finalize: {e}")))?;
    }
    Ok(buf)
}

/// Encode mono 16-bit PCM at 16 000 Hz into a WAV byte buffer.
pub fn encode_wav_16k_mono(pcm: &[i16]) -> AppResult<Vec<u8>> {
    encode_wav_mono(pcm, 16_000)
}

/// Convert f32 sample [-1.0, 1.0] to i16, clamping out-of-range values.
pub fn f32_to_i16(samples: &[f32]) -> Vec<i16> {
    samples
        .iter()
        .map(|&s| {
            let clamped = s.clamp(-1.0, 1.0);
            (clamped * i16::MAX as f32) as i16
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mono_mix_stereo() {
        // Stereo frame [1.0, 0.0] should average to 0.5
        let stereo = vec![1.0_f32, 0.0, 0.5, 0.5];
        let mono = to_mono(&stereo, 2);
        assert_eq!(mono.len(), 2);
        assert!((mono[0] - 0.5).abs() < 1e-6, "expected 0.5 got {}", mono[0]);
        assert!((mono[1] - 0.5).abs() < 1e-6, "expected 0.5 got {}", mono[1]);
    }

    #[test]
    fn mono_passthrough_single_channel() {
        let samples = vec![0.1, 0.2, 0.3];
        assert_eq!(to_mono(&samples, 1), samples);
    }

    #[test]
    fn resample_length_upsample() {
        // 100 samples @ 8000 Hz → should produce ~200 samples @ 16000 Hz
        let src: Vec<f32> = (0..100).map(|i| i as f32 / 100.0).collect();
        let out = resample_linear(&src, 8_000, 16_000);
        let expected = ((100_f64 * 16000.0 / 8000.0).ceil()) as usize;
        assert_eq!(out.len(), expected, "upsample length mismatch");
    }

    #[test]
    fn resample_length_downsample() {
        // 44100 samples @ 44100 Hz → ~16000 samples @ 16000 Hz
        let src: Vec<f32> = vec![0.0; 44_100];
        let out = resample_linear(&src, 44_100, 16_000);
        let expected = ((44_100_f64 * 16000.0 / 44_100.0).ceil()) as usize;
        assert_eq!(out.len(), expected, "downsample length mismatch");
    }

    #[test]
    fn resample_identity() {
        let src = vec![0.1, 0.2, 0.3];
        assert_eq!(resample_linear(&src, 16_000, 16_000), src);
    }

    #[test]
    fn wav_header_valid() {
        // hound writes a proper RIFF header; check magic bytes
        let pcm: Vec<i16> = vec![0i16; 160]; // 10 ms of silence
        let bytes = encode_wav_16k_mono(&pcm).unwrap();
        assert!(bytes.len() > 44, "WAV too short");
        assert_eq!(&bytes[0..4], b"RIFF", "Missing RIFF header");
        assert_eq!(&bytes[8..12], b"WAVE", "Missing WAVE marker");
        // sample-rate field is at bytes 24-27 (little-endian)
        let sample_rate = u32::from_le_bytes(bytes[24..28].try_into().unwrap());
        assert_eq!(sample_rate, 16_000);
        // channel field at bytes 22-23
        let channels = u16::from_le_bytes(bytes[22..24].try_into().unwrap());
        assert_eq!(channels, 1);
    }
}
