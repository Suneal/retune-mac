/**
 * Editor Store — element selection, variants, undo/redo, staging.
 */

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { nanoid } from "nanoid";
import type { EditOperation, FileChange } from "@/types";

/** Derive a short, human-readable name from an element. */
function deriveElementName(el: { tag: string; className: string | null; id: string | null; textContent: string }): string {
  // Use ID if available: "hero-btn" → "hero-btn"
  if (el.id) return el.id;
  // Use first meaningful class: "btn-primary text-lg" → "btn-primary"
  if (el.className) {
    const first = String(el.className).split(/\s+/).find((c) =>
      c && !c.startsWith("__") && c.length > 1 && c.length < 30
    );
    if (first) return first;
  }
  // Use short text content: "Click me" → "Click me"
  const text = el.textContent.trim();
  if (text && text.length <= 20 && !text.includes("\n")) return text;
  // Fallback to tag
  return el.tag;
}

/** Get the canvas viewport center in canvas coordinates (sync). */
function getViewportCenterSync(): { x: number; y: number } {
  try {
    // Access the store directly from the window — Zustand stores are singletons
    const container = document.querySelector("[data-testid='retune-canvas']") as HTMLElement | null;
    const w = container?.clientWidth ?? 1200;
    const h = container?.clientHeight ?? 800;
    // We'll read viewport from canvas store via a module-level import workaround
    // For now, scan the transform layer to approximate
    const transformLayer = container?.firstElementChild as HTMLElement | null;
    if (transformLayer?.style.transform) {
      const match = transformLayer.style.transform.match(/translate\((.+?)px,\s*(.+?)px\)\s*scale\((.+?)\)/);
      if (match) {
        const vx = parseFloat(match[1]!);
        const vy = parseFloat(match[2]!);
        const zoom = parseFloat(match[3]!);
        return {
          x: (-vx + w / 2) / zoom,
          y: (-vy + h / 2) / zoom,
        };
      }
    }
    return { x: 400, y: 300 };
  } catch {
    return { x: 400, y: 300 };
  }
}

/** Element info received from the bridge script inside an iframe. */
export interface SelectedElementInfo {
  tag: string;
  id: string | null;
  className: string | null;
  textContent: string;
  attributes: Record<string, string>;
  rect: { x: number; y: number; width: number; height: number };
  styles: Record<string, string>;
  path: string;
  childCount: number;
  innerHTML: string | null;
  outerHtml: string | null;
  pageId: string;
}

/** A variant of a component — stores the original HTML and style/attribute overrides. */
export interface ComponentVariant {
  id: string;
  name: string;
  elementPath: string;
  originalHtml: string;
  originalStyles: Record<string, string>;
  styleOverrides: Record<string, string>;
  attributeOverrides: Record<string, string>;
  textOverride: string | null;
  sourcePageId: string;
  /** CSS stylesheet links from the source page (for Tailwind etc.) */
  stylesheetLinks: string[];
  position: { x: number; y: number };
  dimensions: { width: number; height: number };
  createdAt: number;
}

interface EditorStore {
  // ── Selected Element ──
  selectedElement: SelectedElementInfo | null;
  hoveredElement: SelectedElementInfo | null;
  setSelectedElement: (el: SelectedElementInfo | null) => void;
  setHoveredElement: (el: SelectedElementInfo | null) => void;

  // ── Clipboard ──
  clipboard: { element: SelectedElementInfo; outerHtml: string; stylesheetLinks: string[] } | null;
  copySelected: () => void;
  pasteClipboard: () => string | null;

  // ── Component Variants ──
  variants: Record<string, ComponentVariant>;
  activeVariantId: string | null;
  createVariant: (name: string, element: SelectedElementInfo, outerHtml: string) => string;
  updateVariantStyle: (variantId: string, property: string, value: string) => void;
  updateVariantAttribute: (variantId: string, name: string, value: string) => void;
  removeVariantAttribute: (variantId: string, name: string) => void;
  updateVariantText: (variantId: string, text: string) => void;
  removeVariant: (variantId: string) => void;
  duplicateVariant: (variantId: string) => string | null;
  setActiveVariant: (id: string | null) => void;
  moveVariant: (id: string, pos: { x: number; y: number }) => void;

  // ── Undo/Redo ──
  undoStack: EditOperation[];
  redoStack: EditOperation[];
  pushEdit: (op: EditOperation) => void;
  undo: () => EditOperation | undefined;
  redo: () => EditOperation | undefined;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // ── Active Editing ──
  activeToolId: string | null;
  setActiveTool: (toolId: string | null) => void;

  // ── Responsive Preview ──
  breakpoint: "mobile" | "tablet" | "desktop";
  setBreakpoint: (bp: "mobile" | "tablet" | "desktop") => void;

  // ── Commit Staging ──
  stagedChanges: FileChange[];
  stageChange: (change: FileChange) => void;
  unstageChange: (filePath: string) => void;
  clearStaged: () => void;
  isDirty: boolean;
}

export const useEditorStore = create<EditorStore>()(
  immer((set, get) => ({
    selectedElement: null,
    hoveredElement: null,

    setSelectedElement: (el) =>
      set((state) => { state.selectedElement = el; }),

    setHoveredElement: (el) =>
      set((state) => { state.hoveredElement = el; }),

    // ── Clipboard ──
    clipboard: null,

    copySelected: () => {
      const el = get().selectedElement;
      if (!el) return;
      const html = el.outerHtml ?? `<${el.tag}>${el.textContent}</${el.tag}>`;

      // Grab stylesheet links from the source iframe
      const links: string[] = [];
      try {
        const iframes = document.querySelectorAll("iframe");
        for (const iframe of iframes) {
          if (iframe.title === el.pageId) {
            const doc = iframe.contentDocument;
            if (doc) {
              doc.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
                const href = l.getAttribute("href");
                if (href) links.push(href);
              });
              doc.querySelectorAll("style").forEach((s) => {
                if (!s.hasAttribute("data-retune")) {
                  links.push("__inline__:" + s.textContent);
                }
              });
            }
            break;
          }
        }
      } catch { /* cross-origin fallback */ }

      set((state) => {
        state.clipboard = { element: el, outerHtml: html, stylesheetLinks: links };
      });
    },

    pasteClipboard: () => {
      const clip = get().clipboard;
      if (!clip) return null;
      const id = nanoid();

      // Place near the center of the viewport with a small random offset
      // so multiple pastes don't stack exactly on top of each other
      const center = getViewportCenterSync();
      const pasteCount = Object.values(get().variants).length;
      const offset = pasteCount * 30; // cascade offset like Figma

      const w = Math.max(200, Math.min(800, clip.element.rect.width + 32));
      const h = Math.max(120, Math.min(600, clip.element.rect.height + 32));

      set((state) => {
        state.variants[id] = {
          id,
          name: deriveElementName(clip.element),
          elementPath: clip.element.path,
          originalHtml: clip.outerHtml,
          originalStyles: { ...clip.element.styles },
          styleOverrides: {},
          textOverride: null,
          attributeOverrides: {},
          sourcePageId: clip.element.pageId,
          stylesheetLinks: clip.stylesheetLinks ?? [],
          position: {
            x: center.x - w / 2 + offset,
            y: center.y - h / 2 + offset,
          },
          dimensions: { width: w, height: h },
          createdAt: Date.now(),
        };
        state.activeVariantId = id;
      });
      return id;
    },

    // ── Component Variants ──
    variants: {},
    activeVariantId: null,

    createVariant: (name, element, outerHtml) => {
      const id = nanoid();

      // Try to grab stylesheets from clipboard or source iframe
      const clip = get().clipboard;
      const links = clip?.stylesheetLinks ?? [];

      // Place near viewport center with cascade offset
      const center = getViewportCenterSync();
      const siblingCount = Object.values(get().variants)
        .filter((v) => v.elementPath === element.path).length;

      const w = Math.max(200, Math.min(800, element.rect.width + 32));
      const h = Math.max(120, Math.min(600, element.rect.height + 32));

      set((state) => {
        state.variants[id] = {
          id,
          name: `${name} — ${deriveElementName(element)}`,
          elementPath: element.path,
          originalHtml: outerHtml,
          originalStyles: { ...element.styles },
          styleOverrides: {},
          attributeOverrides: {},
          textOverride: null,
          sourcePageId: element.pageId,
          stylesheetLinks: links,
          position: {
            x: center.x - w / 2 + siblingCount * 30,
            y: center.y - h / 2 + siblingCount * 30,
          },
          dimensions: { width: w, height: h },
          createdAt: Date.now(),
        };
        state.activeVariantId = id;
      });
      return id;
    },

    updateVariantStyle: (variantId, property, value) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) v.styleOverrides[property] = value;
      }),

    updateVariantAttribute: (variantId, name, value) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) v.attributeOverrides[name] = value;
      }),

    removeVariantAttribute: (variantId, name) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) delete v.attributeOverrides[name];
      }),

    updateVariantText: (variantId, text) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) v.textOverride = text;
      }),

    removeVariant: (variantId) =>
      set((state) => {
        delete state.variants[variantId];
        if (state.activeVariantId === variantId) state.activeVariantId = null;
      }),

    duplicateVariant: (variantId) => {
      const source = get().variants[variantId];
      if (!source) return null;
      const id = nanoid();
      const OFFSET = 30;
      set((state) => {
        state.variants[id] = {
          ...source,
          id,
          name: `${source.name} copy`,
          position: { x: source.position.x + OFFSET, y: source.position.y + OFFSET },
          styleOverrides: { ...source.styleOverrides },
          createdAt: Date.now(),
        };
        state.activeVariantId = id;
      });
      return id;
    },

    setActiveVariant: (id) =>
      set((state) => { state.activeVariantId = id; }),

    moveVariant: (id, pos) =>
      set((state) => {
        const v = state.variants[id];
        if (v) v.position = pos;
      }),

    // ── Undo/Redo ──
    undoStack: [],
    redoStack: [],

    pushEdit: (op) =>
      set((state) => {
        state.undoStack.push(op);
        state.redoStack = [];
        state.isDirty = true;
      }),

    undo: () => {
      const op = get().undoStack[get().undoStack.length - 1];
      if (!op) return undefined;
      set((state) => {
        const popped = state.undoStack.pop();
        if (popped) state.redoStack.push(popped);
        state.isDirty = state.undoStack.length > 0;
      });
      return op;
    },

    redo: () => {
      const op = get().redoStack[get().redoStack.length - 1];
      if (!op) return undefined;
      set((state) => {
        const popped = state.redoStack.pop();
        if (popped) state.undoStack.push(popped);
        state.isDirty = true;
      });
      return op;
    },

    canUndo: () => get().undoStack.length > 0,
    canRedo: () => get().redoStack.length > 0,

    activeToolId: null,
    setActiveTool: (toolId) =>
      set((state) => { state.activeToolId = toolId; }),

    breakpoint: "desktop",
    setBreakpoint: (bp) =>
      set((state) => { state.breakpoint = bp; }),

    stagedChanges: [],
    stageChange: (change) =>
      set((state) => {
        const idx = state.stagedChanges.findIndex((c) => c.filePath === change.filePath);
        if (idx >= 0) state.stagedChanges[idx] = change;
        else state.stagedChanges.push(change);
      }),

    unstageChange: (filePath) =>
      set((state) => {
        state.stagedChanges = state.stagedChanges.filter((c) => c.filePath !== filePath);
      }),

    clearStaged: () =>
      set((state) => { state.stagedChanges = []; state.isDirty = false; }),

    isDirty: false,
  }))
);
