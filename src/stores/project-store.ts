/**
 * Project Store
 *
 * Manages the loaded project state: config, routes, components,
 * and the component graph derived from AST parsing.
 */

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type {
  ProjectConfig,
  PageRoute,
  ComponentNode,
  ComponentEntry,
  ASTNodeRef,
} from "@/types";

interface ProjectStore {
  // ── Project State ──
  isLoaded: boolean;
  isLoading: boolean;
  config: ProjectConfig | null;
  error: string | null;
  devServerPort: number | null;
  proxyPort: number | null;

  // ── Routes & Components ──
  routes: PageRoute[];
  components: Record<string, ComponentEntry>;
  componentGraph: Record<string, ComponentNode>;
  sourceMap: ASTNodeRef[];

  // ── Actions ──
  setProject: (config: ProjectConfig, routes: PageRoute[]) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setDevServerPort: (port: number | null) => void;
  setProxyPort: (port: number | null) => void;
  clearProject: () => void;

  registerComponent: (entry: ComponentEntry) => void;
  updateComponentGraph: (pageId: string, root: ComponentNode) => void;
  updateSourceMap: (refs: ASTNodeRef[]) => void;

  getComponentByPath: (filePath: string) => ComponentEntry | undefined;
  getNodeByCanvasElement: (canvasElementId: string) => ASTNodeRef | undefined;
}

export const useProjectStore = create<ProjectStore>()(
  immer((set, get) => ({
    isLoaded: false,
    isLoading: false,
    config: null,
    error: null,
    devServerPort: null,
    proxyPort: null,
    routes: [],
    components: {},
    componentGraph: {},
    sourceMap: [],

    setProject: (config, routes) =>
      set((state) => {
        state.config = config;
        state.routes = routes;
        state.isLoaded = true;
        state.isLoading = false;
        state.error = null;
      }),

    setLoading: (loading) =>
      set((state) => {
        state.isLoading = loading;
      }),

    setError: (error) =>
      set((state) => {
        state.error = error;
        state.isLoading = false;
      }),

    setDevServerPort: (port) =>
      set((state) => {
        state.devServerPort = port;
      }),

    setProxyPort: (port) =>
      set((state) => {
        state.proxyPort = port;
      }),

    clearProject: () =>
      set((state) => {
        state.isLoaded = false;
        state.devServerPort = null;
        state.proxyPort = null;
        state.config = null;
        state.routes = [];
        state.components = {};
        state.componentGraph = {};
        state.sourceMap = [];
        state.error = null;
      }),

    registerComponent: (entry) =>
      set((state) => {
        state.components[entry.filePath] = entry;
      }),

    updateComponentGraph: (pageId, root) =>
      set((state) => {
        state.componentGraph[pageId] = root;
      }),

    updateSourceMap: (refs) =>
      set((state) => {
        state.sourceMap = refs;
      }),

    getComponentByPath: (filePath) => {
      return get().components[filePath];
    },

    getNodeByCanvasElement: (canvasElementId) => {
      return get().sourceMap.find(
        (ref) => ref.canvasElementId === canvasElementId
      );
    },
  }))
);
