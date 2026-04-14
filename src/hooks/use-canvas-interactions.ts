/**
 * useCanvasInteractions — pan and zoom on the infinite canvas.
 *
 * Reads viewport from store.getState() on each event (no subscriptions,
 * no re-render dependencies on viewport values).
 */

import { useCallback, useRef, useEffect } from "react";
import { useCanvasStore } from "@/stores";

interface CanvasInteractionOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export function useCanvasInteractions({ containerRef }: CanvasInteractionOptions) {
  const isPanning = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const { viewport } = useCanvasStore.getState();
    const { panTo, zoomTo } = useCanvasStore.getState();

    if (e.ctrlKey || e.metaKey) {
      const delta = -e.deltaY * 0.001;
      const newZoom = viewport.zoom * (1 + delta);
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        zoomTo(newZoom, { x: e.clientX - rect.left, y: e.clientY - rect.top });
      }
    } else {
      panTo(viewport.x - e.deltaX, viewport.y - e.deltaY);
    }
  }, [containerRef]);

  const handleMouseDown = useCallback((e: MouseEvent) => {
    // Middle-click or Alt+left-click to pan
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      isPanning.current = true;
      lastMouse.current = { x: e.clientX, y: e.clientY };
      e.preventDefault();
    }
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isPanning.current) return;
    const { viewport } = useCanvasStore.getState();
    const { panTo } = useCanvasStore.getState();
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    panTo(viewport.x + dx, viewport.y + dy);
    lastMouse.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseUp = useCallback(() => {
    isPanning.current = false;
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [containerRef, handleWheel, handleMouseDown, handleMouseMove, handleMouseUp]);
}
