import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../app/i18n";
import { FeishuProviderPage } from "../FeishuProviderPage";

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("FeishuProviderPage", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/providers/feishu")) {
          return jsonResponse({
            provider: {
              id: "feishu",
              name: "Feishu",
              status: "available",
              description: "Operational and ready for dashboard integration.",
              instanceCount: 1,
            },
          });
        }
        if (url.endsWith("/api/providers/feishu/instances")) {
          return jsonResponse({
            instances: [
              {
                instance: {
                  id: "instance-a",
                  provider: "feishu",
                  name: "Instance A",
                  enabled: false,
                  retentionDays: 4,
                  config: {},
                  runtime: {},
                  sessions: {},
                  history: {},
                  createdAt: "2026-03-22T00:00:00.000Z",
                  updatedAt: "2026-03-22T00:00:00.000Z",
                },
                runtime: {
                  enabled: false,
                  connected: false,
                  lastError: "",
                  lastStartAt: null,
                  lastEventAt: null,
                  queuedSessions: 0,
                },
              },
            ],
          });
        }
        if (url.endsWith("/api/providers/feishu/instances/instance-a/start")) {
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
              codex: {
                ok: true,
                version: "1.0.0",
                workdirExists: true,
                workdirIsDirectory: true,
                code: 0,
                stderr: "",
              },
              feishu: {
                ok: true,
              },
              runtime: {
                enabled: true,
                connected: true,
                lastError: "",
                lastStartAt: "2026-03-22T00:00:00.000Z",
                lastEventAt: null,
                queuedSessions: 0,
              },
            },
          });
        }

        return jsonResponse({});
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders Feishu instances and exposes duplicate/history actions", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <FeishuProviderPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Add Instance")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /copy/i })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /history/i })).toHaveAttribute("href", "/providers/feishu/instance-a/history");
    expect(screen.getByRole("link", { name: /overview/i })).toHaveAttribute("href", "/providers/feishu/instance-a");
    expect(screen.getByRole("link", { name: /chat/i })).toHaveAttribute("href", "/providers/feishu/instance-a/chat");
  });

  it("shows visible feedback after lifecycle and check actions", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <FeishuProviderPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /start/i }));

    await waitFor(() => {
      expect(screen.getByText(/instance a started/i)).toBeInTheDocument();
    });

    fireEvent.click(await screen.findByRole("button", { name: /check/i }));

    await waitFor(() => {
      expect(screen.getByText(/check completed/i)).toBeInTheDocument();
    });
  });

  it("shows Chinese workspace labels when zh-CN is selected", async () => {
    window.localStorage.setItem("agent-platform-locale", "zh-CN");
    const queryClient = new QueryClient();

    render(
      <I18nProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <FeishuProviderPage />
          </MemoryRouter>
        </QueryClientProvider>
      </I18nProvider>,
    );

    expect(await screen.findByText("新增实例")).toBeInTheDocument();
    expect(await screen.findByText("保留 4 天")).toBeInTheDocument();
    expect(screen.getAllByText("管理飞书长连接运行时、实例绑定与桥接历史记录。")).toHaveLength(2);
  });
});
