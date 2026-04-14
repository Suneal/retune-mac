/**
 * AI Store
 *
 * Manages AI panel state, chat history, action ledger,
 * suggestions, and the approval workflow.
 */

import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { ChatMessage, AIAction, AISuggestion } from "@/types";

interface AIStore {
  // ── Chat ──
  chatMessages: ChatMessage[];
  isProcessing: boolean;
  addMessage: (msg: ChatMessage) => void;
  clearChat: () => void;
  setProcessing: (val: boolean) => void;

  // ── Action Ledger ──
  actionLedger: AIAction[];
  addAction: (action: AIAction) => void;
  updateActionStatus: (
    actionId: string,
    status: AIAction["status"],
    result?: AIAction["result"]
  ) => void;
  revertAction: (actionId: string) => void;

  // ── Suggestions ──
  activeSuggestions: AISuggestion[];
  setSuggestions: (suggestions: AISuggestion[]) => void;
  dismissSuggestion: (suggestionId: string) => void;
  acceptSuggestion: (suggestionId: string) => void;
  clearSuggestions: () => void;

  // ── Panel State ──
  isPanelOpen: boolean;
  togglePanel: () => void;
  activeTab: "chat" | "actions" | "suggestions";
  setActiveTab: (tab: "chat" | "actions" | "suggestions") => void;
}

export const useAIStore = create<AIStore>()(
  immer((set) => ({
    chatMessages: [],
    isProcessing: false,

    addMessage: (msg) =>
      set((state) => {
        state.chatMessages.push(msg);
      }),

    clearChat: () =>
      set((state) => {
        state.chatMessages = [];
      }),

    setProcessing: (val) =>
      set((state) => {
        state.isProcessing = val;
      }),

    actionLedger: [],

    addAction: (action) =>
      set((state) => {
        state.actionLedger.unshift(action); // Most recent first
      }),

    updateActionStatus: (actionId, status, result) =>
      set((state) => {
        const action = state.actionLedger.find((a) => a.id === actionId);
        if (action) {
          action.status = status;
          if (result) action.result = result;
        }
      }),

    revertAction: (actionId) =>
      set((state) => {
        const action = state.actionLedger.find((a) => a.id === actionId);
        if (action) action.status = "reverted";
      }),

    activeSuggestions: [],

    setSuggestions: (suggestions) =>
      set((state) => {
        state.activeSuggestions = suggestions;
      }),

    dismissSuggestion: (suggestionId) =>
      set((state) => {
        state.activeSuggestions = state.activeSuggestions.filter(
          (s) => s.id !== suggestionId
        );
      }),

    acceptSuggestion: (suggestionId) =>
      set((state) => {
        state.activeSuggestions = state.activeSuggestions.filter(
          (s) => s.id !== suggestionId
        );
      }),

    clearSuggestions: () =>
      set((state) => {
        state.activeSuggestions = [];
      }),

    isPanelOpen: false,
    togglePanel: () =>
      set((state) => {
        state.isPanelOpen = !state.isPanelOpen;
      }),

    activeTab: "chat",
    setActiveTab: (tab) =>
      set((state) => {
        state.activeTab = tab;
      }),
  }))
);
