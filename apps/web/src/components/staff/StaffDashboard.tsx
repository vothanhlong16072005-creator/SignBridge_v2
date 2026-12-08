"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FilePlus2,
  FolderKanban,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import {
  createStaffCmsAdapter,
  type StaffSignItem,
  type StaffSignStatus,
} from "@/lib/staff/staff-client";

type Profile = z.infer<typeof contracts.profile>;

const STATUS_TABS: ReadonlyArray<{
  key: StaffSignStatus;
  label: string;
}> = [
  { key: "draft", label: "Bản nháp" },
  { key: "published", label: "Đã xuất bản" },
  { key: "retired", label: "Đã ngưng dùng" },
];

const STATUS_BADGE: Record<
  StaffSignStatus,
  { label: string; className: string }
> = {
  draft: {
    label: "Bản nháp",
    className: "border-warning/30 bg-warning-bg text-warning",
  },
  published: {
    label: "Đã xuất bản",
    className: "border-success/30 bg-success-bg text-success",
  },
  retired: {
    label: "Đã ngưng dùng",
    className: "border-border-strong bg-canvas text-ink-muted",
  },
};

type DashboardState =
  | { status: "loading" }
  | { status: "forbidden"; profile: Profile }
  | {
      status: "ready";
      profile: Profile;
      signs: StaffSignItem[];
    }
  | { status: "error"; message: string };

export function StaffDashboard() {
  const { client, authorizedFetch } = useApi();
  const staffApi = useMemo(
    () => createStaffCmsAdapter(client, authorizedFetch),
    [client, authorizedFetch],
  );

  const [activeStatus, setActiveStatus] = useState<StaffSignStatus>("draft");
  const [state, setState] = useState<DashboardState>({ status: "loading" });

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [gloss, setGloss] = useState("");
  const [meaningVi, setMeaningVi] = useState("");
  const [topic, setTopic] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadStaff = useCallback(
    async (statusFilter: StaffSignStatus) => {
      setState({ status: "loading" });
      try {
        const profile = await client.me();
        const hasAccess = profile.permissions.some((p) =>
          ["edit", "publish", "revoke"].includes(p),
        );
        if (!hasAccess) {
          setState({ status: "forbidden", profile });
          return;
        }
        const signs = await staffApi.listSigns(statusFilter);
        setState({ status: "ready", profile, signs });
      } catch (err) {
        const message =
          err instanceof ApiError && err.status === 403
            ? "Tài khoản không có quyền truy cập CMS."
            : "Không thể tải danh sách ký hiệu CMS. Vui lòng thử lại.";
        setState({ status: "error", message });
      }
    },
    [client, staffApi],
  );

  useEffect(() => {
    void loadStaff(activeStatus);
  }, [activeStatus, loadStaff]);

  const handleCreateDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (creating || !gloss.trim() || !meaningVi.trim() || !topic.trim()) return;
    setCreating(true);
    setNotice(null);
    try {
      const created = await staffApi.createSign({
        gloss: gloss.trim(),
        meaning_vi: meaningVi.trim(),
        topic: topic.trim(),
      });
      setGloss("");
      setMeaningVi("");
      setTopic("");
      setShowCreateForm(false);
      setNotice({
        kind: "success",
        text: `Đã tạo bản nháp mới (v${created.revision}).`,
      });
      setActiveStatus("draft");
      await loadStaff("draft");
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Không thể tạo bản nháp ký hiệu. Vui lòng thử lại.";
      setNotice({ kind: "error", text: message });
    } finally {
      setCreating(false);
    }
  };

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải CMS">
        <div className="h-24 animate-pulse rounded-panel border border-border bg-surface" />
        <div className="h-64 animate-pulse rounded-panel border border-border bg-surface" />
      </div>
    );
  }

  if (state.status === "forbidden") {
    return (
      <div
        role="alert"
        className="rounded-panel border border-warning/30 bg-warning-bg p-6 text-ink"
      >
        <div className="flex items-center gap-2 text-warning">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          <h1 className="text-[24px] font-semibold leading-[32px]">
            Không có quyền truy cập CMS
          </h1>
        </div>
        <p className="mt-2 text-sm text-ink-muted">
          Tài khoản <strong>{state.profile.display_name}</strong> (vai trò{" "}
          {state.profile.role}) chưa được cấp quyền biên tập, xuất bản hoặc thu
          hồi học liệu.
        </p>
        <Link
          href="/learn"
          className="mt-4 inline-flex min-h-[44px] items-center rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Quay lại trang Học
        </Link>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="rounded-panel border border-error/30 bg-error-bg p-6"
      >
        <h1 className="text-[24px] font-semibold leading-[32px] text-error">
          Không tải được CMS
        </h1>
        <p className="mt-2 text-base text-ink">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadStaff(activeStatus)}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  const canEdit = state.profile.permissions.includes("edit");

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="text-sm font-medium text-primary">CMS Học liệu nội bộ</p>
          <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
            Quản lý &amp; Duyệt ký hiệu
          </h1>
          <p className="text-sm text-ink-muted">
            Quyền hiện tại: {state.profile.permissions.join(", ")} · Người sửa
            nháp cuối không tự xuất bản.
          </p>
        </div>

        {canEdit ? (
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>{showCreateForm ? "Đóng biểu mẫu" : "Tạo nháp mới"}</span>
          </button>
        ) : null}
      </header>

      {notice ? (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-input border px-4 py-3 text-sm font-medium ${
            notice.kind === "success"
              ? "border-success/30 bg-success-bg text-success"
              : "border-error/30 bg-error-bg text-error"
          }`}
        >
          {notice.kind === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      ) : null}

      {showCreateForm && canEdit ? (
        <section
          aria-labelledby="create-draft-heading"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          <h2
            id="create-draft-heading"
            className="text-[24px] font-semibold leading-[32px] text-ink"
          >
            Tạo ký hiệu nháp mới
          </h2>
          <form
            onSubmit={(e) => void handleCreateDraft(e)}
            className="mt-4 grid gap-4 md:grid-cols-3"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="draft-gloss"
                className="block text-sm font-semibold text-ink"
              >
                Gloss (mã ký hiệu)
              </label>
              <input
                id="draft-gloss"
                type="text"
                required
                value={gloss}
                onChange={(e) => setGloss(e.target.value)}
                placeholder="ví dụ: WATER"
                className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="draft-meaning"
                className="block text-sm font-semibold text-ink"
              >
                Nghĩa tiếng Việt
              </label>
              <input
                id="draft-meaning"
                type="text"
                required
                value={meaningVi}
                onChange={(e) => setMeaningVi(e.target.value)}
                placeholder="ví dụ: nước"
                className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="draft-topic"
                className="block text-sm font-semibold text-ink"
              >
                Chủ đề
              </label>
              <input
                id="draft-topic"
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="ví dụ: Đời sống"
                className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink"
              />
            </div>

            <div className="flex items-center gap-3 md:col-span-3">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
              >
                {creating ? "Đang tạo nháp…" : "Lưu bản nháp"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
              >
                Hủy
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* Status Filter Tabs */}
      <div
        role="tablist"
        aria-label="Lọc ký hiệu theo trạng thái"
        className="flex flex-wrap gap-2"
      >
        {STATUS_TABS.map((tab) => {
          const selected = activeStatus === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveStatus(tab.key)}
              className={`min-h-[44px] rounded-input border px-4 py-2 text-sm font-semibold transition-colors duration-state ${
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border-strong bg-surface text-ink hover:bg-canvas"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Signs List */}
      <section
        aria-label="Danh sách ký hiệu CMS"
        className="rounded-panel border border-border bg-surface p-4 shadow-sm sm:p-6"
      >
        {state.signs.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-8 text-center text-ink-muted">
            <FolderKanban className="h-8 w-8 text-primary/70" aria-hidden="true" />
            <p className="text-base font-medium text-ink">
              Không có ký hiệu nào ở trạng thái {STATUS_BADGE[activeStatus].label}.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {state.signs.map((sign) => {
              const badge = STATUS_BADGE[sign.status];
              return (
                <li
                  key={sign.id}
                  className="flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-semibold text-ink">
                        {sign.gloss.toUpperCase()}
                      </span>
                      <span
                        className={`rounded-input border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-xs font-medium text-ink-muted">
                        v{sign.revision}
                      </span>
                    </div>
                    <p className="text-sm text-ink">
                      Nghĩa: <strong>{sign.meaning_vi}</strong> · Chủ đề:{" "}
                      {sign.topic}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Media: {sign.media.length} tệp
                    </p>
                  </div>

                  <Link
                    href={`/staff/signs/${sign.id}`}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
                  >
                    <span>Biên tập &amp; Duyệt</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

