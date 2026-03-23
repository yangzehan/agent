// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { getProviders } from "../src/providers/registry";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-shell-test-"));
  tempDirs.push(dir);
  return dir;
}

describe("backend smoke routes", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("GET /api/providers exposes Feishu as the first built-in provider", async () => {
    const app = buildApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/providers",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().providers[0]).toMatchObject({
      id: "feishu",
      status: "available",
    });

    await app.close();
  });

  it("maps the Feishu built-in plugin into provider summary shape", () => {
    const providers = getProviders();

    expect(providers[0]).toMatchObject({
      id: "feishu",
      name: "Feishu",
      status: "available",
      description: expect.any(String),
    });
  });

  it("deduplicates placeholder providers when a built-in plugin claims the same id", async () => {
    vi.resetModules();
    vi.doMock("../src/platform/providers/registry", () => ({
      getBuiltInProviders: () => [
        {
          id: "feishu",
          providerId: "feishu",
          kind: "built-in",
          status: "available",
          metadata: {
            displayName: "Feishu",
            name: "Feishu",
            description: "Feishu",
          },
          capabilities: {
            supportsHistory: true,
            supportsRealtime: true,
            supportsWebChat: true,
          },
          instanceConfigSchema: {},
          instanceUiSchema: {},
          createDefaultInstanceConfig: () => ({}),
          validateInstanceConfig: () => ({ ok: true, errors: [] }),
          startInstance: async () => ({ ok: true, status: "noop" as const }),
          stopInstance: async () => ({ ok: true, status: "noop" as const }),
          checkInstance: async () => ({ ok: true, checks: {} }),
          getInstanceStatus: async () => ({ connected: false, enabled: false, lastError: "" }),
          listHistory: async () => [],
          handleIncomingEvent: async () => ({ ok: true }),
        },
        {
          id: "slack",
          providerId: "slack",
          kind: "built-in",
          status: "available",
          metadata: {
            displayName: "Slack",
            name: "Slack",
            description: "Slack",
          },
          capabilities: {
            supportsHistory: true,
            supportsRealtime: true,
            supportsWebChat: true,
          },
          instanceConfigSchema: {},
          instanceUiSchema: {},
          createDefaultInstanceConfig: () => ({}),
          validateInstanceConfig: () => ({ ok: true, errors: [] }),
          startInstance: async () => ({ ok: true, status: "noop" as const }),
          stopInstance: async () => ({ ok: true, status: "noop" as const }),
          checkInstance: async () => ({ ok: true, checks: {} }),
          getInstanceStatus: async () => ({ connected: false, enabled: false, lastError: "" }),
          listHistory: async () => [],
          handleIncomingEvent: async () => ({ ok: true }),
        },
      ],
    }));

    const { getProviders: getMockedProviders } = await import("../src/providers/registry");
    const providerIds = getMockedProviders().map((provider) => provider.id);

    expect(providerIds.filter((id) => id === "slack")).toHaveLength(1);
    expect(providerIds).toEqual(["feishu", "slack", "teams"]);

    vi.doUnmock("../src/platform/providers/registry");
    vi.resetModules();
  });

  it("GET /api/dashboard exposes the Providers dashboard card", async () => {
    const app = buildApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/dashboard",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().cards[0]).toMatchObject({
      id: "providers",
      title: "Providers",
      href: "/providers",
    });

    await app.close();
  });

  it("serves the React dashboard shell from the new app entrypoint", async () => {
    const rootDir = await makeTmpDir();
    await fs.mkdir(path.join(rootDir, "dist", "client"), { recursive: true });
    await fs.writeFile(
      path.join(rootDir, "dist", "client", "index.html"),
      '<!doctype html><html><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>',
    );

    const app = buildApp({
      rootDir,
      autoStartRuntimes: false,
    });
    const response = await app.inject({
      method: "GET",
      url: "/",
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain('id="root"');
    expect(response.body).toContain('type="module"');

    await app.close();
  });

  it("does not serve files outside dist/client when sibling paths share the same prefix", async () => {
    const rootDir = await makeTmpDir();
    await fs.mkdir(path.join(rootDir, "dist", "client"), { recursive: true });
    await fs.mkdir(path.join(rootDir, "dist", "client-backup"), { recursive: true });
    await fs.writeFile(
      path.join(rootDir, "dist", "client", "index.html"),
      '<!doctype html><html><body><div id="root"></div></body></html>',
    );
    await fs.writeFile(path.join(rootDir, "dist", "client-backup", "secret.txt"), "should-not-leak");

    const app = buildApp({
      rootDir,
      autoStartRuntimes: false,
    });
    const response = await app.inject({
      method: "GET",
      url: "/../client-backup/secret.txt",
    });

    expect(response.statusCode).toBe(404);

    await app.close();
  });

  it("returns 400 for malformed encoded paths in static route handling", async () => {
    const rootDir = await makeTmpDir();
    await fs.mkdir(path.join(rootDir, "dist", "client"), { recursive: true });
    await fs.writeFile(
      path.join(rootDir, "dist", "client", "index.html"),
      '<!doctype html><html><body><div id="root"></div></body></html>',
    );

    const app = buildApp({
      rootDir,
      autoStartRuntimes: false,
    });
    const response = await app.inject({
      method: "GET",
      url: "/%E0%A4%A",
    });

    expect(response.statusCode).toBe(400);

    await app.close();
  });
});
