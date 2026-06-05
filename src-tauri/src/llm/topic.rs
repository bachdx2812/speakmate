/// Generates speaking-practice topics via the local Claude CLI.
use crate::error::AppResult;
use crate::llm::client::run_structured;
use crate::models::Topic;
use serde_json::json;

/// Generate ONE short speaking-practice topic for the given language and level.
///
/// Used for scripted (read-aloud) mode. Returns a sentence to read.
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

/// Generate ONE open speaking PROMPT for free-speech mode.
///
/// The learner answers by speaking freely for ~20-30 s — there is no fixed
/// reference text. Returns a `Topic` where `topic` is the question/prompt and
/// `hint` is a brief angle or example (≤12 words).
///
/// Language mapping: `ja-JP` → Japanese prompt; `en-US` → English prompt.
///
/// **Blocking** — must be called inside `tauri::async_runtime::spawn_blocking`.
pub fn generate_free_topic(model: Option<&str>, language: &str, level: &str) -> AppResult<Topic> {
    let prompt = format!(
        "You generate ONE open speaking prompt for a {language} learner at {level} level. \
         The learner will answer by speaking freely for about 20-30 seconds — there is NO fixed \
         script to read. \
         'topic' = an open question or prompt (e.g. 'Describe your morning routine.' or \
         'What did you do last weekend?'). It must be a complete sentence ending with proper \
         punctuation, level-appropriate, and answerable in 20-30 seconds of natural speech. \
         No quotation marks inside the topic text. \
         'hint' = a brief angle or example answer (at most 12 words) to help the learner get \
         started, written in English regardless of target language. \
         If language is ja-JP write the topic in natural Japanese; if en-US, in English. \
         Vary the prompt each time. Respond ONLY via the structured schema."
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
