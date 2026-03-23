import { getBuiltInProviders } from "../platform/providers/registry";
import type { ProviderStatus } from "../platform/providers/types";

export type Provider = {
  id: string;
  name: string;
  status: ProviderStatus;
  description: string;
};

export function getProviders(): Provider[] {
  const builtInProviders = getBuiltInProviders().map((provider) => ({
    id: provider.id,
    name: provider.metadata.name,
    status: provider.status,
    description: provider.metadata.description,
  }));

  const placeholders: Provider[] = [
    {
      id: "slack",
      name: "Slack",
      status: "coming-soon",
      description: "Placeholder for future provider support.",
    },
    {
      id: "teams",
      name: "Microsoft Teams",
      status: "coming-soon",
      description: "Placeholder for future provider support.",
    },
  ];
  const seen = new Set(builtInProviders.map((provider) => provider.id));

  return builtInProviders.concat(placeholders.filter((provider) => !seen.has(provider.id)));
}

export function getProviderById(id: string): Provider | null {
  return getProviders().find((provider) => provider.id === id) ?? null;
}
