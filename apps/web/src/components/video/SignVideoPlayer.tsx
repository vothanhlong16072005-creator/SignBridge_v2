"use client";

import { useEffect, useRef, useState } from "react";
import { Gauge, Pause, Play, Repeat } from "lucide-react";

export interface SignVideoPlayerProps {
  title: string;
  gloss: string;
  meaningVi?: string;
  videoUrl?: string | null;
  posterUrl?: string | null;
  className?: string;
  initialSlow?: boolean;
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSlow, setIsSlow] = useState(initialSlow);
  const [isLooping, setIsLooping] = useState(true);

  const playbackRate = isSlow ? 0.5 : 1;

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
      aria-label={`Trình phát video ký hiệu ${title}`}
    >
      {/* Fixed aspect-ratio stage prevents layout shift */}
      <div className="relative aspect-video w-full bg-camera-surround">
        {videoUrl ? (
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
              aria-label={`Video mẫu ký hiệu ${gloss.toUpperCase()}`}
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
              Video mẫu Pilot
            </span>
            <p className="mt-3 text-[24px] font-semibold leading-[32px] tracking-wide text-surface">
              {gloss.toUpperCase()}
            </p>
            {meaningVi ? (
              <p className="mt-1 text-base text-surface/80">{meaningVi}</p>
            ) : null}
            <p className="mt-3 text-xs text-surface/70">
              {isPlaying
                ? `Đang phát ở tốc độ ${playbackRate}×${isLooping ? " · Lặp đoạn" : ""}`
                : "Nhấn Phát hoặc phím Space/Enter trên nút Phát để xem"}
            </p>
          </div>
        )}

        {/* Solid dark status pill */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-input bg-camera-surround/95 px-2.5 py-1 text-xs font-medium text-surface">
          <span>{isPlaying ? "Đang phát" : "Tạm dừng"}</span>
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
            <span>{isPlaying ? "Tạm dừng" : "Phát"}</span>
          </button>

          <button
            type="button"
            onClick={toggleSpeed}
            aria-pressed={isSlow}
            aria-label={isSlow ? "Chuyển tốc độ thường 1x" : "Tua chậm 0.5x"}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-input border px-3 py-2 text-sm font-semibold transition-colors duration-state ${
              isSlow
                ? "border-surface bg-surface text-ink"
                : "border-surface/30 bg-transparent text-surface hover:bg-surface/10"
            }`}
          >
            <Gauge className="h-4 w-4" aria-hidden="true" />
            <span>{isSlow ? "0.5× Chậm" : "0.5×"}</span>
          </button>

          <button
            type="button"
            onClick={toggleLoop}
            aria-pressed={isLooping}
            aria-label={isLooping ? "Tắt lặp đoạn" : "Bật lặp đoạn"}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-input border px-3 py-2 text-sm font-semibold transition-colors duration-state ${
              isLooping
                ? "border-surface bg-surface text-ink"
                : "border-surface/30 bg-transparent text-surface hover:bg-surface/10"
            }`}
          >
            <Repeat className="h-4 w-4" aria-hidden="true" />
            <span>Lặp đoạn</span>
          </button>
        </div>

        <span className="text-xs font-medium text-surface/80">
          Tốc độ hiện hành: {playbackRate}×
        </span>
      </div>
    </div>
  );
}

