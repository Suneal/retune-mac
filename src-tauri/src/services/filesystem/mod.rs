//! Filesystem service — file watching via the `notify` crate.
//!
//! Watches the project directory for external file changes and emits
//! `file-changed` events to the frontend via the Tauri event system.

use notify::{
    Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher,
};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

use crate::utils;

/// Serializable event sent to the frontend.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileChangedEvent {
    pub file_path: String,
    pub change_type: &'static str,
}

/// Manages an OS-native file watcher for the project directory.
pub struct FileWatcher {
    _watcher: RecommendedWatcher,
    project_root: PathBuf,
}

impl FileWatcher {
    /// Start watching a project directory.
    ///
    /// File change events are emitted to the Tauri event system
    /// as `file-changed` events on the main window.
    pub fn start(
        project_path: &str,
        app_handle: AppHandle,
    ) -> Result<Self, String> {
        let project_root = PathBuf::from(project_path);
        let root_for_closure = project_root.clone();

        let mut watcher = RecommendedWatcher::new(
            move |result: Result<Event, notify::Error>| {
                let Ok(event) = result else { return };

                for path in &event.paths {
                    // Skip ignored paths
                    if utils::should_ignore(path) {
                        continue;
                    }

                    // Only watch source and style files
                    if !utils::is_source_file(path) && !utils::is_style_file(path) {
                        continue;
                    }

                    let relative = utils::make_relative(&root_for_closure, path);

                    let change_type = match event.kind {
                        EventKind::Create(_) => "created",
                        EventKind::Modify(_) => "modified",
                        EventKind::Remove(_) => "deleted",
                        _ => continue,
                    };

                    let payload = FileChangedEvent {
                        file_path: relative,
                        change_type,
                    };

                    if let Err(e) = app_handle.emit("file-changed", &payload) {
                        tracing::warn!("Failed to emit file-changed event: {e}");
                    }
                }
            },
            Config::default(),
        )
        .map_err(|e| format!("Failed to create file watcher: {e}"))?;

        watcher
            .watch(&project_root, RecursiveMode::Recursive)
            .map_err(|e| format!("Failed to start watching: {e}"))?;

        tracing::info!("File watcher started for: {}", project_path);

        Ok(Self {
            _watcher: watcher,
            project_root,
        })
    }

    /// Get the path being watched.
    pub fn project_root(&self) -> &Path {
        &self.project_root
    }
}

/// Thread-safe, globally shared file watcher instance.
/// Only one watcher is active at a time (one project open at a time).
pub type SharedWatcher = Arc<Mutex<Option<FileWatcher>>>;

/// Create a new shared watcher holder.
pub fn new_shared_watcher() -> SharedWatcher {
    Arc::new(Mutex::new(None))
}
