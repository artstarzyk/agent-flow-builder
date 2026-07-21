import type { FlowDocument, FlowNode } from "@agent-flow-builder/shared";

/** Synthetic final state reached when the conversation ends cleanly. */
export const DONE_STATE = "__done";
/** Synthetic final state reached when a node fails. */
export const ERROR_STATE = "__error";

export interface CompiledInvoke {
  src: "runNode";
  input: { node: FlowNode };
  onDone: { target: string };
  onError: { target: string };
}

export interface CompiledState {
  invoke?: CompiledInvoke;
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
 * Each node becomes a state that invokes the `runNode` actor (which emits the
 * node's output). On completion it advances along the node's single outgoing
 * edge, or to {@link DONE_STATE} if the node is terminal (any node type may be
 * terminal — not just Escalate). Pure and side-effect free.
 */
export function compileFlow(flow: FlowDocument): CompiledFlow {
  const states: Record<string, CompiledState> = {};

  for (const node of flow.nodes) {
    const outgoing = flow.edges.filter((edge) => edge.source === node.id);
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

  return {
    id: flow.id,
    initial: flow.startNodeId,
    states,
  };
}
