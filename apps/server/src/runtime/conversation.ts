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
import { compileFlow, ERROR_STATE, ESCALATED_STATE } from "./compile.js";

type EmitFn = (frame: ServerFrame) => void;

/** Split text into word-ish tokens (kept with trailing whitespace) for streaming. */
function tokenize(text: string): string[] {
  return text.match(/\S+\s*/g) ?? (text.length > 0 ? [text] : []);
}

/** One turn in the running transcript, used as context for the Escalate summary. */
interface Turn {
  role: "user" | "bot";
  text: string;
}

/** Mutable per-conversation state threaded into node execution. */
interface ConversationState {
  /** Text of the most recent user message, consumed by wait-for-input nodes. */
  lastMessage: string;
  /** Snapshot of the global FAQ KB as LLM context, for Answer nodes. */
  knowledgeBase: string;
  /** Ordered user/bot turns so far, rendered into the Escalate handoff summary. */
  transcript: Turn[];
}

/** Render the running transcript into the plain-text block passed to `summarize`. */
function transcriptToText(transcript: Turn[]): string {
  return transcript
    .map((turn) => `${turn.role === "user" ? "User" : "Bot"}: ${turn.text}`)
    .join("\n");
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
      state.transcript.push({ role: "bot", text: node.data.text });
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
      let reply = "";
      for await (const token of llm.answer({
        question: state.lastMessage,
        knowledgeBase: state.knowledgeBase,
      })) {
        reply += token;
        emit({ type: "bot_token", nodeId: node.id, token });
      }
      emit({ type: "bot_message_end", nodeId: node.id });
      state.transcript.push({ role: "bot", text: reply });
      return undefined;
    }
    case "escalate": {
      // Terminal handoff: summarize the transcript so far and stream it as the
      // final bot message. The machine then lands in ESCALATED_STATE, which the
      // actor subscription turns into an `escalated` frame.
      emit({ type: "node_transition", nodeId: node.id });
      let summary = "";
      for await (const token of llm.summarize({
        transcript: transcriptToText(state.transcript),
      })) {
        summary += token;
        emit({ type: "bot_token", nodeId: node.id, token });
      }
      emit({ type: "bot_message_end", nodeId: node.id });
      state.transcript.push({ role: "bot", text: summary });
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
    transcript: [],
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
      // Errors already surface an `error` frame from runNode. An Escalate node's
      // terminal state emits a distinct `escalated` frame (drives the handoff
      // banner); any other clean finish emits conversation_end.
      if (snapshot.value === ESCALATED_STATE) {
        emit({ type: "escalated" });
      } else if (snapshot.value !== ERROR_STATE) {
        emit({ type: "conversation_end" });
      }
    }
  });

  actor.start();

  return {
    id: opts.id,
    send(frame) {
      if (frame.type === "user_message") {
        // Once terminal (escalated or otherwise ended), reject further input
        // visibly rather than dropping it silently.
        if (ended) {
          emit({
            type: "error",
            message: "This conversation has ended and is no longer accepting messages.",
          });
          return;
        }
        // Record before dispatching so a Classify node's run state, which the
        // USER_MESSAGE transition enters, classifies this exact message, and so
        // the turn appears in an Escalate summary.
        state.lastMessage = frame.text;
        state.transcript.push({ role: "user", text: frame.text });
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
