import {
  createActor,
  createMachine,
  fromPromise,
  type AnyActorRef,
} from "xstate";
import {
  faqToContext,
  type ClientFrame,
  type FaqDocument,
  type FlowDocument,
  type FlowNode,
  type ServerFrame,
} from "@agent-flow-builder/shared";
import type { LlmProvider } from "../llm/provider.js";
import { compileFlow, ERROR_STATE } from "./compile.js";

type EmitFn = (frame: ServerFrame) => void;

/** Split text into word-ish tokens (kept with trailing whitespace) for streaming. */
function tokenize(text: string): string[] {
  return text.match(/\S+\s*/g) ?? (text.length > 0 ? [text] : []);
}

/** Mutable per-conversation state threaded into node execution. */
interface ConversationState {
  /** Text of the most recent user message, consumed by wait-for-input nodes. */
  lastMessage: string;
  /** Snapshot of the global FAQ KB as LLM context, for Answer nodes. */
  knowledgeBase: string;
}

/**
 * Runs a single node's behaviour, emitting the appropriate WS frames. Message
 * nodes emit their fixed text (auto-advance). Classify nodes classify the last
 * user message and return the label — the machine's guarded routing does the
 * rest. The returned value becomes the invoked actor's `output`. Later node
 * types (answer/escalate) plug in here.
 */
async function runNode(
  node: FlowNode,
  emit: EmitFn,
  llm: LlmProvider,
  state: ConversationState,
): Promise<string | undefined> {
  switch (node.type) {
    case "message": {
      emit({ type: "node_transition", nodeId: node.id });
      for (const token of tokenize(node.data.text)) {
        emit({ type: "bot_token", nodeId: node.id, token });
      }
      emit({ type: "bot_message_end", nodeId: node.id });
      return undefined;
    }
    case "classify": {
      // The node was already highlighted by the waiting state's entry action.
      return llm.classify({
        message: state.lastMessage,
        labels: node.data.labels,
      });
    }
    case "answer": {
      // Also already highlighted by the waiting state. Draft a reply from the
      // whole FAQ KB and stream it, then auto-advance along the single edge.
      for await (const token of llm.answer({
        question: state.lastMessage,
        knowledgeBase: state.knowledgeBase,
      })) {
        emit({ type: "bot_token", nodeId: node.id, token });
      }
      emit({ type: "bot_message_end", nodeId: node.id });
      return undefined;
    }
  }
}

export interface Conversation {
  readonly id: string;
  /** Feed a client frame (e.g. a user message) into the running conversation. */
  send(frame: ClientFrame): void;
  /** Subscribe to server frames; returns an unsubscribe function. */
  subscribe(listener: EmitFn): () => void;
  /** Stop and discard the underlying actor. */
  stop(): void;
}

/**
 * Compile a flow and run it as a live conversation actor. Server frames are
 * pushed to subscribers as the machine progresses; this is the seam exercised by
 * runtime unit tests (drive via {@link LlmProvider}, assert emitted frames).
 */
export function createConversation(opts: {
  id: string;
  flow: FlowDocument;
  llm: LlmProvider;
  /** Snapshot of the global FAQ KB, passed to Answer nodes as LLM context. */
  faq?: FaqDocument;
}): Conversation {
  const listeners = new Set<EmitFn>();
  // Frames emitted before the first subscriber attaches are buffered and
  // replayed on subscribe, so the actor's initial async tick can't drop frames.
  let backlog: ServerFrame[] = [];
  const emit: EmitFn = (frame) => {
    if (listeners.size === 0) {
      backlog.push(frame);
      return;
    }
    for (const listener of listeners) listener(frame);
  };

  const config = compileFlow(opts.flow);
  const state: ConversationState = {
    lastMessage: "",
    knowledgeBase: opts.faq ? faqToContext(opts.faq) : "",
  };

  const machine = createMachine(
    // The compiled config is structurally an XState machine config, but its
    // shape is opaque to XState's generics; bridge it through `unknown`.
    config as unknown as Parameters<typeof createMachine>[0],
  ).provide({
    actions: {
      // Emitted on entry to a node's state — a Classify node while it waits for
      // input — so the canvas highlight tracks the live conversation. Params are
      // typed `unknown` because the config is bridged past XState's generics.
      emitTransition: (_args, params) => {
        const { nodeId } = params as { nodeId: string };
        emit({ type: "node_transition", nodeId });
      },
    },
    guards: {
      // The invoked classifier's returned label is on `event.output`.
      matchesLabel: ({ event }, params) =>
        (event as { output?: string }).output ===
        (params as { label: string }).label,
    },
    actors: {
      runNode: fromPromise(
        async ({ input }: { input: { node: FlowNode } }) => {
          try {
            return await runNode(input.node, emit, opts.llm, state);
          } catch (err) {
            emit({
              type: "error",
              message: err instanceof Error ? err.message : "LLM call failed",
            });
            throw err;
          }
        },
      ),
    },
  });

  const actor: AnyActorRef = createActor(machine);
  let ended = false;

  actor.subscribe((snapshot) => {
    if (snapshot.status === "done" && !ended) {
      ended = true;
      // Errors already surface an `error` frame from runNode; a clean finish
      // (any terminal node) emits conversation_end.
      if (snapshot.value !== ERROR_STATE) {
        emit({ type: "conversation_end" });
      }
    }
  });

  actor.start();

  return {
    id: opts.id,
    send(frame) {
      if (frame.type === "user_message") {
        // Record before dispatching so a Classify node's run state, which the
        // USER_MESSAGE transition enters, classifies this exact message.
        state.lastMessage = frame.text;
        actor.send({ type: "USER_MESSAGE", text: frame.text });
      }
    },
    subscribe(listener) {
      const pending = backlog;
      backlog = [];
      listeners.add(listener);
      for (const frame of pending) listener(frame);
      return () => listeners.delete(listener);
    },
    stop() {
      actor.stop();
    },
  };
}
