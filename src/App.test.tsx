import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import { GradingProvider } from "./features/grading/session";
import { setLanguage } from "./i18n";
import { AppStateProvider } from "./lib/app-state";
import { ThemeProvider } from "./lib/theme";

function renderApp() {
  return render(
    <ThemeProvider>
      <AppStateProvider>
        <GradingProvider>
          <App />
        </GradingProvider>
      </AppStateProvider>
    </ThemeProvider>,
  );
}

describe("App shell", () => {
  beforeEach(async () => {
    await setLanguage("id");
    document.documentElement.classList.remove("dark");
  });

  it("renders in Indonesian by default and reports browser mode", () => {
    renderApp();
    expect(screen.getByRole("heading", { name: "Qoreksian" })).toBeInTheDocument();
    expect(screen.getByText(/Pratinjau browser/)).toBeInTheDocument();
  });

  it("switches to English", async () => {
    await setLanguage("en");
    renderApp();
    expect(screen.getByText(/Browser preview/)).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
  });

  it("toggles dark mode and remembers it", async () => {
    renderApp();
    await userEvent.click(screen.getByRole("button", { name: /tema/i }));
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("qoreksian.theme")).toBe("dark");
  });
});
