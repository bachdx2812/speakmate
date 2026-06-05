/// Database schema initialisation. Opens (or creates) `history.db` in `dir`
/// and ensures the `attempts` table exists.
use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use std::path::PathBuf;

const DB_FILE: &str = "history.db";

/// Open the SQLite database and run schema migrations.
/// Uses WAL journal mode for better concurrent read performance.
pub fn open(dir: &PathBuf) -> AppResult<Connection> {
    std::fs::create_dir_all(dir)
        .map_err(|e| AppError::Db(format!("create app data dir: {e}")))?;

    let path = dir.join(DB_FILE);
    let conn = Connection::open(&path)
        .map_err(|e| AppError::Db(format!("open db: {e}")))?;

    // Enable WAL for better read/write concurrency.
    conn.execute_batch("PRAGMA journal_mode=WAL;")
        .map_err(|e| AppError::Db(format!("set WAL mode: {e}")))?;

    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS attempts (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at    TEXT    NOT NULL,
            language      TEXT    NOT NULL,
            level         TEXT    NOT NULL,
            topic         TEXT    NOT NULL,
            transcript    TEXT    NOT NULL,
            pron_json     TEXT    NOT NULL,
            feedback_json TEXT    NOT NULL,
            combined      REAL    NOT NULL,
            mode          TEXT    NOT NULL DEFAULT 'read_aloud'
        );",
    )
    .map_err(|e| AppError::Db(format!("init schema: {e}")))?;

    // Idempotent migration: add `mode` column for existing databases.
    // SQLite returns "duplicate column name" when the column already exists — ignore only that.
    match conn.execute_batch(
        "ALTER TABLE attempts ADD COLUMN mode TEXT NOT NULL DEFAULT 'read_aloud';",
    ) {
        Ok(_) => {}
        Err(rusqlite::Error::SqliteFailure(err, Some(ref msg)))
            if err.code == rusqlite::ErrorCode::Unknown
                && msg.contains("duplicate column name") =>
        {
            // Column already present — this is expected for existing databases.
        }
        Err(e) => return Err(AppError::Db(format!("migrate mode column: {e}"))),
    }

    Ok(conn)
}
