/**
 * IPC Command & Event Types
 *
 * Defines the contract between the Tauri Rust backend
 * and the React frontend over the IPC bridge.
 */

import type {
  ProjectConfig,
  PageRoute,
  ComponentNode,
  ASTNodeRef,
  EditOperation,
  AIAction,
  AIActionResult,
  FileChange,
} from "./index";

// ─── Commands (Frontend → Backend) ──────────────────────────────

/** Project Ingestion */
export interface OpenProjectCmd {
  projectPath: string;
}

export interface OpenProjectResult {
  config: ProjectConfig;
  routes: PageRoute[];
  components: DiscoveredComponent[];
  componentCount: number;
}

export interface DiscoveredComponent {
  name: string;
  filePath: string;
  exportName: string;
  isDefault: boolean;
  isClientComponent: boolean;
  previewRoute: string;
  propCount: number;
}

/** AST Operations */
export interface ParseFileCmd {
  filePath: string;
}

export interface ParseFileResult {
  rootNode: ComponentNode;
  sourceMap: ASTNodeRef[];
}

export interface ApplyEditCmd {
  operation: EditOperation;
  variantId?: string;
}

export interface WriteBackCmd {
  changes: FileChange[];
}

/** Rendering */
export interface StartDevServerCmd {
  projectPath: string;
  port?: number;
}

export interface RenderPageCmd {
  routePath: string;
}

export interface RenderPageResult {
  html: string;
  componentBoundaries: Array<{
    id: string;
    rect: { x: number; y: number; width: number; height: number };
    sourceLocation: { filePath: string; line: number; column: number };
  }>;
}

/** Variants */
export interface ForkVariantCmd {
  sourceId: string;
  sourceType: "page" | "component";
  name: string;
}

export interface MergeVariantCmd {
  sourceVariantId: string;
  targetVariantId: string;
  changeIds: string[];
}

export interface PromoteVariantCmd {
  variantId: string;
}

/** AI Shell */
export interface ExecuteAIActionCmd {
  action: AIAction;
}

export interface ExecuteAIActionResult {
  actionId: string;
  result: AIActionResult;
}

export interface RevertAIActionCmd {
  actionId: string;
}

/** File System */
export interface WatchProjectCmd {
  projectPath: string;
}

export interface ReadFileCmd {
  filePath: string;
}

/** Plugins */
export interface LoadPluginCmd {
  manifestPath: string;
}

// ─── Events (Backend → Frontend) ────────────────────────────────

export interface FileChangedEvent {
  filePath: string;
  changeType: "created" | "modified" | "deleted";
}

export interface DevServerLogEvent {
  level: "info" | "warn" | "error";
  message: string;
  timestamp: number;
  parsedError?: {
    type: string;
    file?: string;
    line?: number;
    suggestion?: string;
  };
}

export interface HotReloadEvent {
  affectedRoutes: string[];
}

export interface AIActionLogEvent {
  action: AIAction;
}
