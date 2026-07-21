import { z } from "zod";

/**
 * Node types supported by the flow graph. Only `message` is implemented in the
 * walking skeleton; later tickets extend this union with classify/answer/escalate.
 */
export const NodeTypeSchema = z.enum(["message"]);
export type NodeType = z.infer<typeof NodeTypeSchema>;

/** Canvas position for a node, as stored/round-tripped by the editor. */
export const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type Position = z.infer<typeof PositionSchema>;

/** Config for a Message node: fixed text that is emitted, then auto-advances. */
export const MessageNodeDataSchema = z.object({
  text: z.string().min(1, "Message text is required"),
});
export type MessageNodeData = z.infer<typeof MessageNodeDataSchema>;

/**
 * A flow node. Discriminated union on `type` so future node types can be added
 * without changing the surrounding graph schema.
 */
export const FlowNodeSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1),
    type: z.literal("message"),
    position: PositionSchema,
    data: MessageNodeDataSchema,
  }),
]);
export type FlowNode = z.infer<typeof FlowNodeSchema>;

/** A directed edge between two nodes. */
export const FlowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  /** Optional label — used by Classify nodes in later tickets to name branches. */
  label: z.string().optional(),
});
export type FlowEdge = z.infer<typeof FlowEdgeSchema>;

/**
 * A complete flow document: the single source of truth persisted server-side and
 * reloaded by the editor on mount. `startNodeId` is explicit, never inferred.
 */
export const FlowDocumentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nodes: z.array(FlowNodeSchema),
  edges: z.array(FlowEdgeSchema),
  startNodeId: z.string().min(1),
});
export type FlowDocument = z.infer<typeof FlowDocumentSchema>;

/**
 * Structural validation beyond the Zod schema: the start node must exist and
 * every node must be reachable from it. Returns a list of human-readable errors
 * (empty when the flow is valid). Shared so the editor's save-block and the
 * server's POST /flows guard can never drift apart.
 */
export function findFlowStructureErrors(flow: FlowDocument): string[] {
  const errors: string[] = [];
  const nodeIds = new Set(flow.nodes.map((n) => n.id));

  if (flow.nodes.length === 0) {
    errors.push("Flow has no nodes.");
    return errors;
  }

  if (!nodeIds.has(flow.startNodeId)) {
    errors.push(`Start node "${flow.startNodeId}" does not exist.`);
    return errors;
  }

  // BFS from the start node across outgoing edges.
  const adjacency = new Map<string, string[]>();
  for (const edge of flow.edges) {
    const list = adjacency.get(edge.source) ?? [];
    list.push(edge.target);
    adjacency.set(edge.source, list);
  }

  const reachable = new Set<string>([flow.startNodeId]);
  const queue = [flow.startNodeId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of adjacency.get(current) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }

  for (const node of flow.nodes) {
    if (!reachable.has(node.id)) {
      errors.push(`Node "${node.id}" is unreachable from the start node.`);
    }
  }

  return errors;
}
