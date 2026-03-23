// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getBuiltInProviderById, getBuiltInProviders } from "../src/platform/providers/registry";

describe("platform provider registry", () => {
  it("registers the Feishu built-in provider plugin with the approved contract boundary", async () => {
    const providers = getBuiltInProviders();
    const feishu = getBuiltInProviderById("feishu");

    expect(providers.map((provider) => provider.id)).toContain("feishu");
    expect(feishu).toMatchObject({
      providerId: "feishu",
      status: "available",
      metadata: {
        displayName: "Feishu",
        name: "Feishu",
        description: expect.any(String),
      },
      capabilities: {
        supportsHistory: true,
        supportsRealtime: true,
        supportsWebChat: true,
      },
      instanceConfigSchema: expect.any(Object),
      instanceUiSchema: expect.any(Object),
    });

    expect(feishu?.createDefaultInstanceConfig()).toEqual(expect.any(Object));
    expect(feishu?.validateInstanceConfig(feishu.createDefaultInstanceConfig())).toEqual({
      ok: true,
      errors: [],
    });
    await expect(feishu?.startInstance({ instanceId: "instance-a", config: {} })).resolves.toEqual({
      ok: true,
      status: "noop",
    });
    await expect(feishu?.stopInstance({ instanceId: "instance-a" })).resolves.toEqual({
      ok: true,
      status: "noop",
    });
    await expect(feishu?.checkInstance({ instanceId: "instance-a", config: {} })).resolves.toMatchObject({
      ok: true,
      checks: {},
    });
    await expect(feishu?.getInstanceStatus({ instanceId: "instance-a" })).resolves.toEqual({
      connected: false,
      enabled: false,
      lastError: "",
    });
    await expect(feishu?.listHistory({ instanceId: "instance-a" })).resolves.toEqual([]);
    await expect(
      feishu?.handleIncomingEvent({
        instanceId: "instance-a",
        event: { type: "noop" },
      }),
    ).resolves.toEqual({
      ok: true,
    });
  });
});
