/**
 * IPC Commands — Frontend → Tauri Backend
 *
 * Type-safe wrappers around Tauri's invoke() API.
 * Each function maps to a Rust command handler in src-tauri/src/commands/.
 */

import { invoke } from "@tauri-apps/api/core";
import type {
  OpenProjectCmd,
  OpenProjectResult,
  ParseFileCmd,
  ParseFileResult,
  ApplyEditCmd,
  WriteBackCmd,
  StartDevServerCmd,
  ForkVariantCmd,
  MergeVariantCmd,
  PromoteVariantCmd,
  ExecuteAIActionCmd,
  ExecuteAIActionResult,
  RevertAIActionCmd,
  WatchProjectCmd,
  ReadFileCmd,
  LoadPluginCmd,
} from "@/types/ipc";
import type { Variant, VariantDiff } from "@/types";

// ─── Project ────────────────────────────────────────────────────

export async function openProject(
  cmd: OpenProjectCmd
): Promise<OpenProjectResult> {
  return invoke("open_project", { cmd });
}

export async function closeProject(): Promise<void> {
  return invoke("close_project");
}

// ─── AST ────────────────────────────────────────────────────────

export async function parseFile(cmd: ParseFileCmd): Promise<ParseFileResult> {
  return invoke("parse_file", { cmd });
}

export async function applyEdit(cmd: ApplyEditCmd): Promise<void> {
  return invoke("apply_edit", { cmd });
}

export async function writeBack(cmd: WriteBackCmd): Promise<void> {
  return invoke("write_back", { cmd });
}

// ─── Rendering ──────────────────────────────────────────────────

export async function startDevServer(
  cmd: StartDevServerCmd
): Promise<{ port: number }> {
  return invoke("start_dev_server", { cmd });
}

export async function stopDevServer(): Promise<void> {
  return invoke("stop_dev_server");
}

export async function getDevServerPort(): Promise<{
  port: number;
  running: boolean;
}> {
  return invoke("get_dev_server_port");
}

// ─── Variants ───────────────────────────────────────────────────

export async function forkVariant(cmd: ForkVariantCmd): Promise<Variant> {
  return invoke("fork_variant", { cmd });
}

export async function mergeVariant(cmd: MergeVariantCmd): Promise<void> {
  return invoke("merge_variant", { cmd });
}

export async function promoteVariant(cmd: PromoteVariantCmd): Promise<void> {
  return invoke("promote_variant", { cmd });
}

export async function diffVariants(
  variantA: string,
  variantB: string
): Promise<VariantDiff> {
  return invoke("diff_variants", { variantA, variantB });
}

// ─── AI Shell ───────────────────────────────────────────────────

export async function executeAIAction(
  cmd: ExecuteAIActionCmd
): Promise<ExecuteAIActionResult> {
  return invoke("execute_ai_action", { cmd });
}

export async function revertAIAction(cmd: RevertAIActionCmd): Promise<void> {
  return invoke("revert_ai_action", { cmd });
}

// ─── File System ────────────────────────────────────────────────

export async function watchProject(cmd: WatchProjectCmd): Promise<void> {
  return invoke("watch_project", { cmd });
}

export async function unwatchProject(): Promise<void> {
  return invoke("unwatch_project");
}

export async function readFile(cmd: ReadFileCmd): Promise<string> {
  return invoke("read_file", { cmd });
}

// ─── Plugins ────────────────────────────────────────────────────

export async function loadPlugin(cmd: LoadPluginCmd): Promise<void> {
  return invoke("load_plugin", { cmd });
}

export async function unloadPlugin(pluginId: string): Promise<void> {
  return invoke("unload_plugin", { pluginId });
}
