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

function MessageNode({ data, selected }: NodeProps<EditorNode>) {
  const border = data.isActive
    ? "border-emerald-500 ring-2 ring-emerald-400"
    : selected
      ? "border-blue-500"
      : "border-slate-300";
  return (
    <div
      className={`rounded-lg border-2 bg-white px-3 py-2 shadow-sm min-w-[160px] max-w-[220px] ${border}`}
    >
      <Handle type="target" position={Position.Top} />
      <div className="mb-1 flex items-center gap-2">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          Message
        </span>
        {data.isStart && (
          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
            ▶ start
          </span>
        )}
      </div>
      <p className="truncate text-sm text-slate-700">{data.text || "(empty)"}</p>
      <Handle type="source" position={Position.Bottom} />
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
  const nodeTypes = useMemo<NodeTypes>(() => ({ message: MessageNode }), []);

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
