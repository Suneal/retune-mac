/**
 * useKeyboardShortcuts
 *
 * Centralized keyboard shortcut handler for the application.
 */

import { useEffect } from "react";
import { useEditorStore, useCanvasStore, useAIStore } from "@/stores";

export function useKeyboardShortcuts() {
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const clearSelection = useCanvasStore((s) => s.clearSelection);
  const fitToView = useCanvasStore((s) => s.fitToView);
  const togglePanel = useAIStore((s) => s.togglePanel);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;

      // Undo: Cmd/Ctrl + Z
      if (mod && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }

      // Redo: Cmd/Ctrl + Shift + Z
      if (mod && e.key === "z" && e.shiftKey) {
        e.preventDefault();
        redo();
        return;
      }

      // Deselect: Escape
      if (e.key === "Escape") {
        clearSelection();
        return;
      }

      // Fit to view: Cmd/Ctrl + 0
      if (mod && e.key === "0") {
        e.preventDefault();
        fitToView();
        return;
      }

      // Toggle AI Panel: Cmd/Ctrl + K
      if (mod && e.key === "k") {
        e.preventDefault();
        togglePanel();
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undo, redo, clearSelection, fitToView, togglePanel]);
}
