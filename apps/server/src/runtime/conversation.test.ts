import { describe, expect, it } from "vitest";
import type { FlowDocument, ServerFrame } from "@agent-flow-builder/shared";
import { MockLlmProvider } from "../llm/provider.js";
import { createConversation } from "./conversation.js";

function collectUntilEnd(flow: FlowDocument): Promise<ServerFrame[]> {
  return new Promise((resolve) => {
    const frames: ServerFrame[] = [];
    const conversation = createConversation({
      id: "test",
      flow,
      llm: new MockLlmProvider(),
    });
    conversation.subscribe((frame) => {
      frames.push(frame);
      if (frame.type === "conversation_end" || frame.type === "error") {
        resolve(frames);
      }
    });
  });
}

/**
 * Drive a flow that pauses on a Classify node: send `userText` the moment the
 * classify node becomes active, then collect frames until the conversation ends.
 */
function driveThroughClassify(
  flow: FlowDocument,
  classifyNodeId: string,
  userText: string,
): Promise<ServerFrame[]> {
  return new Promise((resolve) => {
    const frames: ServerFrame[] = [];
    const conversation = createConversation({
      id: "test",
      flow,
      llm: new MockLlmProvider(),
    });
    let sent = false;
    conversation.subscribe((frame) => {
      frames.push(frame);
      if (
        !sent &&
        frame.type === "node_transition" &&
        frame.nodeId === classifyNodeId
      ) {
        sent = true;
        conversation.send({ type: "user_message", text: userText });
      }
      if (frame.type === "conversation_end" || frame.type === "error") {
        resolve(frames);
      }
    });
  });
}

function transitionsOf(frames: ServerFrame[]): string[] {
  return frames.flatMap((f) =>
    f.type === "node_transition" ? [f.nodeId] : [],
  );
}

function botTextFrom(frames: ServerFrame[], nodeId: string): string {
  return frames
    .flatMap((f) =>
      f.type === "bot_token" && f.nodeId === nodeId ? [f.token] : [],
    )
    .join("");
}

describe("createConversation (Message-only runtime)", () => {
  it("streams chained message nodes in order, then ends", async () => {
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "a",
      nodes: [
        { id: "a", type: "message", position: { x: 0, y: 0 }, data: { text: "Hello there" } },
        { id: "b", type: "message", position: { x: 0, y: 0 }, data: { text: "Bye" } },
      ],
      edges: [{ id: "e", source: "a", target: "b" }],
    };

    const frames = await collectUntilEnd(flow);

    // Node transitions occur in flow order.
    const transitions = frames
      .filter((f) => f.type === "node_transition")
      .map((f) => (f.type === "node_transition" ? f.nodeId : ""));
    expect(transitions).toEqual(["a", "b"]);

    // Node "a"'s streamed tokens reconstruct its text.
    const aText = frames
      .filter((f) => f.type === "bot_token" && f.nodeId === "a")
      .map((f) => (f.type === "bot_token" ? f.token : ""))
      .join("");
    expect(aText).toBe("Hello there");

    // Each message emits a message-end, and the conversation ends cleanly.
    expect(frames.filter((f) => f.type === "bot_message_end")).toHaveLength(2);
    expect(frames.at(-1)?.type).toBe("conversation_end");
  });

  it("ends cleanly when the terminal node is a plain message node", async () => {
    const flow: FlowDocument = {
      id: "f",
      name: "f",
      startNodeId: "only",
      nodes: [
        {
          id: "only",
          type: "message",
          position: { x: 0, y: 0 },
          data: { text: "single" },
        },
      ],
      edges: [],
    };

    const frames = await collectUntilEnd(flow);
    expect(frames.map((f) => f.type)).toEqual([
      "node_transition",
      "bot_token",
      "bot_message_end",
      "conversation_end",
    ]);
  });
});

describe("createConversation (Classify routing)", () => {
  // Message → Classify → (refund | billing) + fallback.
  function branchingFlow(): FlowDocument {
    return {
      id: "f",
      name: "f",
      startNodeId: "greet",
      nodes: [
        { id: "greet", type: "message", position: { x: 0, y: 0 }, data: { text: "How can I help?" } },
        { id: "c", type: "classify", position: { x: 0, y: 0 }, data: { labels: ["refund", "billing"] } },
        { id: "refundNode", type: "message", position: { x: 0, y: 0 }, data: { text: "Refunds team here" } },
        { id: "billingNode", type: "message", position: { x: 0, y: 0 }, data: { text: "Billing team here" } },
        { id: "human", type: "message", position: { x: 0, y: 0 }, data: { text: "Escalating to a human" } },
      ],
      edges: [
        { id: "e0", source: "greet", target: "c" },
        { id: "e1", source: "c", target: "refundNode", label: "refund" },
        { id: "e2", source: "c", target: "billingNode", label: "billing" },
        { id: "e3", source: "c", target: "human", isFallback: true },
      ],
    };
  }

  it("highlights the classify node while it waits, emitting no bot tokens there", async () => {
    const frames = await driveThroughClassify(
      branchingFlow(),
      "c",
      "I want a refund",
    );
    expect(transitionsOf(frames)).toContain("c");
    expect(botTextFrom(frames, "c")).toBe("");
  });

  it("routes to the branch matching the classified label", async () => {
    const frames = await driveThroughClassify(
      branchingFlow(),
      "c",
      "I want a refund please",
    );
    expect(transitionsOf(frames)).toEqual(["greet", "c", "refundNode"]);
    expect(botTextFrom(frames, "refundNode")).toBe("Refunds team here");
    expect(frames.at(-1)?.type).toBe("conversation_end");
  });

  it("routes an unmatched classification to the fallback edge", async () => {
    const frames = await driveThroughClassify(
      branchingFlow(),
      "c",
      "just saying hello",
    );
    expect(transitionsOf(frames)).toEqual(["greet", "c", "human"]);
    expect(botTextFrom(frames, "human")).toBe("Escalating to a human");
    expect(frames.at(-1)?.type).toBe("conversation_end");
  });

  it("takes the fallback when a matched label has no wired edge", async () => {
    // "billing" is a valid label but its edge is removed; classifying to it
    // must not dead-end — it falls through to the fallback.
    const flow = branchingFlow();
    flow.edges = flow.edges.filter((e) => e.id !== "e2");
    const frames = await driveThroughClassify(flow, "c", "a billing question");
    expect(transitionsOf(frames)).toEqual(["greet", "c", "human"]);
  });
});
