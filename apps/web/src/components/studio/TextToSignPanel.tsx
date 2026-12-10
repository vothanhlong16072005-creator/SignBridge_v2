"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Download, Film, Loader2, Play, Video } from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import { resolvePlaybackUrl } from "@/lib/media-url";
import {
  matchTextToCatalog,
  type TextToSignItem,
} from "@/components/studio/text-to-sign";

type SignSummary = z.infer<typeof contracts.signSummary>;
type SignDetail = z.infer<typeof contracts.signDetail>;
type RenderVideoResult = z.infer<typeof contracts.renderVideoResult>;

export function TextToSignPanel() {
  const { client, apiBaseUrl } = useApi();
  const { locale } = usePreferences();
  const isEn = locale === "en";
  const [catalog, setCatalog] = useState<SignSummary[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [inputText, setInputText] = useState("");
  const [sequence, setSequence] = useState<TextToSignItem[]>([]);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [signDetailsById, setSignDetailsById] = useState<
    Record<string, SignDetail>
  >({});
  const [autoSequencePlay, setAutoSequencePlay] = useState(false);
  const [renderingLongVideo, setRenderingLongVideo] = useState(false);
  const [renderedVideo, setRenderedVideo] = useState<RenderVideoResult | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderSpeed, setRenderSpeed] = useState<0.5 | 0.75 | 1>(1);
  const [renderTimeMs, setRenderTimeMs] = useState(0);
  const [activeRenderSegIdx, setActiveRenderSegIdx] = useState(0);
  const stitchedVideoRef = useRef<HTMLVideoElement | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const page1 = await client.signs({ limit: 50 });
      let all = [...page1.items];
      if (page1.next_cursor) {
        const page2 = await client.signs({ limit: 50, cursor: page1.next_cursor });
        all = [...all, ...page2.items];
      }
      setCatalog(all);
    } catch {
      setCatalogError("Không thể tải catalog ký hiệu công khai.");
    } finally {
      setLoadingCatalog(false);
    }
  }, [client]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const matchedItems = useMemo(
    () => sequence.filter((item) => !item.missing && item.matchedSign !== null),
    [sequence],
  );
  const missingItems = useMemo(
    () => sequence.filter((item) => item.missing),
    [sequence],
  );

  const currentMatch = matchedItems[activeMatchIndex] ?? null;
  const currentSignId = currentMatch?.matchedSign?.id ?? null;

  useEffect(() => {
    if (!currentSignId || signDetailsById[currentSignId]) return;
    let active = true;
    void client
      .sign(currentSignId)
      .then((detail) => {
        if (active) {
          setSignDetailsById((prev) => ({ ...prev, [detail.id]: detail }));
        }
      })
      .catch(() => {
        // Fallback to summary metadata if detail fetch fails
      });
    return () => {
      active = false;
    };
  }, [client, currentSignId, signDetailsById]);

  useEffect(() => {
    if (!autoSequencePlay || matchedItems.length <= 1) return;
    const timer = setInterval(() => {
      setActiveMatchIndex((prev) => {
        if (prev + 1 >= matchedItems.length) {
          setAutoSequencePlay(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1800);
    return () => clearInterval(timer);
  }, [autoSequencePlay, matchedItems.length]);

  const handleGenerateSequence = (e: FormEvent) => {
    e.preventDefault();
    const matched = matchTextToCatalog(inputText, catalog);
    setSequence(matched);
    setActiveMatchIndex(0);
    setAutoSequencePlay(false);
    setRenderError(null);
  };

  const handleRenderLongVideo = async () => {
    if (!inputText.trim() || renderingLongVideo) return;
    setRenderingLongVideo(true);
    setRenderError(null);
    setRenderTimeMs(0);
    try {
      const result = await client.renderStudioVideo({
        text: inputText.trim(),
        locale,
        fallback_fingerspell: true,
        speed: renderSpeed,
      });
      setRenderedVideo(result);
      setActiveRenderSegIdx(0);
      for (const seg of result.segments) {
        if (seg.sign_id && !signDetailsById[seg.sign_id]) {
          void client
            .sign(seg.sign_id)
            .then((detail) => {
              setSignDetailsById((prev) => ({ ...prev, [detail.id]: detail }));
            })
            .catch(() => {});
        }
      }
    } catch {
      setRenderError(
        "Chưa tạo được video ghép liền mạch trên server. Bạn vẫn có thể xem chuỗi từ từng thẻ bên dưới.",
      );
      setSequence(matchTextToCatalog(inputText, catalog));
      setActiveMatchIndex(0);
    } finally {
      setRenderingLongVideo(false);
    }
  };

  const activeRenderedSegment = useMemo(() => {
    if (!renderedVideo) return null;
    return (
      renderedVideo.segments[activeRenderSegIdx] ??
      renderedVideo.segments.find(
        (seg) => renderTimeMs >= seg.start_ms && renderTimeMs <= seg.end_ms,
      ) ??
      renderedVideo.segments[0] ??
      null
    );
  }, [activeRenderSegIdx, renderTimeMs, renderedVideo]);

  const activeSegmentPlaybackUrl = useMemo(() => {
    const segSignId = activeRenderedSegment?.sign_id;
    const detail = segSignId ? signDetailsById[segSignId] : null;
    const media = detail?.media.find(
      (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
    );
    const resolvedSegmentUrl = resolvePlaybackUrl(media, apiBaseUrl);
    if (resolvedSegmentUrl) return resolvedSegmentUrl;
    return renderedVideo
      ? resolvePlaybackUrl(renderedVideo.video_url, apiBaseUrl)
      : null;
  }, [activeRenderedSegment, apiBaseUrl, renderedVideo, signDetailsById]);

  const stitchedPlaybackUrl = activeSegmentPlaybackUrl;

  useEffect(() => {
    if (stitchedVideoRef.current) {
      stitchedVideoRef.current.playbackRate = renderSpeed;
    }
  }, [renderSpeed, stitchedPlaybackUrl]);

  const currentDetail = currentSignId ? signDetailsById[currentSignId] : null;
  const primaryVideo = currentDetail?.media.find(
    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
  );

  return (
    <div className="space-y-6">
      <section
        aria-label="Nhập văn bản để chuyển sang video ký hiệu"
        className="rounded-panel border border-border bg-surface p-5 shadow-sm"
      >
        <form onSubmit={handleGenerateSequence} className="space-y-4">
          <div>
            <label
              htmlFor="text-to-sign-input"
              className="block text-sm font-semibold text-ink"
            >
              {isEn
                ? "Enter an English sentence or ASL glosses"
                : "Nhập câu tiếng Việt hoặc gloss tiếng Anh"}
            </label>
            <p className="mt-1 text-xs text-ink-muted">
              {isEn ? (
                <>
                  Try: <code>hello friend please help me</code>, <code>eat drink water</code>, or{" "}
                  <code>i go home</code>. Matched signs stream sequentially from our 66-sign catalog.
                </>
              ) : (
                <>
                  Ví dụ: <code>hello friend</code>, <code>uống nước</code> hoặc{" "}
                  <code>i go home</code>. Hệ thống chỉ phát ký hiệu có trong catalog và tự động đánh vần chữ cái.
                </>
              )}
            </p>
            <textarea
              id="text-to-sign-input"
              rows={3}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                isEn ? "e.g. hello friend please help me" : "Ví dụ: hello friend please help me"
              }
              className="mt-2 w-full rounded-input border border-border-strong bg-canvas px-3 py-2 text-base text-ink placeholder:text-ink-muted/70"
            />
          </div>

          {catalogError ? (
            <div
              role="alert"
              className="rounded-input border border-error/30 bg-error-bg px-4 py-3 text-sm font-medium text-error"
            >
              {catalogError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loadingCatalog || !inputText.trim()}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>
                {loadingCatalog
                  ? isEn
                    ? "Loading catalog..."
                    : "Đang tải catalog…"
                  : isEn
                    ? "Generate Video Sequence"
                    : "Tạo chuỗi video"}
              </span>
            </button>

            <button
              type="button"
              disabled={renderingLongVideo || !inputText.trim()}
              onClick={() => void handleRenderLongVideo()}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-input border border-primary bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary hover:bg-primary/15 disabled:opacity-60"
            >
              {renderingLongVideo ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Film className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {renderingLongVideo
                  ? isEn
                    ? "Rendering..."
                    : "Đang ghép video…"
                  : isEn
                    ? "Render Seamless Video"
                    : "Tạo 1 video dài mượt"}
              </span>
            </button>

            <select
              aria-label="Tốc độ ghép video"
              value={renderSpeed}
              onChange={(e) =>
                setRenderSpeed(Number(e.target.value) as 0.5 | 0.75 | 1)
              }
              className="min-h-[44px] rounded-input border border-border-strong bg-surface px-3 text-xs font-semibold text-ink"
            >
              <option value={1}>{isEn ? "Speed 1×" : "Tốc độ 1×"}</option>
              <option value={0.75}>{isEn ? "Speed 0.75×" : "Tốc độ 0.75×"}</option>
              <option value={0.5}>{isEn ? "Speed 0.5×" : "Tốc độ 0.5×"}</option>
            </select>

            {matchedItems.length > 1 ? (
              <button
                type="button"
                aria-pressed={autoSequencePlay}
                onClick={() => {
                  setActiveMatchIndex(0);
                  setAutoSequencePlay((prev) => !prev);
                }}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-canvas"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>
                  {autoSequencePlay
                    ? isEn
                      ? "Stop Sequencer"
                      : "Dừng phát nối tiếp"
                    : isEn
                      ? "Play Sequentially"
                      : "Phát nối tiếp"}
                </span>
              </button>
            ) : null}
          </div>
        </form>
      </section>

      {renderError ? (
        <div
          role="status"
          className="rounded-panel border border-warning/40 bg-warning-bg p-4 text-sm text-warning"
        >
          {renderError}
        </div>
      ) : null}

      {renderedVideo ? (
        <section
          aria-label="Video mẫu ghép liền mạch"
          className="space-y-4 rounded-panel border border-border bg-surface p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Video câu ASL liền mạch ({Math.round(renderedVideo.duration_ms / 100) / 10}s)
              </h2>
              <p className="text-xs text-ink-muted">
                Chuỗi gloss: {renderedVideo.gloss_tokens.join(" → ")}
                {renderedVideo.cache_hit ? " · Từ cache SHA-256" : ""}
              </p>
            </div>
            {stitchedPlaybackUrl ? (
              <a
                href={stitchedPlaybackUrl}
                download="signbridge-sentence.mp4"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-input border border-border-strong bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-surface"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tải video .mp4</span>
              </a>
            ) : null}
          </div>

          {stitchedPlaybackUrl ? (
            stitchedPlaybackUrl.includes("youtube.com/embed/") ? (
              <SignVideoPlayer
                title={activeRenderedSegment?.gloss ?? "ASL Clip"}
                gloss={activeRenderedSegment?.gloss ?? "ASL"}
                videoUrl={stitchedPlaybackUrl}
              />
            ) : (
              <div className="overflow-hidden rounded-video border border-border bg-camera-surround">
                <video
                  ref={stitchedVideoRef}
                  key={`${stitchedPlaybackUrl}-${activeRenderSegIdx}`}
                  src={stitchedPlaybackUrl}
                  controls
                  autoPlay={activeRenderSegIdx > 0}
                  playsInline
                  aria-label="Video mẫu dài đã ghép"
                  onTimeUpdate={(e) =>
                    setRenderTimeMs(Math.round(e.currentTarget.currentTime * 1000))
                  }
                  onEnded={() => {
                    if (
                      renderedVideo &&
                      activeRenderSegIdx + 1 < renderedVideo.segments.length
                    ) {
                      setActiveRenderSegIdx((prev) => prev + 1);
                    }
                  }}
                  className="aspect-video w-full object-contain"
                />
              </div>
            )
          ) : null}

          <ul className="flex flex-wrap gap-2" aria-label="Mốc từ trong video dài">
            {renderedVideo.segments.map((seg, idx) => {
              const isCurrent =
                activeRenderedSegment?.start_ms === seg.start_ms &&
                activeRenderedSegment?.gloss === seg.gloss;
              return (
                <li
                  key={`${seg.gloss}-${idx}`}
                  className={`rounded-input border px-3 py-1.5 text-xs font-semibold ${
                    isCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-canvas text-ink"
                  }`}
                >
                  {seg.gloss} ({seg.meaning_vi}) · {Math.round(seg.start_ms / 100) / 10}s
                </li>
              );
            })}
          </ul>

          {renderedVideo.missing_tokens.length > 0 ? (
            <p className="text-xs text-warning">
              Từ chưa có clip nên được bỏ qua: {renderedVideo.missing_tokens.join(", ")}
            </p>
          ) : null}
        </section>
      ) : null}

      {sequence.length > 0 ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <section
              aria-label="Danh sách từ trong chuỗi Văn bản sang Video"
              className="rounded-panel border border-border bg-surface p-5 shadow-sm"
            >
              <h2 className="text-lg font-semibold text-ink">
                Chuỗi từ đã phân tích ({sequence.length})
              </h2>

              <ul className="mt-4 flex flex-wrap gap-2">
                {sequence.map((item) => {
                  if (item.missing || !item.matchedSign) {
                    return (
                      <li
                        key={item.id}
                        className="inline-flex items-center gap-1.5 rounded-input border border-warning/40 bg-warning-bg px-3 py-2 text-xs font-semibold text-warning"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {item.rawToken} — Chưa có video trong catalog
                        </span>
                      </li>
                    );
                  }
                  const matchIdx = matchedItems.findIndex(
                    (m) => m.id === item.id,
                  );
                  const isActive = matchIdx === activeMatchIndex;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => {
                          setAutoSequencePlay(false);
                          setActiveMatchIndex(matchIdx);
                        }}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-input border px-3 py-2 text-sm font-semibold transition-colors duration-state ${
                          isActive
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border-strong bg-canvas text-ink hover:bg-surface"
                        }`}
                      >
                        <span>{item.matchedSign.gloss.toUpperCase()}</span>
                        <span className="text-xs opacity-85">
                          ({item.matchedSign.meaning_vi})
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {missingItems.length > 0 ? (
                <div
                  role="status"
                  className="mt-4 rounded-input border border-warning/30 bg-warning-bg p-3 text-sm text-warning"
                >
                  Có {missingItems.length} từ chưa có video trong catalog công
                  khai:{" "}
                  <strong>
                    {missingItems.map((m) => m.rawToken).join(", ")}
                  </strong>
                  .
                </div>
              ) : null}
            </section>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {currentMatch?.matchedSign ? (
              <div className="space-y-4 rounded-panel border border-border bg-surface p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                      Ký hiệu {activeMatchIndex + 1} / {matchedItems.length}
                    </p>
                    <h3 className="text-xl font-semibold text-ink">
                      {currentMatch.matchedSign.gloss.toUpperCase()} —{" "}
                      {currentMatch.matchedSign.meaning_vi}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activeMatchIndex <= 0}
                      onClick={() => {
                        setAutoSequencePlay(false);
                        setActiveMatchIndex((prev) => Math.max(0, prev - 1));
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-input border border-border-strong bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Ký hiệu trước</span>
                    </button>
                    <button
                      type="button"
                      disabled={activeMatchIndex >= matchedItems.length - 1}
                      onClick={() => {
                        setAutoSequencePlay(false);
                        setActiveMatchIndex((prev) =>
                          Math.min(matchedItems.length - 1, prev + 1),
                        );
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-input border border-border-strong bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-50"
                    >
                      <span>Ký hiệu tiếp</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <SignVideoPlayer
                  title={currentMatch.matchedSign.meaning_vi}
                  gloss={currentMatch.matchedSign.gloss}
                  meaningVi={currentMatch.matchedSign.meaning_vi}
                  videoUrl={resolvePlaybackUrl(primaryVideo, apiBaseUrl)}
                  posterUrl={currentMatch.matchedSign.poster_url}
                />
              </div>
            ) : (
              <div className="rounded-panel border border-warning/30 bg-warning-bg p-6 text-sm text-ink">
                Không có từ nào trong câu khớp với video hiện có trong catalog
                công khai.
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

