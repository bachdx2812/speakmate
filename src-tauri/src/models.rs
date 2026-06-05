/// Shared data models used across azure, llm, db, and commands modules.
/// All structs use `#[serde(rename_all = "camelCase")]` so JSON matches TS types exactly.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub target_language: String,
    pub level: String,
    pub azure_region: String,
    /// Optional Claude model override (e.g. "claude-opus-4-5"). Empty string = CLI default.
    pub claude_model: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            target_language: "en-US".to_string(),
            level: "intermediate".to_string(),
            azure_region: String::new(),
            claude_model: String::new(),
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialStatus {
    pub azure: bool,
    /// `true` when the Claude CLI binary is resolvable on this machine.
    pub claude: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Topic {
    pub topic: String,
    pub hint: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    pub wav_base64: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WordScore {
    pub word: String,
    pub accuracy: f64,
    pub error_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PronScores {
    pub accuracy: f64,
    pub fluency: f64,
    pub completeness: Option<f64>,
    pub prosody: Option<f64>,
    pub pronunciation: f64,
    pub words: Vec<WordScore>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GrammarError {
    pub original: String,
    pub correction: String,
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Feedback {
    pub grammar_score: i64,
    pub overall_comment: String,
    pub errors: Vec<GrammarError>,
    pub corrected_text: String,
    pub tips: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreResult {
    pub transcript: String,
    pub pron: PronScores,
    #[serde(default)]
    pub feedback: Option<Feedback>,
    pub combined: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageStat {
    pub language: String,
    pub attempts: i64,
    pub avg_score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyStat {
    pub date: String,
    pub count: i64,
    pub avg_score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub streak_days: i64,
    pub total_attempts: i64,
    pub practiced_days: i64,
    pub avg_score: f64,
    pub best_score: f64,
    pub by_language: Vec<LanguageStat>,
    pub daily: Vec<DailyStat>,
}

// ── roleplay mode ──────────────────────────────────────────────────────────

/// One turn in a roleplay conversation. `role` is "ai" or "user".
/// Fields are lowercase so no rename needed; outer struct still uses camelCase.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoleplayMessage {
    pub role: String,
    pub text: String,
}

/// Returned by `roleplay_open`: the scenario context plus the AI's opening line.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleplayOpen {
    pub scenario: String,
    pub ai_line: String,
    pub ai_audio_base64: String,
}

/// Returned by `roleplay_respond`: the learner's transcript + scores, and the AI's reply.
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleplayReply {
    pub user_transcript: String,
    pub pron: PronScores,
    pub ai_line: String,
    pub ai_audio_base64: String,
}

// ── attempt history ────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attempt {
    pub id: i64,
    pub mode: String,
    pub created_at: String,
    pub language: String,
    pub level: String,
    pub topic: String,
    pub transcript: String,
    pub pron: PronScores,
    #[serde(default)]
    pub feedback: Option<Feedback>,
    pub combined: f64,
}
