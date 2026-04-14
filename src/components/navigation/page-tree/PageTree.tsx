/**
 * PageTree — Route/page sidebar navigation with bulk controls.
 */

import { useProjectStore, useCanvasStore } from "@/stores";
import type { PageRoute } from "@/types";
import { nanoid } from "nanoid";

function RouteNode({ route, depth = 0 }: { route: PageRoute; depth?: number }) {
  const handleClick = () => {
    if (route.isLayout) return;
    const { pages, addPage } = useCanvasStore.getState();
    if (Object.values(pages).find((p) => p.routePath === route.path)) return;
    const count = Object.keys(pages).length;
    addPage({
      id: nanoid(),
      routePath: route.path,
      sourceFile: route.filePath,
      position: { x: 60 + (count % 3) * 860, y: 60 + Math.floor(count / 3) * 620 },
      dimensions: { width: 800, height: 560 },
      isLoaded: false,
      isThumbnail: true,
    });
  };

  // Check if this route is already on canvas
  const pages = useCanvasStore((s) => s.pages);
  const isOnCanvas = Object.values(pages).some((p) => p.routePath === route.path);

  return (
    <div>
      <button
        onClick={handleClick}
        disabled={route.isLayout}
        style={{
          display: "flex", alignItems: "center", gap: 8, width: "100%",
          paddingLeft: depth * 16 + 12, paddingRight: 12, paddingTop: 5, paddingBottom: 5,
          textAlign: "left", fontSize: 12, color: isOnCanvas ? "#818cf8" : "#d4d4d8",
          background: "none", border: "none",
          cursor: route.isLayout ? "default" : "pointer",
          opacity: route.isLayout ? 0.4 : 1, borderRadius: 4,
        }}
        onMouseEnter={(e) => { if (!route.isLayout) (e.currentTarget as HTMLElement).style.background = "#27272a"; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "none"; }}
      >
        <span style={{ fontSize: 10, color: "#52525b", width: 14, textAlign: "center" }}>
          {route.isDynamic ? "~" : route.isLayout ? "L" : isOnCanvas ? "●" : "/"}
        </span>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
          {route.path || "/"}
        </span>
        {isOnCanvas && (
          <span style={{ fontSize: 9, color: "#4f46e5" }}>on canvas</span>
        )}
      </button>
      {route.children?.map((child) => (
        <RouteNode key={child.path + child.filePath} route={child} depth={depth + 1} />
      ))}
    </div>
  );
}

export function PageTree() {
  const routes = useProjectStore((s) => s.routes);
  const isLoaded = useProjectStore((s) => s.isLoaded);

  if (!isLoaded) {
    return <div style={{ padding: 16, fontSize: 13, color: "#71717a" }}>Open a project to see pages.</div>;
  }
  if (routes.length === 0) {
    return <div style={{ padding: 16, fontSize: 13, color: "#71717a" }}>No routes found.</div>;
  }

  const pageRoutes = routes.filter((r) => !r.isLayout);

  function handleAddAll() {
    const { pages, addPage } = useCanvasStore.getState();
    const existing = new Set(Object.values(pages).map((p) => p.routePath));
    let count = Object.keys(pages).length;

    for (const route of pageRoutes) {
      if (existing.has(route.path)) continue;
      addPage({
        id: nanoid(),
        routePath: route.path,
        sourceFile: route.filePath,
        position: { x: 60 + (count % 3) * 860, y: 60 + Math.floor(count / 3) * 620 },
        dimensions: { width: 800, height: 560 },
        isLoaded: false,
        isThumbnail: true,
      });
      count++;
    }
  }

  return (
    <div style={{ paddingTop: 8, paddingBottom: 8 }}>
      <div style={{
        padding: "0 12px", display: "flex", alignItems: "center",
        justifyContent: "space-between", marginBottom: 6,
      }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: "#71717a", textTransform: "uppercase", letterSpacing: 1 }}>
          Pages ({pageRoutes.length})
        </span>
        <button
          onClick={handleAddAll}
          style={{
            fontSize: 10, padding: "2px 8px", background: "#4f46e5", color: "#fff",
            border: "none", borderRadius: 4, cursor: "pointer",
          }}
        >
          Add All
        </button>
      </div>
      {routes.map((route) => (
        <RouteNode key={route.path + route.filePath} route={route} />
      ))}
    </div>
  );
}
