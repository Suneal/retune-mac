/**
 * IPC Events — Tauri Backend → Frontend
 *
 * Subscribes to backend-emitted events and routes them
 * to the appropriate stores.
 */

import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  FileChangedEvent,
  DevServerLogEvent,
  HotReloadEvent,
  AIActionLogEvent,
} from "@/types/ipc";

type EventHandler<T> = (payload: T) => void;

const listeners: UnlistenFn[] = [];

export async function subscribeToFileChanges(
  handler: EventHandler<FileChangedEvent>
): Promise<void> {
  const unlisten = await listen<FileChangedEvent>("file-changed", (event) => {
    handler(event.payload);
  });
  listeners.push(unlisten);
}

export async function subscribeToDevServerLogs(
  handler: EventHandler<DevServerLogEvent>
): Promise<void> {
  const unlisten = await listen<DevServerLogEvent>(
    "dev-server-log",
    (event) => {
      handler(event.payload);
    }
  );
  listeners.push(unlisten);
}

export async function subscribeToHotReload(
  handler: EventHandler<HotReloadEvent>
): Promise<void> {
  const unlisten = await listen<HotReloadEvent>("hot-reload", (event) => {
    handler(event.payload);
  });
  listeners.push(unlisten);
}

export async function subscribeToAIActions(
  handler: EventHandler<AIActionLogEvent>
): Promise<void> {
  const unlisten = await listen<AIActionLogEvent>("ai-action-log", (event) => {
    handler(event.payload);
  });
  listeners.push(unlisten);
}

/**
 * Cleanup all event listeners. Call on app unmount.
 */
export function unsubscribeAll(): void {
  listeners.forEach((unlisten) => unlisten());
  listeners.length = 0;
}
