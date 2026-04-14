/**
 * PageFrame — Renders a Next.js page on the canvas.
 *
 * Features:
 * - Load preview from /preview/ Vite middleware
 * - Bridge script for element selection via postMessage
 * - Title bar with reload, duplicate, remove buttons
 * - Draggable title bar to reposition on canvas
 */

import { useEffect, useRef, useState } from "react";
import { useCanvasStore, useProjectStore, useEditorStore } from "@/stores";
import { nanoid } from "nanoid";
import type { CanvasPage } from "@/types";

interface PageFrameProps {
  page: CanvasPage;
  autoLoad?: boolean;
}

const TITLE_BAR = 34;

export function PageFrame({ page, autoLoad = false }: PageFrameProps) {
  const [showIframe, setShowIframe] = useState(autoLoad);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [loadTimedOut, setLoadTimedOut] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const pageIdRef = useRef(page.id);
  pageIdRef.current = page.id;

  const devServerPort = useProjectStore((s) => s.devServerPort);
  const iframeSrc = `/preview${page.routePath === "/" ? "/" : page.routePath}`;
  const contentHeight = page.dimensions.height - TITLE_BAR;

  // Auto-load when devServerPort becomes available
  useEffect(() => {
    if (autoLoad && devServerPort && !showIframe) {
      setShowIframe(true);
    }
  }, [autoLoad, devServerPort, showIframe]);

  // Timeout: if iframe doesn't load within 15s, show error
  useEffect(() => {
    if (!showIframe || iframeLoaded) return;
    const timer = setTimeout(() => {
      if (!iframeLoaded) setLoadTimedOut(true);
    }, 15000);
    return () => clearTimeout(timer);
  }, [showIframe, iframeLoaded, iframeKey]);

  // Listen for bridge postMessage
  useEffect(() => {
    if (!showIframe) return;
    function handleMessage(e: MessageEvent) {
      if (!e.data?.type?.startsWith("retune:")) return;
      const pid = pageIdRef.current;
      if (e.data.type === "retune:select" && e.data.element) {
        useEditorStore.getState().setSelectedElement({ ...e.data.element, pageId: pid });
        useCanvasStore.getState().select([pid]);
      }
      if (e.data.type === "retune:hover" && e.data.element) {
        useEditorStore.getState().setHoveredElement({ ...e.data.element, pageId: pid });
      }
      if (e.data.type === "retune:updated" && e.data.element) {
        useEditorStore.getState().setSelectedElement({ ...e.data.element, pageId: pid });
      }
      if (e.data.type === "retune:copy" && e.data.element) {
        useEditorStore.getState().setSelectedElement({ ...e.data.element, pageId: pid });
        useEditorStore.getState().copySelected();
      }
      if (e.data.type === "retune:paste") {
        useEditorStore.getState().pasteClipboard();
      }
      if (e.data.type === "retune:deselect") {
        useEditorStore.getState().setSelectedElement(null);
        useEditorStore.getState().setActiveVariant(null);
      }
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [showIframe]);

  // Drag handling for title bar
  const dragRef = useRef<{ startX: number; startY: number; pageX: number; pageY: number } | null>(null);

  function handleDragStart(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX, startY: e.clientY,
      pageX: page.position.x, pageY: page.position.y,
    };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const { viewport } = useCanvasStore.getState();
      const dx = (ev.clientX - dragRef.current.startX) / viewport.zoom;
      const dy = (ev.clientY - dragRef.current.startY) / viewport.zoom;
      useCanvasStore.getState().movePage(page.id, {
        x: dragRef.current.pageX + dx,
        y: dragRef.current.pageY + dy,
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  function handleReload(e: React.MouseEvent) {
    e.stopPropagation();
    setIframeLoaded(false);
    setLoadTimedOut(false);
    setIframeKey((k) => k + 1);
  }

  function handleDuplicate(e: React.MouseEvent) {
    e.stopPropagation();
    useCanvasStore.getState().addPage({
      id: nanoid(),
      routePath: page.routePath,
      sourceFile: page.sourceFile,
      position: { x: page.position.x + 40, y: page.position.y + 40 },
      dimensions: { ...page.dimensions },
      isLoaded: false,
      isThumbnail: true,
    });
  }

  function handleRemove(e: React.MouseEvent) {
    e.stopPropagation();
    useCanvasStore.getState().removePage(page.id);
  }

  function handleSelect(e: React.MouseEvent) {
    e.stopPropagation();
    useCanvasStore.getState().select([page.id]);
  }

  const selected = useCanvasStore.getState().selection.selectedIds.includes(page.id);

  const btnStyle: React.CSSProperties = {
    background: "none", border: "none", color: "#71717a", cursor: "pointer",
    fontSize: 12, padding: "2px 4px", lineHeight: 1, borderRadius: 3,
  };

  return (
    <div
      onClick={handleSelect}
      style={{
        position: "absolute",
        left: page.position.x, top: page.position.y,
        width: page.dimensions.width, height: page.dimensions.height,
        borderRadius: 8, overflow: "hidden",
        boxShadow: selected
          ? "0 0 0 3px #818cf8, 0 4px 24px rgba(0,0,0,0.5)"
          : "0 4px 24px rgba(0,0,0,0.5)",
        border: "1px solid #3f3f46", background: "#ffffff",
      }}
    >
      {/* Title bar — draggable */}
      <div
        onMouseDown={handleDragStart}
        style={{
          height: TITLE_BAR, background: "#1e1e21", borderBottom: "1px solid #3f3f46",
          display: "flex", alignItems: "center", padding: "0 8px", cursor: "grab",
          userSelect: "none", gap: 6,
        }}
      >
        <div style={{ display: "flex", gap: 4, marginRight: 4 }}>
          <span
            onClick={handleRemove}
            style={{ width: 11, height: 11, borderRadius: "50%", background: "#f87171", cursor: "pointer" }}
            title="Remove"
          />
          <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#fbbf24" }} />
          <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#4ade80" }} />
        </div>
        <span style={{
          fontFamily: "monospace", fontSize: 11, color: "#a1a1aa",
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1,
        }}>
          {page.routePath || "/"}
        </span>
        {showIframe && iframeLoaded && (
          <span style={{ fontSize: 8, color: "#4ade80", fontWeight: 700, marginRight: 4 }}>LIVE</span>
        )}
        <button onClick={handleReload} style={btnStyle} title="Reload">↻</button>
        <button onClick={handleDuplicate} style={btnStyle} title="Duplicate as variant">⊕</button>
      </div>

      {/* Content */}
      <div style={{ width: "100%", height: contentHeight, position: "relative" }}>
        {showIframe ? (
          <>
            {!iframeLoaded && (
              <div style={{
                position: "absolute", inset: 0, display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                background: "#fafafa", zIndex: 1, gap: 8,
              }}>
                {loadTimedOut ? (
                  <>
                    <div style={{ fontSize: 13, color: "#dc2626" }}>Dev server not responding</div>
                    <div style={{ fontSize: 11, color: "#a1a1aa" }}>Make sure the project is running</div>
                    <button onClick={handleReload} style={{
                      fontSize: 11, padding: "4px 12px", background: "#4f46e5", color: "#fff",
                      border: "none", borderRadius: 4, cursor: "pointer", marginTop: 4,
                    }}>Retry</button>
                  </>
                ) : (
                  <div style={{ fontSize: 13, color: "#2563eb" }}>Loading...</div>
                )}
              </div>
            )}
            <iframe
              key={iframeKey}
              src={iframeSrc}
              onLoad={() => setIframeLoaded(true)}
              style={{ width: "100%", height: "100%", border: "none", display: "block" }}
              title={page.id}
            />
          </>
        ) : (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "center",
            justifyContent: "center", height: "100%", background: "#fafafa",
          }}>
            <div style={{ fontFamily: "monospace", fontSize: 18, color: "#3f3f46", marginBottom: 6 }}>
              {page.routePath || "/"}
            </div>
            <div style={{ fontSize: 11, color: "#a1a1aa", marginBottom: 16 }}>{page.sourceFile}</div>
            {devServerPort ? (
              <button
                onClick={(e) => { e.stopPropagation(); setShowIframe(true); }}
                style={{
                  fontSize: 13, padding: "8px 20px", background: "#4f46e5", color: "#fff",
                  border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 500,
                }}
              >
                Load Preview
              </button>
            ) : (
              <div style={{ fontSize: 11, color: "#f59e0b" }}>Waiting for dev server...</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
