/// Persists user preferences as `settings.json` in the app data directory.
/// Missing file → returns `Settings::default()` without error.
use crate::error::{AppError, AppResult};
use crate::models::Settings;
use std::path::PathBuf;

const SETTINGS_FILE: &str = "settings.json";

fn settings_path(dir: &PathBuf) -> PathBuf {
    dir.join(SETTINGS_FILE)
}

/// Load settings from disk. Returns defaults if the file is absent or unreadable.
pub fn load(dir: &PathBuf) -> Settings {
    let path = settings_path(dir);
    let mut settings = match std::fs::read_to_string(&path) {
        Ok(contents) => serde_json::from_str(&contents).unwrap_or_default(),
        Err(_) => Settings::default(),
    };
    // Backfill an empty region with the default so older saved settings (and the
    // first run) still reach Azure without the user having to type a region.
    if settings.azure_region.trim().is_empty() {
        settings.azure_region = "southeastasia".to_string();
    }
    settings
}

/// Persist settings to disk, creating the directory if needed.
pub fn save(dir: &PathBuf, settings: &Settings) -> AppResult<()> {
    std::fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| AppError::Other(format!("serialise settings: {e}")))?;
    std::fs::write(settings_path(dir), json)?;
    Ok(())
}
