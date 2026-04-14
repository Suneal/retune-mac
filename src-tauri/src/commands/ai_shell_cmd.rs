use serde::Deserialize;
use tauri::{command, State};

use crate::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteAIActionCmd {
    pub action: serde_json::Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RevertAIActionCmd {
    pub action_id: String,
}

/// Execute an AI-proposed action in the sandboxed shell.
#[command]
pub async fn execute_ai_action(
    cmd: ExecuteAIActionCmd,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    tracing::info!("Executing AI action: {:?}", cmd.action);

    let action: crate::models::AIAction = serde_json::from_value(cmd.action)
        .map_err(|e| format!("Invalid AI action: {e}"))?;

    let result = state.ai_shell.lock().await.execute(&action).await?;

    Ok(serde_json::json!({
        "actionId": action.id,
        "result": result
    }))
}

/// Revert a previously executed AI action.
#[command]
pub async fn revert_ai_action(
    cmd: RevertAIActionCmd,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!("Reverting AI action: {}", cmd.action_id);
    state.ai_shell.lock().await.revert(&cmd.action_id).await
}
