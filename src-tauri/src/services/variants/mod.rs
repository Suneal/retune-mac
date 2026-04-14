//! Variant engine — design exploration with structural sharing.
//!
//! Variants allow designers to fork a component or page, explore
//! changes in isolation, and optionally promote those changes back
//! to the source. The engine uses structural sharing so unchanged
//! nodes are shared references rather than deep copies.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use crate::models::{
    DiffChange, DiffChangeType, EditOperation, Variant, VariantDiff, VariantSourceType,
};

/// The variant engine manages all active variants and their edit histories.
#[derive(Debug, Default)]
pub struct VariantEngine {
    variants: HashMap<String, Variant>,
}

impl VariantEngine {
    pub fn new() -> Self {
        Self::default()
    }

    /// Fork a new variant from a source page or component.
    ///
    /// Creates a lightweight variant with an empty edit history.
    /// The forked_from field stores a snapshot reference for later diffing.
    pub fn fork(
        &mut self,
        source_id: &str,
        source_type: &str,
        name: &str,
    ) -> Result<Variant, String> {
        let variant_id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp_millis();

        let source_type = match source_type {
            "page" => VariantSourceType::Page,
            "component" => VariantSourceType::Component,
            other => return Err(format!("Invalid source type: {other}")),
        };

        let variant = Variant {
            id: variant_id.clone(),
            name: name.to_string(),
            source_id: source_id.to_string(),
            source_type,
            created_at: now,
            forked_from: format!("snapshot-{source_id}-{now}"),
            is_promoted: false,
            edit_history: vec![],
        };

        self.variants.insert(variant_id, variant.clone());

        tracing::info!("Forked variant '{}' from {}", name, source_id);
        Ok(variant)
    }

    /// Cherry-pick merge selected edits from one variant into another.
    pub fn merge(
        &mut self,
        source_variant_id: &str,
        target_variant_id: &str,
        change_ids: &[String],
    ) -> Result<(), String> {
        let source = self
            .variants
            .get(source_variant_id)
            .ok_or_else(|| format!("Source variant not found: {source_variant_id}"))?
            .clone();

        let target = self
            .variants
            .get_mut(target_variant_id)
            .ok_or_else(|| format!("Target variant not found: {target_variant_id}"))?;

        // Copy selected edits from source to target
        for edit in &source.edit_history {
            let edit_id = match edit {
                EditOperation::Style(op) => &op.id,
                EditOperation::Prop(op) => &op.id,
                EditOperation::Move(op) => &op.id,
                EditOperation::Insert(op) => &op.id,
                EditOperation::Delete(op) => &op.id,
                EditOperation::Reorder(op) => &op.id,
            };

            if change_ids.contains(edit_id) {
                target.edit_history.push(edit.clone());
            }
        }

        tracing::info!(
            "Merged {} changes from {} into {}",
            change_ids.len(),
            source_variant_id,
            target_variant_id
        );
        Ok(())
    }

    /// Promote a variant — mark it as the one to write back to source.
    ///
    /// Only one variant per source can be promoted at a time.
    pub fn promote(&mut self, variant_id: &str) -> Result<(), String> {
        let variant = self
            .variants
            .get(variant_id)
            .ok_or_else(|| format!("Variant not found: {variant_id}"))?;

        let source_id = variant.source_id.clone();

        // Un-promote any existing promoted variant for the same source
        for v in self.variants.values_mut() {
            if v.source_id == source_id {
                v.is_promoted = false;
            }
        }

        let variant = self
            .variants
            .get_mut(variant_id)
            .ok_or_else(|| format!("Variant not found: {variant_id}"))?;
        variant.is_promoted = true;

        tracing::info!("Promoted variant {}", variant_id);
        Ok(())
    }

    /// Compute a diff between two variants.
    ///
    /// Compares their edit histories to produce a list of changes.
    pub fn diff(
        &self,
        variant_a_id: &str,
        variant_b_id: &str,
    ) -> Result<VariantDiff, String> {
        let a = self
            .variants
            .get(variant_a_id)
            .ok_or_else(|| format!("Variant A not found: {variant_a_id}"))?;

        let b = self
            .variants
            .get(variant_b_id)
            .ok_or_else(|| format!("Variant B not found: {variant_b_id}"))?;

        let mut changes = Vec::new();

        // Edits in B but not in A
        for edit in &b.edit_history {
            let (edit_id, target_id, detail) = describe_edit(edit);
            let exists_in_a = a.edit_history.iter().any(|e| {
                let (eid, _, _) = describe_edit(e);
                eid == edit_id
            });

            if !exists_in_a {
                changes.push(DiffChange {
                    change_type: DiffChangeType::Modified,
                    component_id: target_id.clone(),
                    component_name: target_id,
                    details: detail,
                    before: None,
                    after: Some(serde_json::to_value(edit).unwrap_or_default()),
                });
            }
        }

        // Edits in A but not in B (removed)
        for edit in &a.edit_history {
            let (edit_id, target_id, detail) = describe_edit(edit);
            let exists_in_b = b.edit_history.iter().any(|e| {
                let (eid, _, _) = describe_edit(e);
                eid == edit_id
            });

            if !exists_in_b {
                changes.push(DiffChange {
                    change_type: DiffChangeType::Removed,
                    component_id: target_id.clone(),
                    component_name: target_id,
                    details: detail,
                    before: Some(serde_json::to_value(edit).unwrap_or_default()),
                    after: None,
                });
            }
        }

        Ok(VariantDiff {
            variant_a: variant_a_id.to_string(),
            variant_b: variant_b_id.to_string(),
            changes,
        })
    }

    /// Get a variant by ID.
    pub fn get(&self, variant_id: &str) -> Option<&Variant> {
        self.variants.get(variant_id)
    }

    /// Get all variants for a source.
    pub fn get_for_source(&self, source_id: &str) -> Vec<&Variant> {
        self.variants
            .values()
            .filter(|v| v.source_id == source_id)
            .collect()
    }

    /// Push an edit operation to a variant's history.
    pub fn push_edit(&mut self, variant_id: &str, op: EditOperation) -> Result<(), String> {
        let variant = self
            .variants
            .get_mut(variant_id)
            .ok_or_else(|| format!("Variant not found: {variant_id}"))?;

        variant.edit_history.push(op);
        Ok(())
    }

    /// Remove a variant.
    pub fn remove(&mut self, variant_id: &str) -> Option<Variant> {
        self.variants.remove(variant_id)
    }

    /// Clear all variants.
    pub fn clear(&mut self) {
        self.variants.clear();
    }
}

/// Describe an edit operation for diffing purposes.
fn describe_edit(op: &EditOperation) -> (String, String, String) {
    match op {
        EditOperation::Style(o) => (
            o.id.clone(),
            o.target_component_id.clone(),
            format!("Style: {} changed from '{}' to '{}'", o.property, o.old_value, o.new_value),
        ),
        EditOperation::Prop(o) => (
            o.id.clone(),
            o.target_component_id.clone(),
            format!("Prop: {} changed", o.prop_name),
        ),
        EditOperation::Move(o) => (
            o.id.clone(),
            o.target_component_id.clone(),
            format!(
                "Moved from ({},{}) to ({},{})",
                o.old_position.x, o.old_position.y, o.new_position.x, o.new_position.y
            ),
        ),
        EditOperation::Insert(o) => (
            o.id.clone(),
            o.target_component_id.clone(),
            format!("Inserted at index {}", o.index),
        ),
        EditOperation::Delete(o) => (
            o.id.clone(),
            o.target_component_id.clone(),
            format!("Deleted from index {}", o.index),
        ),
        EditOperation::Reorder(o) => (
            o.id.clone(),
            o.target_component_id.clone(),
            format!("Reordered from {} to {}", o.old_index, o.new_index),
        ),
    }
}

/// Thread-safe shared variant engine.
pub type SharedVariantEngine = Arc<Mutex<VariantEngine>>;

pub fn new_shared_variant_engine() -> SharedVariantEngine {
    Arc::new(Mutex::new(VariantEngine::new()))
}
