import { describe, expect, it } from "vitest";
import type { FlowDocument } from "@agent-flow-builder/shared";
import { compileFlow, DONE_STATE, ERROR_STATE } from "./compile.js";

function messageNode(id: string, text: string): FlowDocument["nodes"][number] {
  return { id, type: "message", position: { x: 0, y: 0 }, data: { text } };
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
    expect(compiled.states["a"]?.invoke?.onDone.target).toBe("b");
    expect(compiled.states["a"]?.invoke?.src).toBe("runNode");
    expect(compiled.states["a"]?.invoke?.input.node.id).toBe("a");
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
    expect(compiled.states["a"]?.invoke?.onDone.target).toBe(DONE_STATE);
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
});
