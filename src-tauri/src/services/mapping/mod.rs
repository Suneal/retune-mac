//! Source mapping service — bidirectional AST ↔ Canvas mapping.
//!
//! Maps canvas element IDs to AST node references and vice versa,
//! enabling click-to-select on the canvas to highlight source code
//! and source edits to update canvas elements.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use crate::models::{ASTNodeRef, SourceLocation};

/// Bidirectional mapping between canvas elements and source AST nodes.
#[derive(Debug, Default)]
pub struct SourceMap {
    /// Canvas element ID → AST node reference
    canvas_to_ast: HashMap<String, ASTNodeRef>,
    /// AST node ID → Canvas element ID
    ast_to_canvas: HashMap<String, String>,
    /// File path → list of node IDs in that file
    file_to_nodes: HashMap<String, Vec<String>>,
}

impl SourceMap {
    pub fn new() -> Self {
        Self::default()
    }

    /// Register a mapping between a canvas element and an AST node.
    pub fn register(&mut self, ref_entry: ASTNodeRef) {
        let canvas_id = ref_entry.canvas_element_id.clone();
        let node_id = ref_entry.node_id.clone();
        let file_path = ref_entry.source_location.file_path.clone();

        self.canvas_to_ast.insert(canvas_id.clone(), ref_entry);
        self.ast_to_canvas.insert(node_id.clone(), canvas_id);
        self.file_to_nodes
            .entry(file_path)
            .or_default()
            .push(node_id);
    }

    /// Register multiple mappings from a parsed file's source map.
    pub fn register_batch(&mut self, refs: &[ASTNodeRef]) {
        for entry in refs {
            self.register(entry.clone());
        }
    }

    /// Look up an AST node by its canvas element ID.
    pub fn get_by_canvas_id(&self, canvas_element_id: &str) -> Option<&ASTNodeRef> {
        self.canvas_to_ast.get(canvas_element_id)
    }

    /// Look up a canvas element ID by its AST node ID.
    pub fn get_canvas_id(&self, ast_node_id: &str) -> Option<&String> {
        self.ast_to_canvas.get(ast_node_id)
    }

    /// Get all AST node IDs for a given source file.
    pub fn get_nodes_for_file(&self, file_path: &str) -> &[String] {
        self.file_to_nodes
            .get(file_path)
            .map(|v| v.as_slice())
            .unwrap_or(&[])
    }

    /// Find the source location for a canvas element.
    pub fn get_source_location(&self, canvas_element_id: &str) -> Option<&SourceLocation> {
        self.canvas_to_ast
            .get(canvas_element_id)
            .map(|r| &r.source_location)
    }

    /// Remove all mappings for a given file (used when a file is re-parsed).
    pub fn remove_file(&mut self, file_path: &str) {
        if let Some(node_ids) = self.file_to_nodes.remove(file_path) {
            for node_id in &node_ids {
                if let Some(canvas_id) = self.ast_to_canvas.remove(node_id) {
                    self.canvas_to_ast.remove(&canvas_id);
                }
            }
        }
    }

    /// Clear all mappings.
    pub fn clear(&mut self) {
        self.canvas_to_ast.clear();
        self.ast_to_canvas.clear();
        self.file_to_nodes.clear();
    }

    /// Get the total number of mapped elements.
    pub fn len(&self) -> usize {
        self.canvas_to_ast.len()
    }

    pub fn is_empty(&self) -> bool {
        self.canvas_to_ast.is_empty()
    }
}

/// Thread-safe shared source map.
pub type SharedSourceMap = Arc<Mutex<SourceMap>>;

/// Create a new shared source map.
pub fn new_shared_source_map() -> SharedSourceMap {
    Arc::new(Mutex::new(SourceMap::new()))
}
