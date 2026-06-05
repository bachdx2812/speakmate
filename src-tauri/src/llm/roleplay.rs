/// Roleplay (conversational) mode LLM helpers.
///
/// `open`  — generates a scenario and the AI partner's first line.
/// `reply` — continues the conversation with one short AI response.
///
/// Both are BLOCKING (shell out to Claude CLI). Call via
/// `tauri::async_runtime::spawn_blocking` from async Tauri commands.
use crate::error::AppResult;
use crate::llm::client::run_structured;
use crate::models::RoleplayMessage;
use serde::Deserialize;
use serde_json::json;

// ── internal response shapes ─────────────────────────────────────────────────

#[derive(Deserialize)]
struct OpenResponse {
    scenario: String,
    #[serde(rename = "aiLine")]
    ai_line: String,
}

#[derive(Deserialize)]
struct ReplyResponse {
    #[serde(rename = "aiLine")]
    ai_line: String,
}

// ── public API ────────────────────────────────────────────────────────────────

/// Generate a roleplay scenario and the AI partner's opening line.
///
/// Returns `(scenario, ai_line)` where:
/// - `scenario` is 1 short English sentence describing the setting.
/// - `ai_line` is the AI's first spoken line in the target language.
///
/// **Blocking** — call via `tauri::async_runtime::spawn_blocking`.
pub fn open(
    model: Option<&str>,
    language: &str,
    level: &str,
) -> AppResult<(String, String)> {
    let prompt = format!(
        "You are an AI conversation partner for a {language} learner at {level} level. \
         Invent a simple everyday roleplay scenario (e.g. ordering coffee, asking for directions, \
         checking into a hotel). \
         'scenario' = 1 short sentence in ENGLISH describing the setting so the learner \
         understands the context (e.g. \"You're ordering coffee at a café.\"). \
         'aiLine' = your opening line as the other character, spoken in {language}, \
         1 short level-appropriate sentence, natural and friendly. \
         Respond ONLY via the structured schema."
    );

    let schema = json!({
        "type": "object",
        "properties": {
            "scenario": { "type": "string" },
            "aiLine":   { "type": "string" }
        },
        "required": ["scenario", "aiLine"],
        "additionalProperties": false
    });

    let r: OpenResponse = run_structured(&prompt, &schema, model)?;
    Ok((r.scenario, r.ai_line))
}

/// Generate the AI partner's next reply given the conversation history and the
/// learner's most recent spoken text (`user_text`).
///
/// Returns a single short reply line in the target language.
///
/// **Blocking** — call via `tauri::async_runtime::spawn_blocking`.
pub fn reply(
    model: Option<&str>,
    language: &str,
    level: &str,
    history: &[RoleplayMessage],
    user_text: &str,
) -> AppResult<String> {
    // Build a readable transcript of the conversation so far.
    let transcript: String = history
        .iter()
        .map(|m| {
            let speaker = if m.role == "ai" { "AI" } else { "User" };
            format!("{speaker}: {}", m.text)
        })
        .collect::<Vec<_>>()
        .join("\n");

    let prompt = format!(
        "You are an AI conversation partner for a {language} learner at {level} level. \
         Continue the roleplay conversation as the same character. \
         Stay in the established scenario. \
         Reply with ONE short, natural sentence in {language}, level-appropriate, \
         gently encouraging. \
         Do NOT translate; do NOT break character. \
         Conversation so far:\n{transcript}\n\
         The learner just said: \"{user_text}\"\n\
         Respond ONLY via the structured schema."
    );

    let schema = json!({
        "type": "object",
        "properties": {
            "aiLine": { "type": "string" }
        },
        "required": ["aiLine"],
        "additionalProperties": false
    });

    let r: ReplyResponse = run_structured(&prompt, &schema, model)?;
    Ok(r.ai_line)
}

// ── tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::llm::client::parse_structured;

    #[test]
    fn open_response_deserialises() {
        let envelope = r#"{"is_error":false,"structured_output":{"scenario":"You're at a coffee shop.","aiLine":"こんにちは！何をご注文しますか？"}}"#;
        let r: OpenResponse = parse_structured(envelope).unwrap();
        assert_eq!(r.scenario, "You're at a coffee shop.");
        assert!(!r.ai_line.is_empty());
    }

    #[test]
    fn reply_response_deserialises() {
        let envelope = r#"{"is_error":false,"structured_output":{"aiLine":"ありがとうございます！"}}"#;
        let r: ReplyResponse = parse_structured(envelope).unwrap();
        assert_eq!(r.ai_line, "ありがとうございます！");
    }

    #[test]
    fn history_transcript_builds_correctly() {
        let history = vec![
            RoleplayMessage { role: "ai".to_string(), text: "Hello!".to_string() },
            RoleplayMessage { role: "user".to_string(), text: "Hi there.".to_string() },
        ];
        let transcript: String = history
            .iter()
            .map(|m| {
                let speaker = if m.role == "ai" { "AI" } else { "User" };
                format!("{speaker}: {}", m.text)
            })
            .collect::<Vec<_>>()
            .join("\n");
        assert_eq!(transcript, "AI: Hello!\nUser: Hi there.");
    }
}
