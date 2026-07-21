import type { FlowDocument } from "@agent-flow-builder/shared";

/**
 * Default flow shipped so the demo works on a clean clone with no setup: a
 * simple two-message greeting the editor loads on first mount.
 */
export const DEFAULT_FLOW: FlowDocument = {
  id: "default-flow",
  name: "Greeting flow",
  startNodeId: "welcome",
  nodes: [
    {
      id: "welcome",
      type: "message",
      position: { x: 80, y: 80 },
      data: { text: "Hi there! Welcome to the support bot." },
    },
    {
      id: "goodbye",
      type: "message",
      position: { x: 80, y: 260 },
      data: { text: "That's all for now — take care!" },
    },
  ],
  edges: [{ id: "welcome->goodbye", source: "welcome", target: "goodbye" }],
};

/** In-memory store for the single current flow (overwritten on each POST). */
export class FlowStore {
  private flow: FlowDocument = DEFAULT_FLOW;

  get(): FlowDocument {
    return this.flow;
  }

  set(flow: FlowDocument): void {
    this.flow = flow;
  }
}
