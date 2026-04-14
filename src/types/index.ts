/**
 * Retune Core Type Definitions
 *
 * Central type registry for the entire application. All modules
 * import types from here to ensure consistency.
 */

// ─── Canvas Types ───────────────────────────────────────────────

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
  minZoom: number;
  maxZoom: number;
}

export interface CanvasPage {
  id: string;
  routePath: string;
  sourceFile: string;
  position: { x: number; y: number };
  dimensions: { width: number; height: number };
  isLoaded: boolean;
  isThumbnail: boolean;
  renderedHtml?: string;
}

export interface SelectionState {
  selectedIds: string[];
  hoveredId: string | null;
  selectionBox: BoundingBox | null;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ─── Canvas Component (isolated component preview) ─────────────

export interface CanvasComponent {
  id: string;
  name: string;
  filePath: string;
  exportName: string;
  isClientComponent: boolean;
  previewRoute: string;
  propCount: number;
  position: { x: number; y: number };
  dimensions: { width: number; height: number };
  isLoaded: boolean;
}

// ─── Component / AST Types ──────────────────────────────────────

export interface ComponentNode {
  id: string;
  name: string;
  type: "client" | "server" | "shared";
  filePath: string;
  line: number;
  column: number;
  props: PropDefinition[];
  styles: StyleDefinition[];
  children: ComponentNode[];
  parentId: string | null;
  /** Bounding box on the canvas */
  bounds: BoundingBox;
}

export interface PropDefinition {
  name: string;
  type: PropType;
  value: unknown;
  defaultValue?: unknown;
  required: boolean;
}

export type PropType =
  | "string"
  | "number"
  | "boolean"
  | "enum"
  | "color"
  | "node"
  | "function"
  | "object"
  | "array";

export interface StyleDefinition {
  property: string;
  value: string;
  source: "tailwind" | "css-module" | "styled-component" | "inline" | "vanilla";
  className?: string;
}

export interface SourceLocation {
  filePath: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
}

export interface ASTNodeRef {
  nodeId: string;
  sourceLocation: SourceLocation;
  canvasElementId: string;
  componentNodeId: string;
}

// ─── Variant Types ──────────────────────────────────────────────

export interface Variant {
  id: string;
  name: string;
  sourceId: string; // ID of the original page/component
  sourceType: "page" | "component";
  createdAt: number;
  forkedFrom: string; // snapshot reference
  isPromoted: boolean;
  editHistory: EditOperation[];
}

export interface VariantDiff {
  variantA: string;
  variantB: string;
  changes: DiffChange[];
}

export interface DiffChange {
  type: "added" | "removed" | "modified" | "moved";
  componentId: string;
  componentName: string;
  details: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

// ─── Edit Operation Types ───────────────────────────────────────

export type EditOperation =
  | StyleEditOp
  | PropEditOp
  | MoveOp
  | InsertOp
  | DeleteOp
  | ReorderOp;

interface BaseEditOp {
  id: string;
  timestamp: number;
  targetComponentId: string;
  targetVariantId?: string;
}

export interface StyleEditOp extends BaseEditOp {
  type: "style";
  property: string;
  oldValue: string;
  newValue: string;
}

export interface PropEditOp extends BaseEditOp {
  type: "prop";
  propName: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface MoveOp extends BaseEditOp {
  type: "move";
  oldPosition: { x: number; y: number };
  newPosition: { x: number; y: number };
}

export interface InsertOp extends BaseEditOp {
  type: "insert";
  parentId: string;
  index: number;
  componentData: Partial<ComponentNode>;
}

export interface DeleteOp extends BaseEditOp {
  type: "delete";
  componentData: ComponentNode;
  parentId: string;
  index: number;
}

export interface ReorderOp extends BaseEditOp {
  type: "reorder";
  parentId: string;
  oldIndex: number;
  newIndex: number;
}

// ─── Project Types ──────────────────────────────────────────────

export interface ProjectConfig {
  rootPath: string;
  name: string;
  framework?: "nextjs";
  routerType: "app" | "pages";
  nextVersion: string;
  typescript: boolean;
  stylingStrategy?: StylingStrategy[];
  nodeVersion?: string;
  packageManager: "npm" | "yarn" | "pnpm" | "bun";
}

export type StylingStrategy =
  | "tailwind"
  | "css-modules"
  | "styled-components"
  | "vanilla-css"
  | "sass";

export interface PageRoute {
  path: string;
  filePath: string;
  isDynamic: boolean;
  isLayout: boolean;
  isLoading?: boolean;
  isError?: boolean;
  children: PageRoute[];
}

export interface ComponentEntry {
  name: string;
  filePath: string;
  exportType: "default" | "named";
  isClientComponent: boolean;
  dependencies: string[];
}

// ─── Commit / Diff Types ────────────────────────────────────────

export interface CommitPayload {
  changes: FileChange[];
  message?: string;
}

export interface FileChange {
  filePath: string;
  type: "modified" | "created" | "deleted";
  hunks: DiffHunk[];
  accepted: boolean;
}

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  content: string;
}

// ─── AI Types ───────────────────────────────────────────────────

export interface AIAction {
  id: string;
  type: "shell_command" | "file_edit" | "config_patch" | "package_install";
  description: string;
  command?: string;
  filePath?: string;
  diff?: string;
  status: "proposed" | "approved" | "executed" | "reverted" | "rejected";
  timestamp: number;
  triggeredBy: string;
  result?: AIActionResult;
}

export interface AIActionResult {
  success: boolean;
  stdout?: string;
  stderr?: string;
  error?: string;
}

export interface AISuggestion {
  id: string;
  type: "style" | "layout" | "accessibility" | "component";
  targetComponentId: string;
  description: string;
  preview: Partial<StyleDefinition>[] | string;
  confidence: number;
  rationale: string;
}

export interface AIVariantRequest {
  sourceComponentId: string;
  prompt: string;
  count: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
  actions?: AIAction[];
}

// ─── Plugin Types ───────────────────────────────────────────────

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  entryPoint: string;
  capabilities: PluginCapability[];
}

export type PluginCapability =
  | "component-palette"
  | "editing-tool"
  | "canvas-widget"
  | "theme-provider"
  | "ai-provider";

export interface PluginAPI {
  registerPalette(palette: ComponentPalette): void;
  registerTool(tool: EditingTool): void;
  registerWidget(widget: CanvasWidget): void;
  getDesignTokens(): DesignTokens;
  getProjectConfig(): ProjectConfig;
}

export interface ComponentPalette {
  id: string;
  name: string;
  components: ComponentEntry[];
}

export interface EditingTool {
  id: string;
  name: string;
  icon: string;
  handler: (target: ComponentNode) => void;
}

export interface CanvasWidget {
  id: string;
  name: string;
  render: () => HTMLElement;
}

export interface DesignTokens {
  colors: Record<string, string>;
  spacing: Record<string, string>;
  typography: Record<string, { fontFamily: string; fontSize: string; fontWeight: string }>;
  breakpoints: Record<string, string>;
}
