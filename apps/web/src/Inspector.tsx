import type { EditorNode } from "./flow-model.js";

export interface InspectorProps {
  flowName: string;
  onChangeName: (name: string) => void;
  selectedNode: EditorNode | null;
  onChangeText: (nodeId: string, text: string) => void;
  onSetStart: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onAddNode: () => void;
  onSave: () => void;
  saving: boolean;
  saveErrors: string[];
  saved: boolean;
}

export function Inspector(props: InspectorProps) {
  const node = props.selectedNode;
  return (
    <aside className="flex h-full w-80 flex-col gap-4 border-l border-slate-200 bg-slate-50 p-4">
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

      <button
        className="rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700"
        onClick={props.onAddNode}
      >
        + Add message node
      </button>

      <div className="border-t border-slate-200 pt-4">
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Inspector</h2>
        {node ? (
          <div className="flex flex-col gap-3">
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
