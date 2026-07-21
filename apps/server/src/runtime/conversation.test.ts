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
