/**
 * ComponentTree — React component hierarchy for the selected page
 */

import { useCanvasStore, useProjectStore } from "@/stores";
import type { ComponentNode } from "@/types";

function TreeNode({ node, depth = 0 }: { node: ComponentNode; depth?: number }) {
  const handleClick = () => {
    useCanvasStore.getState().select([node.id]);
  };

  return (
    <div>
      <button
        onClick={handleClick}
        style={{
          display: "flex", alignItems: "center", gap: 4, width: "100%",
          paddingLeft: depth * 12 + 12, paddingRight: 12, paddingTop: 4, paddingBottom: 4,
          textAlign: "left", fontSize: 11, color: "#d4d4d8", background: "none",
          border: "none", cursor: "pointer", borderRadius: 4,
        }}
      >
        <span style={{ color: "#818cf8" }}>&lt;</span>
        <span>{node.name}</span>
        <span style={{ color: "#818cf8" }}>/&gt;</span>
        {node.type === "client" && (
          <span style={{ fontSize: 9, color: "#eab308", marginLeft: "auto" }}>client</span>
        )}
      </button>
      {node.children.map((child) => (
        <TreeNode key={child.id} node={child} depth={depth + 1} />
      ))}
    </div>
  );
}

export function ComponentTree() {
  const selectedIds = useCanvasStore((s) => s.selection.selectedIds);
  const componentGraph = useProjectStore((s) => s.componentGraph);

  const rootNode = selectedIds.length > 0
    ? Object.values(componentGraph)[0]
    : null;

  if (!rootNode) {
    return <div style={{ padding: 16, fontSize: 11, color: "#71717a" }}>Select a page to view components.</div>;
  }

  return (
    <div style={{ paddingTop: 8, paddingBottom: 8 }}>
      <div style={{ padding: "0 12px", fontSize: 10, fontWeight: 600, color: "#71717a", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
        Component Tree
      </div>
      <TreeNode node={rootNode} />
    </div>
  );
}
