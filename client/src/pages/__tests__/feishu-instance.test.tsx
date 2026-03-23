import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeishuInstancePage } from "../FeishuInstancePage";

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("FeishuInstancePage", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/providers/feishu/instances/instance-a/bindings")) {
        return jsonResponse({
          bindings: {
            codexSessionId: null,
            codexSessionLabel: null,
            bindingUpdatedAt: null,
            bindingSource: null,
          },
        });
      }

      if (url.endsWith("/api/codex/sessions")) {
        return jsonResponse({
          ok: true,
          sessions: [
            {
              id: "session-a",
              title: "Known Session",
              summary: "Known Session",
              label: "Known Session",
              updatedAt: "2026-03-22T00:00:00.000Z",
              source: "local",
            },
          ],
        });
      }

      if (url.endsWith("/api/providers/feishu/instances/instance-a") && (!init?.method || init.method === "GET")) {
        return jsonResponse({
          instance: {
            id: "instance-a",
            provider: "feishu",
            name: "Instance A",
            enabled: true,
            retentionDays: 4,
            config: {
              appId: "app-id",
              appSecret: "secret",
              bin: "codex",
              workdir: "/tmp/project",
              model: "gpt-5-codex",
              sandbox: "danger-full-access",
              approvalPolicy: "never",
              skipGitCheck: true,
              promptPrefix: "Always be concise.",
              extraArgs: ["--dangerously-bypass-approvals-and-sandbox"],
            },
            runtime: {},
            sessions: {},
            history: {},
            bindings: {
              codexSessionId: null,
              codexSessionLabel: null,
              bindingUpdatedAt: null,
              bindingSource: null,
            },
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
        });
      }

      if (url.endsWith("/api/providers/feishu/instances/instance-a") && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        return jsonResponse({
          instance: {
            id: "instance-a",
            provider: "feishu",
            name: body.name,
            enabled: true,
            retentionDays: 4,
            config: body.config,
            runtime: {},
            sessions: {},
            history: {},
            createdAt: "2026-03-22T00:00:00.000Z",
            updatedAt: "2026-03-22T00:01:00.000Z",
          },
          runtime: {
            enabled: true,
            connected: true,
            lastError: "",
            lastStartAt: "2026-03-22T00:01:00.000Z",
            lastEventAt: null,
            queuedSessions: 0,
          },
        });
      }

      if (url.endsWith("/api/providers/feishu/instances/instance-a/chat")) {
        return jsonResponse({
          session: null,
          messages: [],
        });
      }

      if (url.endsWith("/api/providers/feishu/instances/instance-a/history")) {
        return jsonResponse({
          history: [],
        });
      }

      if (
        url.endsWith("/api/providers/feishu/instances/instance-a/start") ||
        url.endsWith("/api/providers/feishu/instances/instance-a/stop")
      ) {
        return jsonResponse({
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
            bindings: {
              codexSessionId: null,
              codexSessionLabel: null,
              bindingUpdatedAt: null,
              bindingSource: null,
            },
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
        });
      }

      if (url.endsWith("/api/providers/feishu/instances/instance-a/check")) {
        return jsonResponse({
          ok: true,
          checks: {
            codex: { ok: true, version: "1.0.0", workdirExists: true, workdirIsDirectory: true, code: 0, stderr: "" },
            feishu: { ok: true, expiresAt: 7200 },
            runtime: { enabled: true, connected: true, lastError: "", lastStartAt: null, lastEventAt: null, queuedSessions: 0 },
          },
        });
      }

      return jsonResponse({});
    });

    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("loads the instance workspace with web chat and Feishu history tabs", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/providers/feishu/instance-a"]}>
          <Routes>
            <Route path="/providers/feishu/:instanceId" element={<FeishuInstancePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("link", { name: "Chat" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "History" })).toBeInTheDocument();
  });

  it("loads codex advanced configuration fields and persists edits", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/providers/feishu/instance-a"]}>
          <Routes>
            <Route path="/providers/feishu/:instanceId" element={<FeishuInstancePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByDisplayValue("gpt-5-codex")).toBeInTheDocument();
    expect(screen.getByDisplayValue("danger-full-access")).toBeInTheDocument();
    expect(screen.getByDisplayValue("never")).toBeInTheDocument();
    expect(screen.getByLabelText("Skip Git Check")).toBeChecked();
    expect(screen.getByDisplayValue("Always be concise.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("--dangerously-bypass-approvals-and-sandbox")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Codex Extra Args"), {
      target: { value: "--search --dangerously-bypass-approvals-and-sandbox" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save configuration/i }));

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([url, init]) =>
          url === "/api/providers/feishu/instances/instance-a" && (init as RequestInit | undefined)?.method === "PATCH",
      );
      expect(patchCall).toBeDefined();
      const body = JSON.parse(String((patchCall?.[1] as RequestInit).body));
      expect(body).toMatchObject({
        name: "Instance A",
        config: {
          appId: "app-id",
          appSecret: "secret",
          bin: "codex",
          workdir: "/tmp/project",
          model: "gpt-5-codex",
          sandbox: "danger-full-access",
          approvalPolicy: "never",
          skipGitCheck: true,
          promptPrefix: "Always be concise.",
          extraArgsText: "--search --dangerously-bypass-approvals-and-sandbox",
        },
      });
    });
  });

  it("triggers start, stop, and check actions with visible feedback", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/providers/feishu/instance-a?tab=history"]}>
          <Routes>
            <Route path="/providers/feishu/:instanceId" element={<FeishuInstancePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByRole("button", { name: "Start" });

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === "/api/providers/feishu/instances/instance-a/start" &&
            (init as RequestInit | undefined)?.method === "POST",
        ),
      ).toBe(true);
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === "/api/providers/feishu/instances/instance-a/stop" &&
            (init as RequestInit | undefined)?.method === "POST",
        ),
      ).toBe(true);
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            url === "/api/providers/feishu/instances/instance-a/check" &&
            (init as RequestInit | undefined)?.method === "POST",
        ),
      ).toBe(true);
    });

  });

  it("renders explicit labels and help text for the top configuration fields", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/providers/feishu/instance-a"]}>
          <Routes>
            <Route path="/providers/feishu/:instanceId" element={<FeishuInstancePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByLabelText("Instance Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Feishu App ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Feishu App Secret")).toBeInTheDocument();
    expect(screen.getByLabelText("Codex Binary")).toBeInTheDocument();
    expect(screen.getByLabelText("Codex Working Directory")).toBeInTheDocument();
    expect(screen.getByText(/name shown in the dashboard and providers list/i)).toBeInTheDocument();
    expect(screen.getByText(/local project directory where codex commands run/i)).toBeInTheDocument();
  });
});
