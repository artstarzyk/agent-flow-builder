import type { Edge, Node } from "@xyflow/react";
import type { FlowDocument } from "@agent-flow-builder/shared";

/** Data carried by a React Flow node in the editor. */
export interface EditorNodeData extends Record<string, unknown> {
  text: string;
  isStart: boolean;
  isActive: boolean;
}

export type EditorNode = Node<EditorNodeData, "message">;
export type EditorEdge = Edge;

/** Convert a persisted flow document into React Flow nodes/edges. */
export function toReactFlow(flow: FlowDocument): {
  nodes: EditorNode[];
  edges: EditorEdge[];
} {
  const nodes: EditorNode[] = flow.nodes.map((node) => ({
    id: node.id,
    type: "message",
    position: node.position,
    data: {
      text: node.data.text,
      isStart: node.id === flow.startNodeId,
      isActive: false,
    },
  }));
  const edges: EditorEdge[] = flow.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
  }));
  return { nodes, edges };
}

/** Rebuild a flow document from the current editor state. */
export function toFlowDocument(opts: {
  id: string;
  name: string;
  startNodeId: string;
  nodes: EditorNode[];
  edges: EditorEdge[];
}): FlowDocument {
  return {
    id: opts.id,
    name: opts.name,
    startNodeId: opts.startNodeId,
    nodes: opts.nodes.map((node) => ({
      id: node.id,
      type: "message",
      position: { x: node.position.x, y: node.position.y },
      data: { text: node.data.text },
    })),
    edges: opts.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
    })),
  };
}
