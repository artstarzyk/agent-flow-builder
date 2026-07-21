import { useState } from "react";
import type { EditorNode } from "./flow-model.js";

export interface InspectorProps {
  flowName: string;
  onChangeName: (name: string) => void;
  selectedNode: EditorNode | null;
  onChangeText: (nodeId: string, text: string) => void;
  onChangeLabels: (nodeId: string, labels: string[]) => void;
  onSetStart: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddNode: () => void;
  onAddClassifyNode: () => void;
  onAddAnswerNode: () => void;
  onAddEscalateNode: () => void;
  onSave: () => void;
  saving: boolean;
  saveErrors: string[];
  saved: boolean;
}

/** Editor for a Classify node's intent labels (add/edit/remove). */
function LabelEditor({
  node,
  onChangeLabels,
}: {
  node: EditorNode;
  onChangeLabels: (nodeId: string, labels: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const labels = node.data.labels;

  const addLabel = () => {
    const value = draft.trim();
    if (!value || labels.includes(value)) return;
    onChangeLabels(node.id, [...labels, value]);
    setDraft("");
  };

  return (
    <div>
      <label className="text-xs font-semibold uppercase text-slate-500">
        Intent labels
      </label>
      <p className="mb-1 text-[11px] text-slate-400">
        Each label is a branch handle on the node; wire it, plus the fallback
        handle, to downstream nodes.
      </p>
      <ul className="mb-2 flex flex-col gap-1">
        {labels.length === 0 && (
          <li className="text-xs text-slate-400">No labels yet.</li>
        )}
        {labels.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <input
              className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
              value={label}
              onChange={(e) => {
                const next = [...labels];
                next[i] = e.target.value;
                onChangeLabels(node.id, next);
              }}
            />
            <button
              className="rounded border border-red-300 px-2 py-1 text-xs text-red-600"
              onClick={() =>
                onChangeLabels(
                  node.id,
                  labels.filter((_, j) => j !== i),
                )
              }
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder="Add intent label…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") addLabel();
          }}
        />
        <button
          className="rounded bg-indigo-600 px-2 py-1 text-xs font-medium text-white"
          onClick={addLabel}
        >
          Add
        </button>
      </div>
    </div>
  );
}

export function Inspector(props: InspectorProps) {
  const node = props.selectedNode;
  return (
    <aside className="flex h-full w-80 flex-col gap-4 overflow-y-auto border-l border-slate-200 bg-slate-50 p-4">
      <div>
        <label className="text-xs font-semibold uppercase text-slate-500">
          Flow name
        </label>
        <input
          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
          value={props.flowName}
          onChange={(e) => props.onChangeName(e.target.value)}
        />
      </div>

      <div className="flex gap-2">
        <button
          className="flex-1 rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
          onClick={props.onAddNode}
        >
          + Message
        </button>
        <button
          className="flex-1 rounded bg-indigo-700 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-600"
          onClick={props.onAddClassifyNode}
        >
          + Classify
        </button>
        <button
          className="flex-1 rounded bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-600"
          onClick={props.onAddAnswerNode}
        >
          + Answer
        </button>
        <button
          className="flex-1 rounded bg-amber-700 px-3 py-2 text-sm font-medium text-white hover:bg-amber-600"
          onClick={props.onAddEscalateNode}
        >
          + Escalate
        </button>
      </div>

      <div className="border-t border-slate-200 pt-4">
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Inspector</h2>
        {node ? (
          <div className="flex flex-col gap-3">
            {node.data.nodeType === "classify" ? (
              <LabelEditor node={node} onChangeLabels={props.onChangeLabels} />
            ) : node.data.nodeType === "answer" ? (
              <div>
                <label className="text-xs font-semibold uppercase text-slate-500">
                  Answer node
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Waits for one user question, then drafts a reply from the
                  global FAQ knowledge base and advances along its single
                  outgoing edge. Edit the KB from “FAQ” in the toolbar.
                </p>
              </div>
            ) : node.data.nodeType === "escalate" ? (
              <div>
                <label className="text-xs font-semibold uppercase text-slate-500">
                  Escalate node
                </label>
                <p className="mt-1 text-xs text-slate-500">
                  Terminal. Summarizes the conversation for a human agent,
                  streams that summary as the final message, and ends the chat in
                  an “escalated” state. No outgoing edges.
                </p>
              </div>
            ) : (
              <div>
                <label className="text-xs font-semibold uppercase text-slate-500">
                  Message text
                </label>
                <textarea
                  className="mt-1 h-24 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                  value={node.data.text}
                  onChange={(e) => props.onChangeText(node.id, e.target.value)}
                />
              </div>
            )}
            <div className="flex gap-2">
              <button
                className="flex-1 rounded border border-blue-500 px-2 py-1 text-sm text-blue-600 disabled:opacity-40"
                onClick={() => props.onSetStart(node.id)}
                disabled={node.data.isStart}
              >
                {node.data.isStart ? "★ Start node" : "Set as start"}
              </button>
              <button
                className="rounded border border-red-400 px-2 py-1 text-sm text-red-600"
                onClick={() => props.onDeleteNode(node.id)}
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-400">Select a node to edit it.</p>
        )}
      </div>

      <div className="mt-auto border-t border-slate-200 pt-4">
        {props.saveErrors.length > 0 && (
          <ul className="mb-2 list-disc rounded bg-red-50 px-5 py-2 text-xs text-red-700">
            {props.saveErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        )}
        {props.saved && props.saveErrors.length === 0 && (
          <p className="mb-2 text-xs text-emerald-600">Saved.</p>
        )}
        <button
          className="w-full rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          onClick={props.onSave}
          disabled={props.saving}
        >
          {props.saving ? "Saving…" : "Save flow"}
        </button>
      </div>
    </aside>
  );
}
