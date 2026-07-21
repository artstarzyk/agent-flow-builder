import { describe, expect, it } from "vitest";
import type { FlowDocument } from "@agent-flow-builder/shared";
import {
  answerRunState,
  classifyRunState,
  compileFlow,
  DONE_STATE,
  ERROR_STATE,
  ESCALATED_STATE,
  type CompiledTransition,
} from "./compile.js";

function messageNode(id: string, text: string): FlowDocument["nodes"][number] {
  return { id, type: "message", position: { x: 0, y: 0 }, data: { text } };
}

function classifyNode(
  id: string,
  labels: string[],
): FlowDocument["nodes"][number] {
  return { id, type: "classify", position: { x: 0, y: 0 }, data: { labels } };
}

function answerNode(id: string): FlowDocument["nodes"][number] {
  return { id, type: "answer", position: { x: 0, y: 0 }, data: {} };
}

function escalateNode(id: string): FlowDocument["nodes"][number] {
  return { id, type: "escalate", position: { x: 0, y: 0 }, data: {} };
}

/** Narrow a possibly-array `onDone` to a single transition. */
function single(
  onDone: CompiledTransition | CompiledTransition[],
): CompiledTransition {
  if (Array.isArray(onDone)) throw new Error("expected a single transition");
  return onDone;
}

/** Narrow a possibly-single `onDone` to the ordered transition array. */
function routes(
  onDone: CompiledTransition | CompiledTransition[],
): CompiledTransition[] {
  if (!Array.isArray(onDone)) throw new Error("expected transition array");
  return onDone;
}

describe("compileFlow", () => {
  it("uses the explicit startNodeId as the machine's initial state", () => {
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "b",
      nodes: [messageNode("a", "A"), messageNode("b", "B")],
      edges: [],
    };
    const compiled = compileFlow(flow);
    expect(compiled.initial).toBe("b");
  });

  it("chains message nodes along their single outgoing edge", () => {
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "a",
      nodes: [messageNode("a", "A"), messageNode("b", "B")],
      edges: [{ id: "e", source: "a", target: "b" }],
    };
    const compiled = compileFlow(flow);
    const invoke = compiled.states["a"]?.invoke;
    expect(single(invoke!.onDone).target).toBe("b");
    expect(invoke?.src).toBe("runNode");
    expect(invoke?.input.node.id).toBe("a");
  });

  it("routes a terminal node (no outgoing edge) to the done state", () => {
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "a",
      nodes: [messageNode("a", "A")],
      edges: [],
    };
    const compiled = compileFlow(flow);
    expect(single(compiled.states["a"]!.invoke!.onDone).target).toBe(DONE_STATE);
    expect(compiled.states[DONE_STATE]?.type).toBe("final");
    expect(compiled.states[ERROR_STATE]?.type).toBe("final");
  });

  it("points node failures at the error state", () => {
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "a",
      nodes: [messageNode("a", "A")],
      edges: [],
    };
    const compiled = compileFlow(flow);
    expect(compiled.states["a"]?.invoke?.onError.target).toBe(ERROR_STATE);
  });

  describe("answer nodes", () => {
    it("waits for a user message, then runs and auto-advances on its single edge", () => {
      const flow: FlowDocument = {
        id: "f",
        name: "f",
        startNodeId: "ask",
        nodes: [answerNode("ask"), messageNode("bye", "Bye")],
        edges: [{ id: "e", source: "ask", target: "bye" }],
      };
      const compiled = compileFlow(flow);

      // The waiting state highlights itself on entry and does not invoke — it
      // only transitions once the user's question arrives.
      const waiting = compiled.states["ask"];
      expect(waiting?.invoke).toBeUndefined();
      expect(waiting?.entry).toEqual({
        type: "emitTransition",
        params: { nodeId: "ask" },
      });
      expect(waiting?.on?.USER_MESSAGE.target).toBe(answerRunState("ask"));

      // The run state drafts the reply, then auto-advances (single transition).
      const run = compiled.states[answerRunState("ask")];
      expect(run?.invoke?.src).toBe("runNode");
      expect(single(run!.invoke!.onDone).target).toBe("bye");
      expect(run?.invoke?.onError.target).toBe(ERROR_STATE);
    });

    it("routes a terminal answer node to the done state", () => {
      const flow: FlowDocument = {
        id: "f",
        name: "f",
        startNodeId: "ask",
        nodes: [answerNode("ask")],
        edges: [],
      };
      const run = compileFlow(flow).states[answerRunState("ask")];
      expect(single(run!.invoke!.onDone).target).toBe(DONE_STATE);
    });
  });

  describe("escalate nodes", () => {
    it("runs on entry and lands in the terminal escalated state", () => {
      const flow: FlowDocument = {
        id: "f",
        name: "f",
        startNodeId: "greet",
        nodes: [messageNode("greet", "Hi"), escalateNode("esc")],
        edges: [{ id: "e", source: "greet", target: "esc" }],
      };
      const compiled = compileFlow(flow);

      // Auto-runs on entry (no waiting state), summarizes, then goes terminal.
      const state = compiled.states["esc"];
      expect(state?.invoke?.src).toBe("runNode");
      expect(single(state!.invoke!.onDone).target).toBe(ESCALATED_STATE);
      expect(state?.invoke?.onError.target).toBe(ERROR_STATE);
      expect(compiled.states[ESCALATED_STATE]?.type).toBe("final");
    });

    it("can be the start node (a flow that immediately escalates)", () => {
      const flow: FlowDocument = {
        id: "f",
        name: "f",
        startNodeId: "esc",
        nodes: [escalateNode("esc")],
        edges: [],
      };
      const compiled = compileFlow(flow);
      expect(compiled.initial).toBe("esc");
      expect(single(compiled.states["esc"]!.invoke!.onDone).target).toBe(
        ESCALATED_STATE,
      );
    });
  });

  describe("classify nodes", () => {
    // Message → Classify → (refund | billing) + fallback.
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "start",
      nodes: [
        messageNode("start", "Hi"),
        classifyNode("c", ["refund", "billing"]),
        messageNode("refundNode", "Refunds"),
        messageNode("billingNode", "Billing"),
        messageNode("fallbackNode", "Human"),
      ],
      edges: [
        { id: "e0", source: "start", target: "c" },
        { id: "e1", source: "c", target: "refundNode", label: "refund" },
        { id: "e2", source: "c", target: "billingNode", label: "billing" },
        { id: "e3", source: "c", target: "fallbackNode", isFallback: true },
      ],
    };

    it("waits for a user message before running the classifier", () => {
      const compiled = compileFlow(flow);
      const state = compiled.states["c"];
      // The waiting state does not invoke — it only transitions on input, and
      // highlights itself on entry.
      expect(state?.invoke).toBeUndefined();
      expect(state?.entry).toEqual({
        type: "emitTransition",
        params: { nodeId: "c" },
      });
      expect(state?.on?.USER_MESSAGE.target).toBe(classifyRunState("c"));
    });

    it("compiles one guarded route per wired label plus a fallback last", () => {
      const compiled = compileFlow(flow);
      const routed = routes(
        compiled.states[classifyRunState("c")]!.invoke!.onDone,
      );
      expect(routed).toEqual([
        {
          target: "refundNode",
          guard: { type: "matchesLabel", params: { label: "refund" } },
        },
        {
          target: "billingNode",
          guard: { type: "matchesLabel", params: { label: "billing" } },
        },
        { target: "fallbackNode" },
      ]);
    });

    it("routes an unwired label straight to the fallback", () => {
      // "billing" has no edge, so only "refund" gets a guarded route.
      const partial: FlowDocument = {
        ...flow,
        edges: [
          { id: "e0", source: "start", target: "c" },
          { id: "e1", source: "c", target: "refundNode", label: "refund" },
          { id: "e3", source: "c", target: "fallbackNode", isFallback: true },
        ],
      };
      const routed = routes(
        compileFlow(partial).states[classifyRunState("c")]!.invoke!.onDone,
      );
      expect(routed.map((r) => r.target)).toEqual(["refundNode", "fallbackNode"]);
      expect(routed.at(-1)?.guard).toBeUndefined();
    });

    it("falls back to the done state when no fallback edge exists", () => {
      const noFallback: FlowDocument = {
        ...flow,
        edges: [
          { id: "e0", source: "start", target: "c" },
          { id: "e1", source: "c", target: "refundNode", label: "refund" },
        ],
      };
      const routed = routes(
        compileFlow(noFallback).states[classifyRunState("c")]!.invoke!.onDone,
      );
      expect(routed.at(-1)).toEqual({ target: DONE_STATE });
    });
  });
});
