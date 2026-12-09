import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { TextToSignPanel } from "@/components/studio/TextToSignPanel";
import { createWebApiClient } from "@/lib/api/client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/studio",
}));

describe("Stage 2 Web: Text -> 1 seamless rendered video UI", () => {
  it("renders seamless long video with gloss segments and missing tokens notice", async () => {
    const user = userEvent.setup();
    const client = createWebApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "demo-render-user",
      sleep: async () => {},
    });

    render(
      <ApiProvider clientOverride={client}>
        <TextToSignPanel />
      </ApiProvider>,
    );

    const input = await screen.findByLabelText(/Nhập câu tiếng Việt/i);
    await user.type(input, "drink water xyzunknown");
    await user.click(screen.getByRole("button", { name: /Tạo 1 video dài mượt/i }));

    await waitFor(() => {
      expect(screen.getByLabelText("Video mẫu dài đã ghép")).toBeInTheDocument();
    });
    expect(screen.getByText(/Chuỗi gloss: DRINK → WATER/i)).toBeInTheDocument();
    expect(screen.getByText(/Từ chưa có clip nên được bỏ qua: xyzunknown/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Tải video \.mp4/i })).toBeInTheDocument();
  });
});

