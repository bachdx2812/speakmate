/// Evaluates a speech transcript for grammar, naturalness, and word choice
/// via the local Claude CLI.
use crate::error::AppResult;
use crate::llm::client::run_structured;
use crate::models::Feedback;
use serde_json::json;

/// Assess grammar/word-choice/naturalness for the given transcript and topic.
///
/// Schema keys are camelCase to match the `Feedback` serde struct
/// (`#[serde(rename_all = "camelCase")]`).
///
/// **Blocking** — must be called inside `tauri::async_runtime::spawn_blocking`.
pub fn evaluate_text(
    model: Option<&str>,
    transcript: &str,
    topic: &str,
    language: &str,
    level: &str,
) -> AppResult<Feedback> {
    let prompt = format!(
        "You are an encouraging {language} speaking coach. \
         The learner was asked: \"{topic}\". \
         They said (speech-to-text): \"{transcript}\". \
         Assess grammar, word choice, and naturalness for their {level} level. \
         Keep explanations and tips in English; correctedText in {language}. \
         If the transcript is empty or garbled, give a low grammarScore and a tip to speak more clearly. \
         Return at most 4 errors and at most 3 tips. \
         Respond ONLY via the structured schema."
    );

    let schema = json!({
        "type": "object",
        "properties": {
            "grammarScore":     { "type": "integer", "minimum": 0, "maximum": 100 },
            "overallComment":   { "type": "string" },
            "errors": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "original":    { "type": "string" },
                        "correction":  { "type": "string" },
                        "explanation": { "type": "string" }
                    },
                    "required": ["original", "correction", "explanation"],
                    "additionalProperties": false
                }
            },
            "correctedText": { "type": "string" },
            "tips": {
                "type": "array",
                "items": { "type": "string" }
            }
        },
        "required": ["grammarScore", "overallComment", "errors", "correctedText", "tips"],
        "additionalProperties": false
    });

    run_structured(&prompt, &schema, model)
}
