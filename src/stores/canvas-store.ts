/**
 * Canvas Store
 *
 * Manages viewport state, page layout on canvas, and selection.
 * Uses Zustand with Immer for immutable updates with structural sharing.
 */

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type {
  ViewportState,
  CanvasPage,
  CanvasComponent,
  SelectionState,
  BoundingBox,
} from "@/types";

interface CanvasStore {
  // ── Viewport ──
  viewport: ViewportState;
  panTo: (x: number, y: number) => void;
  zoomTo: (zoom: number, center?: { x: number; y: number }) => void;
  fitToView: () => void;
  resetViewport: () => void;

  // ── Pages on Canvas ──
  pages: Record<string, CanvasPage>;
  addPage: (page: CanvasPage) => void;
  removePage: (pageId: string) => void;
  movePage: (pageId: string, position: { x: number; y: number }) => void;
  updatePageRender: (pageId: string, html: string) => void;

  // ── Component Cards on Canvas ──
  componentCards: Record<string, CanvasComponent>;
  addComponentCard: (card: CanvasComponent) => void;
  removeComponentCard: (id: string) => void;
  moveComponentCard: (id: string, position: { x: number; y: number }) => void;
  clearComponentCards: () => void;

  // ── Selection ──
  selection: SelectionState;
  select: (ids: string[]) => void;
  addToSelection: (id: string) => void;
  removeFromSelection: (id: string) => void;
  clearSelection: () => void;
  setHovered: (id: string | null) => void;
  setSelectionBox: (box: BoundingBox | null) => void;
}

const DEFAULT_VIEWPORT: ViewportState = {
  x: 0,
  y: 0,
  zoom: 1,
  minZoom: 0.1,
  maxZoom: 5,
};

export const useCanvasStore = create<CanvasStore>()(
  immer((set, _get) => ({
      // ── Viewport ──
      viewport: { ...DEFAULT_VIEWPORT },

      panTo: (x, y) =>
        set((state) => {
          state.viewport.x = x;
          state.viewport.y = y;
        }),

      zoomTo: (zoom, center) =>
        set((state) => {
          const clamped = Math.max(
            state.viewport.minZoom,
            Math.min(state.viewport.maxZoom, zoom)
          );
          if (center) {
            // Zoom towards a focal point
            const scale = clamped / state.viewport.zoom;
            state.viewport.x = center.x - (center.x - state.viewport.x) * scale;
            state.viewport.y = center.y - (center.y - state.viewport.y) * scale;
          }
          state.viewport.zoom = clamped;
        }),

      fitToView: () =>
        set((state) => {
          const pages = Object.values(state.pages);
          if (pages.length === 0) return;
          // Calculate bounding box of all pages — real impl would account for canvas size
          state.viewport.x = 0;
          state.viewport.y = 0;
          state.viewport.zoom = 1;
        }),

      resetViewport: () =>
        set((state) => {
          state.viewport = { ...DEFAULT_VIEWPORT };
        }),

      // ── Pages ──
      pages: {},

      addPage: (page) =>
        set((state) => {
          state.pages[page.id] = page;
        }),

      removePage: (pageId) =>
        set((state) => {
          delete state.pages[pageId];
        }),

      movePage: (pageId, position) =>
        set((state) => {
          const page = state.pages[pageId];
          if (page) {
            page.position = position;
          }
        }),

      updatePageRender: (pageId, html) =>
        set((state) => {
          const page = state.pages[pageId];
          if (page) {
            page.renderedHtml = html;
            page.isLoaded = true;
            page.isThumbnail = false;
          }
        }),

      // ── Component Cards ──
      componentCards: {},

      addComponentCard: (card) =>
        set((state) => {
          state.componentCards[card.id] = card;
        }),

      removeComponentCard: (id) =>
        set((state) => {
          delete state.componentCards[id];
        }),

      moveComponentCard: (id, position) =>
        set((state) => {
          const card = state.componentCards[id];
          if (card) card.position = position;
        }),

      clearComponentCards: () =>
        set((state) => {
          state.componentCards = {};
        }),

      // ── Selection ──
      selection: {
        selectedIds: [],
        hoveredId: null,
        selectionBox: null,
      },

      select: (ids) =>
        set((state) => {
          state.selection.selectedIds = ids;
        }),

      addToSelection: (id) =>
        set((state) => {
          if (!state.selection.selectedIds.includes(id)) {
            state.selection.selectedIds.push(id);
          }
        }),

      removeFromSelection: (id) =>
        set((state) => {
          state.selection.selectedIds = state.selection.selectedIds.filter(
            (sid) => sid !== id
          );
        }),

      clearSelection: () =>
        set((state) => {
          state.selection.selectedIds = [];
          state.selection.selectionBox = null;
        }),

      setHovered: (id) =>
        set((state) => {
          state.selection.hoveredId = id;
        }),

      setSelectionBox: (box) =>
        set((state) => {
          state.selection.selectionBox = box;
        }),
    }))
);
