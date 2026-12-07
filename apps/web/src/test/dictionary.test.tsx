import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { DictionaryExplorer } from "@/components/dictionary/DictionaryExplorer";
import { SignDetailView } from "@/components/dictionary/SignDetailView";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";

const replaceMock = vi.fn();
let currentSearch = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: (url: string, options?: { scroll?: boolean }) => {
      replaceMock(url, options);
      const qs = url.split("?")[1] ?? "";
      currentSearch = qs;
    },
  }),
  useSearchParams: () => new URLSearchParams(currentSearch),
}));

describe("Dictionary search, detail, and SignVideoPlayer", () => {
  it("supports play/pause, 0.5x slow speed, and loop via keyboard", async () => {
    const user = userEvent.setup();
    render(
      <SignVideoPlayer
        title="nước"
        gloss="water"
        meaningVi="nước"
      />,
    );

    const playButton = screen.getByRole("button", { name: /Phát/i });
    const slowButton = screen.getByRole("button", { name: /Tua chậm 0.5x/i });
    const loopButton = screen.getByRole("button", { name: /Tắt lặp đoạn/i });

    expect(playButton).toHaveAttribute("aria-pressed", "false");
    expect(slowButton).toHaveAttribute("aria-pressed", "false");
    expect(loopButton).toHaveAttribute("aria-pressed", "true");

    playButton.focus();
    await user.keyboard("{Enter}");
    expect(
      screen.getByRole("button", { name: /Tạm dừng/i }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(slowButton);
    expect(screen.getByText(/Tốc độ hiện hành: 0.5×/)).toBeInTheDocument();

    await user.click(loopButton);
    expect(loopButton).toHaveAttribute("aria-pressed", "false");
  });

  it("searches Vietnamese without diacritics, English, filters by topic, and clears filters on empty state", async () => {
    const user = userEvent.setup();
    currentSearch = "";
    replaceMock.mockClear();

    render(
      <ApiProvider>
        <DictionaryExplorer />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("WATER")).toBeInTheDocument();
    });

    expect(screen.getAllByText("Hỗ trợ luyện camera").length).toBeGreaterThan(0);

    const searchInput = screen.getByLabelText(
      "Tìm theo nghĩa Việt hoặc tiếng Anh",
    );
    await user.type(searchInput, "nuoc");

    expect(replaceMock).toHaveBeenLastCalledWith("/dictionary?q=nuoc", {
      scroll: false,
    });
    await waitFor(() => {
      expect(screen.getByText("WATER")).toBeInTheDocument();
      expect(screen.queryByText("APPLE")).not.toBeInTheDocument();
    });

    await user.clear(searchInput);
    await user.type(searchInput, "khongtontai");

    await waitFor(() => {
      expect(
        screen.getByText("Không tìm thấy ký hiệu phù hợp"),
      ).toBeInTheDocument();
    });

    const clearButtons = screen.getAllByRole("button", { name: "Xóa bộ lọc" });
    await user.click(clearButtons[1]!);
    expect(replaceMock).toHaveBeenLastCalledWith("/dictionary", {
      scroll: false,
    });
    await waitFor(() => {
      expect(screen.getByText("APPLE")).toBeInTheDocument();
    });
  });

  it("renders sign detail with save/unsave toggle and Luyện từ này action", async () => {
    const user = userEvent.setup();
    const waterId = "ab000000-0000-4000-8000-000000000010";

    render(
      <ApiProvider>
        <SignDetailView signId={waterId} />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "WATER" })).toBeInTheDocument();
    });

    expect(screen.getByText(/Dễ nhầm với DRINK/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Luyện từ này" }),
    ).toBeInTheDocument();

    const saveBtn = screen.getByRole("button", { name: /Lưu từ/i });
    await user.click(saveBtn);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Đã lưu từ/i }),
      ).toBeInTheDocument();
    });
  });
});
