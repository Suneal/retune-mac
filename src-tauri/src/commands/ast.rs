use serde::Deserialize;
use tauri::{command, State};

use crate::services::ast as ast_service;
use crate::AppState;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParseFileCmd {
    pub file_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyEditCmd {
    pub operation: serde_json::Value,
    pub variant_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WriteBackCmd {
    pub changes: Vec<serde_json::Value>,
}

/// Parse a JSX/TSX file into a component tree with source-location mappings.
#[command]
pub async fn parse_file(
    cmd: ParseFileCmd,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    tracing::info!("Parsing file: {}", cmd.file_path);

    let project = state.project.lock().unwrap().clone();
    let project_root = project
        .as_ref()
        .map(|p| p.root_path.clone())
        .ok_or("No project loaded")?;

    // Resolve absolute path
    let absolute_path = if cmd.file_path.starts_with('/') {
        cmd.file_path.clone()
    } else {
        format!("{}/{}", project_root, cmd.file_path)
    };

    let parsed = ast_service::parse_file(&absolute_path, &project_root)?;

    // Store in parsed files cache
    state
        .parsed_files
        .lock()
        .unwrap()
        .insert(parsed.file_path.clone(), parsed.clone());

    // Register source map entries
    state
        .source_map
        .lock()
        .unwrap()
        .register_batch(&parsed.source_map);

    Ok(serde_json::json!({
        "rootNode": parsed.root_node,
        "sourceMap": parsed.source_map
    }))
}

/// Apply a visual edit operation to the in-memory AST.
#[command]
pub async fn apply_edit(
    cmd: ApplyEditCmd,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!("Applying edit: {:?}", cmd.operation);

    let project = state.project.lock().unwrap().clone();
    let project_root = project
        .as_ref()
        .map(|p| p.root_path.clone())
        .ok_or("No project loaded")?;

    // Parse the edit operation
    let edit: crate::models::EditOperation =
        serde_json::from_value(cmd.operation.clone())
            .map_err(|e| format!("Invalid edit operation: {e}"))?;

    // If this edit targets a variant, push it to the variant engine
    if let Some(ref variant_id) = cmd.variant_id {
        state
            .variant_engine
            .lock()
            .unwrap()
            .push_edit(variant_id, edit.clone())?;
    }

    // Apply the edit to the source file.
    // Extract data from source_map lock BEFORE any async operations.
    match &edit {
        crate::models::EditOperation::Style(op) => {
            let location = {
                let source_map = state.source_map.lock().unwrap();
                source_map
                    .get_by_canvas_id(&op.target_component_id)
                    .map(|r| (r.source_location.file_path.clone(), r.source_location.line))
            };

            if let Some((rel_path, line)) = location {
                let file_path = format!("{}/{}", project_root, rel_path);
                let source = tokio::fs::read_to_string(&file_path)
                    .await
                    .map_err(|e| format!("Failed to read file: {e}"))?;

                let modified = ast_service::apply_style_edit(
                    &source, line, &op.property, &op.old_value, &op.new_value,
                )?;

                tokio::fs::write(&file_path, &modified)
                    .await
                    .map_err(|e| format!("Failed to write file: {e}"))?;
            }
        }
        crate::models::EditOperation::Prop(op) => {
            let location = {
                let source_map = state.source_map.lock().unwrap();
                source_map
                    .get_by_canvas_id(&op.target_component_id)
                    .map(|r| (r.source_location.file_path.clone(), r.source_location.line))
            };

            if let Some((rel_path, line)) = location {
                let file_path = format!("{}/{}", project_root, rel_path);
                let source = tokio::fs::read_to_string(&file_path)
                    .await
                    .map_err(|e| format!("Failed to read file: {e}"))?;

                let new_val_str = match &op.new_value {
                    serde_json::Value::String(s) => s.clone(),
                    other => other.to_string(),
                };

                let modified = ast_service::apply_prop_edit(
                    &source, line, &op.prop_name, &new_val_str,
                )?;

                tokio::fs::write(&file_path, &modified)
                    .await
                    .map_err(|e| format!("Failed to write file: {e}"))?;
            }
        }
        _ => {
            tracing::warn!("Edit type not yet implemented for direct source modification");
        }
    }

    Ok(())
}

/// Write accepted changes back to source files with formatting.
#[command]
pub async fn write_back(
    cmd: WriteBackCmd,
    state: State<'_, AppState>,
) -> Result<(), String> {
    tracing::info!("Writing back {} file changes", cmd.changes.len());

    let project = state.project.lock().unwrap().clone();
    let project_root = project
        .as_ref()
        .map(|p| p.root_path.clone())
        .ok_or("No project loaded")?;

    for change_value in &cmd.changes {
        let change: crate::models::FileChange =
            serde_json::from_value(change_value.clone())
                .map_err(|e| format!("Invalid file change: {e}"))?;

        if !change.accepted {
            continue;
        }

        let file_path = format!("{}/{}", project_root, change.file_path);

        // Read current content and apply hunks
        let content = tokio::fs::read_to_string(&file_path)
            .await
            .unwrap_or_default();

        // For now, write back as-is (a real implementation would apply diff hunks)
        ast_service::write_back(&file_path, &content, &project_root).await?;
    }

    Ok(())
}
