/**
 * Variant Store
 *
 * Manages design exploration variants — duplication, isolation,
 * comparison, promotion, and merge operations.
 */

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import { nanoid } from "nanoid";
import type { Variant, VariantDiff, EditOperation } from "@/types";

interface VariantStore {
  // ── Variants ──
  variants: Record<string, Variant>;
  activeVariantId: string | null;

  // ── Actions ──
  createVariant: (
    sourceId: string,
    sourceType: "page" | "component",
    name: string
  ) => string;
  deleteVariant: (variantId: string) => void;
  renameVariant: (variantId: string, name: string) => void;
  setActiveVariant: (variantId: string | null) => void;
  promoteVariant: (variantId: string) => void;
  unpromoteVariant: (variantId: string) => void;

  // ── Edit Isolation ──
  pushVariantEdit: (variantId: string, op: EditOperation) => void;
  undoVariantEdit: (variantId: string) => EditOperation | undefined;

  // ── Queries ──
  getVariantsForSource: (sourceId: string) => Variant[];
  getPromotedVariant: (sourceId: string) => Variant | undefined;

  // ── Diffing (computed via backend) ──
  lastDiff: VariantDiff | null;
  setLastDiff: (diff: VariantDiff | null) => void;
}

export const useVariantStore = create<VariantStore>()(
  immer((set, get) => ({
    variants: {},
    activeVariantId: null,

    createVariant: (sourceId, sourceType, name) => {
      const id = nanoid();
      set((state) => {
        state.variants[id] = {
          id,
          name,
          sourceId,
          sourceType,
          createdAt: Date.now(),
          forkedFrom: `snapshot-${sourceId}-${Date.now()}`,
          isPromoted: false,
          editHistory: [],
        };
      });
      return id;
    },

    deleteVariant: (variantId) =>
      set((state) => {
        delete state.variants[variantId];
        if (state.activeVariantId === variantId) {
          state.activeVariantId = null;
        }
      }),

    renameVariant: (variantId, name) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) v.name = name;
      }),

    setActiveVariant: (variantId) =>
      set((state) => {
        state.activeVariantId = variantId;
      }),

    promoteVariant: (variantId) =>
      set((state) => {
        const variant = state.variants[variantId];
        if (!variant) return;
        // Unpromote any existing promoted variant for same source
        Object.values(state.variants).forEach((v) => {
          if (v.sourceId === variant.sourceId) v.isPromoted = false;
        });
        variant.isPromoted = true;
      }),

    unpromoteVariant: (variantId) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) v.isPromoted = false;
      }),

    pushVariantEdit: (variantId, op) =>
      set((state) => {
        const v = state.variants[variantId];
        if (v) v.editHistory.push(op);
      }),

    undoVariantEdit: (variantId) => {
      const v = get().variants[variantId];
      if (!v || v.editHistory.length === 0) return undefined;
      let op: EditOperation | undefined;
      set((state) => {
        const variant = state.variants[variantId];
        if (variant) op = variant.editHistory.pop();
      });
      return op;
    },

    getVariantsForSource: (sourceId) =>
      Object.values(get().variants).filter((v) => v.sourceId === sourceId),

    getPromotedVariant: (sourceId) =>
      Object.values(get().variants).find(
        (v) => v.sourceId === sourceId && v.isPromoted
      ),

    lastDiff: null,
    setLastDiff: (diff) =>
      set((state) => {
        state.lastDiff = diff;
      }),
  }))
);
