import { describe, expect, it } from "vitest";
import {
  ClientFrameSchema,
  FlowDocumentSchema,
  ServerFrameSchema,
  SHARED_PACKAGE_NAME,
  type FlowDocument,
} from "./index.js";

describe("shared package scaffold", () => {
  it("exposes a package name constant", () => {
    expect(SHARED_PACKAGE_NAME).toBe("@agent-flow-builder/shared");
  });
});

const sampleFlow: FlowDocument = {
  id: "flow-1",
  name: "Greeting",
  startNodeId: "n1",
  nodes: [
    {
      id: "n1",
      type: "message",
      position: { x: 0, y: 0 },
      data: { text: "Hello!" },
    },
    {
      id: "n2",
      type: "message",
      position: { x: 200, y: 0 },
      data: { text: "Goodbye!" },
    },
  ],
  edges: [{ id: "e1", source: "n1", target: "n2" }],
};

describe("FlowDocument schema round-trip", () => {
  it("parses and re-serializes losslessly", () => {
    const parsed = FlowDocumentSchema.parse(sampleFlow);
    const roundTripped = FlowDocumentSchema.parse(
      JSON.parse(JSON.stringify(parsed)),
    );
    expect(roundTripped).toEqual(sampleFlow);
  });

  it("rejects a message node with empty text", () => {
    const bad = {
      ...sampleFlow,
      nodes: [{ ...sampleFlow.nodes[0]!, data: { text: "" } }],
    };
    expect(FlowDocumentSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a flow without a startNodeId", () => {
    const { startNodeId: _drop, ...bad } = sampleFlow;
    void _drop;
    expect(FlowDocumentSchema.safeParse(bad).success).toBe(false);
  });
});

const classifyFlow: FlowDocument = {
  id: "flow-2",
  name: "Routing",
  startNodeId: "n1",
  nodes: [
    { id: "n1", type: "message", position: { x: 0, y: 0 }, data: { text: "Hi" } },
    {
      id: "c1",
      type: "classify",
      position: { x: 0, y: 100 },
      data: { labels: ["refund", "billing"] },
    },
    { id: "a", type: "message", position: { x: 0, y: 200 }, data: { text: "Refunds" } },
    { id: "b", type: "message", position: { x: 100, y: 200 }, data: { text: "Human" } },
  ],
  edges: [
    { id: "e0", source: "n1", target: "c1" },
    { id: "e1", source: "c1", target: "a", label: "refund" },
    { id: "e2", source: "c1", target: "b", isFallback: true },
  ],
};

describe("Classify node schema", () => {
  it("round-trips a classify flow losslessly", () => {
    const parsed = FlowDocumentSchema.parse(classifyFlow);
    const roundTripped = FlowDocumentSchema.parse(
      JSON.parse(JSON.stringify(parsed)),
    );
    expect(roundTripped).toEqual(classifyFlow);
  });

  it("requires at least one intent label", () => {
    const bad = {
      ...classifyFlow,
      nodes: [
        classifyFlow.nodes[0]!,
        { ...classifyFlow.nodes[1]!, data: { labels: [] } },
        classifyFlow.nodes[2]!,
        classifyFlow.nodes[3]!,
      ],
    };
    expect(FlowDocumentSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a classify node with no fallback edge", () => {
    const bad = {
      ...classifyFlow,
      edges: classifyFlow.edges.filter((e) => !e.isFallback),
    };
    const result = FlowDocumentSchema.safeParse(bad);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => /fallback edge/.test(i.message))).toBe(
        true,
      );
    }
  });

  it("rejects a classify node with more than one fallback edge", () => {
    const bad = {
      ...classifyFlow,
      edges: [
        ...classifyFlow.edges,
        { id: "e3", source: "c1", target: "a", isFallback: true },
      ],
    };
    expect(FlowDocumentSchema.safeParse(bad).success).toBe(false);
  });
});

describe("WS protocol schema round-trip", () => {
  it("round-trips a client user_message frame", () => {
    const frame = { type: "user_message", text: "hi" } as const;
    expect(ClientFrameSchema.parse(JSON.parse(JSON.stringify(frame)))).toEqual(
      frame,
    );
  });

  it("round-trips every server frame variant", () => {
    const frames = [
      { type: "node_transition", nodeId: "n1" },
      { type: "bot_token", nodeId: "n1", token: "He" },
      { type: "bot_message_end", nodeId: "n1" },
      { type: "conversation_end" },
      { type: "error", message: "boom" },
    ] as const;
    for (const frame of frames) {
      expect(
        ServerFrameSchema.parse(JSON.parse(JSON.stringify(frame))),
      ).toEqual(frame);
    }
  });

  it("rejects an unknown server frame type", () => {
    expect(ServerFrameSchema.safeParse({ type: "nope" }).success).toBe(false);
  });
});
