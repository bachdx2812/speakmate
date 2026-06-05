mod audio;
mod azure;
mod commands;
mod db;
mod error;
mod models;
mod llm;
mod secrets;
mod settings;

use audio::recorder::RecorderState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(RecorderState::new())
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::get_credential_status,
            commands::save_credentials,
            commands::request_microphone_permission,
            commands::generate_topic,
            commands::generate_free_topic,
            commands::synthesize_sentence,
            commands::start_recording,
            commands::stop_recording,
            commands::score,
            commands::score_free,
            commands::roleplay_open,
            commands::roleplay_respond,
            commands::save_attempt,
            commands::list_attempts,
            commands::get_attempt,
            commands::get_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
