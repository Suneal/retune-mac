/**
 * ComponentCard — Component reference card on the canvas.
 *
 * Shows component name, source file, prop count, and client/server badge.
 * Draggable, selectable. Acts as a reference for the project's components.
 * No iframe — components are previewed through their pages, not in isolation.
 */

import { useRef, useState } from "react";
import { useCanvasStore } from "@/stores";
import type { CanvasComponent } from "@/types";

interface ComponentCardProps {
  component: CanvasComponent;
}

export function ComponentCard({ component }: ComponentCardProps) {
  const [hovering, setHovering] = useState(false);
  const selected = useCanvasStore((s) => s.selection.selectedIds.includes(component.id));

  const dragRef = useRef<{ startX: number; startY: number; cx: number; cy: number } | null>(null);
  const didDrag = useRef(false);

  function handleMouseDown(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    didDrag.current = false;
    dragRef.current = {
      startX: e.clientX, startY: e.clientY,
      cx: component.position.x, cy: component.position.y,
    };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const { viewport } = useCanvasStore.getState();
      const dx = (ev.clientX - dragRef.current.startX) / viewport.zoom;
      const dy = (ev.clientY - dragRef.current.startY) / viewport.zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) didDrag.current = true;
      useCanvasStore.getState().moveComponentCard(component.id, {
        x: dragRef.current.cx + dx,
        y: dragRef.current.cy + dy,
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (!didDrag.current) {
        useCanvasStore.getState().select([component.id]);
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function handleRemove(e: React.MouseEvent) {
    e.stopPropagation();
    useCanvasStore.getState().removeComponentCard(component.id);
  }

  const isClient = component.isClientComponent;

  // Short file path for display
  const shortPath = component.filePath
    .replace(/^src\//, "")
    .replace(/\.(tsx|jsx)$/, "");

  return (
    <div
      onMouseDown={handleMouseDown}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      style={{
        position: "absolute",
        left: component.position.x, top: component.position.y,
        width: component.dimensions.width, height: component.dimensions.height,
        borderRadius: 6, overflow: "hidden", cursor: "grab",
        background: "#1a1a2e",
        border: selected
          ? "2px solid #a78bfa"
          : hovering
            ? "1px solid #3f3f46"
            : "1px solid #27272a",
        boxShadow: selected
          ? "0 0 0 1px #a78bfa40"
          : hovering
            ? "0 2px 8px rgba(0,0,0,0.3)"
            : "none",
        display: "flex", flexDirection: "column",
        userSelect: "none",
      }}
    >
      {/* Header */}
      <div style={{
        padding: "8px 10px", borderBottom: "1px solid #27272a",
        display: "flex", alignItems: "center", gap: 6,
      }}>
        {/* Component icon */}
        <div style={{
          width: 22, height: 22, borderRadius: 4,
          background: isClient ? "#1e1b4b" : "#14261e",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 11, color: isClient ? "#818cf8" : "#4ade80",
          fontWeight: 700, flexShrink: 0,
        }}>
          {isClient ? "C" : "S"}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontSize: 12, fontWeight: 600, color: "#e4e4e7",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {component.name}
          </div>
          <div style={{
            fontSize: 9, color: "#52525b", fontFamily: "monospace",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {shortPath}
          </div>
        </div>
        <span
          onClick={handleRemove}
          style={{
            fontSize: 14, color: "#3f3f46", cursor: "pointer", lineHeight: 1,
            padding: "0 2px", flexShrink: 0,
          }}
          title="Remove from canvas"
        >
          x
        </span>
      </div>

      {/* Body — props info */}
      <div style={{ flex: 1, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 4 }}>
        {component.propCount > 0 ? (
          <div style={{ fontSize: 10, color: "#71717a" }}>
            {component.propCount} prop{component.propCount !== 1 ? "s" : ""}
          </div>
        ) : (
          <div style={{ fontSize: 10, color: "#3f3f46" }}>No props</div>
        )}
        <div style={{
          fontSize: 9, color: "#3f3f46", marginTop: "auto",
        }}>
          {isClient ? "Client component" : "Server component"}
        </div>
      </div>
    </div>
  );
}
