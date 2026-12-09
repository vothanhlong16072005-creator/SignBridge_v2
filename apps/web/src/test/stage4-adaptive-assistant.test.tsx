import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { AppShell } from "@/components/layout/AppShell";
import { LearnDashboard } from "@/components/learn/LearnDashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => "/learn",
}));

describe("Stage 4 Adaptive Learning Path and RAG ASL Assistant", () => {
  it("loads recommendations, runs 5-question placement mini-check, and updates profile", async () => {
    const user = userEvent.setup();
    render(
      <ApiProvider>
        <LearnDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Lộ trình gợi ý cho bạn/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Kiểm tra đầu vào \(5 câu\)/i }));
    await user.click(screen.getByRole("button", { name: /Lưu kết quả & cập nhật lộ trình/i }));

    await waitFor(() => {
      expect(screen.getByText(/Đã lưu hồ sơ/i)).toBeInTheDocument();
    });
  });

  it("opens Trợ lý ASL drawer, queries RAG endpoint, and renders clickable sign links", async () => {
    const user = userEvent.setup();
    render(
      <ApiProvider>
        <AppShell>
          <div>Nội dung chính</div>
        </AppShell>
      </ApiProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Mở Trợ lý ASL/i }));
    const input = screen.getByLabelText(/Câu hỏi cho Trợ lý ASL/i);
    await user.type(input, "Ký hiệu water là gì?");
    await user.click(screen.getByRole("button", { name: /Gửi câu hỏi/i }));

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /WATER \(nước\)/i })).toBeInTheDocument();
    });
  });
});

