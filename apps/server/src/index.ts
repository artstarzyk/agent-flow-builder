import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import websocket from "@fastify/websocket";
import {
  ClientFrameSchema,
  FaqDocumentSchema,
  FlowDocumentSchema,
  findFlowStructureErrors,
  type FlowDocument,
} from "@agent-flow-builder/shared";
import { FaqStore, FlowStore } from "./store.js";
import { createLlmProvider, type LlmProvider } from "./llm/provider.js";
import {
  createConversation,
  type Conversation,
} from "./runtime/conversation.js";

export interface BuildAppDeps {
  store?: FlowStore;
  faqStore?: FaqStore;
  llm?: LlmProvider;
}

/** Assemble the Fastify app (exported so tests can build it without listening). */
export async function buildApp(deps: BuildAppDeps = {}) {
  const store = deps.store ?? new FlowStore();
  const faqStore = deps.faqStore ?? new FaqStore();
  const llm = deps.llm ?? createLlmProvider();

  const app = Fastify({ logger: true });
  await app.register(websocket);

  /** Flows started via POST /conversations, awaiting their WS connection. */
  const pendingFlows = new Map<string, FlowDocument>();
  const active = new Map<string, Conversation>();

  app.get("/health", async () => ({ status: "ok" }));

  app.get("/flows", async () => store.get());

  app.post("/flows", async (request, reply) => {
    const parsed = FlowDocumentSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ errors: parsed.error.issues.map((i) => i.message) });
    }
    const structureErrors = findFlowStructureErrors(parsed.data);
    if (structureErrors.length > 0) {
      return reply.status(400).send({ errors: structureErrors });
    }
    store.set(parsed.data);
    return reply.status(200).send(parsed.data);
  });

  app.get("/faq", async () => faqStore.get());

  app.put("/faq", async (request, reply) => {
    const parsed = FaqDocumentSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ errors: parsed.error.issues.map((i) => i.message) });
    }
    faqStore.set(parsed.data);
    return reply.status(200).send(parsed.data);
  });

  app.post("/conversations", async (_request, reply) => {
    const id = randomUUID();
    pendingFlows.set(id, store.get());
    return reply.status(201).send({ id });
  });

  app.get<{ Params: { id: string } }>(
    "/conversations/:id",
    { websocket: true },
    (socket, request) => {
      const { id } = request.params;
      // Fall back to the current flow if the id wasn't pre-registered.
      const flow = pendingFlows.get(id) ?? store.get();
      pendingFlows.delete(id);

      const conversation = createConversation({
        id,
        flow,
        llm,
        faq: faqStore.get(),
      });
      active.set(id, conversation);

      // Subscribe before the actor's first async tick so no frames are missed.
      const unsubscribe = conversation.subscribe((frame) => {
        if (socket.readyState === socket.OPEN) {
          socket.send(JSON.stringify(frame));
        }
      });

      socket.on("message", (raw: Buffer) => {
        let payload: unknown;
        try {
          payload = JSON.parse(raw.toString());
        } catch {
          socket.send(
            JSON.stringify({ type: "error", message: "Invalid JSON frame" }),
          );
          return;
        }
        const parsed = ClientFrameSchema.safeParse(payload);
        if (!parsed.success) {
          socket.send(
            JSON.stringify({ type: "error", message: "Invalid client frame" }),
          );
          return;
        }
        conversation.send(parsed.data);
      });

      socket.on("close", () => {
        unsubscribe();
        conversation.stop();
        active.delete(id);
      });
    },
  );

  return app;
}

// Start the server unless imported by a test.
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1]);
if (isMain) {
  // Load a repo-root `.env` if present so a documented ANTHROPIC_API_KEY is
  // picked up without exporting it manually. Missing file is fine (the mock
  // provider runs), so swallow the error rather than requiring a `.env`.
  try {
    process.loadEnvFile(new URL("../../../.env", import.meta.url));
  } catch {
    // No .env file — run with whatever is already in the environment.
  }
  const app = await buildApp();
  const port = Number(process.env["PORT"] ?? 3001);
  app.listen({ port, host: "0.0.0.0" }).catch((err: unknown) => {
    app.log.error(err);
    process.exit(1);
  });
}
