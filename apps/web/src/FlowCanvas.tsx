import { useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import type { EditorEdge, EditorNode } from "./flow-model.js";

/** Shared visual chrome: active highlight beats selection beats resting border. */
function nodeBorder(isActive: boolean, selected: boolean): string {
  if (isActive) return "border-emerald-500 ring-2 ring-emerald-400";
  if (selected) return "border-blue-500";
  return "border-slate-300";
}

function StartBadge() {
  return (
    <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
      ▶ start
    </span>
  );
}

function TypeBadge({ label }: { label: string }) {
  return (
    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
      {label}
    </span>
  );
}

function MessageNode({ data, selected }: NodeProps<EditorNode>) {
  return (
    <div
      data-node-type="message"
      className={`rounded-lg border-2 bg-white px-3 py-2 shadow-sm min-w-[160px] max-w-[220px] ${nodeBorder(data.isActive, selected)}`}
    >
      <Handle type="target" position={Position.Top} />
      <div className="mb-1 flex items-center gap-2">
        <TypeBadge label="Message" />
        {data.isStart && <StartBadge />}
      </div>
      <p className="truncate text-sm text-slate-700">{data.text || "(empty)"}</p>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function AnswerNode({ data, selected }: NodeProps<EditorNode>) {
  // Waits for one user question, drafts a reply from the global FAQ KB, then
  // advances along its single outgoing edge — so plain target/source handles.
  return (
    <div
      data-node-type="answer"
      className={`rounded-lg border-2 bg-white px-3 py-2 shadow-sm min-w-[160px] max-w-[220px] ${nodeBorder(data.isActive, selected)}`}
    >
      <Handle type="target" position={Position.Top} />
      <div className="mb-1 flex items-center gap-2">
        <TypeBadge label="Answer" />
        {data.isStart && <StartBadge />}
      </div>
      <p className="text-xs text-slate-500">Answers from the FAQ knowledge base</p>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

function EscalateNode({ data, selected }: NodeProps<EditorNode>) {
  // Terminal handoff node: summarizes the conversation and ends it, so it has a
  // target handle but no source handle (no outgoing edges).
  return (
    <div
      data-node-type="escalate"
      className={`rounded-lg border-2 bg-white px-3 py-2 shadow-sm min-w-[160px] max-w-[220px] ${nodeBorder(data.isActive, selected)}`}
    >
      <Handle type="target" position={Position.Top} />
      <div className="mb-1 flex items-center gap-2">
        <TypeBadge label="Escalate" />
        {data.isStart && <StartBadge />}
      </div>
      <p className="text-xs text-slate-500">
        Summarizes the chat and hands off to a human
      </p>
    </div>
  );
}

function ClassifyNode({ data, selected }: NodeProps<EditorNode>) {
  // One source handle per intent label, plus a distinct fallback handle. The
  // edge dragged from a handle records which branch it routes (via sourceHandle).
  const handles = [
    ...data.labels.map((label) => ({ id: `branch:${label}`, label })),
    { id: "fallback", label: "fallback" },
  ];
  return (
    <div
      data-node-type="classify"
      className={`rounded-lg border-2 bg-white px-3 pt-2 pb-6 shadow-sm min-w-[180px] max-w-[240px] ${nodeBorder(data.isActive, selected)}`}
    >
      <Handle type="target" position={Position.Top} />
      <div className="mb-1 flex items-center gap-2">
        <TypeBadge label="Classify" />
        {data.isStart && <StartBadge />}
      </div>
      {data.labels.length === 0 ? (
        <p className="text-xs italic text-slate-400">No intents yet</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {data.labels.map((label) => (
            <span
              key={label}
              className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700"
            >
              {label}
            </span>
          ))}
        </div>
      )}
      {handles.map((handle, i) => (
        <Handle
          key={handle.id}
          type="source"
          id={handle.id}
          position={Position.Bottom}
          style={{ left: `${((i + 1) / (handles.length + 1)) * 100}%` }}
          className={handle.id === "fallback" ? "!bg-amber-500" : "!bg-indigo-500"}
        />
      ))}
    </div>
  );
}

export interface FlowCanvasProps {
  nodes: EditorNode[];
  edges: EditorEdge[];
  onNodesChange: (changes: NodeChange<EditorNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<EditorEdge>[]) => void;
  onConnect: (connection: Connection) => void;
  onSelectNode: (nodeId: string | null) => void;
}

export function FlowCanvas(props: FlowCanvasProps) {
  const nodeTypes = useMemo<NodeTypes>(
    () => ({
      message: MessageNode,
      classify: ClassifyNode,
      answer: AnswerNode,
      escalate: EscalateNode,
    }),
    [],
  );

  return (
    <ReactFlow
      nodes={props.nodes}
      edges={props.edges}
      nodeTypes={nodeTypes}
      onNodesChange={props.onNodesChange}
      onEdgesChange={props.onEdgesChange}
      onConnect={props.onConnect}
      onSelectionChange={({ nodes }) =>
        props.onSelectNode(nodes[0]?.id ?? null)
      }
      fitView
    >
      <Background />
      <Controls />
    </ReactFlow>
  );
}
