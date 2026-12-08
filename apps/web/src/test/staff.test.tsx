import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { AppShell } from "@/components/layout/AppShell";
import { StaffDashboard } from "@/components/staff/StaffDashboard";
import { StaffSignWorkspace } from "@/components/staff/StaffSignWorkspace";
import { mockServer } from "@/test/setup";

vi.mock("next/navigation", () => ({
  usePathname: () => "/staff",
}));

const EDITOR_ID = "11111111-1111-4111-8111-111111111111";
const REVIEWER_ID = "22222222-2222-4222-8222-222222222222";
const SIGN_ID = "ab000000-0000-4000-8000-000000000010";
const MEDIA_ID = "cd000000-0000-4000-8000-000000000001";

describe("Task B2.2: /staff CMS workspace and AppShell permissions", () => {
  it("shows CMS (/staff) link in AppShell only when profile has edit, publish, or revoke permission", async () => {
    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me`, () =>
        HttpResponse.json({
          id: EDITOR_ID,
          display_name: "Staff Editor",
          role: "editor",
          permissions: ["edit"],
          settings: { locale: "vi" },
        }),
      ),
    );

    render(
      <ApiProvider>
        <AppShell>
          <div>CMS Content</div>
        </AppShell>
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByRole("link", { name: "CMS" }).length,
      ).toBeGreaterThan(0);
    });
  });

  it("hides CMS (/staff) link for learners without staff permissions", async () => {
    render(
      <ApiProvider>
        <AppShell>
          <div>Learner Content</div>
        </AppShell>
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "Học" }).length).toBeGreaterThan(
        0,
      );
    });
    expect(screen.queryByRole("link", { name: "CMS" })).not.toBeInTheDocument();
  });

  it("lists signs by status tabs and creates a new draft via POST /staff/signs", async () => {
    const user = userEvent.setup();
    const createdPayloads: Array<Record<string, unknown>> = [];
    const signsDb = [
      {
        id: SIGN_ID,
        gloss: "water",
        meaning_vi: "nước",
        topic: "Đời sống",
        status: "draft",
        revision: 2,
        instructions_vi: "",
        last_edited_by: EDITOR_ID,
        media: [],
      },
      {
        id: "ab000000-0000-4000-8000-000000000020",
        gloss: "hello",
        meaning_vi: "xin chào",
        topic: "Giao tiếp",
        status: "published",
        revision: 4,
        instructions_vi: "",
        last_edited_by: EDITOR_ID,
        media: [],
      },
    ];

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me`, () =>
        HttpResponse.json({
          id: EDITOR_ID,
          display_name: "Staff Editor",
          role: "editor",
          permissions: ["edit"],
          settings: { locale: "vi" },
        }),
      ),
      http.get(`${MOCK_BASE_URL}/staff/signs`, ({ request }) => {
        const status = new URL(request.url).searchParams.get("status");
        return HttpResponse.json({
          items: signsDb.filter((s) => !status || s.status === status),
          next_cursor: null,
        });
      }),
      http.post(`${MOCK_BASE_URL}/staff/signs`, async ({ request }) => {
        const body = (await request.json()) as {
          gloss: string;
          meaning_vi: string;
          topic: string;
        };
        createdPayloads.push(body);
        const newId = "ab000000-0000-4000-8000-000000000099";
        signsDb.push({
          id: newId,
          gloss: body.gloss,
          meaning_vi: body.meaning_vi,
          topic: body.topic,
          status: "draft",
          revision: 1,
          instructions_vi: "",
          last_edited_by: EDITOR_ID,
          media: [],
        });
        return HttpResponse.json({ id: newId, revision: 1 }, { status: 201 });
      }),
    );

    render(
      <ApiProvider>
        <StaffDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("WATER")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("tab", { name: "Đã xuất bản" }));
    await waitFor(() => {
      expect(screen.getByText("HELLO")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Tạo nháp mới" }));
    await user.type(screen.getByLabelText("Gloss (mã ký hiệu)"), "book");
    await user.type(screen.getByLabelText("Nghĩa tiếng Việt"), "quyển sách");
    await user.type(screen.getByLabelText("Chủ đề"), "Học tập");
    await user.click(screen.getByRole("button", { name: "Lưu bản nháp" }));

    await waitFor(() => {
      expect(screen.getByText("BOOK")).toBeInTheDocument();
    });
    expect(createdPayloads[0]).toEqual({
      gloss: "book",
      meaning_vi: "quyển sách",
      topic: "Học tập",
    });
  });

  it("blocks publish when current user is last_edited_by and supports editor metadata + media edits", async () => {
    const user = userEvent.setup();
    let revision = 2;
    const patchPayloads: Array<Record<string, unknown>> = [];
    const mediaPatchPayloads: Array<Record<string, unknown>> = [];
    const mediaList = [
      {
        id: MEDIA_ID,
        sign_id: SIGN_ID,
        kind: "video" as const,
        variant_label: "default",
        is_primary: true,
        object_key: "signs/water/v1.mp4",
        source: "Studio A",
        rights_scope: "public-cc-by",
        revoked_at: null,
      },
    ];

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me`, () =>
        HttpResponse.json({
          id: EDITOR_ID,
          display_name: "Admin Editor",
          role: "admin",
          permissions: ["edit", "publish", "revoke"],
          settings: { locale: "vi" },
        }),
      ),
      http.get(`${MOCK_BASE_URL}/staff/signs/${SIGN_ID}`, () =>
        HttpResponse.json({
          id: SIGN_ID,
          gloss: "water",
          meaning_vi: "nước",
          topic: "Đời sống",
          status: "draft",
          revision,
          instructions_vi: "",
          last_edited_by: EDITOR_ID,
          media: mediaList,
        }),
      ),
      http.patch(
        `${MOCK_BASE_URL}/staff/signs/${SIGN_ID}`,
        async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>;
          patchPayloads.push(body);
          revision += 1;
          return HttpResponse.json({ id: SIGN_ID, revision });
        },
      ),
      http.patch(
        `${MOCK_BASE_URL}/staff/media/${MEDIA_ID}`,
        async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>;
          mediaPatchPayloads.push(body);
          mediaList[0] = {
            ...mediaList[0]!,
            source: String(body.source ?? mediaList[0]!.source),
          };
          return HttpResponse.json(mediaList[0]);
        },
      ),
    );

    render(
      <ApiProvider>
        <StaffSignWorkspace signId={SIGN_ID} />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Bạn là người sửa nháp cuối cùng/)).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: "Xuất bản ký hiệu" }),
    ).not.toBeInTheDocument();

    const meaningInput = screen.getByLabelText("Nghĩa tiếng Việt");
    await user.clear(meaningInput);
    await user.type(meaningInput, "nước uống");
    await user.click(screen.getByRole("button", { name: "Lưu thay đổi nháp" }));

    await waitFor(() => {
      expect(screen.getByText("Phiên bản v3")).toBeInTheDocument();
    });
    expect(patchPayloads[0]).toMatchObject({
      meaning_vi: "nước uống",
      expected_revision: 2,
    });

    await user.click(screen.getByRole("button", { name: "Sửa media" }));
    const sourceInput = screen.getByLabelText("Nguồn video");
    await user.clear(sourceInput);
    await user.type(sourceInput, "Studio B");
    await user.click(screen.getByRole("button", { name: "Lưu metadata media" }));

    await waitFor(() => {
      expect(screen.getByText("Đã cập nhật metadata media.")).toBeInTheDocument();
    });
    expect(mediaPatchPayloads[0]).toMatchObject({
      source: "Studio B",
      expected_revision: 3,
    });
  });

  it("supports reviewer 0.5x playback, focus restoration on dialogs, publish, revoke, and 409 reload", async () => {
    const user = userEvent.setup();
    let revision = 5;
    let revokedAt: string | null = null;
    let simulateConflict = true;

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me`, () =>
        HttpResponse.json({
          id: REVIEWER_ID,
          display_name: "Reviewer One",
          role: "reviewer",
          permissions: ["publish", "revoke"],
          settings: { locale: "vi" },
        }),
      ),
      http.get(`${MOCK_BASE_URL}/staff/signs/${SIGN_ID}`, () =>
        HttpResponse.json({
          id: SIGN_ID,
          gloss: "water",
          meaning_vi: "nước",
          topic: "Đời sống",
          status: "draft",
          revision,
          instructions_vi: "",
          last_edited_by: EDITOR_ID,
          media: [
            {
              id: MEDIA_ID,
              sign_id: SIGN_ID,
              kind: "video",
              variant_label: "default",
              is_primary: true,
              object_key: "signs/water/v1.mp4",
              source: "Studio Verified",
              rights_scope: "public-cc-by",
              revoked_at: revokedAt,
            },
          ],
        }),
      ),
      http.post(`${MOCK_BASE_URL}/staff/signs/${SIGN_ID}/publish`, () => {
        if (simulateConflict) {
          simulateConflict = false;
          revision = 6;
          return HttpResponse.json(
            {
              error: {
                code: "REVISION_CONFLICT",
                message: "Concurrent edit detected",
                request_id: "req-staff-409",
              },
            },
            { status: 409 },
          );
        }
        revision = 7;
        return HttpResponse.json({ id: SIGN_ID, revision });
      }),
      http.post(
        `${MOCK_BASE_URL}/staff/media/${MEDIA_ID}/revoke`,
        async () => {
          revokedAt = "2026-12-08T00:00:00.000Z";
          return HttpResponse.json({
            id: MEDIA_ID,
            sign_id: SIGN_ID,
            kind: "video",
            variant_label: "default",
            is_primary: true,
            object_key: "signs/water/v1.mp4",
            source: "Studio Verified",
            rights_scope: "public-cc-by",
            revoked_at: revokedAt,
          });
        },
      ),
    );

    render(
      <ApiProvider>
        <StaffSignWorkspace signId={SIGN_ID} />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Studio Verified/).length).toBeGreaterThan(0);
    });

    // Reviewer can toggle SignVideoPlayer slow speed 0.5x
    const speedBtn = screen.getByRole("button", { name: /Tua chậm 0.5x/i });
    await user.click(speedBtn);
    expect(screen.getByText("Tốc độ hiện hành: 0.5×")).toBeInTheDocument();

    // Open Publish dialog and cancel with Escape -> focus returns to trigger button
    const publishBtn = screen.getByRole("button", { name: "Xuất bản ký hiệu" });
    await user.click(publishBtn);
    expect(
      screen.getByRole("dialog", { name: "Xác nhận xuất bản ký hiệu?" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(publishBtn).toHaveFocus();
    });

    // Open Publish dialog and confirm -> first hits 409 conflict banner with reload CTA
    await user.click(publishBtn);
    await user.click(screen.getByRole("button", { name: "Xác nhận xuất bản" }));
    await waitFor(() => {
      expect(screen.getByText(/Xung đột phiên bản \(409\)/)).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: "Tải lại bản mới nhất" }),
    );
    await waitFor(() => {
      expect(screen.getByText("Phiên bản v6")).toBeInTheDocument();
    });

    // Retry Publish on latest revision v6 -> succeeds
    await user.click(screen.getByRole("button", { name: "Xuất bản ký hiệu" }));
    await user.click(screen.getByRole("button", { name: "Xác nhận xuất bản" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Đã xuất bản ký hiệu thành công \(phiên bản v7\)/),
      ).toBeInTheDocument();
    });

    // Open Revoke dialog and cancel -> focus returns to Revoke trigger button
    const revokeBtn = screen.getByRole("button", { name: "Thu hồi media" });
    await user.click(revokeBtn);
    expect(
      screen.getByRole("dialog", { name: "Thu hồi quyền phân phối media" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hủy" }));
    await waitFor(() => {
      expect(revokeBtn).toHaveFocus();
    });

    // Open Revoke dialog and submit reason
    await user.click(revokeBtn);
    await user.type(
      screen.getByLabelText("Lý do thu hồi"),
      "Hết hạn bản quyền",
    );
    await user.click(screen.getByRole("button", { name: "Xác nhận thu hồi" }));

    await waitFor(() => {
      expect(screen.getByText("Đã thu hồi")).toBeInTheDocument();
    });
  });
});

