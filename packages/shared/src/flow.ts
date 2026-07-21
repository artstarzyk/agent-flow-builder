import { z } from "zod";

/**
 * Node types supported by the flow graph. `message` auto-advances; `classify`
 * waits for one user message and routes on the classified intent; `answer`
 * drafts a KB-grounded reply; `escalate` is terminal — it summarizes the
 * conversation for human handoff and ends it.
 */
export const NodeTypeSchema = z.enum([
  "message",
  "classify",
  "answer",
  "escalate",
]);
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
 * Config for an Answer node. The node waits for one user question, then drafts a
 * reply from the global FAQ knowledge base (passed as LLM context) and advances
 * along its single outgoing edge. The KB is app-global, not per-node, so the
 * node itself carries no configuration — the empty object keeps it a first-class
 * member of the discriminated union and leaves room for future per-node options.
 */
export const AnswerNodeDataSchema = z.object({});
export type AnswerNodeData = z.infer<typeof AnswerNodeDataSchema>;

/**
 * Config for an Escalate node. Terminal: on entry the runtime asks the
 * `LlmProvider` to summarize the conversation so far, streams that summary as the
 * final bot message, and moves the conversation to a terminal "escalated" state
 * (further user messages rejected). It carries no configuration and expects no
 * outgoing edges — the empty object keeps it a first-class union member.
 */
export const EscalateNodeDataSchema = z.object({});
export type EscalateNodeData = z.infer<typeof EscalateNodeDataSchema>;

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
  z.object({
    id: z.string().min(1),
    type: z.literal("answer"),
    position: PositionSchema,
    data: AnswerNodeDataSchema,
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal("escalate"),
    position: PositionSchema,
    data: EscalateNodeDataSchema,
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

/**
 * One entry in the global FAQ knowledge base: a question and its canonical
 * answer. `id` is stable across edits so the editor can key list rows.
 */
export const FaqEntrySchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1, "Question is required"),
  answer: z.string().min(1, "Answer is required"),
});
export type FaqEntry = z.infer<typeof FaqEntrySchema>;

/**
 * The global FAQ knowledge base: app-wide (not per-flow), small enough to pass
 * to the LLM wholesale with no retrieval step. Full-document read/write only.
 */
export const FaqDocumentSchema = z.object({
  entries: z.array(FaqEntrySchema),
});
export type FaqDocument = z.infer<typeof FaqDocumentSchema>;

/**
 * Render the whole KB into the plain-text block an Answer node passes to the LLM
 * as grounding context. Each entry becomes a `Q:`/`A:` pair; the format is
 * stable so `MockLlmProvider` can parse it back deterministically.
 */
export function faqToContext(faq: FaqDocument): string {
  return faq.entries
    .map((entry) => `Q: ${entry.question}\nA: ${entry.answer}`)
    .join("\n\n");
}
