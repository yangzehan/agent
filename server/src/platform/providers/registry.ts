import type { BuiltInProviderPlugin } from "./types";
import { feishuProviderPlugin } from "../../providers/feishu/plugin";

const builtInProviders: BuiltInProviderPlugin[] = [
  feishuProviderPlugin,
];

export function getBuiltInProviders(): BuiltInProviderPlugin[] {
  return builtInProviders.map((provider) => ({
    ...provider,
    metadata: { ...provider.metadata },
    capabilities: { ...provider.capabilities },
    instanceConfigSchema: { ...provider.instanceConfigSchema },
    instanceUiSchema: { ...provider.instanceUiSchema },
  }));
}

export function getBuiltInProviderById(id: string): BuiltInProviderPlugin | null {
  const provider = builtInProviders.find((candidate) => candidate.id === id);
  if (!provider) {
    return null;
  }

  return {
    ...provider,
    metadata: { ...provider.metadata },
    capabilities: { ...provider.capabilities },
    instanceConfigSchema: { ...provider.instanceConfigSchema },
    instanceUiSchema: { ...provider.instanceUiSchema },
  };
}

export function requireBuiltInProviderById(id: string): BuiltInProviderPlugin {
  const provider = getBuiltInProviderById(id);
  if (!provider) {
    throw new Error(`Provider not found: ${id}`);
  }

  return provider;
}
