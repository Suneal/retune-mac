/**
 * Canvas — Infinite canvas with page frames and variant cards.
 */

import { useRef, useEffect } from "react";
import { useCanvasStore, useProjectStore, useEditorStore } from "@/stores";
import { useCanvasInteractions } from "@/hooks";
import { PageFrame } from "./PageFrame";
import { ComponentCard } from "./ComponentCard";
import { VariantCard } from "../variants/VariantCard";

export function Canvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<HTMLDivElement>(null);

  const pages = useCanvasStore((s) => s.pages);
  const componentCards = useCanvasStore((s) => s.componentCards);
  const variants = useEditorStore((s) => s.variants);
  const projectName = useProjectStore((s) => s.config?.name ?? "Project");
  const routeCount = useProjectStore((s) => s.routes.length);

  useCanvasInteractions({ containerRef });

  useEffect(() => {
    function applyViewport() {
      const { viewport } = useCanvasStore.getState();
      if (transformRef.current) {
        transformRef.current.style.transform =
          `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`;
      }
    }
    applyViewport();
    return useCanvasStore.subscribe(applyViewport);
  }, []);

  const pageList = Object.values(pages);
  const componentCardList = Object.values(componentCards);
  const variantList = Object.values(variants);

  const toolBtn: React.CSSProperties = {
    background: "none", border: "none", color: "#a1a1aa", cursor: "pointer",
    fontSize: 14, padding: "4px 8px", borderRadius: 4, lineHeight: 1,
  };

  return (
    <div
      ref={containerRef}
      data-testid="retune-canvas"
      style={{
        position: "relative", width: "100%", height: "100%",
        overflow: "hidden", background: "#111113", cursor: "grab",
      }}
    >
      <div
        ref={transformRef}
        style={{ transformOrigin: "0 0", position: "absolute", top: 0, left: 0 }}
      >
        {pageList.map((page) => (
          <PageFrame key={page.id} page={page} />
        ))}
        {componentCardList.map((comp) => (
          <ComponentCard key={comp.id} component={comp} />
        ))}
        {variantList.map((v) => (
          <VariantCard key={v.id} variant={v} />
        ))}
      </div>

      {/* Empty state */}
      {pageList.length === 0 && componentCardList.length === 0 && variantList.length === 0 && (
        <div style={{
          position: "absolute", inset: 0, display: "flex",
          alignItems: "center", justifyContent: "center", pointerEvents: "none",
        }}>
          <div style={{
            background: "rgba(30,30,35,0.9)", padding: "24px 32px",
            borderRadius: 12, textAlign: "center",
          }}>
            <div style={{ color: "#d4d4d8", fontSize: 15, marginBottom: 8 }}>
              {routeCount > 0
                ? `${routeCount} route${routeCount !== 1 ? "s" : ""} found`
                : "No pages found"}
            </div>
            <div style={{ color: "#71717a", fontSize: 13 }}>
              {routeCount > 0
                ? "Click a page in the left sidebar to add it"
                : "Make sure the project has an app/ or pages/ directory"}
            </div>
          </div>
        </div>
      )}

      {/* Bottom toolbar */}
      <div style={{
        position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)",
        zIndex: 20, display: "flex", alignItems: "center", gap: 4,
        background: "rgba(24,24,27,0.95)", border: "1px solid #3f3f46",
        borderRadius: 8, padding: "4px 8px", backdropFilter: "blur(8px)",
      }}>
        <span style={{ fontSize: 10, color: "#71717a", fontFamily: "monospace", padding: "0 4px" }}>
          {projectName}
        </span>
        <div style={{ width: 1, height: 16, background: "#3f3f46" }} />
        <button style={toolBtn} title="Zoom out" onClick={() => {
          const { viewport, zoomTo } = useCanvasStore.getState();
          zoomTo(viewport.zoom * 0.8);
        }}>−</button>
        <button style={{ ...toolBtn, fontSize: 10, minWidth: 36, textAlign: "center" }} onClick={() => {
          useCanvasStore.getState().zoomTo(1);
        }}>100%</button>
        <button style={toolBtn} title="Zoom in" onClick={() => {
          const { viewport, zoomTo } = useCanvasStore.getState();
          zoomTo(viewport.zoom * 1.25);
        }}>+</button>
        <div style={{ width: 1, height: 16, background: "#3f3f46" }} />
        <span style={{ fontSize: 10, color: "#52525b", fontFamily: "monospace", padding: "0 4px" }}>
          {pageList.length} page{pageList.length !== 1 ? "s" : ""}
          {componentCardList.length > 0 && ` · ${componentCardList.length} component${componentCardList.length !== 1 ? "s" : ""}`}
          {variantList.length > 0 && ` · ${variantList.length} variant${variantList.length !== 1 ? "s" : ""}`}
        </span>
      </div>
    </div>
  );
}
