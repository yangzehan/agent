import fs from "node:fs/promises";
import path from "node:path";
import type { LogRecord } from "./log-types";

const LOG_FILE = ".data/logs/platform.jsonl";

export type LogRepository = {
  append(record: LogRecord): Promise<void>;
  list(): Promise<LogRecord[]>;
};

export function makeLogRepository(rootDir: string): LogRepository {
  const filePath = path.join(rootDir, LOG_FILE);
  let writeQueue: Promise<void> = Promise.resolve();

  async function ensureDir() {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
  }

  return {
    async append(record) {
      const payload = `${JSON.stringify(record)}\n`;
      writeQueue = writeQueue.then(async () => {
        await ensureDir();
        await fs.appendFile(filePath, payload, "utf8");
      });
      await writeQueue;
    },

    async list() {
      let raw = "";
      try {
        raw = await fs.readFile(filePath, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return [];
        }

        throw error;
      }

      return raw
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as LogRecord);
    },
  };
}
