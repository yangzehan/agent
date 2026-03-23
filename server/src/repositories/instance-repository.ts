import path from "node:path";
import crypto from "node:crypto";
import { readJsonFile, writeJsonFile } from "../lib/files";
import { normalizeRetentionDays } from "../lib/retention";

const INSTANCES_FILE = ".data/instances.json";
const COPY_SUFFIX = " (Copy)";

export type InstanceProvider = "feishu";

export type InstanceConfig = Record<string, unknown>;
export type RuntimeState = Record<string, unknown>;
export type SessionState = Record<string, unknown>;
export type HistoryState = Record<string, unknown>;
export type ProviderBindings = {
  codexSessionId: string | null;
  codexSessionLabel: string | null;
  bindingUpdatedAt: string | null;
  bindingSource: "manual" | "auto" | null;
};

export function createDefaultProviderBindings(): ProviderBindings {
  return {
    codexSessionId: null,
    codexSessionLabel: null,
    bindingUpdatedAt: null,
    bindingSource: null,
  };
}

function normalizeBindings(input: Partial<ProviderBindings> | null | undefined): ProviderBindings {
  const defaults = createDefaultProviderBindings();
  const candidate = input ?? {};

  return {
    codexSessionId: typeof candidate.codexSessionId === "string" ? candidate.codexSessionId : defaults.codexSessionId,
    codexSessionLabel:
      typeof candidate.codexSessionLabel === "string" ? candidate.codexSessionLabel : defaults.codexSessionLabel,
    bindingUpdatedAt:
      typeof candidate.bindingUpdatedAt === "string" ? candidate.bindingUpdatedAt : defaults.bindingUpdatedAt,
    bindingSource:
      candidate.bindingSource === "manual" || candidate.bindingSource === "auto"
        ? candidate.bindingSource
        : defaults.bindingSource,
  };
}

export type ProviderInstance = {
  id: string;
  provider: InstanceProvider;
  name: string;
  enabled: boolean;
  retentionDays: number;
  config: InstanceConfig;
  runtime: RuntimeState;
  sessions: SessionState;
  history: HistoryState;
  bindings: ProviderBindings;
  createdAt: string;
  updatedAt: string;
};

type InstanceStore = {
  instances: ProviderInstance[];
};

export type SaveManyInstanceInput = {
  id: string;
  provider: InstanceProvider;
  name: string;
  enabled: boolean;
  retentionDays: number;
  config?: InstanceConfig;
  runtime?: RuntimeState;
  sessions?: SessionState;
  history?: HistoryState;
  bindings?: Partial<ProviderBindings>;
  createdAt?: string;
  updatedAt?: string;
};

export type CreateInstanceInput = {
  provider: InstanceProvider;
  name: string;
  enabled: boolean;
  retentionDays: number;
  config?: InstanceConfig;
  runtime?: RuntimeState;
  sessions?: SessionState;
  history?: HistoryState;
  bindings?: Partial<ProviderBindings>;
};

export type UpdateInstanceInput = Partial<Omit<ProviderInstance, "id" | "createdAt" | "updatedAt" | "bindings">> & {
  bindings?: Partial<ProviderBindings>;
};

export type InstanceRepository = {
  listAll(): Promise<ProviderInstance[]>;
  listByProvider(provider: InstanceProvider): Promise<ProviderInstance[]>;
  getById(id: string): Promise<ProviderInstance | null>;
  saveMany(instances: SaveManyInstanceInput[]): Promise<void>;
  create(input: CreateInstanceInput): Promise<ProviderInstance>;
  update(id: string, input: UpdateInstanceInput): Promise<ProviderInstance | null>;
  delete(id: string): Promise<boolean>;
  duplicate(id: string): Promise<ProviderInstance>;
};

function createEmptyStore(): InstanceStore {
  return { instances: [] };
}

function cloneInstance(instance: ProviderInstance): ProviderInstance {
  return {
    ...instance,
    config: { ...instance.config },
    runtime: { ...instance.runtime },
    sessions: { ...instance.sessions },
    history: { ...instance.history },
    bindings: { ...instance.bindings },
  };
}

function cloneStore(store: InstanceStore): InstanceStore {
  return {
    instances: store.instances.map(cloneInstance),
  };
}

function normalizeInstance(input: SaveManyInstanceInput): ProviderInstance {
  const timestamp = nowIso();
  const createdAt = input.createdAt ?? timestamp;
  return {
    id: String(input.id),
    provider: input.provider,
    name: String(input.name),
    enabled: Boolean(input.enabled),
    retentionDays: normalizeRetentionDays(input.retentionDays),
    config: { ...(input.config || {}) },
    runtime: { ...(input.runtime || {}) },
    sessions: { ...(input.sessions || {}) },
    history: { ...(input.history || {}) },
    bindings: normalizeBindings(input.bindings),
    createdAt,
    updatedAt: input.updatedAt ?? createdAt,
  };
}

function nowIso() {
  return new Date().toISOString();
}

export function makeInstanceRepository(rootDir: string): InstanceRepository {
  const filePath = path.join(rootDir, INSTANCES_FILE);
  let writeQueue: Promise<void> = Promise.resolve();

  async function readStore(): Promise<InstanceStore> {
    const raw = await readJsonFile<InstanceStore | { instances?: unknown }>(filePath, createEmptyStore());
    if (!Array.isArray(raw.instances)) {
      return createEmptyStore();
    }

    return {
      instances: raw.instances.map((item) => normalizeInstance(item as ProviderInstance)),
    };
  }

  async function writeStore(store: InstanceStore): Promise<void> {
    await writeJsonFile(filePath, cloneStore(store));
  }

  async function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
    const previous = writeQueue;
    let release: () => void = () => {};
    writeQueue = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      return await task();
    } finally {
      release();
    }
  }

  return {
    async listAll() {
      const store = await readStore();
      return store.instances.map(cloneInstance);
    },

    async listByProvider(provider) {
      const store = await readStore();
      return store.instances.filter((instance) => instance.provider === provider).map(cloneInstance);
    },

    async getById(id) {
      const store = await readStore();
      const found = store.instances.find((instance) => instance.id === id);
      return found ? cloneInstance(found) : null;
    },

    async saveMany(instances) {
      await withWriteLock(async () => {
        const normalized = instances.map(normalizeInstance);
        await writeStore({ instances: normalized });
      });
    },

    async create(input) {
      return withWriteLock(async () => {
        const store = await readStore();
        const timestamp = nowIso();
        const instance: ProviderInstance = {
          id: crypto.randomUUID(),
          provider: input.provider,
          name: input.name,
          enabled: input.enabled,
          retentionDays: normalizeRetentionDays(input.retentionDays),
          config: { ...(input.config || {}) },
          runtime: { ...(input.runtime || {}) },
          sessions: { ...(input.sessions || {}) },
          history: { ...(input.history || {}) },
          bindings: normalizeBindings(input.bindings),
          createdAt: timestamp,
          updatedAt: timestamp,
        };

        store.instances.push(instance);
        await writeStore(store);
        return cloneInstance(instance);
      });
    },

    async update(id, input) {
      return withWriteLock(async () => {
        const store = await readStore();
        const index = store.instances.findIndex((instance) => instance.id === id);
        if (index < 0) {
          return null;
        }

        const current = store.instances[index];
        const next: ProviderInstance = {
          ...current,
          ...input,
          retentionDays: normalizeRetentionDays(input.retentionDays ?? current.retentionDays),
          config: { ...(input.config ?? current.config) },
          runtime: { ...(input.runtime ?? current.runtime) },
          sessions: { ...(input.sessions ?? current.sessions) },
          history: { ...(input.history ?? current.history) },
          bindings: normalizeBindings({ ...current.bindings, ...(input.bindings ?? {}) }),
          updatedAt: nowIso(),
        };

        store.instances[index] = next;
        await writeStore(store);
        return cloneInstance(next);
      });
    },

    async delete(id) {
      return withWriteLock(async () => {
        const store = await readStore();
        const initialCount = store.instances.length;
        store.instances = store.instances.filter((instance) => instance.id !== id);
        if (store.instances.length === initialCount) {
          return false;
        }
        await writeStore(store);
        return true;
      });
    },

    async duplicate(id) {
      return withWriteLock(async () => {
        const store = await readStore();
        const source = store.instances.find((instance) => instance.id === id);
        if (!source) {
          throw new Error(`Instance not found: ${id}`);
        }

        const timestamp = nowIso();
        const duplicated: ProviderInstance = {
          id: crypto.randomUUID(),
          provider: source.provider,
          name: `${source.name}${COPY_SUFFIX}`,
          enabled: false,
          retentionDays: source.retentionDays,
          config: { ...source.config },
          runtime: {},
          sessions: {},
          history: {},
          bindings: createDefaultProviderBindings(),
          createdAt: timestamp,
          updatedAt: timestamp,
        };

        store.instances.push(duplicated);
        await writeStore(store);
        return cloneInstance(duplicated);
      });
    },
  };
}
