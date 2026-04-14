/**
 * AIPanelContainer — Slide-out AI assistant drawer
 */

import { useAIStore } from "@/stores";
import { ChatView } from "./chat/ChatView";
import { ActionReviewer } from "./action-reviewer/ActionReviewer";

export function AIPanelContainer() {
  const isPanelOpen = useAIStore((s) => s.isPanelOpen);
  const activeTab = useAIStore((s) => s.activeTab);
  const setActiveTab = useAIStore((s) => s.setActiveTab);

  if (!isPanelOpen) return null;

  return (
    <div className="w-96 h-full border-l border-zinc-800 bg-zinc-900 flex flex-col">
      {/* Tab bar */}
      <div className="flex border-b border-zinc-800">
        {(["chat", "actions", "suggestions"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 py-2 text-xs font-medium capitalize transition-colors ${
              activeTab === tab
                ? "text-indigo-400 border-b-2 border-indigo-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === "chat" && <ChatView />}
        {activeTab === "actions" && <ActionReviewer />}
        {activeTab === "suggestions" && (
          <div className="p-4 text-sm text-zinc-500">
            Select a component to see AI suggestions.
          </div>
        )}
      </div>
    </div>
  );
}
