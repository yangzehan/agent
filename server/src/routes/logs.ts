import type { FastifyInstance } from "fastify";
import type { LogService } from "../platform/logs/log-service";
import type { LogQuery, LogLevel } from "../platform/logs/log-types";

function normalizeQuery(query: Record<string, unknown>): LogQuery {
  const read = (key: string) => {
    const value = query[key];
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
  };
  const limitValue = Number(query.limit);

  return {
    q: read("q"),
    level: read("level") as LogLevel | undefined,
    scope: read("scope"),
    providerId: read("providerId"),
    instanceId: read("instanceId"),
    sessionId: read("sessionId"),
    startTime: read("startTime"),
    endTime: read("endTime"),
    limit: Number.isFinite(limitValue) && limitValue > 0 ? limitValue : undefined,
  };
}

export async function registerLogsRoutes(app: FastifyInstance, logService: LogService) {
  app.get("/api/logs", async (request) => {
    const query = normalizeQuery((request.query as Record<string, unknown>) ?? {});
    return {
      logs: await logService.query(query),
    };
  });

  app.get("/api/logs/stream", async (request, reply) => {
    const query = normalizeQuery((request.query as Record<string, unknown>) ?? {});
    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const heartbeat = setInterval(() => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(": keep-alive\n\n");
      }
    }, 15000);

    const unsubscribe = logService.subscribe(query, (record) => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(`data: ${JSON.stringify(record)}\n\n`);
      }
    });

    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
      if (!reply.raw.writableEnded) {
        reply.raw.end();
      }
    };

    request.raw.on("close", cleanup);
    request.raw.on("aborted", cleanup);
  });
}
