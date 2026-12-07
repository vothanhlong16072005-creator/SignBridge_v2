"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bookmark, CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import type { ConsentPurpose } from "@signbridge/shared-domain";
import { useApi } from "@/components/providers/ApiProvider";
import { getOrCreateInstallationId } from "@/lib/storage/installation";

type Profile = z.infer<typeof contracts.profile>;
type Progress = z.infer<typeof contracts.progress>;
type ConsentRecord = z.infer<typeof contracts.consent>;

const ROLE_LABELS: Record<Profile["role"], string> = {
  learner: "Học viên",
  editor: "Biên tập viên",
  reviewer: "Người duyệt",
  admin: "Quản trị viên",
};

interface ConsentMeta {
  purpose: ConsentPurpose;
  title: string;
  description: string;
  scopeNote: string;
}

const CONSENT_ITEMS: readonly ConsentMeta[] = [
  {
    purpose: "camera",
    title: "Camera trên thiết bị này",
    description:
      "Cho phép dùng webcam khi luyện ký hiệu. Hình ảnh chỉ xử lý cục bộ trong trình duyệt, không lưu hay gửi khung hình ra ngoài.",
    scopeNote: "Phạm vi: Theo thiết bị này",
  },
  {
    purpose: "reverse_landmarks",
    title: "Tra ngược ký hiệu bằng tọa độ tay",
    description:
      "Cho phép gửi chuỗi tọa độ bàn tay và cơ thể (không phải video) khi bạn chủ động dùng tính năng tra ngược ở Wave sau.",
    scopeNote: "Phạm vi: Toàn tài khoản",
  },
  {
    purpose: "training_contribution",
    title: "Đóng góp dữ liệu cải thiện mô hình",
    description:
      "Mặc định tắt. Chỉ bật nếu bạn tự nguyện đóng góp dữ liệu đã ẩn danh để cải thiện độ chính xác nhận diện.",
    scopeNote: "Phạm vi: Toàn tài khoản (mặc định tắt)",
  },
];

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      profile: Profile;
      progressList: Progress[];
      savedCount: number;
      consents: Record<ConsentPurpose, ConsentRecord>;
      installationId: string;
    }
  | { status: "error"; message: string };

function buildConsentMap(
  items: ConsentRecord[],
  installationId: string,
): Record<ConsentPurpose, ConsentRecord> {
  const fallback = (
    purpose: ConsentPurpose,
    scope_key: string,
  ): ConsentRecord => ({
    purpose,
    scope_key,
    granted: false,
    terms_version: "v1",
    granted_at: null,
    revoked_at: null,
    expires_at: null,
  });

  const map: Record<ConsentPurpose, ConsentRecord> = {
    camera: fallback("camera", installationId),
    reverse_landmarks: fallback("reverse_landmarks", "account"),
    training_contribution: fallback("training_contribution", "account"),
  };

  for (const item of items) {
    map[item.purpose] = item;
  }
  return map;
}

export function AccountDashboard() {
  const { client } = useApi();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [pendingPurpose, setPendingPurpose] = useState<ConsentPurpose | null>(
    null,
  );
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const loadAccount = useCallback(async () => {
    setState({ status: "loading" });
    const installationId = getOrCreateInstallationId();
    try {
      const [profile, progressRes, savedRes, consentsList] = await Promise.all([
        client.me(),
        client.progress(),
        client.savedSigns(),
        client.consents(installationId),
      ]);

      setState({
        status: "ready",
        profile,
        progressList: progressRes.items,
        savedCount: savedRes.items.length,
        consents: buildConsentMap(consentsList, installationId),
        installationId,
      });
    } catch {
      setState({
        status: "error",
        message: "Không thể tải thông tin hồ sơ. Vui lòng thử lại.",
      });
    }
  }, [client]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const handleToggleConsent = async (purpose: ConsentPurpose) => {
    if (state.status !== "ready" || pendingPurpose) return;
    const current = state.consents[purpose];
    const nextGranted = !current.granted;
    const scopeKey =
      purpose === "camera" ? state.installationId : "account";

    setPendingPurpose(purpose);
    setNotice(null);

    try {
      const updated = await client.setConsent(purpose, {
        scope_key: scopeKey,
        granted: nextGranted,
        terms_version: "v1",
      });

      setState((prev) => {
        if (prev.status !== "ready") return prev;
        return {
          ...prev,
          consents: {
            ...prev.consents,
            [purpose]: updated,
          },
        };
      });

      setNotice({
        kind: "success",
        text: nextGranted
          ? "Đã cập nhật: Đã bật quyền."
          : "Đã cập nhật: Đã thu hồi quyền.",
      });
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 409
          ? "Điều khoản đã thay đổi. Vui lòng tải lại trang để xác nhận phiên bản mới."
          : "Không thể lưu thay đổi quyền. Vui lòng thử lại.";
      setNotice({ kind: "error", text: message });
    } finally {
      setPendingPurpose(null);
    }
  };

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải hồ sơ">
        <div className="h-36 animate-pulse rounded-panel border border-border bg-surface" />
        <div className="h-64 animate-pulse rounded-panel border border-border bg-surface" />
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
          Không tải được hồ sơ
        </h1>
        <p className="mt-2 text-base text-ink">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadAccount()}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  const completedCount = state.progressList.filter(
    (p) => p.status === "completed",
  ).length;
  const inProgressCount = state.progressList.filter(
    (p) => p.status === "in_progress",
  ).length;

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <p className="text-sm font-medium text-primary">Tài khoản &amp; Quyền</p>
        <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
          Hồ sơ học viên
        </h1>
      </header>

      {/* Learner Profile & Progress Overview */}
      <section
        aria-labelledby="profile-overview-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2
              id="profile-overview-heading"
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              {state.profile.display_name}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Vai trò: {ROLE_LABELS[state.profile.role]} · Ngôn ngữ giao diện:{" "}
              {state.profile.settings.locale.toUpperCase()}
            </p>
          </div>
          <Link
            href="/dictionary"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
          >
            <Bookmark className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Từ đã lưu ({state.savedCount})</span>
          </Link>
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">Bài đang học</dt>
            <dd className="mt-1 text-[24px] font-semibold leading-[32px] text-ink">
              {inProgressCount}
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">Bài đã hoàn thành</dt>
            <dd className="mt-1 text-[24px] font-semibold leading-[32px] text-ink">
              {completedCount}
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">Từ vựng đã lưu</dt>
            <dd className="mt-1 text-[24px] font-semibold leading-[32px] text-ink">
              {state.savedCount}
            </dd>
          </div>
        </dl>
      </section>

      {/* 3 Independent Consent Switches */}
      <section
        aria-labelledby="consents-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2
            id="consents-heading"
            className="text-[24px] font-semibold leading-[32px] text-ink"
          >
            Quản lý quyền riêng tư
          </h2>
        </div>
        <p className="mt-2 text-sm leading-5 text-ink-muted">
          Ba quyền dưới đây hoạt động độc lập. Bạn có thể bật hoặc thu hồi từng
          quyền bất kỳ lúc nào mà không ảnh hưởng đến việc học nghĩa và tra từ
          điển.
        </p>

        {notice ? (
          <div
            role="status"
            aria-live="polite"
            className={`mt-4 flex items-center gap-2 rounded-input border px-4 py-3 text-sm font-medium ${
              notice.kind === "success"
                ? "border-success/30 bg-success-bg text-success"
                : "border-error/30 bg-error-bg text-error"
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice.text}</span>
          </div>
        ) : null}

        <ul className="mt-6 divide-y divide-border">
          {CONSENT_ITEMS.map((item) => {
            const record = state.consents[item.purpose];
            const isBusy = pendingPurpose === item.purpose;
            const switchId = `consent-switch-${item.purpose}`;
            const descId = `consent-desc-${item.purpose}`;

            return (
              <li
                key={item.purpose}
                className="flex flex-col justify-between gap-4 py-5 first:pt-2 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="max-w-2xl space-y-1">
                  <label
                    htmlFor={switchId}
                    className="block text-base font-semibold text-ink"
                  >
                    {item.title}
                  </label>
                  <p id={descId} className="text-sm leading-5 text-ink-muted">
                    {item.description}
                  </p>
                  <p className="text-xs font-medium text-ink-muted">
                    {item.scopeNote} · Điều khoản {record.terms_version}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-sm font-medium text-ink">
                    {record.granted ? "Đang bật" : "Đang tắt"}
                  </span>
                  <button
                    id={switchId}
                    type="button"
                    role="switch"
                    aria-checked={record.granted}
                    aria-describedby={descId}
                    disabled={isBusy}
                    onClick={() => void handleToggleConsent(item.purpose)}
                    className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-state disabled:cursor-not-allowed disabled:opacity-60 ${
                      record.granted ? "bg-primary" : "bg-border-strong"
                    }`}
                  >
                    <span className="sr-only">{item.title}</span>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-surface shadow transition-transform duration-state ${
                        record.granted ? "translate-x-6" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

