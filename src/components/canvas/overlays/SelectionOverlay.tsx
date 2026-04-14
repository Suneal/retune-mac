/**
 * SelectionOverlay — Renders bounding boxes around selected components
 */

import type { SelectionState } from "@/types";

interface SelectionOverlayProps {
  selection: SelectionState;
}

export function SelectionOverlay({ selection }: SelectionOverlayProps) {
  return (
    <>
      {/* Selection bounding box (rubber band) */}
      {selection.selectionBox && (
        <div
          className="absolute border-2 border-blue-500 bg-blue-500/10 pointer-events-none"
          style={{
            left: selection.selectionBox.x,
            top: selection.selectionBox.y,
            width: selection.selectionBox.width,
            height: selection.selectionBox.height,
          }}
        />
      )}
    </>
  );
}
