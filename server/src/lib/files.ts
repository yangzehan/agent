import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const fileWriteQueues = new Map<string, Promise<void>>();

export async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

export async function writeJsonFile<T>(filePath: string, payload: T): Promise<void> {
  const prev = fileWriteQueues.get(filePath) ?? Promise.resolve();
  const next = prev.then(async () => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), "utf8");
    await fs.rename(tmpPath, filePath);
  });

  fileWriteQueues.set(
    filePath,
    next.finally(() => {
      if (fileWriteQueues.get(filePath) === next) {
        fileWriteQueues.delete(filePath);
      }
    }),
  );

  await next;
}
