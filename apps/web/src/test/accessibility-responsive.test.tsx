import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AppShell } from "@/components/layout/AppShell";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import { PracticeCameraPanel } from "@/components/practice/PracticeCameraPanel";
import { ApiProvider } from "@/components/providers/ApiProvider";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
}));

describe("Wave 1 accessibility, keyboard navigation, and responsive layout", () => {
  it("supports Tab keyboard navigation through AppShell and SignVideoPlayer controls", async () => {
    const user = userEvent.setup();

    render(
      <AppShell>
        <SignVideoPlayer title="nước" gloss="water" meaningVi="nước" />
      </AppShell>,
    );

    await user.tab();
    expect(screen.getByText("Chuyển đến nội dung chính")).toHaveFocus();

    const playBtn = screen.getByRole("button", { name: /Phát/i });
    const slowBtn = screen.getByRole("button", { name: /Tua chậm 0.5x/i });
    const loopBtn = screen.getByRole("button", { name: /Tắt lặp đoạn/i });

    playBtn.focus();
    expect(playBtn).toHaveFocus();
    await user.tab();
    expect(slowBtn).toHaveFocus();
    await user.tab();
    expect(loopBtn).toHaveFocus();
  });

  it("includes responsive containers for 360px mobile, 768px tablet, and 1280px desktop", () => {
    const { container } = render(
      <AppShell>
        <div>Content</div>
      </AppShell>,
    );

    const desktopSidebar = container.querySelector("aside");
    expect(desktopSidebar?.className).toContain("lg:flex");

    const mobileBottomNav = screen.getByRole("navigation", {
      name: "Điều hướng dưới màn hình",
    });
    expect(mobileBottomNav.className).toContain("md:hidden");

    const shellContainer = desktopSidebar?.parentElement;
    expect(shellContainer?.className).toContain("max-w-[1280px]");
  });

  it("allows completing practice without camera when navigator.mediaDevices is absent", async () => {
    const user = userEvent.setup();
    const onNoCamera = vi.fn();

    render(
      <ApiProvider>
        <PracticeCameraPanel
          signId="ab000000-0000-4000-8000-000000000010"
          targetGloss="water"
          targetMeaningVi="nước"
          onContinueWithoutCamera={onNoCamera}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Tiếp tục học không cần camera/i }),
    );
    expect(onNoCamera).toHaveBeenCalledTimes(1);
  });
});

