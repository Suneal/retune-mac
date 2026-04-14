/**
 * App — Root application shell
 */

import { useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Canvas } from "@/components/canvas";
import { InspectorPanel } from "@/components/inspector";
import { PageTree, ComponentTree } from "@/components/navigation";
import { AIPanelContainer } from "@/components/ai-panel";
import { useProject } from "@/hooks";
import { useProjectStore, useAIStore, useEditorStore } from "@/stores";

export function App() {
  const { openProject, closeProject } = useProject();

  // Global keyboard shortcuts: Cmd+C copy, Cmd+V paste, Escape deselect
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      // Don't intercept when typing in inputs
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (mod && e.key === "c") {
        e.preventDefault();
        useEditorStore.getState().copySelected();
      }
      if (mod && e.key === "v") {
        e.preventDefault();
        useEditorStore.getState().pasteClipboard();
      }
      if (mod && e.key === "d") {
        e.preventDefault();
        const vid = useEditorStore.getState().activeVariantId;
        if (vid) useEditorStore.getState().duplicateVariant(vid);
      }
      if (e.key === "Escape") {
        useEditorStore.getState().setSelectedElement(null);
        useEditorStore.getState().setActiveVariant(null);
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        const vid = useEditorStore.getState().activeVariantId;
        if (vid && tag !== "INPUT" && tag !== "TEXTAREA") {
          useEditorStore.getState().removeVariant(vid);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const isLoaded = useProjectStore((s) => s.isLoaded);
  const isLoading = useProjectStore((s) => s.isLoading);
  const projectError = useProjectStore((s) => s.error);
  const config = useProjectStore((s) => s.config);
  const devServerPort = useProjectStore((s) => s.devServerPort);
  const isPanelOpen = useAIStore((s) => s.isPanelOpen);
  const togglePanel = useAIStore((s) => s.togglePanel);

  const handleOpenProject = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (typeof selected === "string") {
      await openProject(selected);
    }
  };

  return (
    <div style={{
      display: "flex", height: "100vh", width: "100vw",
      background: "#09090b", color: "#f4f4f5", overflow: "hidden",
      fontFamily: "Inter, system-ui, -apple-system, sans-serif",
    }}>
      {/* Left Sidebar */}
      <aside style={{
        width: 240, flexShrink: 0, borderRight: "1px solid #27272a",
        background: "#18181b", display: "flex", flexDirection: "column", overflow: "hidden",
      }}>
        <div style={{ padding: "8px 12px", borderBottom: "1px solid #27272a" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: "#818cf8" }}>retune</span>
            {isLoaded && (
              <button
                onClick={() => closeProject()}
                style={{
                  fontSize: 10, padding: "3px 8px", background: "#27272a",
                  color: "#a1a1aa", border: "1px solid #3f3f46", borderRadius: 4, cursor: "pointer",
                }}
              >
                Close
              </button>
            )}
          </div>
          {isLoaded && config && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 12, color: "#d4d4d8", fontWeight: 500 }}>{config.name}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                <span style={{
                  width: 6, height: 6, borderRadius: "50%",
                  background: devServerPort ? "#4ade80" : "#f59e0b",
                }} />
                <span style={{ fontSize: 10, color: "#71717a" }}>
                  {devServerPort ? `Dev server :${devServerPort}` : "Starting server..."}
                </span>
              </div>
            </div>
          )}
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          <PageTree />
          <div style={{ borderTop: "1px solid #27272a" }}>
            <ComponentTree />
          </div>
        </div>
      </aside>

      {/* Center */}
      <main style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        {isLoaded ? (
          <Canvas />
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
            <div style={{ textAlign: "center" }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: "#a1a1aa", marginBottom: 8 }}>
                Welcome to Retune
              </h2>
              <p style={{ fontSize: 14, color: "#52525b", marginBottom: 16 }}>
                Open a Next.js project to start designing
              </p>
              <button
                onClick={handleOpenProject}
                disabled={isLoading}
                style={{
                  padding: "10px 24px", background: "#4f46e5", color: "#fff",
                  fontSize: 14, border: "none", borderRadius: 8, cursor: "pointer",
                  opacity: isLoading ? 0.5 : 1, fontWeight: 500,
                }}
              >
                {isLoading ? "Opening..." : "Open Project"}
              </button>
              {projectError && (
                <p style={{ marginTop: 12, fontSize: 12, color: "#f87171", maxWidth: 360 }}>
                  {projectError}
                </p>
              )}
            </div>
          </div>
        )}
        <button
          onClick={togglePanel}
          style={{
            position: "absolute", top: 12, right: 12, zIndex: 10,
            padding: "6px 12px", background: "#27272a", color: "#d4d4d8",
            border: "1px solid #3f3f46", borderRadius: 6, cursor: "pointer", fontSize: 13,
          }}
        >
          AI
        </button>
      </main>

      {/* Right Sidebar */}
      <aside style={{
        width: 280, flexShrink: 0, borderLeft: "1px solid #27272a",
        background: "#18181b", overflow: "hidden",
      }}>
        <div style={{ padding: 12, borderBottom: "1px solid #27272a" }}>
          <h2 style={{ fontSize: 11, fontWeight: 600, color: "#71717a", textTransform: "uppercase", letterSpacing: 1 }}>
            Inspector
          </h2>
        </div>
        <InspectorPanel />
      </aside>

      {isPanelOpen && <AIPanelContainer />}
    </div>
  );
}
