import { DEFAULT_RETENTION_DAYS } from "../lib/retention";
import { inspectCodex } from "../lib/codex";
import { type LoggerLike, withLogContext } from "../lib/logger";
import { makeCodexSessionCatalogService } from "../platform/codex/session-catalog-service";
import { getBuiltInProviderById, requireBuiltInProviderById } from "../platform/providers/registry";
import { createFeishuRuntimeStatus, type FeishuRuntimeStatus } from "../providers/feishu/feishu-runtime";
import { FeishuClient, normalizeFeishuClientConfig, type FeishuClientConfig } from "../providers/feishu/feishu-client";
import { getProviderById, getProviders } from "../providers/registry";
import type {
  InstanceProvider,
  InstanceRepository,
  ProviderInstance,
  UpdateInstanceInput,
} from "../repositories/instance-repository";
import type { ChatService } from "./chat-service";
import { normalizeCodexConfig } from "./chat-service";
import type { HistoryService } from "./history-service";
import type { InstanceRuntimeManager } from "../runtime/instance-runtime-manager";

type InstanceServiceOptions = {
  instanceRepository: InstanceRepository;
  runtimeManager: InstanceRuntimeManager;
  chatService: ChatService;
  historyService: HistoryService;
  feishuFetch?: typeof fetch;
  codexSessionCatalogService?: ReturnType<typeof makeCodexSessionCatalogService>;
  logger?: LoggerLike;
};

type InstanceSummary = {
  instance: ProviderInstance;
  runtime: FeishuRuntimeStatus;
};

type ValidationFailure = Error & {
  validation?: {
    fieldErrors?: Record<string, string[]>;
    formErrors?: string[];
  };
};

function normalizeFeishuConfig(config: Record<string, unknown>): FeishuClientConfig {
  return normalizeFeishuClientConfig(config);
}

function runtimeFor(instance: ProviderInstance, runtimeManager: InstanceRuntimeManager) {
  return runtimeManager.getStatus(instance.id) ?? createFeishuRuntimeStatus({ enabled: instance.enabled });
}

async function requireInstance(instanceRepository: InstanceRepository, id: string) {
  const instance = await instanceRepository.getById(id);
  if (!instance) {
    throw new Error(`Instance not found: ${id}`);
  }
  return instance;
}

function createValidationError(fieldErrors: Record<string, string[]>) {
  const error = new Error("Validation failed.") as ValidationFailure;
  error.validation = {
    fieldErrors,
    formErrors: [],
  };
  return error;
}

function requireAvailableProvider(providerId: string): InstanceProvider {
  const provider = requireBuiltInProviderById(providerId);
  if (provider.status !== "available") {
    throw new Error(`Provider not available: ${providerId}`);
  }

  return provider.providerId as InstanceProvider;
}

export function makeInstanceService({
  instanceRepository,
  runtimeManager,
  chatService,
  historyService,
  feishuFetch = fetch,
  codexSessionCatalogService = makeCodexSessionCatalogService(),
  logger,
}: InstanceServiceOptions) {
  const log = withLogContext(logger, {
    scope: "platform",
    component: "instance-service",
    providerId: "feishu",
  });

  async function summarizeInstance(instance: ProviderInstance): Promise<InstanceSummary> {
    return {
      instance,
      runtime: runtimeFor(instance, runtimeManager),
    };
  }

  async function listFeishuInstances() {
    const instances = await instanceRepository.listByProvider("feishu");
    return Promise.all(instances.map((instance) => summarizeInstance(instance)));
  }

  function getProviderWorkspace(providerId: string) {
    const provider = getProviderById(providerId);
    if (!provider) {
      throw new Error(`Provider not found: ${providerId}`);
    }

    const plugin = getBuiltInProviderById(providerId);
    return {
      provider: {
        ...provider,
        capabilities: plugin?.capabilities ?? null,
        instanceConfigSchema: plugin?.instanceConfigSchema ?? null,
        instanceUiSchema: plugin?.instanceUiSchema ?? null,
      },
    };
  }

  return {
    async getDashboard() {
      const providers = await this.getProviders();
      return {
        cards: [
          {
            id: "providers",
            title: "Providers",
            href: "/providers",
            providerCount: providers.providers.length,
          },
          {
            id: "logs",
            title: "Logs",
            href: "/logs",
          },
        ],
      };
    },

    async getProviders() {
      const instances = await instanceRepository.listByProvider("feishu");
      return {
        providers: getProviders().map((provider) =>
          provider.id === "feishu"
            ? {
                ...provider,
                instanceCount: instances.length,
              }
            : provider,
        ),
      };
    },

    async getProvider(providerId: string) {
      const workspace = getProviderWorkspace(providerId);
      const instanceCount = providerId === "feishu" ? (await instanceRepository.listByProvider("feishu")).length : 0;

      return {
        provider: {
          ...workspace.provider,
          instanceCount,
        },
      };
    },

    async listProviderInstances(providerId: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return {
        instances: await listFeishuInstances(),
      };
    },

    async createProviderInstance(
      providerId: string,
      input: {
        name?: string;
        enabled?: boolean;
        retentionDays?: number;
        config?: Record<string, unknown>;
      },
    ) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.createFeishuInstance(input);
    },

    async listFeishuInstances() {
      return {
        instances: await listFeishuInstances(),
      };
    },

    async createFeishuInstance(input: {
      name?: string;
      enabled?: boolean;
      retentionDays?: number;
      config?: Record<string, unknown>;
    }) {
      const instance = await instanceRepository.create({
        provider: "feishu",
        name: input.name?.trim() || "New Feishu",
        enabled: Boolean(input.enabled),
        retentionDays: input.retentionDays ?? DEFAULT_RETENTION_DAYS,
        config: { ...(input.config ?? {}) },
        runtime: {},
        sessions: {},
        history: {},
      });

      if (instance.enabled) {
        await runtimeManager.start(instance.id);
      }

      log.info(
        {
          event: "instance.created",
          instanceId: instance.id,
          metadata: {
            enabled: instance.enabled,
            retentionDays: instance.retentionDays,
          },
        },
        "created provider instance",
      );

      return summarizeInstance((await requireInstance(instanceRepository, instance.id)) as ProviderInstance);
    },

    async getFeishuInstance(id: string) {
      const instance = await requireInstance(instanceRepository, id);
      return summarizeInstance(instance);
    },

    async getProviderInstance(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.getFeishuInstance(id);
    },

    async getFeishuBindings(id: string) {
      const instance = await requireInstance(instanceRepository, id);
      return {
        bindings: instance.bindings,
      };
    },

    async getProviderBindings(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for bindings: ${providerId}`);
      }

      return this.getFeishuBindings(id);
    },

    async updateFeishuInstance(id: string, input: UpdateInstanceInput) {
      const current = await requireInstance(instanceRepository, id);
      const desiredEnabled = input.enabled ?? current.enabled;
      const shouldRestartForConfig = current.enabled && input.config !== undefined;
      if (shouldRestartForConfig) {
        const stopped = await runtimeManager.stop(id);
        if (stopped.connected) {
          throw new Error("Failed to stop runtime before applying config update.");
        }
      }

      const updated = await instanceRepository.update(id, input);
      if (!updated) {
        throw new Error(`Instance not found: ${id}`);
      }

      if (desiredEnabled) {
        await runtimeManager.start(id);
      }

      if (!desiredEnabled && current.enabled && !shouldRestartForConfig) {
        await runtimeManager.stop(id);
      }

      log.info(
        {
          event: "instance.updated",
          instanceId: id,
          metadata: {
            desiredEnabled,
            changedConfig: input.config !== undefined,
            changedBindings: input.bindings !== undefined,
          },
        },
        "updated provider instance",
      );

      return summarizeInstance((await requireInstance(instanceRepository, id)) as ProviderInstance);
    },

    async updateProviderInstance(providerId: string, id: string, input: UpdateInstanceInput) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.updateFeishuInstance(id, input);
    },

    async updateFeishuBindings(id: string, input: { codexSessionId: string | null }) {
      await requireInstance(instanceRepository, id);

      if (input.codexSessionId === null) {
        const updated = await instanceRepository.update(id, {
          bindings: {
            codexSessionId: null,
            codexSessionLabel: null,
            bindingUpdatedAt: null,
            bindingSource: null,
          },
        });

        if (!updated) {
          throw new Error(`Instance not found: ${id}`);
        }

        log.info(
          {
            event: "binding.cleared",
            instanceId: id,
          },
          "cleared Codex binding",
        );

        return summarizeInstance(updated);
      }

      const catalog = await codexSessionCatalogService.list();
      if (!catalog.ok) {
        throw new Error(catalog.error.message);
      }

      const session = catalog.sessions.find((item) => item.id === input.codexSessionId);
      if (!session) {
        throw createValidationError({
          codexSessionId: [`Unknown Codex session id: ${input.codexSessionId}`],
        });
      }

      const updated = await instanceRepository.update(id, {
        bindings: {
          codexSessionId: session.id,
          codexSessionLabel: session.label,
          bindingUpdatedAt: new Date().toISOString(),
          bindingSource: "manual",
        },
      });

      if (!updated) {
        throw new Error(`Instance not found: ${id}`);
      }

      log.info(
        {
          event: "binding.updated",
          instanceId: id,
          sessionId: session.id,
          metadata: {
            codexSessionId: session.id,
            codexSessionLabel: session.label,
          },
        },
        "updated Codex binding",
      );

      return summarizeInstance(updated);
    },

    async updateProviderBindings(providerId: string, id: string, input: { codexSessionId: string | null }) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for bindings: ${providerId}`);
      }

      return this.updateFeishuBindings(id, input);
    },

    async deleteFeishuInstance(id: string) {
      const instance = await requireInstance(instanceRepository, id);
      const runtime = runtimeFor(instance, runtimeManager);
      const shouldStop = instance.enabled || runtime.connected;
      if (shouldStop) {
        await runtimeManager.stop(id);
      }

      const deleted = await instanceRepository.delete(id);
      if (!deleted) {
        throw new Error(`Instance not found: ${id}`);
      }

      log.info(
        {
          event: "instance.deleted",
          instanceId: id,
          metadata: {
            runtimeStopped: shouldStop,
          },
        },
        "deleted provider instance",
      );

      return {
        ok: true,
        runtimeStopped: shouldStop,
      };
    },

    async deleteProviderInstance(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.deleteFeishuInstance(id);
    },

    async duplicateFeishuInstance(id: string) {
      await requireInstance(instanceRepository, id);
      const duplicated = await instanceRepository.duplicate(id);
      log.info(
        {
          event: "instance.duplicated",
          instanceId: duplicated.id,
          metadata: {
            sourceInstanceId: id,
          },
        },
        "duplicated provider instance",
      );
      return summarizeInstance(duplicated);
    },

    async duplicateProviderInstance(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.duplicateFeishuInstance(id);
    },

    async startFeishuInstance(id: string) {
      const runtime = await runtimeManager.start(id);
      const instance = await requireInstance(instanceRepository, id);
      log.info(
        {
          event: "instance.started",
          instanceId: id,
          metadata: {
            connected: runtime.connected,
            lastError: runtime.lastError,
          },
        },
        "started provider instance",
      );
      return {
        instance,
        runtime,
      };
    },

    async startProviderInstance(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.startFeishuInstance(id);
    },

    async stopFeishuInstance(id: string) {
      const runtime = await runtimeManager.stop(id);
      const instance = await requireInstance(instanceRepository, id);
      log.info(
        {
          event: "instance.stopped",
          instanceId: id,
          metadata: {
            connected: runtime.connected,
            lastError: runtime.lastError,
          },
        },
        "stopped provider instance",
      );
      return {
        instance,
        runtime,
      };
    },

    async stopProviderInstance(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.stopFeishuInstance(id);
    },

    async checkFeishuInstance(id: string) {
      const instance = await requireInstance(instanceRepository, id);
      const codex = await inspectCodex(normalizeCodexConfig(instance));
      const client = new FeishuClient(normalizeFeishuConfig(instance.config), feishuFetch);

      try {
        const token = await client.getTenantAccessToken();
        log.info(
          {
            event: "instance.checked",
            instanceId: id,
            metadata: {
              ok: codex.ok,
              feishuOk: true,
            },
          },
          "checked provider instance",
        );
        return {
          ok: codex.ok,
          checks: {
            codex,
            feishu: {
              ok: true,
              expiresAt: token.expiresAt,
            },
            runtime: runtimeManager.getStatus(id) ?? null,
          },
        };
      } catch (error) {
        log.warn(
          {
            event: "instance.check_failed",
            instanceId: id,
            metadata: {
              ok: false,
              error: error instanceof Error ? error.message : String(error),
            },
          },
          "provider instance health check failed",
        );
        return {
          ok: false,
          checks: {
            codex,
            feishu: {
              ok: false,
              error: error instanceof Error ? error.message : String(error),
            },
            runtime: runtimeManager.getStatus(id) ?? null,
          },
        };
      }
    },

    async checkProviderInstance(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for instances: ${providerId}`);
      }

      return this.checkFeishuInstance(id);
    },

    async runWebChat(id: string, prompt: string) {
      await requireInstance(instanceRepository, id);
      return chatService.runWebChat({ instanceId: id, prompt });
    },

    async runProviderWebChat(providerId: string, id: string, prompt: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for chat: ${providerId}`);
      }

      return this.runWebChat(id, prompt);
    },

    async getWebChat(id: string) {
      return chatService.getWebChat(id);
    },

    async getProviderWebChat(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for chat: ${providerId}`);
      }

      return this.getWebChat(id);
    },

    async resetWebChat(id: string) {
      await chatService.resetWebChat(id);
      return { ok: true };
    },

    async resetProviderWebChat(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for chat: ${providerId}`);
      }

      return this.resetWebChat(id);
    },

    async deleteWebChat(id: string) {
      await chatService.resetWebChat(id);
      return { ok: true };
    },

    async deleteProviderWebChat(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for chat: ${providerId}`);
      }

      return this.deleteWebChat(id);
    },

    async getFeishuHistory(id: string) {
      await requireInstance(instanceRepository, id);
      return {
        history: await historyService.getFeishuHistory(id),
      };
    },

    async getProviderHistory(providerId: string, id: string) {
      const normalizedProviderId = requireAvailableProvider(providerId);
      if (normalizedProviderId !== "feishu") {
        throw new Error(`Provider not supported for history: ${providerId}`);
      }

      return this.getFeishuHistory(id);
    },
  };
}
