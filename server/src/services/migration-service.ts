import path from "node:path";
import { readJsonFile } from "../lib/files";
import { DEFAULT_RETENTION_DAYS } from "../lib/retention";
import { makeInstanceRepository, type InstanceConfig, type ProviderInstance } from "../repositories/instance-repository";

const LEGACY_CONFIG_FILE = ".data/runtime-config.json";

const LEGACY_CONFIG_FIELDS = [
  "publicBaseUrl",
  "feishuConnectionMode",
  "feishuApiBase",
  "feishuAppId",
  "feishuAppSecret",
  "feishuVerificationToken",
  "feishuBotOpenId",
  "feishuBotName",
  "feishuEncryptKey",
  "requireMentionInGroup",
  "replyChunkChars",
  "pendingMessage",
  "codexBin",
  "codexWorkdir",
  "codexModel",
  "codexSandbox",
  "codexApprovalPolicy",
  "codexSkipGitCheck",
  "codexPromptPrefix",
  "codexExtraArgs",
  "codexExtraArgsText",
] as const;

type MigrationResult = {
  migrated: boolean;
  instances: ProviderInstance[];
};

function pickLegacyConfig(raw: Record<string, unknown>): InstanceConfig {
  const config: InstanceConfig = {};
  for (const key of LEGACY_CONFIG_FIELDS) {
    if (raw[key] !== undefined) {
      config[key] = raw[key];
    }
  }
  return config;
}

export async function migrateLegacyConfig(rootDir: string): Promise<MigrationResult> {
  const repo = makeInstanceRepository(rootDir);
  const existing = await repo.listByProvider("feishu");
  if (existing.length > 0) {
    return { migrated: false, instances: existing };
  }

  const legacyPath = path.join(rootDir, LEGACY_CONFIG_FILE);
  const legacyConfig = await readJsonFile<Record<string, unknown> | null>(legacyPath, null);
  if (!legacyConfig) {
    return { migrated: false, instances: [] };
  }

  const migrated = await repo.create({
    provider: "feishu",
    name: "Default Feishu",
    enabled: false,
    retentionDays: DEFAULT_RETENTION_DAYS,
    config: pickLegacyConfig(legacyConfig),
    runtime: {},
    sessions: {},
    history: {},
  });

  return { migrated: true, instances: [migrated] };
}
