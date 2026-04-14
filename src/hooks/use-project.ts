/**
 * useProject — project open/close lifecycle
 */

import { useCallback } from "react";
import { nanoid } from "nanoid";
import { useProjectStore, useCanvasStore } from "@/stores";
import * as ipc from "@/lib/ipc";
import type { PageRoute, CanvasComponent, ProjectConfig } from "@/types";
import type { DiscoveredComponent } from "@/types/ipc";

const PAGE_WIDTH = 800;
const PAGE_HEIGHT = 560;
const PAGE_GAP = 60;
const CANVAS_PADDING = 60;

const COMP_WIDTH = 180;
const COMP_HEIGHT = 100;
const COMP_GAP = 20;
const SECTION_GAP = 120;

function componentsToCanvasCards(
  components: DiscoveredComponent[],
  pagesBottomY: number,
): CanvasComponent[] {
  const columns = Math.max(1, Math.ceil(Math.sqrt(components.length * 1.5)));
  const startY = pagesBottomY + SECTION_GAP;

  return components.map((comp, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    return {
      id: nanoid(),
      name: comp.name,
      filePath: comp.filePath,
      exportName: comp.exportName,
      isClientComponent: comp.isClientComponent,
      previewRoute: comp.previewRoute,
      propCount: comp.propCount,
      position: {
        x: CANVAS_PADDING + col * (COMP_WIDTH + COMP_GAP),
        y: startY + row * (COMP_HEIGHT + COMP_GAP),
      },
      dimensions: { width: COMP_WIDTH, height: COMP_HEIGHT },
      isLoaded: false,
    };
  });
}

function routesToCanvasPages(routes: PageRoute[]) {
  const pageRoutes = routes.filter((r) => !r.isLayout);
  const columns = Math.max(1, Math.ceil(Math.sqrt(pageRoutes.length)));

  return pageRoutes.map((route, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    return {
      id: nanoid(),
      routePath: route.path ?? "/",
      sourceFile: route.filePath ?? "unknown",
      position: {
        x: CANVAS_PADDING + col * (PAGE_WIDTH + PAGE_GAP),
        y: CANVAS_PADDING + row * (PAGE_HEIGHT + PAGE_GAP),
      },
      dimensions: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
      isLoaded: false,
      isThumbnail: true,
    };
  });
}

export function useProject() {
  const setProject = useProjectStore((s) => s.setProject);
  const setLoading = useProjectStore((s) => s.setLoading);
  const setError = useProjectStore((s) => s.setError);
  const setDevServerPort = useProjectStore((s) => s.setDevServerPort);
  const setProxyPort = useProjectStore((s) => s.setProxyPort);
  const clearProject = useProjectStore((s) => s.clearProject);
  const resetViewport = useCanvasStore((s) => s.resetViewport);
  const addPage = useCanvasStore((s) => s.addPage);
  const addComponentCard = useCanvasStore((s) => s.addComponentCard);
  const clearComponentCards = useCanvasStore((s) => s.clearComponentCards);

  const openProject = useCallback(
    async (projectPath: string) => {
      try {
        setLoading(true);

        // 1. Call backend to ingest project
        let rawResult: unknown;
        try {
          rawResult = await ipc.openProject({ projectPath });
        } catch (ipcErr) {
          setError(`Failed to open project: ${ipcErr instanceof Error ? ipcErr.message : String(ipcErr)}`);
          return;
        }

        const result = rawResult as Record<string, unknown> | null;
        if (!result) {
          setError("Backend returned null");
          return;
        }

        const config = (result.config ?? result) as ProjectConfig;
        const routes = (Array.isArray(result.routes) ? result.routes : []) as PageRoute[];
        const components = (Array.isArray(result.components) ? result.components : []) as DiscoveredComponent[];

        const safeConfig: ProjectConfig = {
          rootPath: config.rootPath ?? projectPath,
          name: config.name ?? projectPath.split("/").pop() ?? "project",
          routerType: config.routerType ?? "app",
          nextVersion: config.nextVersion ?? "unknown",
          typescript: config.typescript ?? false,
          packageManager: config.packageManager ?? "npm",
        };

        setProject(safeConfig, routes);

        // 2. Add route pages to canvas
        const canvasPages = routesToCanvasPages(routes);
        for (const page of canvasPages) {
          addPage(page);
        }

        // 3. Add component cards below the pages section
        if (components.length > 0) {
          const pageRows = canvasPages.length > 0
            ? Math.ceil(canvasPages.length / Math.max(1, Math.ceil(Math.sqrt(canvasPages.length))))
            : 0;
          const pagesBottomY = CANVAS_PADDING + pageRows * (PAGE_HEIGHT + PAGE_GAP);
          const cards = componentsToCanvasCards(components, pagesBottomY);
          for (const card of cards) {
            addComponentCard(card);
          }
        }

        resetViewport();

        // 3. Start dev server + proxy (non-blocking) — store ports when ready
        ipc.startDevServer({ projectPath }).then((res: Record<string, unknown>) => {
          if (res?.devPort) {
            setDevServerPort(res.devPort as number);
          }
          if (res?.proxyPort) {
            setProxyPort(res.proxyPort as number);
          }
        }).catch(() => {});

        // 4. Start file watcher (non-blocking)
        ipc.watchProject({ projectPath }).catch(() => {});
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [setProject, setLoading, setError, setDevServerPort, setProxyPort, resetViewport, addPage, addComponentCard]
  );

  const closeProject = useCallback(async () => {
    try {
      await ipc.stopDevServer().catch(() => {});
      await ipc.unwatchProject().catch(() => {});
      await ipc.closeProject().catch(() => {});
    } finally {
      clearProject();
      // Clear canvas pages
      const pages = useCanvasStore.getState().pages;
      for (const id of Object.keys(pages)) {
        useCanvasStore.getState().removePage(id);
      }
      clearComponentCards();
      resetViewport();
    }
  }, [clearProject, clearComponentCards, resetViewport]);

  return { openProject, closeProject };
}
