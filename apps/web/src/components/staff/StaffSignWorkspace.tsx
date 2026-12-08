"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Edit3,
  Film,
  Plus,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import {
  createStaffCmsAdapter,
  type StaffSignItem,
} from "@/lib/staff/staff-client";

type Profile = z.infer<typeof contracts.profile>;
type Asset = z.infer<typeof contracts.asset>;

type WorkspaceState =
  | { status: "loading" }
  | { status: "ready"; profile: Profile; sign: StaffSignItem }
  | { status: "error"; message: string };

export function StaffSignWorkspace({ signId }: { signId: string }) {
  const { client, authorizedFetch } = useApi();
  const staffApi = useMemo(
    () => createStaffCmsAdapter(client, authorizedFetch),
    [client, authorizedFetch],
  );

  const [state, setState] = useState<WorkspaceState>({ status: "loading" });
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);

  // Sign metadata form
  const [gloss, setGloss] = useState("");
  const [meaningVi, setMeaningVi] = useState("");
  const [topic, setTopic] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  // Add media form
  const [mediaKind, setMediaKind] = useState<"video" | "poster">("video");
  const [variantLabel, setVariantLabel] = useState("default");
  const [isPrimary, setIsPrimary] = useState(true);
  const [objectKey, setObjectKey] = useState("");
  const [source, setSource] = useState("");
  const [rightsScope, setRightsScope] = useState("public-cc-by");
  const [mediaSha256, setMediaSha256] = useState("");
  const [mediaBytes, setMediaBytes] = useState("");
  const [addingMedia, setAddingMedia] = useState(false);

  // Edit existing media inline state
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [editMediaVariant, setEditMediaVariant] = useState("");
  const [editMediaSource, setEditMediaSource] = useState("");
  const [editMediaRights, setEditMediaRights] = useState("");
  const [editMediaPrimary, setEditMediaPrimary] = useState(false);
  const [savingMedia, setSavingMedia] = useState(false);

  // Confirmation dialogs & focus restoration refs
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const publishTriggerRef = useRef<HTMLButtonElement | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<Asset | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revoking, setRevoking] = useState(false);
  const revokeTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>(
    {},
  );

  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const syncFormFromSign = useCallback((sign: StaffSignItem) => {
    setGloss(sign.gloss);
    setMeaningVi(sign.meaning_vi);
    setTopic(sign.topic);
    const activeVideo =
      sign.media.find((m) => m.kind === "video" && m.is_primary && !m.revoked_at) ??
      sign.media.find((m) => m.kind === "video" && !m.revoked_at) ??
      null;
    setSelectedVideoId(activeVideo?.id ?? null);
  }, []);

  const loadWorkspace = useCallback(async () => {
    setState({ status: "loading" });
    setConflictBanner(null);
    try {
      const [profile, sign] = await Promise.all([
        client.me(),
        staffApi.getSign(signId),
      ]);
      syncFormFromSign(sign);
      setState({ status: "ready", profile, sign });
    } catch (err) {
      const message =
        err instanceof ApiError && err.status === 403
          ? "Bạn không có quyền xem hoặc chỉnh sửa ký hiệu này."
          : "Không thể tải chi tiết ký hiệu CMS. Vui lòng thử lại.";
      setState({ status: "error", message });
    }
  }, [client, signId, staffApi, syncFormFromSign]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const closePublishDialog = useCallback(() => {
    setPublishDialogOpen(false);
    requestAnimationFrame(() => {
      publishTriggerRef.current?.focus();
    });
  }, []);

  const closeRevokeDialog = useCallback((assetId: string) => {
    setRevokeTarget(null);
    setRevokeReason("");
    requestAnimationFrame(() => {
      revokeTriggerRefs.current[assetId]?.focus();
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (publishDialogOpen && !publishing) {
        event.preventDefault();
        closePublishDialog();
      } else if (revokeTarget && !revoking) {
        event.preventDefault();
        closeRevokeDialog(revokeTarget.id);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [
    closePublishDialog,
    closeRevokeDialog,
    publishDialogOpen,
    publishing,
    revokeTarget,
    revoking,
  ]);

  const handleServerError = (err: unknown, fallbackText: string) => {
    if (err instanceof ApiError && (err.status === 409 || err.status === 403)) {
      const bannerText =
        err.status === 409
          ? `Xung đột phiên bản (409): Nội dung đã được người khác cập nhật. Hãy tải lại bản mới nhất trước khi tiếp tục.`
          : `Bị từ chối quyền (403): ${err.message}`;
      setConflictBanner(bannerText);
      setNotice({ kind: "error", text: bannerText });
      return;
    }
    setNotice({
      kind: "error",
      text: err instanceof ApiError ? err.message : fallbackText,
    });
  };

  const handleSaveMetadata = async (e: FormEvent) => {
    e.preventDefault();
    if (state.status !== "ready" || savingMeta) return;
    setSavingMeta(true);
    setNotice(null);
    setConflictBanner(null);

    try {
      const updated = await staffApi.editSign(state.sign.id, {
        gloss: gloss.trim(),
        meaning_vi: meaningVi.trim(),
        topic: topic.trim(),
        expected_revision: state.sign.revision,
      });
      const refreshed = await staffApi.getSign(state.sign.id);
      syncFormFromSign(refreshed);
      setState({ ...state, sign: refreshed });
      setNotice({
        kind: "success",
        text: `Đã lưu metadata nháp (phiên bản v${updated.revision}).`,
      });
    } catch (err) {
      handleServerError(err, "Không thể lưu thay đổi metadata.");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleAddMedia = async (e: FormEvent) => {
    e.preventDefault();
    if (
      state.status !== "ready" ||
      addingMedia ||
      !objectKey.trim() ||
      !source.trim() ||
      !rightsScope.trim()
    ) {
      return;
    }
    setAddingMedia(true);
    setNotice(null);
    try {
      const trimmedSha = mediaSha256.trim().toLowerCase();
      const parsedBytes = mediaBytes.trim() ? Number(mediaBytes.trim()) : undefined;
      await staffApi.addMedia(state.sign.id, {
        kind: mediaKind,
        variant_label: variantLabel.trim() || "default",
        is_primary: isPrimary,
        object_key: objectKey.trim(),
        source: source.trim(),
        rights_scope: rightsScope.trim(),
        ...(trimmedSha ? { sha256: trimmedSha } : {}),
        ...(parsedBytes !== undefined && Number.isInteger(parsedBytes) && parsedBytes >= 0
          ? { bytes: parsedBytes }
          : {}),
        expected_revision: state.sign.revision,
      });
      const refreshed = await staffApi.getSign(state.sign.id);
      syncFormFromSign(refreshed);
      setState({ ...state, sign: refreshed });
      setObjectKey("");
      setSource("");
      setMediaSha256("");
      setMediaBytes("");
      setNotice({
        kind: "success",
        text: "Đã thêm tệp media mới vào ký hiệu.",
      });
    } catch (err) {
      handleServerError(err, "Không thể thêm tệp media.");
    } finally {
      setAddingMedia(false);
    }
  };

  const startEditMedia = (asset: Asset) => {
    setEditingMediaId(asset.id);
    setEditMediaVariant(asset.variant_label);
    setEditMediaSource(asset.source);
    setEditMediaRights(asset.rights_scope);
    setEditMediaPrimary(asset.is_primary);
  };

  const handleSaveMediaEdit = async (e: FormEvent, assetId: string) => {
    e.preventDefault();
    if (state.status !== "ready" || savingMedia) return;
    setSavingMedia(true);
    setNotice(null);
    setConflictBanner(null);

    try {
      await staffApi.editMedia(assetId, {
        variant_label: editMediaVariant.trim(),
        source: editMediaSource.trim(),
        rights_scope: editMediaRights.trim(),
        is_primary: editMediaPrimary,
        expected_revision: state.sign.revision,
      });
      const refreshed = await staffApi.getSign(state.sign.id);
      syncFormFromSign(refreshed);
      setState({ ...state, sign: refreshed });
      setEditingMediaId(null);
      setNotice({
        kind: "success",
        text: "Đã cập nhật metadata media.",
      });
    } catch (err) {
      handleServerError(err, "Không thể cập nhật metadata media.");
    } finally {
      setSavingMedia(false);
    }
  };

  const handleConfirmPublish = async () => {
    if (state.status !== "ready" || publishing) return;
    setPublishing(true);
    setNotice(null);
    setConflictBanner(null);
    try {
      const published = await staffApi.publishSign(
        state.sign.id,
        state.sign.revision,
      );
      const refreshed = await staffApi.getSign(state.sign.id);
      syncFormFromSign(refreshed);
      setState({ ...state, sign: refreshed });
      closePublishDialog();
      setNotice({
        kind: "success",
        text: `Đã xuất bản ký hiệu thành công (phiên bản v${published.revision}).`,
      });
    } catch (err) {
      closePublishDialog();
      handleServerError(err, "Không thể xuất bản ký hiệu.");
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmRevoke = async (e: FormEvent) => {
    e.preventDefault();
    if (
      state.status !== "ready" ||
      !revokeTarget ||
      revoking ||
      !revokeReason.trim()
    ) {
      return;
    }
    const targetId = revokeTarget.id;
    setRevoking(true);
    setNotice(null);
    try {
      await staffApi.revokeMedia(targetId, revokeReason.trim());
      const refreshed = await staffApi.getSign(state.sign.id);
      syncFormFromSign(refreshed);
      setState({ ...state, sign: refreshed });
      closeRevokeDialog(targetId);
      setNotice({
        kind: "success",
        text: "Đã thu hồi media và loại khỏi phân phối tiếp theo.",
      });
    } catch (err) {
      closeRevokeDialog(targetId);
      handleServerError(err, "Không thể thu hồi media.");
    } finally {
      setRevoking(false);
    }
  };

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải ký hiệu CMS">
        <div className="h-16 animate-pulse rounded-panel bg-surface" />
        <div className="aspect-video w-full animate-pulse rounded-video bg-surface" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="rounded-panel border border-error/30 bg-error-bg p-6"
      >
        <p className="text-base font-semibold text-error">{state.message}</p>
        <Link
          href="/staff"
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại CMS</span>
        </Link>
      </div>
    );
  }

  const { profile, sign } = state;
  const canEdit = profile.permissions.includes("edit");
  const canPublish = profile.permissions.includes("publish");
  const canRevoke = profile.permissions.includes("revoke");
  const isLastEditor = Boolean(
    sign.last_edited_by && sign.last_edited_by === profile.id,
  );

  const activeVideos = sign.media.filter(
    (m) => m.kind === "video" && !m.revoked_at,
  );
  const currentVideo =
    activeVideos.find((m) => m.id === selectedVideoId) ??
    activeVideos.find((m) => m.is_primary) ??
    activeVideos[0] ??
    null;
  const activePoster = sign.media.find(
    (m) => m.kind === "poster" && !m.revoked_at,
  );

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/staff"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-input px-2 py-1 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại danh sách CMS</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-input border border-border bg-surface px-3 py-1.5 font-medium text-ink">
            Trạng thái: {sign.status}
          </span>
          <span className="rounded-input bg-primary px-3 py-1.5 font-semibold text-primary-foreground">
            Phiên bản v{sign.revision}
          </span>
        </div>
      </div>

      <header className="space-y-1">
        <p className="text-sm font-medium text-primary">Biên tập &amp; Duyệt</p>
        <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
          {sign.gloss.toUpperCase()} — {sign.meaning_vi}
        </h1>
      </header>

      {conflictBanner ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-error/40 bg-error-bg px-4 py-3 text-sm font-medium text-error"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{conflictBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-input bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tải lại bản mới nhất</span>
          </button>
        </div>
      ) : null}

      {notice && !conflictBanner ? (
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

      {/* Main Responsive Layout: Video & Media Left, Metadata & Publish Right */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Reviewer Video Check (1.0x / 0.5x) & Media Assets */}
        <div className="space-y-6 lg:col-span-7">
          <section aria-label="Xem trước video duyệt">
            <SignVideoPlayer
              title={sign.meaning_vi}
              gloss={sign.gloss}
              meaningVi={sign.meaning_vi}
              videoUrl={currentVideo?.object_key ?? null}
              posterUrl={activePoster?.object_key ?? null}
            />
            {currentVideo ? (
              <div className="mt-3 rounded-input border border-border bg-surface p-3 text-sm text-ink">
                <p>
                  <strong>Nguồn:</strong> {currentVideo.source} ·{" "}
                  <strong>Phạm vi quyền:</strong> {currentVideo.rights_scope}
                </p>
              </div>
            ) : null}
          </section>

          {/* Media Assets List */}
          <section
            aria-labelledby="media-assets-heading"
            className="rounded-panel border border-border bg-surface p-6 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Film className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2
                id="media-assets-heading"
                className="text-[24px] font-semibold leading-[32px] text-ink"
              >
                Danh sách Media &amp; Bản quyền
              </h2>
            </div>

            {sign.media.length === 0 ? (
              <p className="mt-4 text-sm text-ink-muted">
                Chưa có tệp media nào gắn với ký hiệu này.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-border">
                {sign.media.map((asset) => {
                  const isRevoked = Boolean(asset.revoked_at);
                  const isEditingThis = editingMediaId === asset.id;

                  return (
                    <li key={asset.id} className="space-y-3 py-4 first:pt-2 last:pb-0">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="space-y-1 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold uppercase text-ink">
                              {asset.kind} · {asset.variant_label}
                            </span>
                            {asset.is_primary ? (
                              <span className="rounded-input bg-canvas px-2 py-0.5 text-xs font-semibold text-primary">
                                Chính
                              </span>
                            ) : null}
                            {isRevoked ? (
                              <span className="rounded-input border border-error/30 bg-error-bg px-2 py-0.5 text-xs font-semibold text-error">
                                Đã thu hồi
                              </span>
                            ) : null}
                          </div>
                          <p className="break-all text-xs text-ink-muted">
                            Key: {asset.object_key}
                          </p>
                          <p className="text-xs text-ink">
                            Nguồn: <strong>{asset.source}</strong> · Quyền:{" "}
                            <strong>{asset.rights_scope}</strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {asset.kind === "video" && !isRevoked ? (
                            <button
                              type="button"
                              onClick={() => setSelectedVideoId(asset.id)}
                              className="inline-flex min-h-[40px] items-center rounded-input border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                            >
                              Phát video này
                            </button>
                          ) : null}

                          {canEdit && !isRevoked ? (
                            <button
                              type="button"
                              onClick={() => startEditMedia(asset)}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-input border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Sửa media</span>
                            </button>
                          ) : null}

                          {canRevoke && !isRevoked ? (
                            <button
                              type="button"
                              ref={(el) => {
                                revokeTriggerRefs.current[asset.id] = el;
                              }}
                              onClick={() => {
                                setRevokeReason("");
                                setRevokeTarget(asset);
                              }}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-input border border-error/40 bg-error-bg px-3 py-1.5 text-xs font-semibold text-error hover:bg-error/10"
                            >
                              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Thu hồi media</span>
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {isEditingThis ? (
                        <form
                          onSubmit={(e) => void handleSaveMediaEdit(e, asset.id)}
                          className="grid gap-3 rounded-input border border-border bg-canvas p-4 sm:grid-cols-2"
                        >
                          <div className="space-y-1">
                            <label
                              htmlFor={`edit-variant-${asset.id}`}
                              className="block text-xs font-semibold text-ink"
                            >
                              Nhãn biến thể
                            </label>
                            <input
                              id={`edit-variant-${asset.id}`}
                              type="text"
                              required
                              value={editMediaVariant}
                              onChange={(e) =>
                                setEditMediaVariant(e.target.value)
                              }
                              className="min-h-[40px] w-full rounded-input border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor={`edit-source-${asset.id}`}
                              className="block text-xs font-semibold text-ink"
                            >
                              Nguồn video
                            </label>
                            <input
                              id={`edit-source-${asset.id}`}
                              type="text"
                              required
                              value={editMediaSource}
                              onChange={(e) =>
                                setEditMediaSource(e.target.value)
                              }
                              className="min-h-[40px] w-full rounded-input border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
                            />
                          </div>
                          <div className="space-y-1">
                            <label
                              htmlFor={`edit-rights-${asset.id}`}
                              className="block text-xs font-semibold text-ink"
                            >
                              Phạm vi quyền (rights_scope)
                            </label>
                            <input
                              id={`edit-rights-${asset.id}`}
                              type="text"
                              required
                              value={editMediaRights}
                              onChange={(e) =>
                                setEditMediaRights(e.target.value)
                              }
                              className="min-h-[40px] w-full rounded-input border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
                            />
                          </div>
                          <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-ink">
                            <input
                              type="checkbox"
                              checked={editMediaPrimary}
                              onChange={(e) =>
                                setEditMediaPrimary(e.target.checked)
                              }
                            />
                            <span>Đặt làm media chính</span>
                          </label>
                          <div className="flex gap-2 sm:col-span-2">
                            <button
                              type="submit"
                              disabled={savingMedia}
                              className="inline-flex min-h-[40px] items-center rounded-input bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                            >
                              {savingMedia ? "Đang lưu…" : "Lưu metadata media"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMediaId(null)}
                              className="inline-flex min-h-[40px] items-center rounded-input border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
                            >
                              Hủy
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Add Media Form for Editors */}
            {canEdit ? (
              <form
                onSubmit={(e) => void handleAddMedia(e)}
                className="mt-6 space-y-4 border-t border-border pt-5"
              >
                <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Thêm media mới</span>
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="add-media-kind"
                      className="block text-xs font-semibold text-ink"
                    >
                      Loại media
                    </label>
                    <select
                      id="add-media-kind"
                      value={mediaKind}
                      onChange={(e) =>
                        setMediaKind(e.target.value as "video" | "poster")
                      }
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                    >
                      <option value="video">Video</option>
                      <option value="poster">Poster</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="add-media-variant"
                      className="block text-xs font-semibold text-ink"
                    >
                      Biến thể (variant_label)
                    </label>
                    <input
                      id="add-media-variant"
                      type="text"
                      required
                      value={variantLabel}
                      onChange={(e) => setVariantLabel(e.target.value)}
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label
                      htmlFor="add-media-key"
                      className="block text-xs font-semibold text-ink"
                    >
                      Object key / URL video
                    </label>
                    <input
                      id="add-media-key"
                      type="text"
                      required
                      value={objectKey}
                      onChange={(e) => setObjectKey(e.target.value)}
                      placeholder="signs/water/v1.mp4"
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="add-media-source"
                      className="block text-xs font-semibold text-ink"
                    >
                      Nguồn (source)
                    </label>
                    <input
                      id="add-media-source"
                      type="text"
                      required
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                      placeholder="SignBridge Studio"
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="add-media-rights"
                      className="block text-xs font-semibold text-ink"
                    >
                      Phạm vi quyền (rights_scope)
                    </label>
                    <input
                      id="add-media-rights"
                      type="text"
                      required
                      value={rightsScope}
                      onChange={(e) => setRightsScope(e.target.value)}
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="add-media-sha256"
                      className="block text-xs font-semibold text-ink"
                    >
                      SHA-256 (64 hex, bắt buộc trên API thật)
                    </label>
                    <input
                      id="add-media-sha256"
                      type="text"
                      value={mediaSha256}
                      onChange={(e) => setMediaSha256(e.target.value)}
                      placeholder="0000... (64 ký tự hex)"
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 font-mono text-xs text-ink"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="add-media-bytes"
                      className="block text-xs font-semibold text-ink"
                    >
                      Kích thước tệp (bytes)
                    </label>
                    <input
                      id="add-media-bytes"
                      type="number"
                      min={0}
                      value={mediaBytes}
                      onChange={(e) => setMediaBytes(e.target.value)}
                      placeholder="102400"
                      className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                  />
                  <span>Đặt làm media chính</span>
                </label>

                <button
                  type="submit"
                  disabled={addingMedia}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-60"
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  <span>{addingMedia ? "Đang thêm…" : "Thêm media"}</span>
                </button>
              </form>
            ) : null}
          </section>
        </div>

        {/* Right Column: Metadata Editor + Publish Guard */}
        <div className="space-y-6 lg:col-span-5">
          <section
            aria-labelledby="edit-sign-meta-heading"
            className="rounded-panel border border-border bg-surface p-6 shadow-sm"
          >
            <h2
              id="edit-sign-meta-heading"
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              Thông tin ký hiệu
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              expected_revision: v{sign.revision}
            </p>

            <form
              onSubmit={(e) => void handleSaveMetadata(e)}
              className="mt-4 space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="staff-gloss"
                  className="block text-sm font-semibold text-ink"
                >
                  Gloss
                </label>
                <input
                  id="staff-gloss"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={gloss}
                  onChange={(e) => setGloss(e.target.value)}
                  className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink disabled:bg-canvas"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="staff-meaning-vi"
                  className="block text-sm font-semibold text-ink"
                >
                  Nghĩa tiếng Việt
                </label>
                <input
                  id="staff-meaning-vi"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={meaningVi}
                  onChange={(e) => setMeaningVi(e.target.value)}
                  className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink disabled:bg-canvas"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="staff-topic"
                  className="block text-sm font-semibold text-ink"
                >
                  Chủ đề
                </label>
                <input
                  id="staff-topic"
                  type="text"
                  required
                  disabled={!canEdit}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink disabled:bg-canvas"
                />
              </div>

              {canEdit ? (
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover disabled:opacity-60"
                >
                  {savingMeta ? "Đang lưu nháp…" : "Lưu thay đổi nháp"}
                </button>
              ) : null}
            </form>
          </section>

          {/* Reviewer Publish Panel */}
          <section
            aria-labelledby="publish-review-heading"
            className="rounded-panel border border-border bg-surface p-6 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2
                id="publish-review-heading"
                className="text-[24px] font-semibold leading-[32px] text-ink"
              >
                Duyệt &amp; Xuất bản
              </h2>
            </div>

            {isLastEditor ? (
              <div
                role="note"
                className="mt-4 rounded-input border border-warning/30 bg-warning-bg p-4 text-sm text-warning"
              >
                Bạn là người sửa nháp cuối cùng của ký hiệu này. Theo quy tắc
                kiểm duyệt chéo, một người duyệt khác phải thực hiện xuất bản.
              </div>
            ) : canPublish ? (
              <div className="mt-4 space-y-3">
                <p className="text-sm text-ink-muted">
                  Kiểm tra video ở tốc độ 1.0× và 0.5× cùng thông tin bản quyền
                  trước khi xuất bản bản v{sign.revision}.
                </p>
                <button
                  ref={publishTriggerRef}
                  type="button"
                  onClick={() => setPublishDialogOpen(true)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
                >
                  Xuất bản ký hiệu
                </button>
              </div>
            ) : (
              <p className="mt-4 text-sm text-ink-muted">
                Tài khoản hiện tại chỉ có quyền biên tập, không có quyền xuất
                bản.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Publish Confirmation Dialog */}
      {publishDialogOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-camera-surround/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-dialog-title"
            className="w-full max-w-md rounded-panel border border-border bg-surface p-6 shadow-lg"
          >
            <h2
              id="publish-dialog-title"
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              Xác nhận xuất bản ký hiệu?
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              Ký hiệu <strong>{sign.gloss.toUpperCase()}</strong> (v
              {sign.revision}) sẽ được phát hành công khai cho người học.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                autoFocus
                disabled={publishing}
                onClick={closePublishDialog}
                className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handleConfirmPublish()}
                className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
              >
                {publishing ? "Đang xuất bản…" : "Xác nhận xuất bản"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Revoke Media Dialog */}
      {revokeTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-camera-surround/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="revoke-dialog-title"
            className="w-full max-w-md rounded-panel border border-border bg-surface p-6 shadow-lg"
          >
            <h2
              id="revoke-dialog-title"
              className="text-[24px] font-semibold leading-[32px] text-error"
            >
              Thu hồi quyền phân phối media
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              Tệp <strong>{revokeTarget.object_key}</strong> sẽ bị dừng phân
              phối và loại khỏi manifest tải về tiếp theo.
            </p>

            <form
              onSubmit={(e) => void handleConfirmRevoke(e)}
              className="mt-4 space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="revoke-reason-input"
                  className="block text-sm font-semibold text-ink"
                >
                  Lý do thu hồi
                </label>
                <textarea
                  id="revoke-reason-input"
                  required
                  autoFocus
                  rows={3}
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Ví dụ: Hết hạn bản quyền phân phối video"
                  className="w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  disabled={revoking}
                  onClick={() => closeRevokeDialog(revokeTarget.id)}
                  className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={revoking || !revokeReason.trim()}
                  className="inline-flex min-h-[44px] items-center rounded-input bg-error px-5 py-2 text-sm font-semibold text-surface hover:opacity-90 disabled:opacity-60"
                >
                  {revoking ? "Đang thu hồi…" : "Xác nhận thu hồi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

