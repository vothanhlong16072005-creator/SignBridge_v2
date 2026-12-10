"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Gauge, Pause, Play, Repeat } from "lucide-react";
import { usePreferences } from "@/components/providers/PreferencesProvider";

export interface SignVideoPlayerProps {
  title: string;
  gloss: string;
  meaningVi?: string;
  videoUrl?: string | null;
  posterUrl?: string | null;
  className?: string;
  initialSlow?: boolean;
}

function isYouTubeEmbedUrl(url: string | null | undefined): boolean {
  return Boolean(url && url.includes("youtube.com/embed/"));
}

function toYouTubeWatchUrl(embedUrl: string): string {
  try {
    const u = new URL(embedUrl);
    const id = u.pathname.split("/").pop() ?? "";
    const start = u.searchParams.get("start");
    return `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ""}`;
  } catch {
    return embedUrl;
  }
}

export function SignVideoPlayer({
  title,
  gloss,
  meaningVi,
  videoUrl = null,
  posterUrl = null,
  className = "",
  initialSlow = false,
}: SignVideoPlayerProps) {
  const { locale } = usePreferences();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSlow, setIsSlow] = useState(initialSlow);
  const [isLooping, setIsLooping] = useState(true);

  const isEn = locale === "en";
  const playbackRate = isSlow ? 0.5 : 1;
  const isYouTube = isYouTubeEmbedUrl(videoUrl);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    el.loop = isLooping;
  }, [playbackRate, isLooping]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) {
      setIsPlaying((prev) => !prev);
      return;
    }
    if (el.paused) {
      void el.play().catch(() => {
        // Ignore autoplay/media-stub errors in headless environments
      });
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const toggleSpeed = () => {
    setIsSlow((prev) => !prev);
  };

  const toggleLoop = () => {
    setIsLooping((prev) => !prev);
  };

  return (
    <div
      className={`overflow-hidden rounded-video border border-border bg-camera-surround text-surface shadow-sm ${className}`}
      aria-label={
        isEn
          ? `ASL sign video player for ${title}`
          : `Trình phát video ký hiệu ${title}`
      }
    >
      {/* Fixed aspect-ratio stage prevents layout shift */}
      <div className="relative aspect-video w-full bg-camera-surround">
        {isYouTube && videoUrl ? (
          <iframe
            key={videoUrl}
            src={videoUrl}
            title={`ASL demo: ${gloss.toUpperCase()}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : videoUrl ? (
          <>
            <video
              key={videoUrl}
              ref={videoRef}
              src={videoUrl}
              poster={posterUrl ?? undefined}
              loop={isLooping}
              muted
              playsInline
              preload="metadata"
              aria-label={
                isEn
                  ? `ASL video demo for ${gloss.toUpperCase()}`
                  : `Video mẫu ký hiệu ${gloss.toUpperCase()}`
              }
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onClick={togglePlay}
              className="h-full w-full cursor-pointer object-contain"
            />
            {!isPlaying ? (
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                onClick={togglePlay}
                className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors hover:bg-black/15"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/95 text-primary-foreground shadow-xl">
                  <Play className="ml-1 h-7 w-7 fill-current" />
                </span>
              </button>
            ) : null}
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
            <span className="rounded-input border border-surface/20 bg-surface/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-surface/90">
              {isEn ? "Pilot Sign Card" : "Video mẫu Pilot"}
            </span>
            <p className="mt-3 text-[24px] font-semibold leading-[32px] tracking-wide text-surface">
              {gloss.toUpperCase()}
            </p>
            {meaningVi ? (
              <p className="mt-1 text-base text-surface/80">{meaningVi}</p>
            ) : null}
            <p className="mt-3 text-xs text-surface/70">
              {isPlaying
                ? isEn
                  ? `Playing at ${playbackRate}×${isLooping ? " · Loop" : ""}`
                  : `Đang phát ở tốc độ ${playbackRate}×${isLooping ? " · Lặp đoạn" : ""}`
                : isEn
                  ? "Press Play or Space/Enter on Play button"
                  : "Nhấn Phát hoặc phím Space/Enter trên nút Phát để xem"}
            </p>
          </div>
        )}

        {/* Solid dark status pill */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-input bg-camera-surround/95 px-2.5 py-1 text-xs font-medium text-surface">
          <span>
            {isYouTube
              ? "YouTube ASL"
              : isPlaying
                ? isEn
                  ? "Playing"
                  : "Đang phát"
                : isEn
                  ? "Paused"
                  : "Tạm dừng"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{isSlow ? "0.5×" : "1×"}</span>
        </div>
      </div>

      {/* Accessible Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface/15 bg-camera-surround px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-pressed={isPlaying}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isPlaying
                ? isEn
                  ? "Pause"
                  : "Tạm dừng"
                : isEn
                  ? "Play"
                  : "Phát"}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleSpeed}
            aria-pressed={isSlow}
            aria-label={
              isSlow
                ? isEn
                  ? "Switch to normal 1x speed"
                  : "Chuyển tốc độ thường 1x"
                : isEn
                  ? "Slow down to 0.5x"
                  : "Tua chậm 0.5x"
            }
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-input border px-3 py-2 text-sm font-semibold transition-colors duration-state ${
              isSlow
                ? "border-surface bg-surface text-ink"
                : "border-surface/30 bg-transparent text-surface hover:bg-surface/10"
            }`}
          >
            <Gauge className="h-4 w-4" aria-hidden="true" />
            <span>{isSlow ? (isEn ? "0.5× Slow" : "0.5× Chậm") : "0.5×"}</span>
          </button>

          <button
            type="button"
            onClick={toggleLoop}
            aria-pressed={isLooping}
            aria-label={
              isLooping
                ? isEn
                  ? "Disable loop"
                  : "Tắt lặp đoạn"
                : isEn
                  ? "Enable loop"
                  : "Bật lặp đoạn"
            }
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-input border px-3 py-2 text-sm font-semibold transition-colors duration-state ${
              isLooping
                ? "border-surface bg-surface text-ink"
                : "border-surface/30 bg-transparent text-surface hover:bg-surface/10"
            }`}
          >
            <Repeat className="h-4 w-4" aria-hidden="true" />
            <span>{isEn ? "Loop" : "Lặp đoạn"}</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          {isYouTube && videoUrl ? (
            <a
              href={toYouTubeWatchUrl(videoUrl)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300 hover:underline"
            >
              <span>Watch on YouTube</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
          <span className="text-xs font-medium text-surface/80">
            {isEn
              ? `Speed: ${playbackRate}×`
              : `Tốc độ hiện hành: ${playbackRate}×`}
          </span>
        </div>
      </div>
    </div>
  );
}
