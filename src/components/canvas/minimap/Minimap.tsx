/**
 * Minimap — Bird's-eye view of the canvas with viewport indicator
 */

import { useCanvasStore } from "@/stores";

export function Minimap() {
  const { viewport, pages } = useCanvasStore((s) => ({
    viewport: s.viewport,
    pages: s.pages,
  }));

  const scale = 0.05; // Minimap is 5% of actual canvas size

  return (
    <div className="absolute bottom-4 left-4 w-48 h-32 bg-zinc-900/90 rounded-lg border border-zinc-700 overflow-hidden">
      <div style={{ transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        {Object.values(pages).map((page) => (
          <div
            key={page.id}
            className="absolute bg-zinc-600/50 rounded-sm"
            style={{
              left: page.position.x,
              top: page.position.y,
              width: page.dimensions.width,
              height: page.dimensions.height,
            }}
          />
        ))}
      </div>
      {/* Viewport indicator */}
      <div
        className="absolute border-2 border-blue-400/60 rounded-sm pointer-events-none"
        style={{
          left: -viewport.x * scale,
          top: -viewport.y * scale,
          width: (window.innerWidth / viewport.zoom) * scale,
          height: (window.innerHeight / viewport.zoom) * scale,
        }}
      />
    </div>
  );
}
