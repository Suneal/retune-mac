//! Plugin system service — plugin loading, validation, and management.
//!
//! Plugins extend Retune with custom component palettes, editing tools,
//! canvas widgets, theme providers, and AI providers.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};

use crate::models::{PluginCapability, PluginManifest};

/// Plugin registry — manages loaded plugins.
#[derive(Debug, Default)]
pub struct PluginManager {
    plugins: HashMap<String, LoadedPlugin>,
}

/// A loaded and validated plugin.
#[derive(Debug, Clone)]
pub struct LoadedPlugin {
    pub manifest: PluginManifest,
    pub manifest_path: String,
    pub is_active: bool,
}

impl PluginManager {
    pub fn new() -> Self {
        Self::default()
    }

    /// Load a plugin from its manifest file.
    ///
    /// Validates the manifest structure, checks capabilities,
    /// and registers the plugin with the system.
    pub fn load(&mut self, manifest_path: &str) -> Result<PluginManifest, String> {
        let path = Path::new(manifest_path);
        if !path.exists() {
            return Err(format!("Plugin manifest not found: {manifest_path}"));
        }

        let content = std::fs::read_to_string(path)
            .map_err(|e| format!("Failed to read manifest: {e}"))?;

        let manifest: PluginManifest = serde_json::from_str(&content)
            .map_err(|e| format!("Invalid plugin manifest: {e}"))?;

        // Validate required fields
        if manifest.id.is_empty() {
            return Err("Plugin manifest missing 'id'".to_string());
        }
        if manifest.name.is_empty() {
            return Err("Plugin manifest missing 'name'".to_string());
        }
        if manifest.entry_point.is_empty() {
            return Err("Plugin manifest missing 'entry_point'".to_string());
        }

        // Validate the entry point file exists relative to the manifest
        let manifest_dir = path.parent().unwrap_or(Path::new("."));
        let entry_path = manifest_dir.join(&manifest.entry_point);
        if !entry_path.exists() {
            return Err(format!(
                "Plugin entry point not found: {}",
                entry_path.display()
            ));
        }

        // Check for duplicate plugin
        if self.plugins.contains_key(&manifest.id) {
            return Err(format!("Plugin '{}' is already loaded", manifest.id));
        }

        tracing::info!(
            "Loading plugin '{}' v{} ({} capabilities)",
            manifest.name,
            manifest.version,
            manifest.capabilities.len()
        );

        let loaded = LoadedPlugin {
            manifest: manifest.clone(),
            manifest_path: manifest_path.to_string(),
            is_active: true,
        };

        self.plugins.insert(manifest.id.clone(), loaded);

        Ok(manifest)
    }

    /// Unload a plugin by ID.
    pub fn unload(&mut self, plugin_id: &str) -> Result<(), String> {
        if self.plugins.remove(plugin_id).is_none() {
            return Err(format!("Plugin not found: {plugin_id}"));
        }

        tracing::info!("Unloaded plugin: {plugin_id}");
        Ok(())
    }

    /// Get a loaded plugin by ID.
    pub fn get(&self, plugin_id: &str) -> Option<&LoadedPlugin> {
        self.plugins.get(plugin_id)
    }

    /// List all loaded plugins.
    pub fn list(&self) -> Vec<&LoadedPlugin> {
        self.plugins.values().collect()
    }

    /// Get all plugins with a specific capability.
    pub fn with_capability(&self, capability: &PluginCapability) -> Vec<&LoadedPlugin> {
        self.plugins
            .values()
            .filter(|p| p.manifest.capabilities.contains(capability))
            .collect()
    }

    /// Clear all loaded plugins (for project close).
    pub fn clear(&mut self) {
        self.plugins.clear();
    }
}

/// Thread-safe shared plugin manager.
pub type SharedPluginManager = Arc<Mutex<PluginManager>>;

pub fn new_shared_plugin_manager() -> SharedPluginManager {
    Arc::new(Mutex::new(PluginManager::new()))
}
