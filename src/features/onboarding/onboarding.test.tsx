import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "@/i18n";
import { preferences } from "@/lib/preferences";
import { AppProviders } from "@/providers";
import { Onboarding } from "./onboarding";

describe("onboarding", () => {
  beforeEach(async () => {
    await setLanguage("id");
    localStorage.clear();
  });

  it("walks through the steps and goes where the teacher picks", async () => {
    const onClose = vi.fn();
    render(
      <AppProviders>
        <Onboarding onClose={onClose} />
      </AppProviders>,
    );
    expect(
      screen.getByRole("heading", { name: "Selamat datang di Qoreksian" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/tidak dikirim ke internet/)).toBeInTheDocument();
    for (let i = 0; i < 3; i++)
      await userEvent.click(screen.getByRole("button", { name: "Lanjut" }));
    expect(screen.getByRole("heading", { name: "Mau mulai dari mana?" })).toBeInTheDocument();
    expect(preferences.onboarded()).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: /Nilai satu kelas/ }));
    expect(onClose).toHaveBeenCalledWith("tasks");
    expect(preferences.onboarded()).toBe(true);
  });

  it("can be skipped from the first step", async () => {
    const onClose = vi.fn();
    render(
      <AppProviders>
        <Onboarding onClose={onClose} />
      </AppProviders>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Lewati" }));
    expect(onClose).toHaveBeenCalledWith(undefined);
    expect(preferences.onboarded()).toBe(true);
  });
});
