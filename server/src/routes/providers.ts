import type { FastifyInstance } from "fastify";

export async function registerProvidersRoutes(
  app: FastifyInstance,
  instanceService: ReturnType<typeof import("../services/instance-service").makeInstanceService>,
) {
  app.get("/api/providers", async () => instanceService.getProviders());

  app.get("/api/providers/:providerId", async (request, reply) => {
    try {
      return await instanceService.getProvider((request.params as { providerId: string }).providerId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const statusCode = message.toLowerCase().includes("not found") ? 404 : 500;
      return reply.status(statusCode).send({
        ok: false,
        error: message,
      });
    }
  });
}
