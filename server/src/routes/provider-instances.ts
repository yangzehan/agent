import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";

const instanceMutationSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").optional(),
  enabled: z.boolean().optional(),
  retentionDays: z.coerce.number().int().positive("Retention days must be positive.").optional(),
  config: z.record(z.string(), z.unknown()).optional(),
});

const chatSchema = z.object({
  prompt: z.string().trim().min(1, "Prompt is required."),
});

const bindingsSchema = z.object({
  codexSessionId: z.string().trim().min(1, "Codex session id is required.").nullable(),
});

function sendError(reply: FastifyReply, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const validation =
    error && typeof error === "object" && "validation" in error
      ? (error as {
          validation?: { fieldErrors?: Record<string, string[]>; formErrors?: string[] };
        }).validation
      : undefined;

  if (validation) {
    return reply.status(400).send({
      ok: false,
      error: message,
      validation,
    });
  }

  const lower = message.toLowerCase();
  const statusCode = lower.includes("provider not found")
    ? 404
    : lower.includes("not found")
      ? 404
      : lower.includes("unknown codex session id") || lower.includes("validation failed")
        ? 400
        : 500;

  return reply.status(statusCode).send({
    ok: false,
    error: message,
  });
}

function validateBody<T extends z.ZodTypeAny>(reply: FastifyReply, schema: T, body: unknown) {
  const result = schema.safeParse(body ?? {});
  if (result.success) {
    return result.data;
  }

  reply.status(400).send({
    ok: false,
    error: "Validation failed.",
    validation: result.error.flatten(),
  });
  return null;
}

export async function registerProviderInstanceRoutes(
  app: FastifyInstance,
  instanceService: ReturnType<typeof import("../services/instance-service").makeInstanceService>,
) {
  app.get("/api/providers/:providerId/instances", async (request, reply) => {
    try {
      return await instanceService.listProviderInstances((request.params as { providerId: string }).providerId);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances", async (request, reply) => {
    const body = validateBody(reply, instanceMutationSchema, request.body);
    if (!body) {
      return reply;
    }

    try {
      return await instanceService.createProviderInstance(
        (request.params as { providerId: string }).providerId,
        body,
      );
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get("/api/providers/:providerId/instances/:id", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.getProviderInstance(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch("/api/providers/:providerId/instances/:id", async (request, reply) => {
    const body = validateBody(reply, instanceMutationSchema, request.body);
    if (!body) {
      return reply;
    }

    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.updateProviderInstance(params.providerId, params.id, body);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete("/api/providers/:providerId/instances/:id", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.deleteProviderInstance(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances/:id/duplicate", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.duplicateProviderInstance(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances/:id/start", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.startProviderInstance(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances/:id/stop", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.stopProviderInstance(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances/:id/check", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.checkProviderInstance(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get("/api/providers/:providerId/instances/:id/bindings", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.getProviderBindings(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.patch("/api/providers/:providerId/instances/:id/bindings", async (request, reply) => {
    const body = validateBody(reply, bindingsSchema, request.body);
    if (!body) {
      return reply;
    }

    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.updateProviderBindings(params.providerId, params.id, body);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances/:id/chat", async (request, reply) => {
    const body = validateBody(reply, chatSchema, request.body);
    if (!body) {
      return reply;
    }

    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.runProviderWebChat(params.providerId, params.id, body.prompt);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get("/api/providers/:providerId/instances/:id/chat", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.getProviderWebChat(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete("/api/providers/:providerId/instances/:id/chat", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.deleteProviderWebChat(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post("/api/providers/:providerId/instances/:id/chat/reset", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.resetProviderWebChat(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get("/api/providers/:providerId/instances/:id/history", async (request, reply) => {
    try {
      const params = request.params as { providerId: string; id: string };
      return await instanceService.getProviderHistory(params.providerId, params.id);
    } catch (error) {
      return sendError(reply, error);
    }
  });
}
