// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { makeLogRepository } from "../src/platform/logs/log-repository";
import { makeLogService } from "../src/platform/logs/log-service";
import { registerLogsRoutes } from "../src/routes/logs";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "log-service-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("platform log service", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("stores and filters structured log records across all supported filters", async () => {
    const rootDir = await makeTmpDir();
    const repository = makeLogRepository(rootDir);
    await repository.append({
      id: "log-1",
      timestamp: "2026-03-22T08:15:00.000Z",
      level: "error",
      scope: "codex",
      providerId: "feishu",
      instanceId: "instance-1",
      event: "codex.turn.failed",
      message: "fetch failed while starting turn",
      metadata: { attempt: 1 },
    });
    await repository.append({
      id: "log-2",
      timestamp: "2026-03-22T10:15:00.000Z",
      level: "info",
      scope: "provider-runtime",
      providerId: "feishu",
      instanceId: "instance-2",
      event: "runtime.started",
      message: "instance started",
      metadata: {},
    });
    const service = makeLogService({ rootDir, repository });

    const records = await service.query({
      q: "fetch failed",
      level: "error",
      scope: "codex",
      providerId: "feishu",
      instanceId: "instance-1",
      startTime: "2026-03-22T08:00:00.000Z",
      endTime: "2026-03-22T09:00:00.000Z",
    });

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      event: "codex.turn.failed",
      message: "fetch failed while starting turn",
    });
  });

  it("broadcasts new log records to subscribers", async () => {
    const rootDir = await makeTmpDir();
    const service = makeLogService({ rootDir });
    const seenEvents: string[] = [];

    const unsubscribe = service.subscribe({ level: "info" }, (record) => {
      seenEvents.push(record.event);
    });

    await service.write({
      level: "info",
      scope: "platform",
      event: "instance.created",
      message: "created",
      metadata: {},
    });

    unsubscribe();

    expect(seenEvents).toEqual(["instance.created"]);
  });

  it("serves stored logs through the logs route with time-range filters", async () => {
    const rootDir = await makeTmpDir();
    const repository = makeLogRepository(rootDir);
    await repository.append({
      id: "log-1",
      timestamp: "2026-03-22T08:45:00.000Z",
      level: "warn",
      scope: "chat",
      providerId: "feishu",
      instanceId: "instance-a",
      event: "chat.turn.retry",
      message: "retrying codex turn",
      metadata: { retryCount: 1 },
    });
    await repository.append({
      id: "log-2",
      timestamp: "2026-03-22T12:45:00.000Z",
      level: "warn",
      scope: "chat",
      providerId: "feishu",
      instanceId: "instance-a",
      event: "chat.turn.retry",
      message: "retrying codex turn after noon",
      metadata: { retryCount: 2 },
    });
    const service = makeLogService({ rootDir, repository });

    const app = Fastify();
    await registerLogsRoutes(app, service);

    const response = await app.inject({
      method: "GET",
      url: "/api/logs?providerId=feishu&instanceId=instance-a&startTime=2026-03-22T08:00:00.000Z&endTime=2026-03-22T09:00:00.000Z",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      logs: [
        expect.objectContaining({
          level: "warn",
          scope: "chat",
          event: "chat.turn.retry",
        }),
      ],
    });

    await app.close();
  });
});
