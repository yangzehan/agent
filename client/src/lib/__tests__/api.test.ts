import { afterEach, describe, expect, it, vi } from "vitest";
import { startFeishuInstance, stopFeishuInstance, checkFeishuInstance } from "../api";

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("client api helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not send a JSON content-type header when POST requests have no body", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        instance: {
          id: "instance-a",
          provider: "feishu",
          name: "Instance A",
          enabled: true,
          retentionDays: 4,
          config: {},
          runtime: {},
          sessions: {},
          history: {},
          createdAt: "2026-03-22T00:00:00.000Z",
          updatedAt: "2026-03-22T00:00:00.000Z",
        },
        runtime: {
          enabled: true,
          connected: true,
          lastError: "",
          lastStartAt: "2026-03-22T00:00:00.000Z",
          lastEventAt: null,
          queuedSessions: 0,
        },
        ok: true,
        checks: {},
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await startFeishuInstance("instance-a");
    await stopFeishuInstance("instance-a");
    await checkFeishuInstance("instance-a");

    for (const call of fetchMock.mock.calls as unknown as Array<[RequestInfo | URL, RequestInit | undefined]>) {
      const requestInit = call[1];
      expect(requestInit?.method).toBe("POST");
      expect(requestInit?.body).toBeUndefined();
      const headers = new Headers(requestInit?.headers ?? undefined);
      expect(headers.has("Content-Type")).toBe(false);
    }
  });
});
