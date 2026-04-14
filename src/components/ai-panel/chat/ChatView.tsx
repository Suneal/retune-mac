/**
 * ChatView — Conversational AI assistant interface
 */

import { useState, useRef, useEffect } from "react";
import { useAIStore, useProjectStore, useCanvasStore } from "@/stores";
import { nanoid } from "nanoid";
import type { AIAction } from "@/types";

export function ChatView() {
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const chatMessages = useAIStore((s) => s.chatMessages);
  const addMessage = useAIStore((s) => s.addMessage);
  const isProcessing = useAIStore((s) => s.isProcessing);
  const setProcessing = useAIStore((s) => s.setProcessing);
  const addAction = useAIStore((s) => s.addAction);
  const setActiveTab = useAIStore((s) => s.setActiveTab);

  const projectConfig = useProjectStore((s) => s.config);
  const selectedIds = useCanvasStore((s) => s.selection.selectedIds);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages.length, isProcessing]);

  const handleSend = async () => {
    if (!input.trim() || isProcessing) return;

    const userMessage = input.trim();
    setInput("");

    addMessage({
      id: nanoid(),
      role: "user",
      content: userMessage,
      timestamp: Date.now(),
    });

    setProcessing(true);

    try {
      const context = buildContext(userMessage, projectConfig, selectedIds);
      const response = generateLocalResponse(context);

      addMessage({
        id: nanoid(),
        role: "assistant",
        content: response.message,
        timestamp: Date.now(),
        actions: response.actions,
      });

      for (const action of response.actions) {
        addAction(action);
      }

      if (response.actions.length > 0) {
        setActiveTab("actions");
      }
    } catch (err) {
      addMessage({
        id: nanoid(),
        role: "assistant",
        content: `Error: ${err instanceof Error ? err.message : String(err)}`,
        timestamp: Date.now(),
      });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {chatMessages.length === 0 && (
          <div className="text-center py-8">
            <div className="text-sm text-zinc-400 mb-2">AI Assistant</div>
            <p className="text-xs text-zinc-600">
              Describe a UI change, fix an error, or ask a question.
            </p>
          </div>
        )}

        {chatMessages.map((msg) => (
          <div key={msg.id}>
            <span
              className={`text-[10px] font-medium uppercase tracking-wider ${
                msg.role === "user" ? "text-indigo-400" : "text-emerald-400"
              }`}
            >
              {msg.role === "user" ? "You" : "AI"}
            </span>
            <div
              className={`text-sm mt-1 ${
                msg.role === "user" ? "text-zinc-200" : "text-zinc-400"
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isProcessing && (
          <div className="text-xs text-indigo-400">Thinking...</div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className="p-3 border-t border-zinc-800">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
            placeholder="Describe a change..."
            disabled={isProcessing}
            className="flex-1 bg-zinc-800 text-sm text-zinc-200 px-3 py-2 rounded-lg border border-zinc-700 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={isProcessing || !input.trim()}
            className="px-3 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-500 disabled:opacity-50 transition-colors"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

function buildContext(
  message: string,
  projectConfig: ReturnType<typeof useProjectStore.getState>["config"],
  selectedIds: string[]
): string {
  let context = message;
  if (projectConfig) {
    context += `\n[Project: ${projectConfig.name}]`;
  }
  if (selectedIds.length > 0) {
    context += `\n[Selected: ${selectedIds.length} component(s)]`;
  }
  return context;
}

function generateLocalResponse(context: string): {
  message: string;
  actions: AIAction[];
} {
  const lower = context.toLowerCase();

  if (lower.includes("install") || lower.includes("add package")) {
    const match = context.match(/install\s+(\S+)/i);
    const pkg = match?.[1] ?? "package-name";
    return {
      message: `I can install \`${pkg}\`. Check the Actions tab to approve.`,
      actions: [
        {
          id: nanoid(),
          type: "package_install",
          description: `Install ${pkg}`,
          command: `npm install ${pkg}`,
          status: "proposed",
          timestamp: Date.now(),
          triggeredBy: "chat",
        },
      ],
    };
  }

  return {
    message:
      "I can help with UI changes, debugging, and package management. " +
      "Select a component on the canvas and describe what you'd like to change.",
    actions: [],
  };
}
