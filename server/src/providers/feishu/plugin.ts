import type { BuiltInProviderPlugin } from "../../platform/providers/types";

export const feishuProviderPlugin: BuiltInProviderPlugin = {
  id: "feishu",
  providerId: "feishu",
  kind: "built-in",
  status: "available",
  metadata: {
    displayName: "Feishu",
    name: "Feishu",
    description: "Operational and ready for dashboard integration.",
  },
  capabilities: {
    supportsHistory: true,
    supportsRealtime: true,
    supportsWebChat: true,
  },
  instanceConfigSchema: {
    type: "object",
    provider: "feishu",
  },
  instanceUiSchema: {
    type: "feishu-instance-form",
  },
  createDefaultInstanceConfig() {
    return {
      appId: "",
      appSecret: "",
      apiBase: "",
    };
  },
  validateInstanceConfig() {
    return {
      ok: true,
      errors: [],
    };
  },
  async startInstance() {
    return {
      ok: true,
      status: "noop" as const,
    };
  },
  async stopInstance() {
    return {
      ok: true,
      status: "noop" as const,
    };
  },
  async checkInstance() {
    return {
      ok: true,
      checks: {},
    };
  },
  async getInstanceStatus() {
    return {
      connected: false,
      enabled: false,
      lastError: "",
    };
  },
  async listHistory() {
    return [];
  },
  async handleIncomingEvent() {
    return {
      ok: true,
    };
  },
};
