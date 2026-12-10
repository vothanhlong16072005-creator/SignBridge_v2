import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PreferencesProvider } from "@/components/providers/PreferencesProvider";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { AppShell } from "@/components/layout/AppShell";
import { LearnDashboard } from "@/components/learn/LearnDashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
}));

describe("Preply Ocean Sky UI redesign (Theme, EN/VI toggle, Custom SVG, Hero & Stats)", () => {
  it("supports Light/Dark theme switching and EN/VI language switching", async () => {
    const user = userEvent.setup();
    render(
      <PreferencesProvider>
        <ApiProvider>
          <AppShell>
            <LearnDashboard />
          </AppShell>
        </ApiProvider>
      </PreferencesProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Lộ trình gợi ý cho bạn/i)).toBeInTheDocument();
    });

    // Switch Light -> Dark
    const themeToggle = screen.getByTestId("theme-toggle");
    await user.click(themeToggle);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // Switch VI -> EN
    const localeToggle = screen.getByTestId("locale-toggle");
    await user.click(localeToggle);
    await waitFor(() => {
      expect(
        screen.getByText(/Master Sign Language naturally with instant AI feedback\./i),
      ).toBeInTheDocument();
      expect(screen.getByText(/Recommended for You/i)).toBeInTheDocument();
    });

    // Ensure hero photo and topic photos are wired cleanly
    const heroImg = screen.getByAltText(/Friendly instructor signing ASL Hello/i);
    expect(heroImg).toHaveAttribute("src", "/images/ui/hero-signer.jpg");

    // Ensure zero system emojis in custom topic grid
    const topicsSection = screen.getByRole("heading", { name: /Explore ASL Topics/i }).closest("section");
    expect(topicsSection?.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });
});

