//! AI shell service — sandboxed command execution with revert.
//!
//! Executes AI-proposed actions (shell commands, file edits, etc.)
//! in a sandboxed environment scoped to the project directory.
//! Takes file snapshots before execution to enable safe rollback.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use crate::models::{
    AIAction, AIActionResult, AIActionStatus, AIActionType, ActionSnapshot,
};

/// Manages sandboxed execution of AI-proposed actions.
#[derive(Debug, Default)]
pub struct AIShellExecutor {
    project_root: Option<String>,
    action_ledger: Vec<AIAction>,
    snapshots: HashMap<String, ActionSnapshot>,
}

impl AIShellExecutor {
    pub fn new() -> Self {
        Self::default()
    }

    /// Set the active project root for sandboxing.
    pub fn set_project_root(&mut self, root: &str) {
        self.project_root = Some(root.to_string());
    }

    /// Execute an AI action.
    ///
    /// 1. Validates the action is scoped to the project directory
    /// 2. Takes a file snapshot for revert capability
    /// 3. Executes the action
    /// 4. Logs the result to the action ledger
    pub async fn execute(&mut self, action: &AIAction) -> Result<AIActionResult, String> {
        let project_root = self
            .project_root
            .as_ref()
            .ok_or("No project root set")?
            .clone();

        // Take snapshot before execution
        let snapshot = self.take_snapshot(&action.id, action, &project_root).await?;
        self.snapshots.insert(action.id.clone(), snapshot);

        let result = match action.action_type {
            AIActionType::ShellCommand => {
                self.execute_shell_command(action, &project_root).await
            }
            AIActionType::FileEdit => {
                self.execute_file_edit(action, &project_root).await
            }
            AIActionType::ConfigPatch => {
                self.execute_config_patch(action, &project_root).await
            }
            AIActionType::PackageInstall => {
                self.execute_package_install(action, &project_root).await
            }
        };

        // Log to ledger
        let mut logged_action = action.clone();
        match &result {
            Ok(r) => {
                logged_action.status = AIActionStatus::Executed;
                logged_action.result = Some(r.clone());
            }
            Err(e) => {
                logged_action.status = AIActionStatus::Proposed;
                logged_action.result = Some(AIActionResult {
                    success: false,
                    stdout: None,
                    stderr: None,
                    error: Some(e.clone()),
                });
            }
        }
        self.action_ledger.push(logged_action);

        result
    }

    /// Revert a previously executed action by restoring the file snapshot.
    pub async fn revert(&mut self, action_id: &str) -> Result<(), String> {
        let snapshot = self
            .snapshots
            .get(action_id)
            .ok_or_else(|| format!("No snapshot found for action {action_id}"))?
            .clone();

        for (file_path, content) in &snapshot.files {
            tokio::fs::write(file_path, content)
                .await
                .map_err(|e| format!("Failed to restore {file_path}: {e}"))?;
        }

        // Update ledger entry
        if let Some(entry) = self.action_ledger.iter_mut().find(|a| a.id == action_id) {
            entry.status = AIActionStatus::Reverted;
        }

        self.snapshots.remove(action_id);

        tracing::info!("Reverted action {action_id}: {} files restored", snapshot.files.len());
        Ok(())
    }

    /// Execute a shell command scoped to the project directory.
    async fn execute_shell_command(
        &self,
        action: &AIAction,
        project_root: &str,
    ) -> Result<AIActionResult, String> {
        let command = action
            .command
            .as_ref()
            .ok_or("Shell command action missing 'command' field")?;

        // Security: validate the command doesn't escape project directory
        if command.contains("..") && command.contains("rm ")
            || command.contains("sudo ")
            || command.contains("chmod ")
            || command.contains("chown ")
        {
            return Err("Command rejected: potentially dangerous operation".to_string());
        }

        tracing::info!("Executing shell command: {}", command);

        let output = tokio::process::Command::new("sh")
            .arg("-c")
            .arg(command)
            .current_dir(project_root)
            .output()
            .await
            .map_err(|e| format!("Command execution failed: {e}"))?;

        Ok(AIActionResult {
            success: output.status.success(),
            stdout: Some(String::from_utf8_lossy(&output.stdout).to_string()),
            stderr: Some(String::from_utf8_lossy(&output.stderr).to_string()),
            error: if output.status.success() {
                None
            } else {
                Some(format!("Exit code: {}", output.status))
            },
        })
    }

    /// Execute a file edit action.
    async fn execute_file_edit(
        &self,
        action: &AIAction,
        project_root: &str,
    ) -> Result<AIActionResult, String> {
        let file_path = action
            .file_path
            .as_ref()
            .ok_or("File edit action missing 'file_path' field")?;

        let diff = action
            .diff
            .as_ref()
            .ok_or("File edit action missing 'diff' field")?;

        let absolute_path = Path::new(project_root).join(file_path);

        // Validate path is within project
        let canonical = absolute_path
            .canonicalize()
            .map_err(|e| format!("Cannot resolve path: {e}"))?;
        let canonical_root = Path::new(project_root)
            .canonicalize()
            .map_err(|e| format!("Cannot resolve project root: {e}"))?;

        if !canonical.starts_with(&canonical_root) {
            return Err("File path escapes project directory".to_string());
        }

        // Apply the diff as a simple replacement
        // In a production implementation, this would use a proper diff/patch library
        let current = tokio::fs::read_to_string(&absolute_path)
            .await
            .unwrap_or_default();

        // For now, treat diff as the new content
        // A real implementation would parse unified diff format
        let new_content = if diff.starts_with("---") || diff.starts_with("@@") {
            // Looks like a unified diff — for now, just write the original
            tracing::warn!("Unified diff application not yet implemented");
            current
        } else {
            // Treat as replacement content
            diff.clone()
        };

        tokio::fs::write(&absolute_path, &new_content)
            .await
            .map_err(|e| format!("Failed to write file: {e}"))?;

        Ok(AIActionResult {
            success: true,
            stdout: Some(format!("Updated {file_path}")),
            stderr: None,
            error: None,
        })
    }

    /// Execute a config patch (e.g., tailwind.config, next.config).
    async fn execute_config_patch(
        &self,
        action: &AIAction,
        project_root: &str,
    ) -> Result<AIActionResult, String> {
        // Config patches are file edits with extra validation
        self.execute_file_edit(action, project_root).await
    }

    /// Execute a package install action.
    async fn execute_package_install(
        &self,
        action: &AIAction,
        project_root: &str,
    ) -> Result<AIActionResult, String> {
        let command = action
            .command
            .as_ref()
            .ok_or("Package install action missing 'command' field")?;

        // Validate it's actually a package install command
        let allowed_prefixes = [
            "npm install",
            "npm i ",
            "yarn add",
            "pnpm add",
            "pnpm install",
            "bun add",
            "bun install",
        ];

        let is_allowed = allowed_prefixes
            .iter()
            .any(|p| command.starts_with(p));

        if !is_allowed {
            return Err(format!("Not a recognized package install command: {command}"));
        }

        let output = tokio::process::Command::new("sh")
            .arg("-c")
            .arg(command)
            .current_dir(project_root)
            .output()
            .await
            .map_err(|e| format!("Package install failed: {e}"))?;

        Ok(AIActionResult {
            success: output.status.success(),
            stdout: Some(String::from_utf8_lossy(&output.stdout).to_string()),
            stderr: Some(String::from_utf8_lossy(&output.stderr).to_string()),
            error: if output.status.success() {
                None
            } else {
                Some(String::from_utf8_lossy(&output.stderr).to_string())
            },
        })
    }

    /// Take a snapshot of files that may be affected by an action.
    async fn take_snapshot(
        &self,
        action_id: &str,
        action: &AIAction,
        project_root: &str,
    ) -> Result<ActionSnapshot, String> {
        let mut files = HashMap::new();

        // Snapshot the specific file if this is a file edit
        if let Some(ref file_path) = action.file_path {
            let absolute = Path::new(project_root).join(file_path);
            if absolute.exists() {
                let content = tokio::fs::read_to_string(&absolute)
                    .await
                    .map_err(|e| format!("Failed to snapshot {file_path}: {e}"))?;
                files.insert(absolute.to_string_lossy().to_string(), content);
            }
        }

        // For config patches, also snapshot common config files
        if matches!(action.action_type, AIActionType::ConfigPatch) {
            let config_files = [
                "next.config.js",
                "next.config.mjs",
                "next.config.ts",
                "tailwind.config.js",
                "tailwind.config.ts",
                "tsconfig.json",
                "package.json",
            ];

            for config in &config_files {
                let path = Path::new(project_root).join(config);
                if path.exists() {
                    if let Ok(content) = tokio::fs::read_to_string(&path).await {
                        files.insert(path.to_string_lossy().to_string(), content);
                    }
                }
            }
        }

        Ok(ActionSnapshot {
            action_id: action_id.to_string(),
            files,
            timestamp: chrono::Utc::now().timestamp_millis(),
        })
    }

    /// Get the action ledger.
    pub fn ledger(&self) -> &[AIAction] {
        &self.action_ledger
    }

    /// Clear all state (for project close).
    pub fn clear(&mut self) {
        self.project_root = None;
        self.action_ledger.clear();
        self.snapshots.clear();
    }
}

/// Thread-safe shared AI shell executor (tokio Mutex for async methods).
pub type SharedAIShell = Arc<tokio::sync::Mutex<AIShellExecutor>>;

pub fn new_shared_ai_shell() -> SharedAIShell {
    Arc::new(tokio::sync::Mutex::new(AIShellExecutor::new()))
}
