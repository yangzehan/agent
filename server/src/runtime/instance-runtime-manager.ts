import type { InstanceRepository, ProviderInstance } from "../repositories/instance-repository";
import type { RuntimeStateStore } from "../repositories/runtime-state-store";
import {
  createFeishuRuntimeStatus,
  makeFeishuRuntime,
  type FeishuRuntime,
  type FeishuRuntimeFactory,
  type FeishuRuntimeStatus,
} from "../providers/feishu/feishu-runtime";
import {
  noopFeishuEventHandler,
  type FeishuEventHandler,
  type FeishuEventPayload,
} from "../providers/feishu/feishu-event-handler";

export type { FeishuEventHandler, FeishuEventPayload } from "../providers/feishu/feishu-event-handler";
export type { FeishuRuntime, FeishuRuntimeFactory, FeishuRuntimeStatus } from "../providers/feishu/feishu-runtime";

type EventHandlerFactory = (instanceId: string, instance: ProviderInstance) => FeishuEventHandler;

type MakeInstanceRuntimeManagerOptions = {
  instanceRepository: InstanceRepository;
  runtimeStateStore: RuntimeStateStore;
  runtimeFactory?: FeishuRuntimeFactory;
  eventHandlerFactory?: EventHandlerFactory;
};

export type InstanceRuntimeManager = {
  startEnabledInstances(): Promise<void>;
  start(instanceId: string): Promise<FeishuRuntimeStatus>;
  stop(instanceId: string): Promise<FeishuRuntimeStatus>;
  dispatchEvent(instanceId: string, event: FeishuEventPayload): Promise<void>;
  getStatus(instanceId: string): FeishuRuntimeStatus | undefined;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function makeInstanceRuntimeManager({
  instanceRepository,
  runtimeStateStore,
  runtimeFactory = ({ instance, onEvent }) =>
    makeFeishuRuntime({
      instanceId: instance.id,
      config: instance.config,
      eventHandler: onEvent,
    }),
  eventHandlerFactory = () => noopFeishuEventHandler,
}: MakeInstanceRuntimeManagerOptions): InstanceRuntimeManager {
  const runtimes = new Map<string, FeishuRuntime>();

  async function requireInstance(instanceId: string) {
    const instance = await instanceRepository.getById(instanceId);
    if (!instance) {
      throw new Error(`Instance not found: ${instanceId}`);
    }

    if (instance.provider !== "feishu") {
      throw new Error(`Unsupported provider for runtime manager: ${instance.provider}`);
    }

    runtimeStateStore.seed(instance.id, instance.enabled);
    return instance;
  }

  function setStatus(instanceId: string, status: FeishuRuntimeStatus) {
    return runtimeStateStore.set(instanceId, status);
  }

  async function getOrCreateRuntime(instance: ProviderInstance) {
    const existing = runtimes.get(instance.id);
    if (existing) {
      return existing;
    }

    const runtime = runtimeFactory({
      instance,
      onEvent: eventHandlerFactory(instance.id, instance),
    });

    runtimes.set(instance.id, runtime);
    setStatus(instance.id, {
      ...createFeishuRuntimeStatus({ enabled: instance.enabled }),
      ...runtime.getStatus(),
      enabled: instance.enabled,
    });
    return runtime;
  }

  function dropRuntime(instanceId: string) {
    runtimes.delete(instanceId);
  }

  async function persistEnabled(instanceId: string, enabled: boolean) {
    const instance = await instanceRepository.update(instanceId, { enabled });
    if (!instance) {
      throw new Error(`Instance not found: ${instanceId}`);
    }

    runtimeStateStore.seed(instanceId, enabled);
    return instance;
  }

  async function startInstance(instanceId: string) {
    const instance = await persistEnabled(instanceId, true);
    const runtime = await getOrCreateRuntime(instance);

    try {
      const status = await runtime.start();
      return setStatus(instanceId, {
        ...status,
        enabled: true,
      });
    } catch (error) {
      dropRuntime(instanceId);
      return setStatus(instanceId, {
        ...(runtimeStateStore.get(instanceId) ?? createFeishuRuntimeStatus({ enabled: true })),
        enabled: true,
        connected: false,
        lastError: errorMessage(error),
      });
    }
  }

  async function stopInstance(instanceId: string) {
    const instance = await persistEnabled(instanceId, false);
    const runtime = await getOrCreateRuntime(instance);
    const status = await runtime.stop();
    const next = setStatus(instanceId, {
      ...status,
      enabled: false,
    });

    if (!next.connected) {
      dropRuntime(instanceId);
    }

    return next;
  }

  async function dispatchInstanceEvent(instanceId: string, event: FeishuEventPayload) {
    const instance = await requireInstance(instanceId);
    const runtime = await getOrCreateRuntime(instance);
    await runtime.dispatchEvent(event);

    const status = runtime.getStatus();
    setStatus(instanceId, {
      ...status,
      enabled: runtimeStateStore.get(instanceId)?.enabled ?? instance.enabled,
    });
  }

  async function startEnabledInstances() {
      const instances = await instanceRepository.listByProvider("feishu");
      instances.forEach((instance) => {
        runtimeStateStore.seed(instance.id, instance.enabled);
      });

      await Promise.all(
        instances
          .filter((instance) => instance.enabled)
          .map(async (instance) => {
            await startInstance(instance.id);
          }),
      );
  }

  return {
    startEnabledInstances,
    start: startInstance,
    stop: stopInstance,
    dispatchEvent: dispatchInstanceEvent,
    getStatus(instanceId) {
      const persisted = runtimeStateStore.get(instanceId);
      const runtime = runtimes.get(instanceId);

      if (!runtime) {
        return persisted;
      }

      const live = runtime.getStatus();
      const merged = {
        ...live,
        enabled: persisted?.enabled ?? live.enabled,
      };

      runtimeStateStore.set(instanceId, merged);
      return merged;
    },
  };
}
