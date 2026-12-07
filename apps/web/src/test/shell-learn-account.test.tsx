import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL, PILOT_LESSON_ID } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { AppShell } from "@/components/layout/AppShell";
import { LearnDashboard } from "@/components/learn/LearnDashboard";
import { AccountDashboard } from "@/components/account/AccountDashboard";
import { mockServer } from "@/test/setup";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
}));

describe("AppShell, /learn dashboard, and /account page", () => {
  it("renders AppShell navigation links and skip link for keyboard users", () => {
    render(
      <AppShell>
        <div>Nội dung thử nghiệm</div>
      </AppShell>,
    );

    expect(
      screen.getByText("Chuyển đến nội dung chính"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Học" }).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: "Từ điển" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: "Ôn tập" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: "Hồ sơ" }).length,
    ).toBeGreaterThan(0);
  });

  it("displays in-progress lesson prominently on /learn with Tiếp tục bài CTA", async () => {
    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me/progress`, () =>
        HttpResponse.json({
          items: [
            {
              lesson_id: PILOT_LESSON_ID,
              locked_revision: 1,
              current_position: 1,
              status: "in_progress",
              updated_at: "2026-12-06T00:00:00.000Z",
            },
          ],
          next_cursor: null,
        }),
      ),
    );

    render(
      <ApiProvider>
        <LearnDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Bài đang học dở")).toBeInTheDocument();
    });

    const continueLink = screen.getByRole("link", { name: /Tiếp tục bài/i });
    expect(continueLink).toHaveAttribute("href", `/learn/${PILOT_LESSON_ID}`);
    expect(screen.getByText("Danh sách bài học Pilot")).toBeInTheDocument();
    expect(screen.getByText("Từ đến hạn ôn")).toBeInTheDocument();
  });

  it("loads /account with 3 independent consent toggles and defaults training_contribution to false", async () => {
    const user = userEvent.setup();

    render(
      <ApiProvider>
        <AccountDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Demo learner")).toBeInTheDocument();
    });

    const cameraSwitch = screen.getByRole("switch", {
      name: "Camera trên thiết bị này",
    });
    const reverseSwitch = screen.getByRole("switch", {
      name: "Tra ngược ký hiệu bằng tọa độ tay",
    });
    const trainingSwitch = screen.getByRole("switch", {
      name: "Đóng góp dữ liệu cải thiện mô hình",
    });

    expect(cameraSwitch).toHaveAttribute("aria-checked", "false");
    expect(reverseSwitch).toHaveAttribute("aria-checked", "false");
    expect(trainingSwitch).toHaveAttribute("aria-checked", "false");

    await user.click(cameraSwitch);

    await waitFor(() => {
      expect(cameraSwitch).toHaveAttribute("aria-checked", "true");
    });
    expect(reverseSwitch).toHaveAttribute("aria-checked", "false");
    expect(trainingSwitch).toHaveAttribute("aria-checked", "false");
  });
});

