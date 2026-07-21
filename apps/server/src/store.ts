import type { FaqDocument, FlowDocument } from "@agent-flow-builder/shared";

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

/**
 * Default FAQ knowledge base so Answer nodes produce grounded replies on a clean
 * clone with no editing. App-global (not per-flow) and intentionally small.
 */
export const DEFAULT_FAQ: FaqDocument = {
  entries: [
    {
      id: "faq-refund",
      question: "How do I get a refund?",
      answer:
        "Refunds are issued to the original payment method within 5–7 business days. Visit Billing → Orders and choose “Request refund”.",
    },
    {
      id: "faq-reset-password",
      question: "How do I reset my password?",
      answer:
        "Use the “Forgot password” link on the sign-in page; a reset email arrives within a few minutes.",
    },
    {
      id: "faq-hours",
      question: "What are your support hours?",
      answer:
        "Live support is available Monday–Friday, 9am–6pm in your local time zone.",
    },
  ],
};

/** In-memory store for the single global FAQ KB (overwritten on each PUT). */
export class FaqStore {
  private faq: FaqDocument = DEFAULT_FAQ;

  get(): FaqDocument {
    return this.faq;
  }

  set(faq: FaqDocument): void {
    this.faq = faq;
  }
}
