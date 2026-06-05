/// Generates a speaking-practice topic via the local Claude CLI.
use crate::error::AppResult;
use crate::llm::client::run_structured;
use crate::models::Topic;
use serde_json::json;

/// Generate ONE short speaking-practice topic for the given language and level.
///
/// **Blocking** — must be called inside `tauri::async_runtime::spawn_blocking`.
pub fn generate_topic(model: Option<&str>, language: &str, level: &str) -> AppResult<Topic> {
    let prompt = format!(
        "You generate ONE short, natural sentence for a {language} learner at {level} level to \
         READ ALOUD for pronunciation practice. \
         'topic' = the sentence to read aloud (6-12 words, natural, level-appropriate, ending with \
         proper punctuation, no quotation marks inside it). \
         'hint' = a very short gloss: for ja-JP give the romaji reading of the sentence; for en-US \
         give a 3-6 word plain-meaning note. \
         If language is ja-JP write the sentence in natural Japanese; if en-US, in English. \
         Vary the sentence each time. Respond ONLY via the structured schema."
    );

    let schema = json!({
        "type": "object",
        "properties": {
            "topic": { "type": "string" },
            "hint":  { "type": "string" }
        },
        "required": ["topic", "hint"],
        "additionalProperties": false
    });

    run_structured(&prompt, &schema, model)
}
