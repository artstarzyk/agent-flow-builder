/**
 * The single LLM seam. `MockLlmProvider` (offline, deterministic) and the real
 * `AnthropicLlmProvider` (ticket 07) both implement this. Message nodes do not
 * use it — but the interface must exist so classify/answer/escalate tickets can
 * build against a stable contract and the app can run fully offline.
 */
export interface LlmProvider {
  /** Return the intent label that best matches `message` from `labels`. */
  classify(opts: { message: string; labels: string[] }): Promise<string>;
  /** Draft an answer to `question` grounded in `knowledgeBase`, streamed. */
  answer(opts: {
    question: string;
    knowledgeBase: string;
  }): AsyncIterable<string>;
  /** Summarize a conversation `transcript` for human handoff, streamed. */
  summarize(opts: { transcript: string }): AsyncIterable<string>;
}

async function* tokenize(text: string): AsyncIterable<string> {
  for (const token of text.match(/\S+\s*/g) ?? []) {
    yield token;
  }
}

/**
 * Deterministic, offline provider used for tests and the no-API-key demo. Later
 * tickets flesh out classify/answer/summarize behaviour; the skeleton only needs
 * it to exist and satisfy the interface.
 */
export class MockLlmProvider implements LlmProvider {
  async classify({
    labels,
  }: {
    message: string;
    labels: string[];
  }): Promise<string> {
    return labels[0] ?? "fallback";
  }

  answer({
    question,
  }: {
    question: string;
    knowledgeBase: string;
  }): AsyncIterable<string> {
    return tokenize(`Here is what I found about "${question}".`);
  }

  summarize({ transcript }: { transcript: string }): AsyncIterable<string> {
    return tokenize(`Conversation summary: ${transcript}`);
  }
}
