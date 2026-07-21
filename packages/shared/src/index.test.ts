import { describe, expect, it } from "vitest";
import {
  ClientFrameSchema,
  FaqDocumentSchema,
  faqToContext,
  FlowDocumentSchema,
  ServerFrameSchema,
  SHARED_PACKAGE_NAME,
  type FaqDocument,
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

const answerFlow: FlowDocument = {
  id: "flow-3",
  name: "FAQ answering",
  startNodeId: "ask",
  nodes: [
    {
      id: "ask",
      type: "answer",
      position: { x: 0, y: 0 },
      data: {},
    },
    { id: "bye", type: "message", position: { x: 0, y: 120 }, data: { text: "Bye" } },
  ],
  edges: [{ id: "e0", source: "ask", target: "bye" }],
};

describe("Answer node schema", () => {
  it("round-trips an answer flow losslessly", () => {
    const parsed = FlowDocumentSchema.parse(answerFlow);
    const roundTripped = FlowDocumentSchema.parse(
      JSON.parse(JSON.stringify(parsed)),
    );
    expect(roundTripped).toEqual(answerFlow);
  });

  it("allows an answer node to be terminal (no outgoing edge)", () => {
    const terminal: FlowDocument = {
      ...answerFlow,
      nodes: [answerFlow.nodes[0]!],
      edges: [],
    };
    expect(FlowDocumentSchema.safeParse(terminal).success).toBe(true);
  });
});

const escalateFlow: FlowDocument = {
  id: "flow-4",
  name: "Handoff",
  startNodeId: "greet",
  nodes: [
    { id: "greet", type: "message", position: { x: 0, y: 0 }, data: { text: "Hi" } },
    { id: "esc", type: "escalate", position: { x: 0, y: 120 }, data: {} },
  ],
  edges: [{ id: "e0", source: "greet", target: "esc" }],
};

describe("Escalate node schema", () => {
  it("round-trips an escalate flow losslessly", () => {
    const parsed = FlowDocumentSchema.parse(escalateFlow);
    const roundTripped = FlowDocumentSchema.parse(
      JSON.parse(JSON.stringify(parsed)),
    );
    expect(roundTripped).toEqual(escalateFlow);
  });

  it("allows a terminal escalate node (no outgoing edge)", () => {
    const terminal: FlowDocument = {
      ...escalateFlow,
      startNodeId: "esc",
      nodes: [escalateFlow.nodes[1]!],
      edges: [],
    };
    expect(FlowDocumentSchema.safeParse(terminal).success).toBe(true);
  });
});

const sampleFaq: FaqDocument = {
  entries: [
    { id: "faq-1", question: "How do I get a refund?", answer: "Visit Billing." },
    { id: "faq-2", question: "Reset password?", answer: "Use the reset link." },
  ],
};

describe("FaqDocument schema", () => {
  it("round-trips a FAQ document losslessly", () => {
    const parsed = FaqDocumentSchema.parse(sampleFaq);
    const roundTripped = FaqDocumentSchema.parse(
      JSON.parse(JSON.stringify(parsed)),
    );
    expect(roundTripped).toEqual(sampleFaq);
  });

  it("accepts an empty knowledge base", () => {
    expect(FaqDocumentSchema.safeParse({ entries: [] }).success).toBe(true);
  });

  it("rejects an entry with an empty question or answer", () => {
    const bad = {
      entries: [{ id: "faq-1", question: "", answer: "x" }],
    };
    expect(FaqDocumentSchema.safeParse(bad).success).toBe(false);
  });

  it("renders entries as Q/A context blocks", () => {
    expect(faqToContext(sampleFaq)).toBe(
      "Q: How do I get a refund?\nA: Visit Billing.\n\n" +
        "Q: Reset password?\nA: Use the reset link.",
    );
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
      { type: "escalated" },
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
