import type { FastifyInstance } from "fastify";

export async function registerDashboardRoutes(
  app: FastifyInstance,
  instanceService: ReturnType<typeof import("../services/instance-service").makeInstanceService>,
) {
  app.get("/api/dashboard", async () => instanceService.getDashboard());
}
