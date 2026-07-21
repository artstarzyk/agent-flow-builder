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
