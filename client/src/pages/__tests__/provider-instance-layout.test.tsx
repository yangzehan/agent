import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../app/i18n";
import { ProviderInstanceLayout } from "../ProviderInstanceLayout";
import { ProviderInstanceChatPage } from "../ProviderInstanceChatPage";
import { ProviderInstanceHistoryPage } from "../ProviderInstanceHistoryPage";

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("ProviderInstanceLayout", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url.endsWith("/api/providers/feishu/instances/instance-a")) {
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

        return jsonResponse({});
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the overview workspace on the base instance route", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/providers/feishu/instance-a"]}>
          <Routes>
            <Route path="/providers/:providerId/:instanceId" element={<ProviderInstanceLayout />}>
              <Route path="chat" element={<ProviderInstanceChatPage />} />
              <Route path="history" element={<ProviderInstanceHistoryPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("heading", { name: /^configuration$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^bindings$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^operations$/i })).toBeInTheDocument();
    expect(screen.queryByText(/no transcript yet/i)).not.toBeInTheDocument();
  });

  it("renders chat and history as dedicated child routes under a provider instance", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/providers/feishu/instance-a/chat"]}>
          <Routes>
            <Route path="/providers/:providerId/:instanceId" element={<ProviderInstanceLayout />}>
              <Route path="chat" element={<ProviderInstanceChatPage />} />
              <Route path="history" element={<ProviderInstanceHistoryPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect((await screen.findAllByText(/no transcript yet/i)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/configuration/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /history/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /chat/i })).toHaveAttribute("aria-current", "page");
    expect(screen.getByLabelText(/web chat prompt/i)).toBeInTheDocument();
  });

  it("localizes the workspace in Chinese and truncates long session labels", async () => {
    window.localStorage.setItem("agent-platform-locale", "zh-CN");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url.endsWith("/api/providers/feishu/instances/instance-a")) {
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
              },
              runtime: {},
              sessions: {},
              history: {},
              bindings: {
                codexSessionId: "session-a",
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

        if (url.endsWith("/api/providers/feishu/instances/instance-a/bindings")) {
          return jsonResponse({
            bindings: {
              codexSessionId: "session-a",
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
                title: "Long Session",
                summary:
                  "This is a very long Codex session label that should be truncated before it reaches the select control because the full raw summary makes the layout unreadable.",
                label:
                  "This is a very long Codex session label that should be truncated before it reaches the select control because the full raw summary makes the layout unreadable.",
                updatedAt: "2026-03-22T00:00:00.000Z",
                source: "local",
              },
            ],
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

        return jsonResponse({});
      }),
    );

    const queryClient = new QueryClient();

    render(
      <I18nProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/providers/feishu/instance-a"]}>
            <Routes>
              <Route path="/providers/:providerId/:instanceId" element={<ProviderInstanceLayout />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      </I18nProvider>,
    );

    expect(await screen.findByText("配置")).toBeInTheDocument();
    expect(screen.getByText("实例名称")).toBeInTheDocument();
    expect(screen.getByText("运行时已排队 0 个会话。")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /This is a very long Codex session label/ }).textContent).toContain("…");
    expect(screen.getByRole("option", { name: "下一次成功对话时创建并绑定新会话" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存绑定" })).toBeInTheDocument();
  });
});
