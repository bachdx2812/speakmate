/// CRUD operations for the `attempts` table.
use crate::error::{AppError, AppResult};
use crate::models::{Attempt, DailyStat, Feedback, LanguageStat, PronScores, ScoreResult, Stats};
use chrono::{Duration, NaiveDate, Utc};
use rusqlite::{params, Connection};

/// Insert a new attempt and return its auto-generated id.
pub fn insert(
    conn: &Connection,
    mode: &str,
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
             (created_at, language, level, topic, transcript, pron_json, feedback_json, combined, mode)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            created_at,
            language,
            level,
            topic,
            result.transcript,
            pron_json,
            feedback_json,
            result.combined,
            mode,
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
                    pron_json, feedback_json, combined, mode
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
                    pron_json, feedback_json, combined, mode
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
/// Column order: 0=id, 1=created_at, 2=language, 3=level, 4=topic, 5=transcript,
///               6=pron_json, 7=feedback_json, 8=combined, 9=mode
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
        mode: row.get(9)?,
    })
}

/// Compute aggregate statistics across all attempts.
pub fn stats(conn: &Connection) -> AppResult<Stats> {
    // ── totals ────────────────────────────────────────────────────────────────
    let (total_attempts, avg_score, best_score, practiced_days) = conn
        .query_row(
            "SELECT COUNT(*), AVG(combined), MAX(combined), COUNT(DISTINCT date(created_at))
             FROM attempts",
            [],
            |row| {
                let count: i64 = row.get(0)?;
                // AVG/MAX return NULL when the table is empty — default to 0.0.
                let avg: f64 = row.get::<_, Option<f64>>(1)?.unwrap_or(0.0);
                let best: f64 = row.get::<_, Option<f64>>(2)?.unwrap_or(0.0);
                let days: i64 = row.get(3)?;
                Ok((count, avg, best, days))
            },
        )
        .map_err(|e| AppError::Db(format!("stats totals: {e}")))?;

    // ── by language ───────────────────────────────────────────────────────────
    let mut lang_stmt = conn
        .prepare(
            "SELECT language, COUNT(*), AVG(combined)
             FROM attempts
             GROUP BY language",
        )
        .map_err(|e| AppError::Db(format!("prepare by_language: {e}")))?;

    let by_language = lang_stmt
        .query_map([], |row| {
            Ok(LanguageStat {
                language: row.get(0)?,
                attempts: row.get(1)?,
                avg_score: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            })
        })
        .map_err(|e| AppError::Db(format!("query by_language: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Db(format!("collect by_language: {e}")))?;

    // ── daily breakdown ───────────────────────────────────────────────────────
    let mut daily_stmt = conn
        .prepare(
            "SELECT date(created_at) d, COUNT(*) c, AVG(combined) a
             FROM attempts
             GROUP BY d
             ORDER BY d",
        )
        .map_err(|e| AppError::Db(format!("prepare daily: {e}")))?;

    let daily = daily_stmt
        .query_map([], |row| {
            Ok(DailyStat {
                date: row.get(0)?,
                count: row.get(1)?,
                avg_score: row.get::<_, Option<f64>>(2)?.unwrap_or(0.0),
            })
        })
        .map_err(|e| AppError::Db(format!("query daily: {e}")))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| AppError::Db(format!("collect daily: {e}")))?;

    // ── streak calculation ────────────────────────────────────────────────────
    // Walk the distinct practiced days in descending order (newest first).
    // The streak counts consecutive calendar days ending at the most-recent day,
    // but only if that day is today or yesterday. Otherwise the streak is 0.
    let streak_days = compute_streak(&daily);

    Ok(Stats {
        streak_days,
        total_attempts,
        practiced_days,
        avg_score,
        best_score,
        by_language,
        daily,
    })
}

/// Compute the current streak from a chronologically-ascending `daily` slice.
/// Returns 0 when there are no practiced days or the most-recent day is older
/// than yesterday.
fn compute_streak(daily: &[DailyStat]) -> i64 {
    if daily.is_empty() {
        return 0;
    }

    let today = Utc::now().date_naive();

    // Collect the parsed dates in descending order (daily is ascending from DB).
    let mut dates: Vec<NaiveDate> = daily
        .iter()
        .filter_map(|d| NaiveDate::parse_from_str(&d.date, "%Y-%m-%d").ok())
        .collect();
    dates.sort_unstable_by(|a, b| b.cmp(a)); // descending

    let most_recent = match dates.first() {
        Some(d) => *d,
        None => return 0,
    };

    // Streak only active if the most-recent practice was today or yesterday.
    if most_recent < today - Duration::days(1) {
        return 0;
    }

    // Walk descending: each successive date must be exactly 1 day before the previous.
    let mut streak: i64 = 1;
    for window in dates.windows(2) {
        let newer = window[0];
        let older = window[1];
        if newer - older == Duration::days(1) {
            streak += 1;
        } else {
            break;
        }
    }

    streak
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

        let id = insert(&conn, "read_aloud", "en-US", "intermediate", "Describe your hobby", &result).unwrap();
        assert!(id > 0, "expected positive id");

        let attempt = get(&conn, id).unwrap();
        assert_eq!(attempt.id, id);
        assert_eq!(attempt.mode, "read_aloud");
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
            insert(&conn, "read_aloud", "en-US", "beginner", &format!("topic {i}"), &r).unwrap();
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
            insert(&conn, "read_aloud", "en-US", "advanced", "topic", &result).unwrap();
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

        let id = insert(&conn, "read_aloud", "ja-JP", "beginner", "お気に入りの食べ物は？", &result).unwrap();
        let attempt = get(&conn, id).unwrap();
        assert!(attempt.pron.prosody.is_none());
        assert!(attempt.pron.completeness.is_none());
    }

    #[test]
    fn mode_field_persists() {
        let (_dir, conn) = temp_conn();
        let result = sample_result();

        let id = insert(&conn, "shadowing", "en-US", "beginner", "Repeat after me", &result).unwrap();
        let attempt = get(&conn, id).unwrap();
        assert_eq!(attempt.mode, "shadowing");
    }

    #[test]
    fn stats_empty_db() {
        let (_dir, conn) = temp_conn();
        let s = stats(&conn).unwrap();
        assert_eq!(s.total_attempts, 0);
        assert_eq!(s.practiced_days, 0);
        assert!((s.avg_score - 0.0).abs() < 1e-6);
        assert!((s.best_score - 0.0).abs() < 1e-6);
        assert_eq!(s.streak_days, 0);
        assert!(s.by_language.is_empty());
        assert!(s.daily.is_empty());
    }

    #[test]
    fn stats_aggregates() {
        let (_dir, conn) = temp_conn();
        let mut r = sample_result();

        // Insert 3 attempts for en-US and 2 for ja-JP with known combined values.
        for combined in [60.0f64, 80.0, 100.0] {
            r.combined = combined;
            insert(&conn, "read_aloud", "en-US", "intermediate", "topic", &r).unwrap();
        }
        for combined in [70.0f64, 90.0] {
            r.combined = combined;
            insert(&conn, "free_speech", "ja-JP", "beginner", "topic", &r).unwrap();
        }

        let s = stats(&conn).unwrap();

        assert_eq!(s.total_attempts, 5);
        // All inserts happen in a single second → 1 practiced day.
        assert_eq!(s.practiced_days, 1);
        // avg of [60,80,100,70,90] = 400/5 = 80.0
        assert!((s.avg_score - 80.0).abs() < 1e-6, "avg_score={}", s.avg_score);
        assert!((s.best_score - 100.0).abs() < 1e-6, "best_score={}", s.best_score);

        // Two distinct languages.
        assert_eq!(s.by_language.len(), 2);

        let en = s.by_language.iter().find(|l| l.language == "en-US").unwrap();
        assert_eq!(en.attempts, 3);
        assert!((en.avg_score - 80.0).abs() < 1e-6);

        let ja = s.by_language.iter().find(|l| l.language == "ja-JP").unwrap();
        assert_eq!(ja.attempts, 2);
        assert!((ja.avg_score - 80.0).abs() < 1e-6);

        // Daily should have at least one entry.
        assert!(!s.daily.is_empty());

        // Streak is either 0 or 1 depending on the current clock; just verify it's non-negative.
        assert!(s.streak_days >= 0);
    }
}
