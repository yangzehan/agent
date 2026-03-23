import type { FastifyInstance } from "fastify";
import {
  makeCodexSessionCatalogService,
  type CodexSessionCatalogResult,
} from "../platform/codex/session-catalog-service";

export async function registerCodexSessionRoutes(
  app: FastifyInstance,
  sessionCatalogService = makeCodexSessionCatalogService(),
) {
  app.get("/api/codex/sessions", async (_request, reply) => {
    const result: CodexSessionCatalogResult = await sessionCatalogService.list();
    if (!result.ok) {
      return reply.status(500).send(result);
    }

    return result;
  });
}
