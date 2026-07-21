# agent-flow-builder

A visual conversation-flow editor and Node.js runtime for AI support agents — build a support-bot conversation as a graph of typed nodes, then chat with it live. Portfolio project for a Senior Fullstack Engineer application.

Spec: [Issue #1](https://github.com/artstarzyk/agent-flow-builder/issues/1).

![Demo: building a flow and chatting with it in the editor](./docs/demo.gif)

## Architecture

A pnpm monorepo: a React Flow editor talks to a Fastify server over REST (for the flow document and FAQ KB) and WebSocket (for live conversations); the server compiles the saved flow into an XState machine and runs one actor per conversation, driven by a pluggable `LlmProvider`. `packages/shared` is the single source of truth for the flow document, node configs, and WS protocol — both apps import the same Zod schemas and inferred types, so they can't drift apart.

```mermaid
flowchart LR
  subgraph web["apps/web — React + React Flow"]
    Editor["Flow canvas + Inspector"]
    Chat["Chat drawer (WebSocket client)"]
  end

  subgraph server["apps/server — Fastify"]
    REST["REST: GET/POST /flows, GET/PUT /faq, POST /conversations"]
    WS["WS: /conversations/:id"]
    Compile["compileFlow(): FlowDocument to XState machine config"]
    Runtime["Conversation actor (XState)"]
  end

  LLM["LlmProvider: MockLlmProvider or AnthropicLlmProvider"]
  Shared["packages/shared: Zod schemas + inferred types"]

  Editor -- "load / save flow" --> REST
  Chat -- "user_message" --> WS
  WS -- "bot_token / node_transition / escalated" --> Chat
  REST --> Compile
  Compile --> Runtime
  WS --> Runtime
  Runtime --> LLM

  Shared -.-> Editor
  Shared -.-> Chat
  Shared -.-> REST
  Shared -.-> WS
```

Node types: **Message** (fixed text, auto-advances), **Classify** (waits for one user message, routes on intent via a mandatory fallback edge so it can never dead-end), **Answer** (drafts a reply grounded in the global FAQ knowledge base), **Escalate** (terminal — summarizes the conversation for human handoff). Any node type may be terminal, not just Escalate.

## Why XState for conversations

A support-bot conversation is a state machine in every way that matters: it's in exactly one node at a time, it moves between nodes only on well-defined triggers (auto-advance, a classified intent, a drafted answer), and some states are terminal. Modeling that as an ad hoc chain of `if`/`switch` statements over a mutable "current step" variable gets unmanageable fast — especially once you add branching (Classify's per-intent edges plus a mandatory fallback) and terminal variants (Escalate's handoff, or any node type ending the flow).

`compileFlow` turns a validated `FlowDocument` into a plain XState machine config — a pure, independently testable function with no I/O. The runtime then drives one XState actor per conversation: entry actions emit the `node_transition` frames that highlight the active node on the canvas, invoked services run each node's async work (classify/answer/summarize against the `LlmProvider`), and guarded transitions implement the classify-then-route logic declaratively instead of as hand-rolled control flow. The result is a runtime where "what state can this conversation be in, and how did it get there" is always answerable by inspecting the machine, not by tracing imperative code.

## Run instructions

```sh
pnpm i
pnpm dev
```

Then open **http://localhost:5173**. No `ANTHROPIC_API_KEY` is required — with none set, the server automatically falls back to `MockLlmProvider`, a deterministic offline implementation of the same `LlmProvider` interface, so classify/answer/escalate all work out of the box.

To use the real Anthropic provider instead, copy `.env.example` to `.env` and fill in `ANTHROPIC_API_KEY` (see `.env.example` for details); the server picks it up automatically and streams real completions instead.

### Tests

```sh
pnpm run test        # unit tests (packages/shared, apps/server)
pnpm run typecheck
pnpm run lint
pnpm run build
pnpm run test:e2e     # Playwright happy-path test (installs its own browser: see apps/e2e)
```

`pnpm run test:e2e` needs Chromium installed once via `pnpm --filter @agent-flow-builder/e2e exec playwright install --with-deps chromium`; CI does this automatically.

## Deliberate scope cuts

This is a portfolio prototype meant to demonstrate architecture and code quality, not a shippable product. Left out on purpose:

- **No auth, no database, no persistence beyond in-memory maps, no multi-tenancy.** Everything resets on server restart.
- **No live/hosted deployment.** Local `pnpm dev` only.
- **No flow library.** Exactly one current flow at a time, overwritten on every save — no listing or switching between saved flows.
- **No per-flow FAQ knowledge bases.** The FAQ KB is global to the app, not scoped per flow.
- **No retrieval/embedding-based search (RAG) over the FAQ KB.** It's small by design — the entire KB is passed to the LLM as context on every Answer node.
- **No loops or cycles in the flow graph.** Strictly a DAG; any node type may be terminal.
- **No retries on LLM failure.** A failed LLM call emits an error frame and ends that conversation.
- **No `localStorage` or client-side draft persistence.** The editor always reloads from the server on mount.

## License

MIT — see [LICENSE](./LICENSE).
