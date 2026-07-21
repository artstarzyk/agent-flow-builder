import type { FlowDocument, FlowNode } from "@agent-flow-builder/shared";

/** Synthetic final state reached when the conversation ends cleanly. */
export const DONE_STATE = "__done";
/** Synthetic final state reached when a node fails. */
export const ERROR_STATE = "__error";
/** Synthetic final state reached when an Escalate node hands off to a human. */
export const ESCALATED_STATE = "__escalated";

/** Suffix for a Classify node's synthetic "running the classifier" state. */
export function classifyRunState(nodeId: string): string {
  return `${nodeId}::classify`;
}

/** Suffix for an Answer node's synthetic "drafting the reply" state. */
export function answerRunState(nodeId: string): string {
  return `${nodeId}::answer`;
}

/** Entry action that emits a node-transition frame (drives active-node highlight). */
export interface EmitTransitionAction {
  type: "emitTransition";
  params: { nodeId: string };
}

/** Guard matching the classifier's returned label against a branch. */
export interface MatchesLabelGuard {
  type: "matchesLabel";
  params: { label: string };
}

/** A post-`runNode` transition. A missing `guard` is an unconditional route. */
export interface CompiledTransition {
  target: string;
  guard?: MatchesLabelGuard;
}

export interface CompiledInvoke {
  src: "runNode";
  input: { node: FlowNode };
  /** Single object for auto-advance nodes; ordered array for guarded routing. */
  onDone: CompiledTransition | CompiledTransition[];
  onError: { target: string };
}

export interface CompiledState {
  entry?: EmitTransitionAction;
  invoke?: CompiledInvoke;
  /** Present on Classify nodes: wait for one user message, then run the classifier. */
  on?: { USER_MESSAGE: { target: string } };
  type?: "final";
}

/**
 * Output of {@link compileFlow}: a plain object consumable by XState's
 * `createMachine`, and directly assertable in tests without spinning up an actor.
 */
export interface CompiledFlow {
  id: string;
  initial: string;
  states: Record<string, CompiledState>;
}

/**
 * Translate a validated flow document into an XState machine config.
 *
 * Every node's state emits a node-transition on entry (for highlighting). A
 * Message node then invokes `runNode` and auto-advances along its single
 * outgoing edge. A Classify node waits for one user message, then invokes
 * `runNode` (which returns the classified label) and routes to the edge whose
 * label matches — falling through to the mandatory fallback edge when nothing
 * matches. An Answer node also waits for one user message, then drafts a reply
 * from the FAQ KB and auto-advances along its single edge. An Escalate node is
 * terminal: it summarizes the conversation on entry, then lands in
 * {@link ESCALATED_STATE}. Any other node with no outgoing edge routes to
 * {@link DONE_STATE} (any node type may be terminal). Pure and side-effect free.
 */
export function compileFlow(flow: FlowDocument): CompiledFlow {
  const states: Record<string, CompiledState> = {};

  for (const node of flow.nodes) {
    const outgoing = flow.edges.filter((edge) => edge.source === node.id);

    if (node.type === "classify") {
      const runState = classifyRunState(node.id);
      const fallbackTarget =
        outgoing.find((edge) => edge.isFallback)?.target ?? DONE_STATE;

      // One guarded route per label that has a wired (non-fallback) edge, in
      // label order, with the unconditional fallback last.
      const routes: CompiledTransition[] = [];
      for (const label of node.data.labels) {
        const edge = outgoing.find((e) => !e.isFallback && e.label === label);
        if (edge) {
          routes.push({
            target: edge.target,
            guard: { type: "matchesLabel", params: { label } },
          });
        }
      }
      routes.push({ target: fallbackTarget });

      // The waiting state has no invoke, so its entry action fires normally and
      // highlights the node while it waits for the user's message. `runNode`
      // (invoked in the run state) then does the classification silently.
      states[node.id] = {
        entry: { type: "emitTransition", params: { nodeId: node.id } },
        on: { USER_MESSAGE: { target: runState } },
      };
      states[runState] = {
        invoke: {
          src: "runNode",
          input: { node },
          onDone: routes,
          onError: { target: ERROR_STATE },
        },
      };
      continue;
    }

    if (node.type === "escalate") {
      // Terminal: on entry, `runNode` requests a summary of the conversation so
      // far and streams it as the final bot message, then the machine lands in
      // the dedicated ESCALATED_STATE (distinct from a clean DONE_STATE, so the
      // runtime can emit an `escalated` frame and reject further input).
      states[node.id] = {
        invoke: {
          src: "runNode",
          input: { node },
          onDone: { target: ESCALATED_STATE },
          onError: { target: ERROR_STATE },
        },
      };
      continue;
    }

    if (node.type === "answer") {
      // Like Classify, an Answer node waits for exactly one user message (the
      // question) before running. Unlike Classify, it then auto-advances along
      // its single outgoing edge — no guarded routing. The waiting state's entry
      // action highlights the node while it waits; the run state drafts and
      // streams the reply.
      const runState = answerRunState(node.id);
      const target = outgoing[0]?.target ?? DONE_STATE;
      states[node.id] = {
        entry: { type: "emitTransition", params: { nodeId: node.id } },
        on: { USER_MESSAGE: { target: runState } },
      };
      states[runState] = {
        invoke: {
          src: "runNode",
          input: { node },
          onDone: { target },
          onError: { target: ERROR_STATE },
        },
      };
      continue;
    }

    // Message (and any future auto-advance node): run, then take the single
    // edge. `runNode` emits the node-transition itself so the highlight lands
    // before the streamed tokens (XState runs invoked actors before entry
    // actions, so an entry action can't guarantee that ordering here).
    const target = outgoing[0]?.target ?? DONE_STATE;
    states[node.id] = {
      invoke: {
        src: "runNode",
        input: { node },
        onDone: { target },
        onError: { target: ERROR_STATE },
      },
    };
  }

  states[DONE_STATE] = { type: "final" };
  states[ERROR_STATE] = { type: "final" };
  states[ESCALATED_STATE] = { type: "final" };

  return {
    id: flow.id,
    initial: flow.startNodeId,
    states,
  };
}
