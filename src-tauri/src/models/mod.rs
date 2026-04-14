//! Domain models for the Retune backend.
//!
//! These mirror the TypeScript types in src/types/ but are
//! the authoritative Rust representations used in the backend.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ─── Project ────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectConfig {
    pub root_path: String,
    pub name: String,
    pub router_type: RouterType,
    pub next_version: String,
    pub typescript: bool,
    pub package_manager: PackageManager,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RouterType {
    App,
    Pages,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PackageManager {
    Npm,
    Yarn,
    Pnpm,
    Bun,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PageRoute {
    pub path: String,
    pub file_path: String,
    pub is_dynamic: bool,
    pub is_layout: bool,
    pub children: Vec<PageRoute>,
}

// ─── Component / AST ────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComponentNode {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub component_type: ComponentType,
    pub file_path: String,
    pub line: usize,
    pub column: usize,
    pub props: Vec<PropDefinition>,
    pub styles: Vec<StyleDefinition>,
    pub children: Vec<ComponentNode>,
    pub parent_id: Option<String>,
    pub bounds: BoundingBox,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ComponentType {
    Client,
    Server,
    Shared,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PropDefinition {
    pub name: String,
    #[serde(rename = "type")]
    pub prop_type: PropType,
    pub value: serde_json::Value,
    pub default_value: Option<serde_json::Value>,
    pub required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PropType {
    String,
    Number,
    Boolean,
    Enum,
    Color,
    Node,
    Function,
    Object,
    Array,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StyleDefinition {
    pub property: String,
    pub value: String,
    pub source: StyleSource,
    pub class_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum StyleSource {
    Tailwind,
    CssModule,
    StyledComponent,
    Inline,
    Vanilla,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceLocation {
    pub file_path: String,
    pub line: usize,
    pub column: usize,
    pub end_line: Option<usize>,
    pub end_column: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ASTNodeRef {
    pub node_id: String,
    pub source_location: SourceLocation,
    pub canvas_element_id: String,
    pub component_node_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct BoundingBox {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

// ─── Variant ────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Variant {
    pub id: String,
    pub name: String,
    pub source_id: String,
    pub source_type: VariantSourceType,
    pub created_at: i64,
    pub forked_from: String,
    pub is_promoted: bool,
    pub edit_history: Vec<EditOperation>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VariantSourceType {
    Page,
    Component,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VariantDiff {
    pub variant_a: String,
    pub variant_b: String,
    pub changes: Vec<DiffChange>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiffChange {
    #[serde(rename = "type")]
    pub change_type: DiffChangeType,
    pub component_id: String,
    pub component_name: String,
    pub details: String,
    pub before: Option<serde_json::Value>,
    pub after: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffChangeType {
    Added,
    Removed,
    Modified,
    Moved,
}

// ─── Edit Operations ────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum EditOperation {
    Style(StyleEditOp),
    Prop(PropEditOp),
    Move(MoveEditOp),
    Insert(InsertEditOp),
    Delete(DeleteEditOp),
    Reorder(ReorderEditOp),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StyleEditOp {
    pub id: String,
    pub timestamp: i64,
    pub target_component_id: String,
    pub target_variant_id: Option<String>,
    pub property: String,
    pub old_value: String,
    pub new_value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PropEditOp {
    pub id: String,
    pub timestamp: i64,
    pub target_component_id: String,
    pub target_variant_id: Option<String>,
    pub prop_name: String,
    pub old_value: serde_json::Value,
    pub new_value: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MoveEditOp {
    pub id: String,
    pub timestamp: i64,
    pub target_component_id: String,
    pub target_variant_id: Option<String>,
    pub old_position: Position,
    pub new_position: Position,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InsertEditOp {
    pub id: String,
    pub timestamp: i64,
    pub target_component_id: String,
    pub target_variant_id: Option<String>,
    pub parent_id: String,
    pub index: usize,
    pub component_data: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeleteEditOp {
    pub id: String,
    pub timestamp: i64,
    pub target_component_id: String,
    pub target_variant_id: Option<String>,
    pub component_data: serde_json::Value,
    pub parent_id: String,
    pub index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReorderEditOp {
    pub id: String,
    pub timestamp: i64,
    pub target_component_id: String,
    pub target_variant_id: Option<String>,
    pub parent_id: String,
    pub old_index: usize,
    pub new_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Position {
    pub x: f64,
    pub y: f64,
}

// ─── AI Types ───────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AIAction {
    pub id: String,
    #[serde(rename = "type")]
    pub action_type: AIActionType,
    pub description: String,
    pub command: Option<String>,
    pub file_path: Option<String>,
    pub diff: Option<String>,
    pub status: AIActionStatus,
    pub timestamp: i64,
    pub triggered_by: String,
    pub result: Option<AIActionResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AIActionType {
    ShellCommand,
    FileEdit,
    ConfigPatch,
    PackageInstall,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AIActionStatus {
    Proposed,
    Approved,
    Executed,
    Reverted,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AIActionResult {
    pub success: bool,
    pub stdout: Option<String>,
    pub stderr: Option<String>,
    pub error: Option<String>,
}

// ─── File Change ────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileChange {
    pub file_path: String,
    #[serde(rename = "type")]
    pub change_type: FileChangeType,
    pub hunks: Vec<DiffHunk>,
    pub accepted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileChangeType {
    Modified,
    Created,
    Deleted,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiffHunk {
    pub old_start: usize,
    pub old_lines: usize,
    pub new_start: usize,
    pub new_lines: usize,
    pub content: String,
}

// ─── Plugin Types ───────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub author: String,
    pub entry_point: String,
    pub capabilities: Vec<PluginCapability>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PluginCapability {
    ComponentPalette,
    EditingTool,
    CanvasWidget,
    ThemeProvider,
    AiProvider,
}

// ─── Parsed File Representation ─────────────────────────────────

/// Represents the result of parsing a JSX/TSX source file.
/// Contains the extracted component tree and metadata.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedFile {
    pub file_path: String,
    pub root_node: Option<ComponentNode>,
    pub source_map: Vec<ASTNodeRef>,
    pub imports: Vec<ImportDeclaration>,
    pub is_client_component: bool,
    pub exports: Vec<ExportInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportDeclaration {
    pub source: String,
    pub specifiers: Vec<String>,
    pub is_default: bool,
    pub line: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportInfo {
    pub name: String,
    pub is_default: bool,
    pub line: usize,
}

// ─── Rendering Types ────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderResult {
    pub html: String,
    pub component_boundaries: Vec<ComponentBoundary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComponentBoundary {
    pub id: String,
    pub rect: BoundingBox,
    pub source_location: SourceLocation,
}

// ─── App State ──────────────────────────────────────────────────

/// Shared application state managed by the Tauri backend.
/// Wrapped in Arc<Mutex<>> and stored as Tauri managed state.
#[derive(Debug, Default)]
pub struct AppState {
    pub project: Option<ProjectConfig>,
    pub parsed_files: HashMap<String, ParsedFile>,
    pub variants: HashMap<String, Variant>,
    pub action_ledger: Vec<AIAction>,
    pub action_snapshots: HashMap<String, ActionSnapshot>,
    pub dev_server_port: Option<u16>,
    pub dev_server_pid: Option<u32>,
}

/// Snapshot of files before an AI action is executed, used for revert.
#[derive(Debug, Clone)]
pub struct ActionSnapshot {
    pub action_id: String,
    pub files: HashMap<String, String>, // file_path -> original content
    pub timestamp: i64,
}
