use serde::Deserialize;
use tauri::{command, State};

use crate::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadPluginCmd {
    pub manifest_path: String,
}

/// Load a plugin from its manifest file.
#[command]
pub async fn load_plugin(
    cmd: LoadPluginCmd,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!("Loading plugin from: {}", cmd.manifest_path);
    state
        .plugin_manager
        .lock()
        .unwrap()
        .load(&cmd.manifest_path)?;
    Ok(())
}

/// Unload a previously loaded plugin.
#[command]
pub async fn unload_plugin(
    plugin_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!("Unloading plugin: {}", plugin_id);
    state
        .plugin_manager
        .lock()
        .unwrap()
        .unload(&plugin_id)
}
