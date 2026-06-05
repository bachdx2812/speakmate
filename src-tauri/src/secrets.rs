/// Local secrets store. The Azure Speech key is kept in a `secrets.json` file
/// inside the app-data directory with owner-only (0600) permissions.
///
/// Why a file and not the macOS Keychain: the app is distributed unsigned /
/// ad-hoc-signed, so the Keychain ACL does not trust a stable code signature
/// and re-prompts for the login password on every access. A local file keeps
/// the key on-device (never published) without the repeated prompts.
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const FILE: &str = "secrets.json";

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SecretsFile {
    #[serde(default)]
    azure_key: String,
}

fn file_path(dir: &Path) -> PathBuf {
    dir.join(FILE)
}

fn load(dir: &Path) -> SecretsFile {
    std::fs::read_to_string(file_path(dir))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn store(dir: &Path, secrets: &SecretsFile) -> AppResult<()> {
    std::fs::create_dir_all(dir).map_err(|e| AppError::Io(format!("create dir: {e}")))?;
    let path = file_path(dir);
    let json =
        serde_json::to_string_pretty(secrets).map_err(|e| AppError::Other(e.to_string()))?;
    std::fs::write(&path, json).map_err(|e| AppError::Io(format!("write secrets: {e}")))?;

    // Restrict to owner read/write only.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Returns `true` when a non-empty Azure key is stored.
pub fn has_azure(dir: &Path) -> bool {
    !load(dir).azure_key.is_empty()
}

/// Retrieve the Azure key, failing with `MissingCredentials` if absent.
pub fn require_azure_key(dir: &Path) -> AppResult<String> {
    let key = load(dir).azure_key;
    if key.is_empty() {
        return Err(AppError::MissingCredentials(
            "Azure key not set — add it in Settings first".to_string(),
        ));
    }
    Ok(key)
}

/// Persist the Azure key when a non-empty value is supplied. A blank/None value
/// leaves the existing key unchanged.
pub fn save_azure_key(dir: &Path, azure_key: Option<String>) -> AppResult<()> {
    if let Some(k) = azure_key {
        if !k.is_empty() {
            let mut secrets = load(dir);
            secrets.azure_key = k;
            store(dir, &secrets)?;
        }
    }
    Ok(())
}
