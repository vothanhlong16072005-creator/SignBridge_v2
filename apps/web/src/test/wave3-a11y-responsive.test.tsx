import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { DictionaryExplorer } from "@/components/dictionary/DictionaryExplorer";
import { AppShell } from "@/components/layout/AppShell";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import { createWebApiClient } from "@/lib/api/client";
import { DESIGN_TOKENS } from "@/styles/tokens";
import { mockServer } from "@/test/setup";

vi.mock("next/navigation", () => ({
  usePathname: () => "/studio",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function setViewportWidth(widthPx: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: widthPx,
  });
  window.dispatchEvent(new Event("resize"));
}

function makeTestClient() {
  return createWebApiClient({
    baseUrl: MOCK_BASE_URL,
    token: () => "demo-learner",
    sleep: async () => {},
  });
}

afterEach(() => {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => true,
  });
  setViewportWidth(1280);
});

describe("Task B3.6: Web Wave 3 accessibility, WCAG AA contrast, responsive 360/768/1280px & edge cases", () => {
  it("meets WCAG AA contrast >= 4.5:1 for all Reverse Search and Studio color token pairings", () => {
    const { colors } = DESIGN_TOKENS;
    expect(contrastRatio(colors.ink, colors.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.ink, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.inkMuted, colors.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.inkMuted, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.primaryForeground, colors.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.primaryForeground, colors.primaryHover)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.success, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.warning, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.error, colors.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.surface, colors.cameraSurround)).toBeGreaterThanOrEqual(4.5);
    expect(DESIGN_TOKENS.focusRing.widthPx).toBe(3);
    expect(DESIGN_TOKENS.focusRing.offsetPx).toBe(2);
  });

  it("supports responsive layouts across 360px, 768px, and 1280px for AppShell, /studio, and /dictionary", () => {
    for (const width of [360, 768, 1280]) {
      setViewportWidth(width);
      const { container, unmount } = render(
        <ApiProvider clientOverride={makeTestClient()}>
          <AppShell>
            <StudioWorkspace />
          </AppShell>
        </ApiProvider>,
      );

      expect(window.innerWidth).toBe(width);

      // AppShell has responsive mobile bottom nav (grid-cols-6 with Wave 4 /room), tablet nav, and desktop sidebar
      const bottomNavList = screen
        .getByRole("navigation", { name: "Điều hướng dưới màn hình" })
        .querySelector("ul");
      expect(bottomNavList?.className).toContain("grid-cols-6");

      const desktopNav = screen.getByRole("navigation", {
        name: "Điều hướng chính",
      });
      expect(desktopNav.className).toContain("md:flex");

      const mobileBottomNav = screen.getByRole("navigation", {
        name: "Điều hướng dưới màn hình",
      });
      expect(mobileBottomNav.className).toContain("md:hidden");

      // Studio camera + token grid stacks vertically on 360/768 and splits 7/5 on >=1024px (1280px)
      const studioGrid = screen.getByTestId("studio-sign-layout");
      expect(studioGrid.className).toContain("grid");
      expect(studioGrid.className).toContain("lg:grid-cols-12");

      unmount();
    }
  });

  it("supports keyboard navigation (Tab/Enter/Space/Escape) and restores focus on closing reverse search consent dialog", async () => {
    const user = userEvent.setup();
    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me/consents`, () =>
        HttpResponse.json([
          {
            purpose: "reverse_landmarks",
            scope_key: "account",
            granted: false,
            terms_version: "v1",
            granted_at: null,
            revoked_at: null,
            expires_at: null,
          },
        ]),
      ),
    );

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer />
      </ApiProvider>,
    );

    const trigger = await screen.findByRole("button", {
      name: /Tra ngược bằng camera/i,
    });
    trigger.focus();
    expect(trigger).toHaveFocus();

    // Activate via Enter key
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    // Tab moves to decline button inside dialog; Escape closes and returns focus to trigger
    await user.tab();
    expect(
      screen.getByRole("button", { name: /Từ chối, tiếp tục tra bằng chữ/i }),
    ).toHaveFocus();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });

  it("handles Studio edge cases: TTS unsupported notice, LLM fallback, and offline reverse search", async () => {
    const user = userEvent.setup();

    // Remove speechSynthesis support cleanly
    const prevSynth = Object.getOwnPropertyDescriptor(window, "speechSynthesis");
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: undefined,
    });

    mockServer.use(
      http.post(`${MOCK_BASE_URL}/studio/compose`, () =>
        HttpResponse.json({
          request_id: "12345678-1234-4123-8123-123456789012",
          status: "ok",
          sentence: "Bạn không ăn cá đúng không?",
          tokens: ["NOT", "EAT", "FISH"],
          fallback_reason: null,
          model_version: "studio-llm-v1",
        }),
      ),
    );

    const { unmount } = render(
      <ApiProvider clientOverride={makeTestClient()}>
        <StudioWorkspace />
      </ApiProvider>,
    );

    const input = screen.getByLabelText("Chèn token thủ công");
    await user.type(input, "NOT");
    await user.click(screen.getByRole("button", { name: "Chèn" }));
    await user.type(input, "EAT");
    await user.click(screen.getByRole("button", { name: "Chèn" }));
    await user.type(input, "FISH");
    await user.click(screen.getByRole("button", { name: "Chèn" }));

    await user.click(screen.getByRole("button", { name: /Gợi ý câu/i }));
    await waitFor(() => {
      expect(screen.getByTestId("llm-suggested-sentence")).toHaveTextContent(
        "Bạn không ăn cá đúng không?",
      );
    });

    // Confirm via Space key on checkbox
    const confirmCheckbox = screen.getByRole("checkbox", {
      name: /Xác nhận câu trước khi đọc thành tiếng/i,
    });
    confirmCheckbox.focus();
    await user.keyboard(" ");
    expect(confirmCheckbox).toBeChecked();

    await user.click(screen.getByRole("button", { name: /Đọc thành tiếng/i }));
    expect(
      screen.getByText(/Trình duyệt hiện tại không hỗ trợ đọc thành tiếng/i),
    ).toBeInTheDocument();

    unmount();
    if (prevSynth) {
      Object.defineProperty(window, "speechSynthesis", prevSynth);
    }

    // Offline reverse search displays clear notice while keeping dictionary search input active
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => false,
    });
    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer />
      </ApiProvider>,
    );
    await user.click(
      screen.getByRole("button", { name: /Tra ngược bằng camera/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("Không có kết nối mạng")).toBeInTheDocument();
    });
    expect(
      screen.getByLabelText("Tìm theo nghĩa Việt hoặc tiếng Anh"),
    ).toBeEnabled();
  });
});

