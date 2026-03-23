import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, vi } from "vitest";
import { ProvidersPage } from "../ProvidersPage";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          providers: [
            {
              id: "feishu",
              name: "Feishu",
              status: "available",
              description: "Operational and ready for dashboard integration.",
              instanceCount: 1,
            },
          ],
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        },
      ),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("shows the Feishu provider card", async () => {
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ProvidersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Feishu")).toBeInTheDocument();
});
