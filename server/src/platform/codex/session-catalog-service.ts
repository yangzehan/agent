import fs from "node:fs/promises";
import type { Dirent } from "node:fs";
import os from "node:os";
import path from "node:path";

const SESSIONS_RELATIVE_DIR = ".codex/sessions";
const SESSION_LABEL_MAX_LENGTH = 88;

export type CodexSessionCatalogItem = {
  id: string;
  title: string;
  summary: string;
  label: string;
  updatedAt: string;
  source: "local";
};

type CodexSessionCatalogError = {
  code: "SESSION_DISCOVERY_FAILED";
  message: string;
};

export type CodexSessionCatalogResult =
  | {
      ok: true;
      sessions: CodexSessionCatalogItem[];
    }
  | {
      ok: false;
      error: CodexSessionCatalogError;
      sessions: [];
    };

function resolveHomeDir(homeDir?: string) {
  return homeDir || process.env.HOME || os.homedir();
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function extractMessageText(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (Array.isArray(value)) {
    const flattened = value
      .map((part) => extractMessageText(part))
      .filter((part): part is string => Boolean(part))
      .join(" ")
      .trim();
    return flattened || null;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return (
      extractMessageText(record.text) ||
      extractMessageText(record.content) ||
      extractMessageText(record.message) ||
      null
    );
  }

  return null;
}

function collapseWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function truncateLabel(value: string) {
  const normalized = collapseWhitespace(value);
  if (normalized.length <= SESSION_LABEL_MAX_LENGTH) {
    return normalized;
  }

  return `${normalized.slice(0, SESSION_LABEL_MAX_LENGTH - 1).trimEnd()}…`;
}

async function walkSessionFiles(dirPath: string): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }

  const filePaths: string[] = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const childPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      filePaths.push(...(await walkSessionFiles(childPath)));
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      filePaths.push(childPath);
    }
  }

  return filePaths;
}

async function parseSessionFile(filePath: string): Promise<CodexSessionCatalogItem | null> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }

  const stats = await fs.stat(filePath);
  const fallbackId = path.basename(filePath, ".jsonl");
  let id = fallbackId;
  let updatedAt = stats.mtime.toISOString();
  let metaTitle: string | null = null;
  let firstUserMessage: string | null = null;
  let firstAssistantMessage: string | null = null;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (parsed.type === "session_meta") {
      const payload = (parsed.payload ?? {}) as Record<string, unknown>;
      id = asNonEmptyString(payload.id) || id;
      updatedAt = asNonEmptyString(payload.timestamp) || updatedAt;
      metaTitle =
        asNonEmptyString(payload.title) ||
        asNonEmptyString(payload.label) ||
        asNonEmptyString(payload.summary) ||
        metaTitle;
      continue;
    }

    if (parsed.type === "event_msg") {
      const payload = (parsed.payload ?? {}) as Record<string, unknown>;
      const messageType = asNonEmptyString(payload.type);
      const message = extractMessageText(payload.message);

      if (!message) {
        continue;
      }

      if (messageType === "user_message" && !firstUserMessage) {
        firstUserMessage = message;
      }

      if ((messageType === "assistant_message" || messageType === "agent_message") && !firstAssistantMessage) {
        firstAssistantMessage = message;
      }
    }
  }

  const title = metaTitle || firstUserMessage || firstAssistantMessage || id;
  const summary = firstAssistantMessage || firstUserMessage || title;
  const label = truncateLabel(summary || title || `Session ${id.slice(0, 8)}`);

  return {
    id,
    title,
    summary,
    label,
    updatedAt,
    source: "local",
  };
}

export async function listCodexSessions({ homeDir }: { homeDir?: string } = {}): Promise<CodexSessionCatalogItem[]> {
  const sessionsRoot = path.join(resolveHomeDir(homeDir), SESSIONS_RELATIVE_DIR);
  const filePaths = await walkSessionFiles(sessionsRoot);
  const items = await Promise.all(filePaths.map((filePath) => parseSessionFile(filePath)));

  return items
    .filter((item): item is CodexSessionCatalogItem => Boolean(item))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id));
}

export function makeCodexSessionCatalogService({ homeDir }: { homeDir?: string } = {}) {
  return {
    async list(): Promise<CodexSessionCatalogResult> {
      try {
        return {
          ok: true,
          sessions: await listCodexSessions({ homeDir }),
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          ok: false,
          error: {
            code: "SESSION_DISCOVERY_FAILED",
            message,
          },
          sessions: [],
        };
      }
    },
  };
}
