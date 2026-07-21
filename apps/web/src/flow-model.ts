import type { Edge, Node } from "@xyflow/react";
import type {
  FlowDocument,
  FlowNode,
  NodeType,
} from "@agent-flow-builder/shared";

/**
 * Data carried by a React Flow node in the editor. A single flat shape holds
 * both node kinds: `text` is used by Message nodes, `labels` by Classify nodes.
 */
export interface EditorNodeData extends Record<string, unknown> {
  nodeType: NodeType;
  text: string;
  labels: string[];
  isStart: boolean;
  isActive: boolean;
}

export type EditorNode = Node<EditorNodeData>;
export type EditorEdge = Edge;

/** sourceHandle id prefix identifying a Classify branch edge for a given label. */
const BRANCH_PREFIX = "branch:";
/** sourceHandle id marking a Classify node's mandatory fallback edge. */
const FALLBACK_HANDLE = "fallback";

/** Convert a persisted flow document into React Flow nodes/edges. */
export function toReactFlow(flow: FlowDocument): {
  nodes: EditorNode[];
  edges: EditorEdge[];
} {
  const nodes: EditorNode[] = flow.nodes.map((node) => ({
    id: node.id,
    type: node.type,
    position: node.position,
    data: {
      nodeType: node.type,
      text: node.type === "message" ? node.data.text : "",
      labels: node.type === "classify" ? node.data.labels : [],
      isStart: node.id === flow.startNodeId,
      isActive: false,
    },
  }));
  const edges: EditorEdge[] = flow.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    // Restore which Classify branch this edge belongs to, so the handle it hangs
    // off of and its visible label survive a round-trip.
    sourceHandle: edge.isFallback
      ? FALLBACK_HANDLE
      : edge.label
        ? `${BRANCH_PREFIX}${edge.label}`
        : null,
    label: edge.isFallback ? "fallback" : edge.label,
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
    nodes: opts.nodes.map((node): FlowNode => {
      const position = { x: node.position.x, y: node.position.y };
      switch (node.data.nodeType) {
        case "classify":
          return {
            id: node.id,
            type: "classify",
            position,
            data: { labels: node.data.labels },
          };
        case "answer":
          return { id: node.id, type: "answer", position, data: {} };
        case "escalate":
          return { id: node.id, type: "escalate", position, data: {} };
        default:
          return {
            id: node.id,
            type: "message",
            position,
            data: { text: node.data.text },
          };
      }
    }),
    edges: opts.edges.map((edge) => {
      const base = { id: edge.id, source: edge.source, target: edge.target };
      const handle = edge.sourceHandle ?? undefined;
      if (handle === FALLBACK_HANDLE) return { ...base, isFallback: true };
      if (handle?.startsWith(BRANCH_PREFIX)) {
        return { ...base, label: handle.slice(BRANCH_PREFIX.length) };
      }
      return base;
    }),
  };
}
