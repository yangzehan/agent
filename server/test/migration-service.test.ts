// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { migrateLegacyConfig } from "../src/services/migration-service";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "migration-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("legacy migration", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("migrates the legacy single-instance config into one default Feishu instance", async () => {
    const tmpDir = await makeTmpDir();
    await fs.mkdir(path.join(tmpDir, ".data"), { recursive: true });
    await fs.writeFile(
      path.join(tmpDir, ".data/runtime-config.json"),
      JSON.stringify(
        {
          feishuAppId: "app-id",
          feishuAppSecret: "secret",
          codexBin: "codex",
          codexWorkdir: "/tmp/work",
          threadId: "legacy-thread",
          sessions: { a: { threadId: "x" } },
          history: [{ id: "m-1" }],
        },
        null,
        2,
      ),
    );

    const result = await migrateLegacyConfig(tmpDir);
    expect(result.instances[0]).toMatchObject({
      provider: "feishu",
      name: "Default Feishu",
    });
    expect(result.instances[0].bindings).toEqual({
      codexSessionId: null,
      codexSessionLabel: null,
      bindingUpdatedAt: null,
      bindingSource: null,
    });
    expect(result.instances[0].config).toMatchObject({
      feishuAppId: "app-id",
      feishuAppSecret: "secret",
      codexBin: "codex",
      codexWorkdir: "/tmp/work",
    });
    expect(result.instances[0].config).not.toHaveProperty("threadId");
    expect(result.instances[0].config).not.toHaveProperty("sessions");
    expect(result.instances[0].config).not.toHaveProperty("history");
  });

  it("does nothing when legacy config is missing", async () => {
    const tmpDir = await makeTmpDir();
    const result = await migrateLegacyConfig(tmpDir);

    expect(result.migrated).toBe(false);
    expect(result.instances).toEqual([]);
  });
});
