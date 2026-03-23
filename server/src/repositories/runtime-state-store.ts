import { createFeishuRuntimeStatus, type FeishuRuntimeStatus } from "../providers/feishu/feishu-runtime";

export type RuntimeStateStore = {
  get(instanceId: string): FeishuRuntimeStatus | undefined;
  set(instanceId: string, status: FeishuRuntimeStatus): FeishuRuntimeStatus;
  seed(instanceId: string, enabled: boolean): FeishuRuntimeStatus;
  delete(instanceId: string): void;
};

export function makeRuntimeStateStore(): RuntimeStateStore {
  const states = new Map<string, FeishuRuntimeStatus>();

  return {
    get(instanceId) {
      const status = states.get(instanceId);
      return status ? { ...status } : undefined;
    },

    set(instanceId, status) {
      const next = { ...status };
      states.set(instanceId, next);
      return { ...next };
    },

    seed(instanceId, enabled) {
      const existing = states.get(instanceId);
      if (existing) {
        const next = {
          ...existing,
          enabled,
        };
        states.set(instanceId, next);
        return { ...next };
      }

      const seeded = createFeishuRuntimeStatus({ enabled });
      states.set(instanceId, seeded);
      return { ...seeded };
    },

    delete(instanceId) {
      states.delete(instanceId);
    },
  };
}
