// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { makeInstanceRepository } from "../src/repositories/instance-repository";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "instance-repo-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("instance repository", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("persists multiple Feishu instances with separate ids", async () => {
    const tmpDir = await makeTmpDir();
    const repo = makeInstanceRepository(tmpDir);

    await repo.saveMany([
      { id: "a", provider: "feishu", name: "A", enabled: true, retentionDays: 4 },
      { id: "b", provider: "feishu", name: "B", enabled: false, retentionDays: 4 },
    ]);

    const instances = await repo.listByProvider("feishu");
    expect(instances).toHaveLength(2);
  });

  it("supports create, get, update and delete", async () => {
    const tmpDir = await makeTmpDir();
    const repo = makeInstanceRepository(tmpDir);

    const created = await repo.create({
      provider: "feishu",
      name: "Primary",
      enabled: true,
      retentionDays: 4,
      config: {
        feishuAppId: "app-id",
        feishuAppSecret: "secret",
      },
      runtime: {
        status: "running",
      },
      sessions: {
        threadId: "t-1",
      },
      history: {
        messageIds: ["m-1"],
      },
    });

    const fetched = await repo.getById(created.id);
    expect(fetched?.name).toBe("Primary");
    expect(fetched?.bindings).toEqual({
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    });

    const updated = await repo.update(created.id, { name: "Renamed", enabled: false });
    expect(updated?.name).toBe("Renamed");
    expect(updated?.enabled).toBe(false);

    await repo.delete(created.id);
    expect(await repo.getById(created.id)).toBeNull();
  });

  it("accepts only approved binding sources and normalizes unknown values to null", async () => {
    const tmpDir = await makeTmpDir();
    const repo = makeInstanceRepository(tmpDir);

    const created = await repo.create({
      provider: "feishu",
      name: "Bound",
      enabled: false,
      retentionDays: 4,
      bindings: {
        bindingSource: "manual",
      },
    });

    expect(created.bindings.bindingSource).toBe("manual");

    const updated = await repo.update(created.id, {
      bindings: {
        bindingSource: "invalid-source" as never,
      },
    });

    expect(updated?.bindings.bindingSource).toBeNull();
  });

  it("duplicates config only and resets runtime/session/history state", async () => {
    const tmpDir = await makeTmpDir();
    const repo = makeInstanceRepository(tmpDir);

    const created = await repo.create({
      provider: "feishu",
      name: "Source",
      enabled: true,
      retentionDays: 4,
      config: {
        feishuAppId: "id",
        feishuAppSecret: "secret",
      },
      runtime: { status: "running" },
      sessions: { threadId: "thread-a" },
      history: { count: 2 },
    });

    const duplicated = await repo.duplicate(created.id);

    expect(duplicated.id).not.toBe(created.id);
    expect(duplicated.name).toBe("Source (Copy)");
    expect(duplicated.config).toEqual(created.config);
    expect(duplicated.runtime).toEqual({});
    expect(duplicated.sessions).toEqual({});
    expect(duplicated.history).toEqual({});
    expect(duplicated.bindings).toEqual({
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    });
  });

  it("normalizes old records with missing bindings to the default binding shape", async () => {
    const tmpDir = await makeTmpDir();
    await fs.mkdir(path.join(tmpDir, ".data"), { recursive: true });
    await fs.writeFile(
      path.join(tmpDir, ".data", "instances.json"),
      JSON.stringify(
        {
          instances: [
            {
              id: "legacy-a",
              provider: "feishu",
              name: "Legacy",
              enabled: true,
              retentionDays: 4,
              config: {},
              runtime: {},
              sessions: {},
              history: {},
              createdAt: "2026-03-20T00:00:00.000Z",
              updatedAt: "2026-03-20T00:00:00.000Z",
            },
          ],
        },
        null,
        2,
      ),
    );

    const repo = makeInstanceRepository(tmpDir);
    const instance = await repo.getById("legacy-a");

    expect(instance?.bindings).toEqual({
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    });
  });

  it("serializes concurrent writes so no create operation is lost", async () => {
    const tmpDir = await makeTmpDir();
    const repo = makeInstanceRepository(tmpDir);

    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        repo.create({
          provider: "feishu",
          name: `Instance ${index}`,
          enabled: true,
          retentionDays: 4,
        }),
      ),
    );

    const instances = await repo.listByProvider("feishu");
    expect(instances).toHaveLength(20);
  });
});
