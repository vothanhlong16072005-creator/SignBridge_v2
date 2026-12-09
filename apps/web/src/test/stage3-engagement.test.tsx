import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL, PILOT_LESSON_ID, pilotSigns } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { LearnDashboard } from "@/components/learn/LearnDashboard";
import { ReviewQueue } from "@/components/review/ReviewQueue";
import { AccountDashboard } from "@/components/account/AccountDashboard";
import { PracticeCameraPanel } from "@/components/practice/PracticeCameraPanel";
import HelpPage from "@/app/(shell)/help/page";
import PrivacyPage from "@/app/(shell)/privacy/page";
import { mockServer } from "@/test/setup";

describe("Stage 3 engagement features (Saved Lessons, Flashcards, Analytics, Leaderboard, HUD, Help/Privacy)", () => {
  it("toggles saved lessons bookmark and saved filter on LearnDashboard", async () => {
    const user = userEvent.setup();
    render(
      <ApiProvider>
        <LearnDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Lưu bài/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Lưu bài/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Đã lưu \(1\)/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Đã lưu \(1\)/i }));
    expect(screen.getAllByText("ASL Pilot").length).toBeGreaterThan(0);
  });

  it("supports Flashcards flip and SM-2 submission on ReviewQueue", async () => {
    const user = userEvent.setup();
    let submittedOutcome: string | null = null;
    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me/reviews`, () =>
        HttpResponse.json({
          items: [
            {
              sign_id: pilotSigns[0]!.id,
              skill: "receptive",
              due_at: "2026-12-01T00:00:00.000Z",
            },
          ],
          next_cursor: null,
        }),
      ),
      http.post(`${MOCK_BASE_URL}/me/attempts`, async ({ request }) => {
        const body = (await request.json()) as { attempt_id: string; outcome: string };
        submittedOutcome = body.outcome;
        return HttpResponse.json({ attempt_id: body.attempt_id, outcome: body.outcome }, { status: 201 });
      }),
    );

    render(
      <ApiProvider>
        <ReviewQueue />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Thẻ Flashcard/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Thẻ Flashcard/i }));
    expect(screen.getByText(/Mặt trước/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Lật thẻ/i }));
    expect(screen.getByText(/Mặt sau/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Đã thuộc/i }));
    await waitFor(() => {
      expect(submittedOutcome).toBe("matched");
    });
  });

  it("displays analytics, leaderboard, and Help/Privacy links on AccountDashboard and static pages", async () => {
    render(
      <ApiProvider>
        <AccountDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Thống kê học tập/i)).toBeInTheDocument();
      expect(screen.getByText(/Bảng xếp hạng học viên/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /\/help/i })).toHaveAttribute("href", "/help");
    expect(screen.getByRole("link", { name: /\/privacy/i })).toHaveAttribute("href", "/privacy");

    render(<HelpPage />);
    expect(screen.getByRole("heading", { name: /Hướng dẫn sử dụng/i })).toBeInTheDocument();

    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { name: /Chính sách quyền riêng tư/i })).toBeInTheDocument();
  });

  it("renders Camera Quality HUD warning when frame luminance is too dark", async () => {
    const user = userEvent.setup();
    const stream = {
      getTracks: () => [{ stop: vi.fn() } as unknown as MediaStreamTrack],
    } as unknown as MediaStream;

    render(
      <ApiProvider>
        <PracticeCameraPanel
          signId={pilotSigns[0]!.id}
          targetGloss="water"
          targetMeaningVi="nước"
          lessonId={PILOT_LESSON_ID}
          lessonRevision={1}
          requestStream={async () => stream}
          luminanceSamplesProvider={() => [15, 20, 18]}
        />
      </ApiProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Cho phép và mở camera/i }));
    await waitFor(() => {
      expect(screen.getByTestId("camera-quality-hud")).toHaveTextContent(/Ánh sáng hơi tối/i);
    });
  });
});

