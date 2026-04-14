/**
 * ActionReviewer — Review and approve/reject AI-proposed actions
 */

import { useAIStore } from "@/stores";
import * as ipc from "@/lib/ipc";

export function ActionReviewer() {
  const actionLedger = useAIStore((s) => s.actionLedger);
  const updateActionStatus = useAIStore((s) => s.updateActionStatus);
  const revertAction = useAIStore((s) => s.revertAction);

  const handleApprove = async (actionId: string) => {
    const action = actionLedger.find((a) => a.id === actionId);
    if (!action) return;

    updateActionStatus(actionId, "approved");

    try {
      const result = await ipc.executeAIAction({ action });
      updateActionStatus(actionId, "executed", result.result);
    } catch (err) {
      updateActionStatus(actionId, "proposed", {
        success: false,
        error: String(err),
      });
    }
  };

  const handleReject = (actionId: string) => {
    updateActionStatus(actionId, "rejected");
  };

  const handleRevert = async (actionId: string) => {
    try {
      await ipc.revertAIAction({ actionId });
      revertAction(actionId);
    } catch (err) {
      console.error("Revert failed:", err);
    }
  };

  if (actionLedger.length === 0) {
    return (
      <div className="p-4 text-sm text-zinc-500">
        No AI actions to review yet.
      </div>
    );
  }

  return (
    <div className="p-3 space-y-2">
      {actionLedger.map((action) => (
        <div
          key={action.id}
          className="bg-zinc-800 rounded-lg p-3 border border-zinc-700"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-mono text-zinc-400">
              {action.type}
            </span>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                action.status === "executed"
                  ? "bg-green-900 text-green-300"
                  : action.status === "rejected"
                    ? "bg-red-900 text-red-300"
                    : action.status === "reverted"
                      ? "bg-yellow-900 text-yellow-300"
                      : "bg-zinc-700 text-zinc-300"
              }`}
            >
              {action.status}
            </span>
          </div>
          <p className="text-sm text-zinc-300 mb-2">{action.description}</p>
          {action.command && (
            <pre className="text-xs bg-zinc-900 p-2 rounded font-mono text-zinc-400 mb-2 overflow-x-auto">
              $ {action.command}
            </pre>
          )}

          {action.status === "proposed" && (
            <div className="flex gap-2">
              <button
                onClick={() => handleApprove(action.id)}
                className="text-xs px-3 py-1 bg-green-700 text-white rounded hover:bg-green-600 transition-colors"
              >
                Approve
              </button>
              <button
                onClick={() => handleReject(action.id)}
                className="text-xs px-3 py-1 bg-zinc-700 text-zinc-300 rounded hover:bg-zinc-600 transition-colors"
              >
                Reject
              </button>
            </div>
          )}
          {action.status === "executed" && (
            <button
              onClick={() => handleRevert(action.id)}
              className="text-xs px-3 py-1 bg-yellow-800 text-yellow-200 rounded hover:bg-yellow-700 transition-colors"
            >
              Revert
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
