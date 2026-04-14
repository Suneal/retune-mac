use serde::Deserialize;
use tauri::{command, State};

use crate::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForkVariantCmd {
    pub source_id: String,
    pub source_type: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeVariantCmd {
    pub source_variant_id: String,
    pub target_variant_id: String,
    pub change_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PromoteVariantCmd {
    pub variant_id: String,
}

/// Fork a new variant from a page or component.
#[command]
pub async fn fork_variant(
    cmd: ForkVariantCmd,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    tracing::info!("Forking variant '{}' from {}", cmd.name, cmd.source_id);

    let variant = state
        .variant_engine
        .lock()
        .unwrap()
        .fork(&cmd.source_id, &cmd.source_type, &cmd.name)?;

    serde_json::to_value(&variant).map_err(|e| format!("Serialization error: {e}"))
}

/// Cherry-pick merge selected changes from one variant to another.
#[command]
pub async fn merge_variant(
    cmd: MergeVariantCmd,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!(
        "Merging {} changes from {} into {}",
        cmd.change_ids.len(),
        cmd.source_variant_id,
        cmd.target_variant_id
    );

    state.variant_engine.lock().unwrap().merge(
        &cmd.source_variant_id,
        &cmd.target_variant_id,
        &cmd.change_ids,
    )
}

/// Promote a variant to be written back to source.
#[command]
pub async fn promote_variant(
    cmd: PromoteVariantCmd,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!("Promoting variant: {}", cmd.variant_id);
    state
        .variant_engine
        .lock()
        .unwrap()
        .promote(&cmd.variant_id)
}

/// Compute a visual diff between two variants.
#[command]
pub async fn diff_variants(
    variant_a: String,
    variant_b: String,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    tracing::info!("Diffing variants: {} vs {}", variant_a, variant_b);

    let diff = state
        .variant_engine
        .lock()
        .unwrap()
        .diff(&variant_a, &variant_b)?;

    serde_json::to_value(&diff).map_err(|e| format!("Serialization error: {e}"))
}
