// @vitest-environment node
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const spawnMock = vi.fn();

vi.mock("node:child_process", () => ({
  spawn: spawnMock,
}));

type MockChild = EventEmitter & {
  stdout: PassThrough;
  stderr: PassThrough;
};

function createMockChild(): MockChild {
  const child = new EventEmitter() as MockChild;
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  return child;
}

describe("codex bridge", () => {
  beforeEach(() => {
    spawnMock.mockReset();
  });

  it("parses JSONL events and emits raw stdout/stderr fallbacks", async () => {
    const child = createMockChild();
    spawnMock.mockReturnValue(child);

    const { runCodexTurn } = await import("../src/lib/codex");
    const events: Array<Record<string, unknown>> = [];

    const resultPromise = runCodexTurn({
      config: {
        bin: "codex",
        workdir: process.cwd(),
        sandbox: "workspace-write",
        approvalPolicy: "never",
        skipGitCheck: true,
        extraArgs: [],
        promptPrefix: "",
      },
      prompt: "hello",
      onEvent: async (event) => {
        events.push(event);
      },
    });

    process.nextTick(() => {
      child.stdout.write('{"type":"thread.started","thread_id":"thread-1"}\n');
      child.stdout.write('{"type":"item.completed","item":{"type":"agent_message","text":"hello"}}\n');
      child.stdout.write("not-json\n");
      child.stderr.write("stderr line\n");
      child.stdout.end();
      child.stderr.end();
      child.emit("close", 0);
    });

    await expect(resultPromise).resolves.toEqual({
      threadId: "thread-1",
    });
    expect(events.map((event) => event.type)).toEqual([
      "thread.started",
      "item.completed",
      "raw.stdout",
      "raw.stderr",
    ]);
  });

  it("retries once for transient errors before any assistant output", async () => {
    const { runCodexTurnWithRetry } = await import("../src/lib/codex");
    const runTurn = vi
      .fn()
      .mockRejectedValueOnce(new Error("fetch failed"))
      .mockResolvedValueOnce({ threadId: "thread-2" });

    const result = await runCodexTurnWithRetry({
      config: {
        bin: "codex",
        workdir: process.cwd(),
        sandbox: "workspace-write",
        approvalPolicy: "never",
        skipGitCheck: true,
        extraArgs: [],
        promptPrefix: "",
      },
      prompt: "hello",
      runTurn,
      retryDelayMs: 0,
    });

    expect(result.threadId).toBe("thread-2");
    expect(runTurn).toHaveBeenCalledTimes(2);
  });

  it("does not retry once assistant output has already been seen", async () => {
    const { runCodexTurnWithRetry } = await import("../src/lib/codex");
    const runTurn = vi.fn(async ({ onEvent }) => {
      await onEvent?.({
        type: "item.completed",
        item: {
          type: "agent_message",
          text: "partial reply",
        },
      });
      throw new Error("fetch failed");
    });

    await expect(
      runCodexTurnWithRetry({
        config: {
          bin: "codex",
          workdir: process.cwd(),
          sandbox: "workspace-write",
          approvalPolicy: "never",
          skipGitCheck: true,
          extraArgs: [],
          promptPrefix: "",
        },
        prompt: "hello",
        runTurn,
        retryDelayMs: 0,
      }),
    ).rejects.toThrow("fetch failed");

    expect(runTurn).toHaveBeenCalledTimes(1);
  });
});
