import Fastify from "fastify";
import { SHARED_PACKAGE_NAME } from "@agent-flow-builder/shared";

const app = Fastify({ logger: true });

app.get("/health", async () => ({ status: "ok", shared: SHARED_PACKAGE_NAME }));

const port = Number(process.env["PORT"] ?? 3001);

app.listen({ port }).catch((err: unknown) => {
  app.log.error(err);
  process.exit(1);
});
