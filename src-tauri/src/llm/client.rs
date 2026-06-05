/// Shells out to the local Claude CLI (`claude -p ... --output-format json --json-schema ...`)
/// and deserialises the `structured_output` field from the JSON envelope.
///
/// This call is BLOCKING (typically ~5-15 s). Always call via
/// `tauri::async_runtime::spawn_blocking` from async Tauri commands.
use crate::error::{AppError, AppResult};
use serde::de::DeserializeOwned;
use serde_json::Value;
use std::process::Command;

// ── binary resolution ────────────────────────────────────────────────────────

/// Known candidate paths for the Claude CLI binary (checked in order after env
/// and login-shell lookup fail).
const KNOWN_PATHS: &[&str] = &[
    "/Applications/cmux.app/Contents/Resources/bin/claude",
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
];

/// Resolve paths that may contain `$HOME` at runtime.
fn home_relative_paths() -> Vec<String> {
    let home = std::env::var("HOME").unwrap_or_default();
    vec![
        format!("{home}/.claude/local/claude"),
        format!("{home}/.bun/bin/claude"),
        format!("{home}/.local/bin/claude"),
    ]
}

/// Resolve the Claude CLI binary path using a priority chain:
/// 1. `CLAUDE_CLI_PATH` env var (if set and the file exists)
/// 2. Login-shell `command -v claude` (picks up user PATH)
/// 3. Known hard-coded paths (KNOWN_PATHS + HOME-relative)
pub fn resolve_claude_bin() -> AppResult<String> {
    // 1. Explicit env override.
    if let Ok(p) = std::env::var("CLAUDE_CLI_PATH") {
        if !p.is_empty() && std::path::Path::new(&p).exists() {
            return Ok(p);
        }
    }

    // 2. Login shell lookup — loads user PATH so homebrew / bun / nvm paths work.
    let shell_result = Command::new("/bin/bash")
        .args(["-lc", "command -v claude"])
        .output();

    if let Ok(out) = shell_result {
        if out.status.success() {
            let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !p.is_empty() && std::path::Path::new(&p).exists() {
                return Ok(p);
            }
        }
    }

    // 3. Static known paths.
    for p in KNOWN_PATHS {
        if std::path::Path::new(p).exists() {
            return Ok((*p).to_string());
        }
    }
    for p in home_relative_paths() {
        if std::path::Path::new(&p).exists() {
            return Ok(p);
        }
    }

    Err(AppError::Llm(
        "Claude CLI not found. Install it (e.g. via https://claude.ai/download) \
         or set the CLAUDE_CLI_PATH environment variable to its location."
            .to_string(),
    ))
}

/// Returns `true` when the Claude CLI can be found on this machine.
pub fn claude_available() -> bool {
    resolve_claude_bin().is_ok()
}

// ── envelope parsing (pure, unit-testable) ───────────────────────────────────

const MAX_RAW_IN_ERROR: usize = 500;

fn truncate(s: &str, max: usize) -> &str {
    match s.char_indices().nth(max) {
        Some((idx, _)) => &s[..idx],
        None => s,
    }
}

/// Parse the JSON envelope emitted by `claude --output-format json` and extract
/// the `structured_output` field, then deserialise into `T`.
///
/// Expected envelope shape (non-exhaustive):
/// ```json
/// {
///   "type": "result",
///   "is_error": false,
///   "result": "...",
///   "structured_output": { ... }
/// }
/// ```
pub fn parse_structured<T: DeserializeOwned>(stdout: &str) -> AppResult<T> {
    let trimmed = stdout.trim();
    let envelope: Value = serde_json::from_str(trimmed).map_err(|e| {
        AppError::Llm(format!(
            "Claude CLI output is not valid JSON: {e} — raw: {}",
            truncate(trimmed, MAX_RAW_IN_ERROR)
        ))
    })?;

    // Check is_error flag.
    if envelope.get("is_error").and_then(Value::as_bool).unwrap_or(false) {
        let msg = envelope
            .get("result")
            .and_then(Value::as_str)
            .unwrap_or("unknown error")
            .to_string();
        return Err(AppError::Llm(format!("Claude CLI reported error: {msg}")));
    }

    // Extract structured_output.
    let structured = envelope.get("structured_output").ok_or_else(|| {
        AppError::Llm(format!(
            "Claude CLI response missing 'structured_output' field — raw: {}",
            truncate(trimmed, MAX_RAW_IN_ERROR)
        ))
    })?;

    serde_json::from_value(structured.clone()).map_err(|e| {
        AppError::Llm(format!(
            "Failed to deserialise structured_output: {e} — raw: {}",
            truncate(trimmed, MAX_RAW_IN_ERROR)
        ))
    })
}

// ── main runner ──────────────────────────────────────────────────────────────

/// Invoke the Claude CLI with a structured JSON schema and deserialise
/// `structured_output` into `T`.
///
/// **Blocking** — call via `tauri::async_runtime::spawn_blocking`.
pub fn run_structured<T: DeserializeOwned>(
    prompt: &str,
    schema: &Value,
    model: Option<&str>,
) -> AppResult<T> {
    let bin = resolve_claude_bin()?;

    let schema_str = schema.to_string();
    let mut args: Vec<&str> = vec![
        "-p",
        prompt,
        "--output-format",
        "json",
        "--json-schema",
        &schema_str,
    ];

    // Only add --model if a non-empty value was provided.
    let model_str;
    if let Some(m) = model {
        if !m.is_empty() {
            model_str = m.to_string();
            args.push("--model");
            args.push(&model_str);
        }
    }

    let output = Command::new(&bin)
        .args(&args)
        // Use temp dir so we don't accidentally load a project CLAUDE.md.
        .current_dir(std::env::temp_dir())
        .output()
        .map_err(|e| AppError::Llm(format!("Failed to launch Claude CLI ({bin}): {e}")))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Llm(format!(
            "Claude CLI exited with status {}: {}",
            output.status,
            truncate(stderr.trim(), MAX_RAW_IN_ERROR)
        )));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_structured(&stdout)
}

// ── tests ────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::Topic;
    use serde::Deserialize;

    /// A real-world envelope string (trimmed) returned by `claude --output-format json`.
    const REAL_ENVELOPE: &str = r#"{"type":"result","is_error":false,"result":"Done.","structured_output":{"topic":"Describe your weekend","hint":"future plans + reasons"}}"#;

    #[test]
    fn parse_structured_success() {
        let topic: Topic = parse_structured(REAL_ENVELOPE).unwrap();
        assert_eq!(topic.topic, "Describe your weekend");
        assert_eq!(topic.hint, "future plans + reasons");
    }

    #[test]
    fn parse_structured_is_error_true_returns_err() {
        let envelope = r#"{"type":"result","is_error":true,"result":"Something went wrong"}"#;
        let err = parse_structured::<Topic>(envelope).unwrap_err();
        assert!(
            err.to_string().contains("Something went wrong"),
            "unexpected error: {err}"
        );
    }

    #[test]
    fn parse_structured_missing_structured_output_returns_err() {
        let envelope = r#"{"type":"result","is_error":false,"result":"Done."}"#;
        let err = parse_structured::<Topic>(envelope).unwrap_err();
        assert!(
            err.to_string().contains("missing 'structured_output'"),
            "unexpected error: {err}"
        );
    }

    #[test]
    fn parse_structured_invalid_json_returns_err() {
        let err = parse_structured::<Topic>("not json at all").unwrap_err();
        assert!(
            err.to_string().contains("not valid JSON"),
            "unexpected error: {err}"
        );
    }

    #[derive(Deserialize, Debug)]
    struct Simple {
        value: String,
    }

    #[test]
    fn parse_structured_deserialises_generic_type() {
        let envelope =
            r#"{"is_error":false,"structured_output":{"value":"hello"}}"#;
        let s: Simple = parse_structured(envelope).unwrap();
        assert_eq!(s.value, "hello");
    }
}
