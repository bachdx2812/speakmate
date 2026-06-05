/// CRUD operations for the `attempts` table.
use crate::error::{AppError, AppResult};
use crate::models::{Attempt, Feedback, PronScores, ScoreResult};
use chrono::Utc;
use rusqlite::{params, Connection};

/// Insert a new attempt and return its auto-generated id.
pub fn insert(
    conn: &Connection,
    language: &str,
    level: &str,
    topic: &str,
    result: &ScoreResult,
) -> AppResult<i64> {
    let created_at = Utc::now().to_rfc3339();
    let pron_json = serde_json::to_string(&result.pron)
        .map_err(|e| AppError::Db(format!("serialize pron: {e}")))?;
    let feedback_json = serde_json::to_string(&result.feedback)
        .map_err(|e| AppError::Db(format!("serialize feedback: {e}")))?;

    conn.execute(
        "INSERT INTO attempts
             (created_at, language, level, topic, transcript, pron_json, feedback_json, combined)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![
            created_at,
            language,
            level,
            topic,
            result.transcript,
            pron_json,
            feedback_json,
            result.combined,
        ],
    )
    .map_err(|e| AppError::Db(format!("insert attempt: {e}")))?;

    Ok(conn.last_insert_rowid())
}

/// List the most recent `limit` attempts, newest first.
pub fn list(conn: &Connection, limit: i64) -> AppResult<Vec<Attempt>> {
    let mut stmt = conn
        .prepare(
            "SELECT id, created_at, language, level, topic, transcript,
                    pron_json, feedback_json, combined
             FROM attempts
             ORDER BY id DESC
             LIMIT ?1",
        )
        .map_err(|e| AppError::Db(format!("prepare list: {e}")))?;

    let rows = stmt
        .query_map(params![limit], row_to_attempt)
        .map_err(|e| AppError::Db(format!("query list: {e}")))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Db(format!("collect list: {e}")))
}

/// Fetch a single attempt by id.
pub fn get(conn: &Connection, id: i64) -> AppResult<Attempt> {
    let mut stmt = conn
        .prepare(
            "SELECT id, created_at, language, level, topic, transcript,
                    pron_json, feedback_json, combined
             FROM attempts
             WHERE id = ?1",
        )
        .map_err(|e| AppError::Db(format!("prepare get: {e}")))?;

    stmt.query_row(params![id], row_to_attempt)
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => {
                AppError::Db(format!("attempt {id} not found"))
            }
            other => AppError::Db(format!("get attempt: {other}")),
        })
}

/// Map a rusqlite row to an `Attempt`, deserialising the JSON blobs.
fn row_to_attempt(row: &rusqlite::Row<'_>) -> rusqlite::Result<Attempt> {
    let pron_json: String = row.get(6)?;
    let feedback_json: String = row.get(7)?;

    let pron: PronScores = serde_json::from_str(&pron_json).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(
            6,
            rusqlite::types::Type::Text,
            Box::new(e),
        )
    })?;

    // Older attempts stored a Feedback object; read-aloud attempts store null.
    let feedback: Option<Feedback> = serde_json::from_str(&feedback_json).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(
            7,
            rusqlite::types::Type::Text,
            Box::new(e),
        )
    })?;

    Ok(Attempt {
        id: row.get(0)?,
        created_at: row.get(1)?,
        language: row.get(2)?,
        level: row.get(3)?,
        topic: row.get(4)?,
        transcript: row.get(5)?,
        pron,
        feedback,
        combined: row.get(8)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::schema;
    use crate::models::{Feedback, GrammarError, PronScores, ScoreResult, WordScore};
    use std::path::PathBuf;
    use tempfile::TempDir;

    fn temp_conn() -> (TempDir, Connection) {
        let dir = TempDir::new().unwrap();
        let conn = schema::open(&PathBuf::from(dir.path())).unwrap();
        (dir, conn)
    }

    fn sample_result() -> ScoreResult {
        ScoreResult {
            transcript: "Hello world".to_string(),
            pron: PronScores {
                accuracy: 90.0,
                fluency: 85.0,
                completeness: Some(92.0),
                prosody: Some(78.0),
                pronunciation: 88.0,
                words: vec![WordScore {
                    word: "Hello".to_string(),
                    accuracy: 91.0,
                    error_type: "None".to_string(),
                }],
            },
            feedback: Some(Feedback {
                grammar_score: 80,
                overall_comment: "Good job!".to_string(),
                errors: vec![GrammarError {
                    original: "Hello world".to_string(),
                    correction: "Hello, world!".to_string(),
                    explanation: "Add a comma.".to_string(),
                }],
                corrected_text: "Hello, world!".to_string(),
                tips: vec!["Speak clearly.".to_string()],
            }),
            combined: 84.0,
        }
    }

    #[test]
    fn insert_and_get_roundtrip() {
        let (_dir, conn) = temp_conn();
        let result = sample_result();

        let id = insert(&conn, "en-US", "intermediate", "Describe your hobby", &result).unwrap();
        assert!(id > 0, "expected positive id");

        let attempt = get(&conn, id).unwrap();
        assert_eq!(attempt.id, id);
        assert_eq!(attempt.language, "en-US");
        assert_eq!(attempt.level, "intermediate");
        assert_eq!(attempt.topic, "Describe your hobby");
        assert_eq!(attempt.transcript, "Hello world");
        assert!((attempt.combined - 84.0).abs() < 1e-6);
        assert!((attempt.pron.accuracy - 90.0).abs() < 1e-6);
        assert_eq!(attempt.pron.words.len(), 1);
        let fb = attempt.feedback.as_ref().expect("feedback present");
        assert_eq!(fb.grammar_score, 80);
        assert_eq!(fb.errors.len(), 1);
    }

    #[test]
    fn list_returns_newest_first() {
        let (_dir, conn) = temp_conn();
        let result = sample_result();

        for i in 0..3 {
            let mut r = result.clone();
            r.combined = i as f64 * 10.0;
            insert(&conn, "en-US", "beginner", &format!("topic {i}"), &r).unwrap();
        }

        let rows = list(&conn, 10).unwrap();
        assert_eq!(rows.len(), 3);
        // Newest inserted has id 3, should be first
        assert!(rows[0].id > rows[1].id, "not ordered newest first");
    }

    #[test]
    fn list_respects_limit() {
        let (_dir, conn) = temp_conn();
        let result = sample_result();

        for _ in 0..5 {
            insert(&conn, "en-US", "advanced", "topic", &result).unwrap();
        }

        let rows = list(&conn, 3).unwrap();
        assert_eq!(rows.len(), 3);
    }

    #[test]
    fn get_nonexistent_returns_error() {
        let (_dir, conn) = temp_conn();
        let err = get(&conn, 9999).unwrap_err();
        assert!(err.to_string().contains("not found"), "unexpected: {err}");
    }

    #[test]
    fn pron_none_fields_roundtrip() {
        let (_dir, conn) = temp_conn();
        let mut result = sample_result();
        // Simulate ja-JP: no prosody, no completeness
        result.pron.prosody = None;
        result.pron.completeness = None;

        let id = insert(&conn, "ja-JP", "beginner", "お気に入りの食べ物は？", &result).unwrap();
        let attempt = get(&conn, id).unwrap();
        assert!(attempt.pron.prosody.is_none());
        assert!(attempt.pron.completeness.is_none());
    }
}
