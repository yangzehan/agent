import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import readline from "node:readline";

const RETRYABLE_ERROR_PATTERNS = [/fetch failed/i, /network error/i, /socket hang up/i, /ECONNRESET/i, /ETIMEDOUT/i];

export type CodexExecutionConfig = {
  bin: string;
  workdir: string;
  model?: string;
  sandbox: string;
  approvalPolicy: string;
  skipGitCheck: boolean;
  extraArgs: string[];
  promptPrefix: string;
};

export type CodexEvent = {
  type: string;
  thread_id?: string;
  item?: Record<string, unknown> & {
    type?: string;
    text?: string;
  };
  line?: string;
};

export type CodexTurnInput = {
  config: CodexExecutionConfig;
  prompt: string;
  threadId?: string | null;
  onEvent?: (event: CodexEvent) => Promise<void> | void;
};

export type CodexTurnResult = {
  threadId: string | null;
};

export type CodexTurnRunner = (input: CodexTurnInput) => Promise<CodexTurnResult>;

function runChild(command: string, args: string[], cwd: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });

    child.once("error", reject);
    child.once("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

export async function inspectCodex(config: CodexExecutionConfig) {
  const workdirStat = await fs
    .stat(config.workdir)
    .then((result) => ({
      exists: true,
      isDirectory: result.isDirectory(),
    }))
    .catch(() => ({
      exists: false,
      isDirectory: false,
    }));

  const versionResult = await runChild(config.bin, ["--version"], config.workdir).catch((error: Error) => ({
    code: -1,
    stdout: "",
    stderr: error.message,
  }));

  return {
    ok: workdirStat.exists && workdirStat.isDirectory && versionResult.code === 0,
    version: versionResult.stdout.trim() || versionResult.stderr.trim(),
    workdirExists: workdirStat.exists,
    workdirIsDirectory: workdirStat.isDirectory,
    code: versionResult.code,
    stderr: versionResult.stderr.trim(),
  };
}

export async function runCodexTurn({ config, prompt, threadId, onEvent }: CodexTurnInput): Promise<CodexTurnResult> {
  const args = ["-a", config.approvalPolicy, "-s", config.sandbox, "-C", config.workdir];

  if (config.model) {
    args.push("-m", config.model);
  }

  args.push("exec");

  if (threadId) {
    args.push("resume", "--json");
  } else {
    args.push("--json");
  }

  if (config.skipGitCheck) {
    args.push("--skip-git-repo-check");
  }

  args.push(...config.extraArgs);

  if (threadId) {
    args.push(threadId);
  }

  args.push(prompt);

  const child = spawn(config.bin, args, {
    cwd: config.workdir,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let activeThreadId = threadId || null;
  let stderrBuffer = "";
  let eventQueue = Promise.resolve();

  const stdoutReader = readline.createInterface({ input: child.stdout });
  const stderrReader = readline.createInterface({ input: child.stderr });

  stdoutReader.on("line", (line) => {
    if (!line.trim()) {
      return;
    }

    try {
      const event = JSON.parse(line) as CodexEvent;
      if (event.type === "thread.started" && event.thread_id) {
        activeThreadId = event.thread_id;
      }

      eventQueue = eventQueue.catch(() => undefined).then(() => onEvent?.(event));
    } catch {
      eventQueue = eventQueue.catch(() => undefined).then(() =>
        onEvent?.({
          type: "raw.stdout",
          line,
        }),
      );
    }
  });

  stderrReader.on("line", (line) => {
    stderrBuffer += `${line}\n`;
    eventQueue = eventQueue.catch(() => undefined).then(() =>
      onEvent?.({
        type: "raw.stderr",
        line,
      }),
    );
  });

  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });

  stdoutReader.close();
  stderrReader.close();
  await eventQueue;

  if (exitCode !== 0) {
    throw new Error(`Codex exited with code ${exitCode}: ${stderrBuffer.trim() || "no stderr"}`);
  }

  return {
    threadId: activeThreadId,
  };
}

export function isRetryableCodexError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return RETRYABLE_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export async function runCodexTurnWithRetry({
  config,
  prompt,
  threadId,
  onEvent,
  maxRetries = 1,
  retryDelayMs = 1000,
  runTurn = runCodexTurn,
}: CodexTurnInput & {
  maxRetries?: number;
  retryDelayMs?: number;
  runTurn?: CodexTurnRunner;
}): Promise<CodexTurnResult> {
  let latestThreadId = threadId || null;
  let sawAssistantMessage = false;

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await runTurn({
        config,
        prompt,
        threadId: latestThreadId,
        onEvent: async (event) => {
          if (event.type === "thread.started" && event.thread_id) {
            latestThreadId = event.thread_id;
          }

          if (event.type === "item.completed" && event.item?.type === "agent_message" && event.item.text) {
            sawAssistantMessage = true;
          }

          await onEvent?.(event);
        },
      });
    } catch (error) {
      const canRetry = attempt < maxRetries && isRetryableCodexError(error) && !sawAssistantMessage;
      if (!canRetry) {
        throw error;
      }

      await onEvent?.({
        type: "turn.retry",
        thread_id: latestThreadId ?? undefined,
        item: {
          type: "retry",
          attempt: attempt + 1,
          error: error instanceof Error ? error.message : String(error),
        },
      });

      if (retryDelayMs > 0) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, retryDelayMs);
        });
      }
    }
  }
}
