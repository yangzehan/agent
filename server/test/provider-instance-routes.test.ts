// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { makeInstanceRepository } from "../src/repositories/instance-repository";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "provider-instance-routes-test-"));
  tempDirs.push(dir);
  return dir;
}

async function makeTestApp() {
  const rootDir = await makeTmpDir();
  const instanceRepository = makeInstanceRepository(rootDir);
  await instanceRepository.saveMany([
    {
      id: "instance-a",
      provider: "feishu",
      name: "Instance A",
      enabled: false,
      retentionDays: 4,
      config: {
        appId: "app-id",
        appSecret: "app-secret",
        apiBase: "https://open.feishu.test/open-apis",
        bin: process.execPath,
        workdir: rootDir,
      },
    },
  ]);

  const app = buildApp({
    rootDir,
    autoStartRuntimes: false,
    clientMode: "none",
  });

  return { app };
}

describe("provider instance routes", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("serves provider instance collections through a providerId route", async () => {
    const { app } = await makeTestApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/providers/feishu/instances",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveProperty("instances");

    await app.close();
  });

  it("returns provider workspace metadata through a providerId route", async () => {
    const { app } = await makeTestApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/providers/feishu",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      provider: {
        id: "feishu",
        name: "Feishu",
        status: "available",
        instanceCount: 1,
      },
    });

    await app.close();
  });

  it("returns 404 for unknown provider ids", async () => {
    const { app } = await makeTestApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/providers/unknown/instances",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({
      ok: false,
      error: expect.stringMatching(/provider/i),
    });

    await app.close();
  });
});
