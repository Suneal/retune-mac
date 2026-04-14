use serde::Deserialize;
use tauri::{command, AppHandle, State};

use crate::services::filesystem::FileWatcher;
use crate::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchProjectCmd {
    pub project_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadFileCmd {
    pub file_path: String,
}

/// Start watching the project directory for external changes.
#[command]
pub async fn watch_project(
    cmd: WatchProjectCmd,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> Result<(), String> {
    tracing::info!("Watching project: {}", cmd.project_path);

    let watcher = FileWatcher::start(&cmd.project_path, app_handle)?;
    *state.watcher.lock().unwrap() = Some(watcher);

    Ok(())
}

/// Stop watching the project directory.
#[command]
pub async fn unwatch_project(state: State<'_, AppState>) -> Result<(), String> {
    tracing::info!("Unwatching project");
    *state.watcher.lock().unwrap() = None;
    Ok(())
}

/// Read a file from the project directory.
#[command]
pub async fn read_file(cmd: ReadFileCmd) -> Result<String, String> {
    tokio::fs::read_to_string(&cmd.file_path)
        .await
        .map_err(|e| format!("Failed to read file: {}", e))
}
