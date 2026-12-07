import { describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL, PILOT_LESSON_ID } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { LessonRunner } from "@/components/lesson/LessonRunner";
import { ReviewQueue } from "@/components/review/ReviewQueue";
import { mockServer } from "@/test/setup";

describe("Lesson flow with revision locking and Review queue", () => {
  it("walks through 4 steps, marks assisted when hint opened, allows skipping camera, and saves progress", async () => {
    const user = userEvent.setup();
    const attemptPayloads: Array<Record<string, unknown>> = [];
    const progressPayloads: Array<Record<string, unknown>> = [];

    mockServer.use(
      http.post(`${MOCK_BASE_URL}/me/attempts`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        attemptPayloads.push(body);
        return HttpResponse.json(
          { attempt_id: body.attempt_id, outcome: body.outcome },
          { status: 201 },
        );
      }),
      http.put(
        `${MOCK_BASE_URL}/me/progress/${PILOT_LESSON_ID}`,
        async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>;
          progressPayloads.push(body);
          return HttpResponse.json(
            {
              lesson_id: PILOT_LESSON_ID,
              ...body,
              updated_at: "2026-12-06T00:00:00.000Z",
            },
            { status: 200 },
          );
        },
      ),
    );

    render(
      <ApiProvider>
        <LessonRunner lessonId={PILOT_LESSON_ID} />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Khóa phiên bản v1/)).toBeInTheDocument();
    });

    // Step 1: Watch
    await user.click(
      screen.getByRole("button", { name: /Tiếp theo: Chọn nghĩa/i }),
    );

    // Step 2: Quiz — open hint so assisted becomes true
    await user.click(screen.getByRole("button", { name: /Xem lại gợi ý/i }));
    expect(
      screen.getByText(/Lượt này được đánh dấu có trợ giúp/),
    ).toBeInTheDocument();

    // First lesson step is APPLE (táo)
    await user.click(screen.getByRole("button", { name: /táo/i }));
    await waitFor(() => {
      expect(screen.getByText(/Chính xác!/)).toBeInTheDocument();
    });

    expect(attemptPayloads[0]).toMatchObject({
      lesson_id: PILOT_LESSON_ID,
      lesson_revision: 1,
      skill: "receptive",
      outcome: "matched",
      assisted: true,
    });
    expect(String(attemptPayloads[0]?.attempt_id)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    // Step 3: Recall
    await user.click(
      screen.getByRole("button", { name: /Tiếp theo: Ẩn mẫu và tự nhớ/i }),
    );
    expect(screen.getByText("Đã ẩn video mẫu")).toBeInTheDocument();

    // Step 4: Practice (decline camera -> still completes receptive & moves to word 2)
    await user.click(
      screen.getByRole("button", { name: /Tiếp theo: Mở camera luyện/i }),
    );
    await user.click(
      screen.getByRole("button", {
        name: /Từ chối camera — Tiếp tục không cần camera/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByText("Từ 2 / 3")).toBeInTheDocument();
    });

    expect(
      progressPayloads.some((p) => p.current_position === 1 && p.locked_revision === 1),
    ).toBe(true);
  });

  it("renders separate Receptive (Hiểu) and Expressive (Tự ký) queues on /review", async () => {
    const user = userEvent.setup();
    const signA = "ab000000-0000-4000-8000-000000000001";
    const signB = "ab000000-0000-4000-8000-000000000002";

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me/reviews`, () =>
        HttpResponse.json({
          items: [
            {
              sign_id: signA,
              skill: "receptive",
              due_at: "2026-12-05T00:00:00.000Z",
            },
            {
              sign_id: signB,
              skill: "expressive",
              due_at: "2026-12-05T00:00:00.000Z",
            },
          ],
          next_cursor: null,
        }),
      ),
    );

    render(
      <ApiProvider>
        <ReviewQueue />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Hiểu (Receptive)")).toBeInTheDocument();
    });

    expect(screen.getByText("Tự ký (Expressive)")).toBeInTheDocument();
    expect(screen.getByText("APPLE")).toBeInTheDocument();
    expect(screen.getByText("BIRD")).toBeInTheDocument();

    const rememberedButtons = screen.getAllByRole("button", {
      name: "Đã nhớ",
    });
    expect(rememberedButtons).toHaveLength(2);
    await user.click(rememberedButtons[0]!);

    await waitFor(() => {
      expect(
        screen.getByText(/Đã ghi nhận lượt ôn thành công/),
      ).toBeInTheDocument();
    });
  });
});
