import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import { AppShell } from "../../components/layout/AppShell";

describe("i18n", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("switches the shell language to Simplified Chinese", async () => {
    render(
      <MemoryRouter>
        <I18nProvider>
          <AppShell>
            <div>content</div>
          </AppShell>
        </I18nProvider>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/language/i), {
      target: { value: "zh-CN" },
    });

    expect(screen.getByRole("link", { name: "服务商" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "日志" })).toBeInTheDocument();
  });
});
