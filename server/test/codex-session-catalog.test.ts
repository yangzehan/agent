// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  listCodexSessions,
  makeCodexSessionCatalogService,
} from "../src/platform/codex/session-catalog-service";

const tempDirs: string[] = [];

async function makeTmpDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-session-catalog-test-"));
  tempDirs.push(dir);
  return dir;
}

async function writeSessionFile(rootDir: string, relativeFile: string, lines: Array<Record<string, unknown>>) {
  const filePath = path.join(rootDir, relativeFile);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, lines.map((line) => JSON.stringify(line)).join("\n"));
}

describe("codex session catalog", () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it("reads local Codex jsonl artifacts into readable catalog items", async () => {
    const homeDir = await makeTmpDir();
    await writeSessionFile(homeDir, ".codex/sessions/2026/03/22/session-a.jsonl", [
      {
        type: "session_meta",
        payload: {
          id: "session-a",
          timestamp: "2026-03-22T10:00:00.000Z",
          title: "Bound workspace",
        },
      },
      {
        type: "event_msg",
        payload: {
          type: "user_message",
          message: "Fix the failing Feishu route tests",
        },
      },
      {
        type: "event_msg",
        payload: {
          type: "agent_message",
          message: "Patched the route validation and added coverage.",
        },
      },
    ]);

    const items = await listCodexSessions({ homeDir });

    expect(items).toEqual([
      {
        id: "session-a",
        title: "Bound workspace",
        summary: "Patched the route validation and added coverage.",
        label: "Patched the route validation and added coverage.",
        updatedAt: "2026-03-22T10:00:00.000Z",
        source: "local",
      },
    ]);
  });

  it("falls back to the first user and assistant messages when session meta is sparse", async () => {
    const homeDir = await makeTmpDir();
    await writeSessionFile(homeDir, ".codex/sessions/2026/03/21/session-b.jsonl", [
      {
        type: "session_meta",
        payload: {
          id: "session-b",
          timestamp: "2026-03-21T08:30:00.000Z",
        },
      },
      {
        type: "event_msg",
        payload: {
          type: "user_message",
          message: "Summarize today’s chat backlog",
        },
      },
      {
        type: "event_msg",
        payload: {
          type: "agent_message",
          message: "Backlog summarized and grouped by priority.",
        },
      },
    ]);

    const items = await listCodexSessions({ homeDir });

    expect(items).toEqual([
      {
        id: "session-b",
        title: "Summarize today’s chat backlog",
        summary: "Backlog summarized and grouped by priority.",
        label: "Backlog summarized and grouped by priority.",
        updatedAt: "2026-03-21T08:30:00.000Z",
        source: "local",
      },
    ]);
  });

  it("truncates overly long labels so dropdowns stay readable", async () => {
    const homeDir = await makeTmpDir();
    await writeSessionFile(homeDir, ".codex/sessions/2026/03/22/session-c.jsonl", [
      {
        type: "session_meta",
        payload: {
          id: "session-c",
          timestamp: "2026-03-22T12:00:00.000Z",
        },
      },
      {
        type: "event_msg",
        payload: {
          type: "agent_message",
          message:
            "This is an extremely long assistant summary that should never be rendered in full inside a provider binding dropdown because it will crowd the rest of the controls and break the layout for real users.",
        },
      },
    ]);

    const [item] = await listCodexSessions({ homeDir });

    expect(item.summary).toContain("extremely long assistant summary");
    expect(item.label).toContain("This is an extremely long assistant summary");
    expect(item.label.endsWith("…")).toBe(true);
    expect(item.label.length).toBeLessThan(item.summary.length);
  });

  it("tolerates a missing sessions directory", async () => {
    const homeDir = await makeTmpDir();

    await expect(listCodexSessions({ homeDir })).resolves.toEqual([]);
  });

  it("returns a structured error result when discovery fails", async () => {
    const homeDir = await makeTmpDir();
    await fs.writeFile(path.join(homeDir, ".codex"), "not-a-directory");
    const service = makeCodexSessionCatalogService({ homeDir });

    await expect(service.list()).resolves.toEqual({
      ok: false,
      error: {
        code: "SESSION_DISCOVERY_FAILED",
        message: expect.stringContaining("not a directory"),
      },
      sessions: [],
    });
  });
});
