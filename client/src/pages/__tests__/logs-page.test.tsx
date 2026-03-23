import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogsPage } from "../LogsPage";

function jsonResponse(payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) } as MessageEvent<string>);
  }

  close() {}
}

describe("LogsPage", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/providers/feishu/instances")) {
        return jsonResponse({
          instances: [
            {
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
            },
          ],
        });
      }
      if (url.includes("/api/providers")) {
        return jsonResponse({
          providers: [
            {
              id: "feishu",
              name: "Feishu",
              status: "available",
              description: "Operational and ready for dashboard integration.",
              instanceCount: 1,
            },
          ],
        });
      }
      if (url.includes("/api/logs")) {
        return jsonResponse({
          logs: [],
        });
      }

      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("EventSource", MockEventSource as unknown as typeof EventSource);
  });

  afterEach(() => {
    fetchMock.mockReset();
    MockEventSource.instances = [];
    vi.unstubAllGlobals();
  });

  it("filters the log stream by keyword, provider, instance, and time range", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <LogsPage />
      </QueryClientProvider>,
    );

    fireEvent.change(await screen.findByLabelText(/search logs/i), {
      target: { value: "Codex" },
    });
    fireEvent.change(screen.getByLabelText(/level/i), {
      target: { value: "error" },
    });
    fireEvent.change(screen.getByLabelText(/provider/i), {
      target: { value: "feishu" },
    });
    await screen.findByRole("option", { name: "Instance A" });
    fireEvent.change(screen.getByLabelText(/instance/i), {
      target: { value: "instance-a" },
    });
    fireEvent.change(screen.getByLabelText(/start time/i), {
      target: { value: "2026-03-22T08:00" },
    });
    fireEvent.change(screen.getByLabelText(/end time/i), {
      target: { value: "2026-03-22T09:00" },
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining(
          "/api/logs?q=Codex&level=error&providerId=feishu&instanceId=instance-a&startTime=2026-03-22T08%3A00&endTime=2026-03-22T09%3A00",
        ),
        expect.anything(),
      );
    });

    expect(screen.getByRole("combobox", { name: /provider/i })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /instance/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/start time/i)).toHaveAttribute("type", "text");
    expect(screen.getByLabelText(/end time/i)).toHaveAttribute("type", "text");
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
  });

  it("appends streamed log records from SSE and shows their timestamps", async () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <LogsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/no logs/i)).toBeInTheDocument();

    await act(async () => {
      MockEventSource.instances[0]?.emit({
        id: "log-1",
        timestamp: "2026-03-22T00:00:00.000Z",
        level: "info",
        scope: "chat",
        providerId: "feishu",
        instanceId: "instance-a",
        event: "chat.turn.started",
        message: "Started Codex turn",
        metadata: {},
      });
    });

    expect(await screen.findByText("Started Codex turn")).toBeInTheDocument();
    expect(screen.getByText("2026-03-22 00:00:00 UTC")).toBeInTheDocument();
  });
});
