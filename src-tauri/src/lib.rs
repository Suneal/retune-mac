//! Retune — Tauri Backend
//!
//! This is the core Rust backend that handles:
//! - Project ingestion and AST parsing
//! - Bidirectional source ↔ canvas mapping
//! - Live rendering pipeline management
//! - Variant engine with structural sharing
//! - File system watching and state persistence
//! - Sandboxed AI shell integration
//! - Plugin loading and management

pub mod commands;
pub mod models;
pub mod services;
pub mod utils;

use commands::*;
use services::{
    ai_shell, filesystem, mapping, plugins, rendering, variants,
};
use std::sync::{Arc, Mutex};

/// Application-wide shared state, registered as Tauri managed state.
pub struct AppState {
    pub project: Arc<Mutex<Option<models::ProjectConfig>>>,
    pub parsed_files: Arc<Mutex<std::collections::HashMap<String, models::ParsedFile>>>,
    pub watcher: filesystem::SharedWatcher,
    pub dev_server: rendering::SharedDevServer,
    pub source_map: mapping::SharedSourceMap,
    pub variant_engine: variants::SharedVariantEngine,
    pub ai_shell: ai_shell::SharedAIShell,
    pub plugin_manager: plugins::SharedPluginManager,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            project: Arc::new(Mutex::new(None)),
            parsed_files: Arc::new(Mutex::new(std::collections::HashMap::new())),
            watcher: filesystem::new_shared_watcher(),
            dev_server: rendering::new_shared_dev_server(),
            source_map: mapping::new_shared_source_map(),
            variant_engine: variants::new_shared_variant_engine(),
            ai_shell: ai_shell::new_shared_ai_shell(),
            plugin_manager: plugins::new_shared_plugin_manager(),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .manage(AppState::new())
        .invoke_handler(tauri::generate_handler![
            // Project
            project::open_project,
            project::close_project,
            // AST
            ast::parse_file,
            ast::apply_edit,
            ast::write_back,
            // Rendering
            rendering_cmd::start_dev_server,
            rendering_cmd::stop_dev_server,
            rendering_cmd::get_dev_server_port,
            // Variants
            variants_cmd::fork_variant,
            variants_cmd::merge_variant,
            variants_cmd::promote_variant,
            variants_cmd::diff_variants,
            // AI Shell
            ai_shell_cmd::execute_ai_action,
            ai_shell_cmd::revert_ai_action,
            // File System
            filesystem_cmd::watch_project,
            filesystem_cmd::unwatch_project,
            filesystem_cmd::read_file,
            // Plugins
            plugins_cmd::load_plugin,
            plugins_cmd::unload_plugin,
        ])
        .run(tauri::generate_context!())
        .expect("error while running retune");
}
