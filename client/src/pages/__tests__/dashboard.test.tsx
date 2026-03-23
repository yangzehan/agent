import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardPage } from "../DashboardPage";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockImplementation(async () =>
    new Response(JSON.stringify({ cards: [{ id: "providers", title: "Providers", href: "/providers" }] }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

it("shows the Providers card on the dashboard", async () => {
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Providers")).toBeInTheDocument();
  const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
  const headers = new Headers(requestInit?.headers ?? undefined);
  expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/dashboard");
  expect(headers.get("Accept")).toBe("application/json");
});
