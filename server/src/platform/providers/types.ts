export type ProviderStatus = "available" | "coming-soon";

export type ProviderCapabilities = {
  supportsHistory: boolean;
  supportsRealtime: boolean;
  supportsWebChat: boolean;
};

export type ProviderMetadata = {
  displayName: string;
  name: string;
  description: string;
};

export type ProviderValidationResult = {
  ok: boolean;
  errors: string[];
};

export type ProviderRuntimeStatus = {
  connected: boolean;
  enabled: boolean;
  lastError: string;
};

export type ProviderStartInput = {
  instanceId: string;
  config: Record<string, unknown>;
};

export type ProviderStopInput = {
  instanceId: string;
};

export type ProviderCheckInput = {
  instanceId: string;
  config: Record<string, unknown>;
};

export type ProviderStatusInput = {
  instanceId: string;
};

export type ProviderHistoryInput = {
  instanceId: string;
};

export type ProviderIncomingEventInput = {
  instanceId: string;
  event: Record<string, unknown>;
};

export type BuiltInProviderPlugin = {
  id: string;
  providerId: string;
  kind: "built-in";
  status: ProviderStatus;
  metadata: ProviderMetadata;
  capabilities: ProviderCapabilities;
  instanceConfigSchema: Record<string, unknown>;
  instanceUiSchema: Record<string, unknown>;
  createDefaultInstanceConfig(): Record<string, unknown>;
  validateInstanceConfig(config: Record<string, unknown>): ProviderValidationResult;
  startInstance(input: ProviderStartInput): Promise<{ ok: true; status: "noop" }>;
  stopInstance(input: ProviderStopInput): Promise<{ ok: true; status: "noop" }>;
  checkInstance(input: ProviderCheckInput): Promise<{ ok: true; checks: Record<string, unknown> }>;
  getInstanceStatus(input: ProviderStatusInput): Promise<ProviderRuntimeStatus>;
  listHistory(input: ProviderHistoryInput): Promise<unknown[]>;
  handleIncomingEvent(input: ProviderIncomingEventInput): Promise<{ ok: true }>;
};
