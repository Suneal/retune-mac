use serde::Deserialize;
use tauri::{command, AppHandle, State};

use crate::AppState;

/// Fixed port matching the Vite proxy config in vite.config.ts
const FIXED_DEV_PORT: u16 = 3456;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartDevServerCmd {
    pub project_path: String,
    pub port: Option<u16>,
}

/// Start the local Next.js dev server on port 3456. Returns the port.
#[command]
pub async fn start_dev_server(
    cmd: StartDevServerCmd,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> Result<serde_json::Value, String> {
    tracing::info!("Starting dev server at: {}", cmd.project_path);

    let package_manager = state
        .project
        .lock()
        .unwrap()
        .as_ref()
        .map(|p| match p.package_manager {
            crate::models::PackageManager::Bun => "bun",
            crate::models::PackageManager::Pnpm => "pnpm",
            crate::models::PackageManager::Yarn => "yarn",
            crate::models::PackageManager::Npm => "npm",
        })
        .unwrap_or("npm")
        .to_string();

    let port = cmd.port.unwrap_or(FIXED_DEV_PORT);

    let actual_port = state
        .dev_server
        .lock()
        .await
        .start(&cmd.project_path, Some(port), &package_manager, app_handle)
        .await?;

    Ok(serde_json::json!({
        "devPort": actual_port,
        "proxyPort": actual_port
    }))
}

/// Stop the running dev server.
#[command]
pub async fn stop_dev_server(state: State<'_, AppState>) -> Result<(), String> {
    tracing::info!("Stopping dev server");
    state.dev_server.lock().await.stop().await;
    Ok(())
}

/// Get the dev server port.
#[command]
pub async fn get_dev_server_port(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let server = state.dev_server.lock().await;
    Ok(serde_json::json!({
        "devPort": server.port(),
        "proxyPort": server.port(),
        "running": server.is_running()
    }))
}
