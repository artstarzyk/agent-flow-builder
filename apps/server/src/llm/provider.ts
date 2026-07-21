import Anthropic from "@anthropic-ai/sdk";

/**
 * The single LLM seam. `MockLlmProvider` (offline, deterministic) and the real
 * `AnthropicLlmProvider` both implement this. Message nodes do not use it — but
 * the interface must exist so classify/answer/escalate tickets can build against
 * a stable contract and the app can run fully offline.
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

/** Parse the `Q:`/`A:` context block produced by `faqToContext` back into entries. */
function parseFaqContext(
  knowledgeBase: string,
): { question: string; answer: string }[] {
  return knowledgeBase
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const question = block.match(/^Q:\s*(.*)$/m)?.[1]?.trim();
      const answer = block.match(/^A:\s*([\s\S]*)$/m)?.[1]?.trim();
      return question && answer ? [{ question, answer }] : [];
    });
}

/** Meaningful (length > 3) lowercased words, used for deterministic KB matching. */
function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\W+/)
    .filter((word) => word.length > 3);
}

/**
 * Deterministic, offline provider used for tests and the no-API-key demo. Later
 * tickets flesh out classify/answer/summarize behaviour; the skeleton only needs
 * it to exist and satisfy the interface.
 */
export class MockLlmProvider implements LlmProvider {
  async classify({
    message,
    labels,
  }: {
    message: string;
    labels: string[];
  }): Promise<string> {
    // Deterministic and offline: match the first label that appears (case-
    // insensitively) as a whole word or substring of the message. Nothing
    // matching returns a sentinel that no configured label equals, so the
    // conversation exercises the fallback edge.
    const haystack = message.toLowerCase();
    const match = labels.find((label) =>
      haystack.includes(label.toLowerCase()),
    );
    return match ?? "__unmatched";
  }

  answer({
    question,
    knowledgeBase,
  }: {
    question: string;
    knowledgeBase: string;
  }): AsyncIterable<string> {
    // Deterministic grounding: pick the KB entry whose question shares the most
    // meaningful words with the user's question and draft from its answer. With
    // no overlap (or an empty KB), say so plainly rather than inventing content.
    const questionWords = new Set(keywords(question));
    let best: { question: string; answer: string } | undefined;
    let bestScore = 0;
    for (const entry of parseFaqContext(knowledgeBase)) {
      const score = keywords(entry.question).filter((word) =>
        questionWords.has(word),
      ).length;
      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    if (best) {
      return tokenize(`Based on our FAQ: ${best.answer}`);
    }
    return tokenize(
      `I couldn't find anything about "${question}" in our knowledge base.`,
    );
  }

  summarize({ transcript }: { transcript: string }): AsyncIterable<string> {
    return tokenize(`Conversation summary: ${transcript}`);
  }
}

/** Claude Haiku — cheap and fast, which suits classify/answer/summarize. */
const ANTHROPIC_MODEL = "claude-haiku-4-5";

/**
 * Real provider backed by the Anthropic API. Satisfies the same {@link LlmProvider}
 * contract as {@link MockLlmProvider}: `classify` is a single non-streamed call
 * (it only needs one label), while `answer` and `summarize` stream token deltas
 * over the SDK's streaming helper, feeding the existing WS token-streaming path.
 *
 * Failures (invalid key, network, rate limit) are not retried — the error
 * propagates to `runNode`, which emits the error frame and ends the conversation
 * (the behaviour established in ticket 02), so no new failure mode is introduced.
 */
export class AnthropicLlmProvider implements LlmProvider {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async classify({
    message,
    labels,
  }: {
    message: string;
    labels: string[];
  }): Promise<string> {
    const response = await this.client.messages.create({
      model: ANTHROPIC_MODEL,
      max_tokens: 32,
      system:
        "You are an intent classifier for a support bot. Reply with exactly one " +
        "label from the provided list and nothing else — no punctuation, no " +
        "explanation. If none fit, reply with the single word: none.",
      messages: [
        {
          role: "user",
          content: `Labels: ${labels.join(", ")}\n\nUser message: ${message}`,
        },
      ],
    });
    const text = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    // Map the model's answer back to a configured label (case-insensitively) so
    // the machine's exact-match routing works. Anything unmatched returns a
    // sentinel that no label equals, exercising the mandatory fallback edge.
    const match = labels.find(
      (label) => label.toLowerCase() === text.toLowerCase(),
    );
    return match ?? "__unmatched";
  }

  answer({
    question,
    knowledgeBase,
  }: {
    question: string;
    knowledgeBase: string;
  }): AsyncIterable<string> {
    return this.streamText({
      system:
        "You are a helpful support bot. Answer the user's question using ONLY " +
        "the knowledge base below. If the answer isn't in it, say you don't have " +
        `that information. Be concise.\n\nKnowledge base:\n${knowledgeBase}`,
      prompt: question,
      maxTokens: 512,
    });
  }

  summarize({ transcript }: { transcript: string }): AsyncIterable<string> {
    return this.streamText({
      system:
        "You are a support bot handing a conversation off to a human agent. " +
        "Summarize the conversation so far in 2-3 sentences so the agent can pick " +
        "up quickly. Write only the summary.",
      prompt: transcript,
      maxTokens: 256,
    });
  }

  /** Stream text deltas from a single-turn request as an async iterable of tokens. */
  private async *streamText(opts: {
    system: string;
    prompt: string;
    maxTokens: number;
  }): AsyncIterable<string> {
    const stream = this.client.messages.stream({
      model: ANTHROPIC_MODEL,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
    });
    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        yield event.delta.text;
      }
    }
  }
}

/**
 * Pick the LLM provider based on the environment. `ANTHROPIC_API_KEY` present →
 * real Anthropic provider; absent → the offline mock, so the app runs out of the
 * box with no key and no prompts. This is the single env-gate for the whole app.
 */
export function createLlmProvider(
  env: NodeJS.ProcessEnv = process.env,
): LlmProvider {
  const apiKey = env["ANTHROPIC_API_KEY"]?.trim();
  return apiKey ? new AnthropicLlmProvider(apiKey) : new MockLlmProvider();
}
