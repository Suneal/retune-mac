/**
 * VariantCard — Renders a copied component directly on the canvas.
 *
 * Uses a borderless, chromeless iframe for style isolation (external
 * stylesheets like Tailwind require a real document context to load).
 * The iframe is invisible — no background, no border, no padding.
 * The component IS the element on the canvas.
 *
 * - Click to select
 * - Drag to move
 * - Alt+drag to duplicate
 * - Right-click for context menu
 * - Name label on hover/select
 */

import { useRef, useState, useEffect, useCallback } from "react";
import { useEditorStore, useCanvasStore } from "@/stores";
import type { ComponentVariant } from "@/stores/editor-store";

interface VariantCardProps {
  variant: ComponentVariant;
}

/** Build a minimal HTML doc that renders just the component — transparent bg, no body margin. */
function buildVariantDoc(variant: ComponentVariant): string {
  const overrideCSS = Object.entries(variant.styleOverrides)
    .map(([prop, val]) => {
      const kebab = prop.replace(/([A-Z])/g, "-$1").toLowerCase();
      return `${kebab}: ${val} !important;`;
    })
    .join(" ");

  let content = variant.originalHtml;
  if (variant.textOverride !== null) {
    content = content.replace(/>([^<]*)<\//, `>${variant.textOverride}</`);
  }

  const origin = window.location.origin;
  content = content.replace(/src="\/(?!\/)/g, `src="${origin}/`);
  content = content.replace(/href="\/(?!\/)/g, `href="${origin}/`);

  const styleLinks = variant.stylesheetLinks
    .map((link) => {
      if (link.startsWith("__inline__:")) return `<style>${link.slice(11)}</style>`;
      const href = link.startsWith("/") ? `${origin}${link}` : link;
      return `<link rel="stylesheet" href="${href}">`;
    })
    .join("\n");

  // Minimal document: transparent background, no margin, component fills naturally
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><base href="${origin}/">${styleLinks}
<style>
html,body{margin:0;padding:0;background:transparent;overflow:hidden}
.r{${overrideCSS}}
</style></head><body><div class="r">${content}</div></body></html>`;
}

export function VariantCard({ variant }: VariantCardProps) {
  const [hovering, setHovering] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const activeVariantId = useEditorStore((s) => s.activeVariantId);
  const isActive = activeVariantId === variant.id;

  const dragRef = useRef<{ sx: number; sy: number; px: number; py: number; alt: boolean } | null>(null);
  const didDrag = useRef(false);
  const duplicatedRef = useRef(false);

  // Close context menu on any outside interaction
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
    };
  }, [ctxMenu]);

  function handleMouseDown(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();

    didDrag.current = false;
    duplicatedRef.current = false;
    const zoom = useCanvasStore.getState().viewport.zoom;

    dragRef.current = {
      sx: e.clientX, sy: e.clientY,
      px: variant.position.x, py: variant.position.y,
      alt: e.altKey,
    };

    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = (ev.clientX - dragRef.current.sx) / zoom;
      const dy = (ev.clientY - dragRef.current.sy) / zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        didDrag.current = true;
        setDragging(true);
      }

      // Alt+drag: duplicate once then drag the copy
      if (dragRef.current.alt && !duplicatedRef.current && didDrag.current) {
        duplicatedRef.current = true;
        const newId = useEditorStore.getState().duplicateVariant(variant.id);
        if (newId) {
          dragRef.current.px = variant.position.x;
          dragRef.current.py = variant.position.y;
          useEditorStore.getState().moveVariant(newId, {
            x: dragRef.current.px + dx, y: dragRef.current.py + dy,
          });
          const moveNew = (ev2: MouseEvent) => {
            if (!dragRef.current) return;
            const dx2 = (ev2.clientX - dragRef.current.sx) / zoom;
            const dy2 = (ev2.clientY - dragRef.current.sy) / zoom;
            useEditorStore.getState().moveVariant(newId, {
              x: dragRef.current.px + dx2, y: dragRef.current.py + dy2,
            });
          };
          const upNew = () => {
            dragRef.current = null;
            setDragging(false);
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mousemove", moveNew);
            window.removeEventListener("mouseup", upNew);
          };
          window.removeEventListener("mousemove", onMove);
          window.addEventListener("mousemove", moveNew);
          window.removeEventListener("mouseup", onUp);
          window.addEventListener("mouseup", upNew);
          return;
        }
      }

      useEditorStore.getState().moveVariant(variant.id, {
        x: dragRef.current.px + dx, y: dragRef.current.py + dy,
      });
    };

    const onUp = () => {
      dragRef.current = null;
      setDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);

      if (!didDrag.current) {
        useEditorStore.getState().setActiveVariant(variant.id);
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    useEditorStore.getState().setActiveVariant(variant.id);
    setCtxMenu({ x: e.clientX, y: e.clientY });
  }, [variant.id]);

  const doc = buildVariantDoc(variant);
  const overrideCount = Object.keys(variant.styleOverrides).length
    + Object.keys(variant.attributeOverrides).length
    + (variant.textOverride !== null ? 1 : 0);

  return (
    <div
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => { setHovering(false); setCtxMenu(null); }}
      style={{
        position: "absolute",
        left: variant.position.x, top: variant.position.y,
        width: variant.dimensions.width, height: variant.dimensions.height,
        transform: dragging ? "scale(1.02)" : "none",
        transition: dragging ? "none" : "transform 0.12s ease",
        zIndex: dragging ? 100 : isActive ? 10 : 1,
      }}
    >
      {/* Invisible iframe — just the component, nothing else */}
      <iframe
        srcDoc={doc}
        style={{
          width: "100%", height: "100%",
          border: "none", display: "block", background: "transparent",
          pointerEvents: "none",
        }}
        title={`variant-${variant.id}`}
      />

      {/* Interaction overlay — covers the iframe to capture all mouse events */}
      <div
        onMouseDown={handleMouseDown}
        onContextMenu={handleContextMenu}
        style={{
          position: "absolute", inset: 0,
          cursor: dragging ? "grabbing" : "grab",
          // Selection outline — nothing at rest
          outline: dragging
            ? "2px solid #a78bfa"
            : isActive
              ? "2px solid #a78bfa"
              : hovering
                ? "1px solid rgba(139,92,246,0.3)"
                : "none",
          outlineOffset: dragging ? 1 : 0,
        }}
      />

      {/* Name label on hover/select */}
      {(hovering || isActive) && (
        <div style={{
          position: "absolute", bottom: -22, left: 0, right: 0,
          display: "flex", justifyContent: "center", pointerEvents: "none",
        }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            background: isActive ? "#2e1065" : "rgba(30,30,35,0.85)",
            padding: "2px 8px", borderRadius: 3, whiteSpace: "nowrap",
            maxWidth: variant.dimensions.width,
          }}>
            <span style={{
              fontSize: 10, color: isActive ? "#c4b5fd" : "#a1a1aa",
              fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis",
            }}>
              {variant.name}
            </span>
            {overrideCount > 0 && (
              <span style={{ fontSize: 9, color: "#8b5cf6", flexShrink: 0 }}>
                {overrideCount} edit{overrideCount !== 1 ? "s" : ""}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Context menu */}
      {ctxMenu && (
        <VariantContextMenu
          x={ctxMenu.x} y={ctxMenu.y}
          variantId={variant.id}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}

// ── Context Menu ──

function VariantContextMenu({ x, y, variantId, onClose }: {
  x: number; y: number; variantId: string; onClose: () => void;
}) {
  const items: { label: string; action: () => void; danger?: boolean }[] = [
    {
      label: "Duplicate",
      action: () => { useEditorStore.getState().duplicateVariant(variantId); onClose(); },
    },
    {
      label: "Copy element",
      action: () => {
        useEditorStore.getState().setActiveVariant(variantId);
        useEditorStore.getState().copySelected();
        onClose();
      },
    },
    {
      label: "Delete",
      danger: true,
      action: () => { useEditorStore.getState().removeVariant(variantId); onClose(); },
    },
  ];

  return (
    <div
      style={{
        position: "fixed", left: x, top: y, zIndex: 9999,
        background: "#1e1e21", border: "1px solid #3f3f46", borderRadius: 6,
        padding: "4px 0", minWidth: 140, boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          onClick={item.action}
          style={{
            display: "block", width: "100%", textAlign: "left",
            padding: "6px 14px", border: "none", background: "transparent",
            color: item.danger ? "#f87171" : "#d4d4d8",
            fontSize: 12, cursor: "pointer",
          }}
          onMouseEnter={(e) => { (e.target as HTMLElement).style.background = "#27272a"; }}
          onMouseLeave={(e) => { (e.target as HTMLElement).style.background = "transparent"; }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
