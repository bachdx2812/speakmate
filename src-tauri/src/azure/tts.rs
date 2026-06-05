/// Azure Speech text-to-speech (TTS) REST client.
/// Synthesizes a model pronunciation of the target sentence with a native voice.
use crate::error::{AppError, AppResult};
use reqwest::Client;

/// Default base URL for the Azure TTS REST endpoint (region substituted at call time).
pub const DEFAULT_TTS_BASE_URL: &str = "https://{region}.tts.speech.microsoft.com";

/// Pick a natural neural voice for the language. Returns (xml:lang, voice name).
fn voice_for(language: &str) -> (&'static str, &'static str) {
    match language {
        "ja-JP" => ("ja-JP", "ja-JP-NanamiNeural"),
        _ => ("en-US", "en-US-JennyNeural"),
    }
}

/// Escape text for safe inclusion in SSML.
fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

/// Synthesize `text` to speech. Returns MP3 audio bytes.
pub async fn synthesize(
    base_url: &str,
    region: &str,
    language: &str,
    azure_key: &str,
    text: &str,
) -> AppResult<Vec<u8>> {
    let (lang, voice) = voice_for(language);
    let ssml = format!(
        "<speak version='1.0' xml:lang='{lang}'>\
         <voice xml:lang='{lang}' name='{voice}'>{}</voice></speak>",
        escape_xml(text)
    );

    let url = format!(
        "{}/cognitiveservices/v1",
        base_url.replace("{region}", region)
    );

    let client = Client::new();
    let resp = client
        .post(&url)
        .header("Ocp-Apim-Subscription-Key", azure_key)
        .header("Content-Type", "application/ssml+xml")
        .header("X-Microsoft-OutputFormat", "audio-24khz-48kbitrate-mono-mp3")
        // Azure TTS requires a User-Agent header.
        .header("User-Agent", "SpeakMate")
        .body(ssml)
        .send()
        .await
        .map_err(|e| AppError::Azure(format!("TTS request failed: {e}")))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(AppError::Azure(format!("TTS HTTP {status}: {body}")));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| AppError::Azure(format!("TTS read body: {e}")))?;
    Ok(bytes.to_vec())
}
