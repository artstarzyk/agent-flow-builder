import { z } from "zod";

/**
 * Node types supported by the flow graph. `message` auto-advances; `classify`
 * waits for one user message and routes on the classified intent. Later tickets
 * extend this union with answer/escalate.
 */
export const NodeTypeSchema = z.enum(["message", "classify"]);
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
 * Config for a Classify node: the intent labels the bot routes on. At least one
 * label is required. Each label maps to an outgoing edge (via the edge's
 * `label`); a mandatory fallback edge (validated at the document level) catches
 * any unmatched or off-schema classification so the flow can never dead-end.
 */
export const ClassifyNodeDataSchema = z.object({
  labels: z
    .array(z.string().min(1, "Intent labels cannot be empty"))
    .min(1, "A Classify node needs at least one intent label"),
});
export type ClassifyNodeData = z.infer<typeof ClassifyNodeDataSchema>;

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
  z.object({
    id: z.string().min(1),
    type: z.literal("classify"),
    position: PositionSchema,
    data: ClassifyNodeDataSchema,
  }),
]);
export type FlowNode = z.infer<typeof FlowNodeSchema>;

/**
 * A directed edge between two nodes. For edges leaving a Classify node, `label`
 * names the intent branch and `isFallback` marks the single mandatory catch-all
 * edge. Plain (e.g. Message) edges carry neither.
 */
export const FlowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  /** Intent label this edge routes, for edges leaving a Classify node. */
  label: z.string().optional(),
  /** Marks the Classify node's mandatory catch-all edge. */
  isFallback: z.boolean().optional(),
});
export type FlowEdge = z.infer<typeof FlowEdgeSchema>;

/**
 * A complete flow document: the single source of truth persisted server-side and
 * reloaded by the editor on mount. `startNodeId` is explicit, never inferred.
 */
export const FlowDocumentSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    nodes: z.array(FlowNodeSchema),
    edges: z.array(FlowEdgeSchema),
    startNodeId: z.string().min(1),
  })
  .superRefine((flow, ctx) => {
    // Every Classify node must have exactly one outgoing fallback edge, so an
    // unmatched intent can never dead-end the conversation.
    flow.nodes.forEach((node, index) => {
      if (node.type !== "classify") return;
      const fallbackEdges = flow.edges.filter(
        (edge) => edge.source === node.id && edge.isFallback,
      );
      if (fallbackEdges.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["nodes", index],
          message: `Classify node "${node.id}" requires a fallback edge`,
        });
      } else if (fallbackEdges.length > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["nodes", index],
          message: `Classify node "${node.id}" has more than one fallback edge`,
        });
      }
    });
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
