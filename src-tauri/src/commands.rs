/// Tauri command implementations — thin glue between the frontend invoke calls
/// and the domain modules. All async commands use `AppResult<T>` which serialises
/// errors as plain strings to the frontend.
use crate::audio;
use crate::audio::recorder::RecorderState;
use crate::audio::wav::{encode_wav_16k_mono, f32_to_i16, resample_linear, to_mono};
use crate::azure;
use crate::db;
use crate::error::{AppError, AppResult};
use crate::llm;
use crate::models::{
    Attempt, CredentialStatus, Recording, RoleplayMessage, RoleplayOpen, RoleplayReply,
    ScoreResult, Settings, Stats, Topic,
};
use crate::secrets;
use crate::settings;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use tauri::{AppHandle, Manager};

// ── constants ──────────────────────────────────────────────────────────────

/// Weight applied to pronunciation and grammar scores when combining them in
/// free-speech mode. Both weights must sum to 1.0.
const FREE_PRON_WEIGHT: f64 = 0.5;
const FREE_GRAMMAR_WEIGHT: f64 = 0.5;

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

    // Scripted assessment: the learner reads `topic` (the AI-generated sentence),
    // passed as the reference text for accurate recognition + scoring.
    let (transcript, pron) = azure::assess_pronunciation(
        azure::DEFAULT_BASE_URL,
        &region,
        &language,
        &azure_key,
        &topic,
        &wav_bytes,
    )
    .await?;

    // Read-aloud mode scores pronunciation only — no grammar/Claude pass needed.
    let combined = pron.pronunciation.round();

    Ok(ScoreResult {
        transcript,
        pron,
        feedback: None,
        combined,
    })
}

// ── free-speech mode ───────────────────────────────────────────────────────

/// Generate an open speaking prompt for free-speech mode.
///
/// Unlike `generate_topic` (scripted read-aloud), this returns an open question
/// the learner answers freely for ~20-30 seconds — no fixed reference text.
#[tauri::command]
pub async fn generate_free_topic(
    app: AppHandle,
    language: String,
    level: String,
) -> AppResult<Topic> {
    let dir = app_data(&app)?;
    let s = settings::load(&dir);
    let model = nonempty(s.claude_model.trim().to_lowercase());

    tauri::async_runtime::spawn_blocking(move || {
        llm::generate_free_topic(model.as_deref(), &language, &level)
    })
    .await
    .map_err(|e| AppError::Llm(format!("task join: {e}")))?
}

/// Score a free-speech recording: unscripted Azure assessment + Claude grammar feedback.
///
/// Steps:
/// 1. Load settings and resolve credentials / region / model.
/// 2. Decode the base64 WAV.
/// 3. Run Azure pronunciation assessment with an empty reference (unscripted mode).
/// 4. Run Claude grammar feedback on the transcript.
/// 5. Combine pronunciation and grammar scores (50/50) and return `ScoreResult`.
#[tauri::command]
pub async fn score_free(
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
    // Empty string = use CLI default model.
    let model = nonempty(s.claude_model.trim().to_lowercase());

    let wav_bytes = STANDARD
        .decode(&wav_base64)
        .map_err(|e| AppError::Audio(format!("base64 decode: {e}")))?;

    // Unscripted assessment: pass empty reference_text so Azure performs
    // speech recognition without anchoring to a fixed sentence.
    let (transcript, pron) = azure::assess_pronunciation(
        azure::DEFAULT_BASE_URL,
        &region,
        &language,
        &azure_key,
        "",
        &wav_bytes,
    )
    .await?;

    // Clone strings before moving into the blocking closure.
    let transcript_c = transcript.clone();
    let topic_c = topic.clone();
    let language_c = language.clone();
    let level_c = level.clone();

    // Claude grammar feedback — blocking CLI call, moved off the async executor.
    let feedback = tauri::async_runtime::spawn_blocking(move || {
        llm::evaluate_text(
            model.as_deref(),
            &transcript_c,
            &topic_c,
            &language_c,
            &level_c,
        )
    })
    .await
    .map_err(|e| AppError::Llm(format!("task join: {e}")))??;

    // Combine pronunciation (Azure) and grammar (Claude) with equal weighting.
    let combined =
        (FREE_PRON_WEIGHT * pron.pronunciation + FREE_GRAMMAR_WEIGHT * feedback.grammar_score as f64)
            .round();

    Ok(ScoreResult {
        transcript,
        pron,
        feedback: Some(feedback),
        combined,
    })
}

// ── roleplay mode ──────────────────────────────────────────────────────────

/// Start a new roleplay session: generate scenario + AI opening line, then
/// synthesize the AI line to audio (TTS non-fatal — returns empty string on failure).
#[tauri::command]
pub async fn roleplay_open(
    app: AppHandle,
    language: String,
    level: String,
) -> AppResult<RoleplayOpen> {
    let dir = app_data(&app)?;
    let s = settings::load(&dir);
    let model = nonempty(s.claude_model.trim().to_lowercase());

    // Clone for move into blocking closure.
    let language_c = language.clone();
    let level_c = level.clone();

    let (scenario, ai_line) = tauri::async_runtime::spawn_blocking(move || {
        llm::roleplay_open(model.as_deref(), &language_c, &level_c)
    })
    .await
    .map_err(|e| AppError::Llm(format!("task join: {e}")))??;

    // TTS for the AI's opening line — non-fatal so a missing Azure key doesn't
    // block the whole mode (frontend can fall back to text-only).
    let ai_audio_base64 = if let Ok(azure_key) = secrets::require_azure_key(&dir) {
        let region = resolve_region(&s);
        match azure::synthesize(azure::DEFAULT_TTS_BASE_URL, &region, &language, &azure_key, &ai_line)
            .await
        {
            Ok(bytes) => STANDARD.encode(&bytes),
            Err(_) => String::new(),
        }
    } else {
        String::new()
    };

    Ok(RoleplayOpen { scenario, ai_line, ai_audio_base64 })
}

/// Process the learner's spoken reply in a roleplay session:
/// 1. Decode WAV and run Azure unscripted pronunciation assessment.
/// 2. Generate the AI's next reply via Claude.
/// 3. Synthesize AI reply to audio (TTS non-fatal).
#[tauri::command]
pub async fn roleplay_respond(
    app: AppHandle,
    language: String,
    level: String,
    history: Vec<RoleplayMessage>,
    wav_base64: String,
) -> AppResult<RoleplayReply> {
    let dir = app_data(&app)?;
    let s = settings::load(&dir);
    let azure_key = secrets::require_azure_key(&dir)?;
    let region = resolve_region(&s);
    let model = nonempty(s.claude_model.trim().to_lowercase());

    let wav_bytes = STANDARD
        .decode(&wav_base64)
        .map_err(|e| AppError::Audio(format!("base64 decode: {e}")))?;

    // Unscripted assessment — empty reference_text lets Azure transcribe freely.
    let (user_transcript, pron) = azure::assess_pronunciation(
        azure::DEFAULT_BASE_URL,
        &region,
        &language,
        &azure_key,
        "",
        &wav_bytes,
    )
    .await?;

    // Clone values moved into spawn_blocking closure.
    let language_c = language.clone();
    let level_c = level.clone();
    let user_transcript_c = user_transcript.clone();

    let ai_line = tauri::async_runtime::spawn_blocking(move || {
        llm::roleplay_reply(model.as_deref(), &language_c, &level_c, &history, &user_transcript_c)
    })
    .await
    .map_err(|e| AppError::Llm(format!("task join: {e}")))??;

    // TTS for AI reply — non-fatal.
    let ai_audio_base64 =
        match azure::synthesize(azure::DEFAULT_TTS_BASE_URL, &region, &language, &azure_key, &ai_line)
            .await
        {
            Ok(bytes) => STANDARD.encode(&bytes),
            Err(_) => String::new(),
        };

    Ok(RoleplayReply {
        user_transcript,
        pron,
        ai_line,
        ai_audio_base64,
    })
}

// ── history ────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn save_attempt(
    app: AppHandle,
    mode: String,
    language: String,
    level: String,
    topic: String,
    result: ScoreResult,
) -> AppResult<i64> {
    let dir = app_data(&app)?;
    let conn = db::open(&dir)?;
    db::insert(&conn, &mode, &language, &level, &topic, &result)
}

#[tauri::command]
pub fn get_stats(app: AppHandle) -> AppResult<Stats> {
    let dir = app_data(&app)?;
    let conn = db::open(&dir)?;
    db::stats(&conn)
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
