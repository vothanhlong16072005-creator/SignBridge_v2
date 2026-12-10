"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Search, X } from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { PageBanner } from "@/components/ui/PageBanner";
import { AiVisionIcon } from "@/components/ui/SignBridgeIcons";
import {
  ReverseSearchPanel,
  type LandmarkSequence,
} from "@/components/dictionary/ReverseSearchPanel";

type SignSummary = z.infer<typeof contracts.signSummary>;

const TOPIC_OPTIONS = [
  { value: "", labelEn: "All topics", labelVi: "Tất cả chủ đề" },
  { value: "greetings", labelEn: "Greetings", labelVi: "Chào hỏi (greetings)" },
  { value: "basics", labelEn: "Basics", labelVi: "Giao tiếp cơ bản (basics)" },
  { value: "daily", labelEn: "Daily Life", labelVi: "Sinh hoạt (daily)" },
  { value: "family", labelEn: "Family", labelVi: "Gia đình (family)" },
  { value: "food", labelEn: "Food & Drink", labelVi: "Ăn uống (food)" },
  { value: "numbers", labelEn: "Numbers", labelVi: "Số đếm (numbers)" },
  { value: "colors", labelEn: "Colors", labelVi: "Màu sắc (colors)" },
  { value: "alphabet", labelEn: "ASL Alphabet", labelVi: "Bảng chữ cái (alphabet)" },
  { value: "animals", labelEn: "Animals", labelVi: "Động vật (animals)" },
] as const;

type DictionaryState =
  | { status: "loading" }
  | { status: "ready"; items: SignSummary[] }
  | { status: "error"; message: string };

export interface ReverseSearchTestProps {
  requestStream?: () => Promise<MediaStream>;
  captureLandmarksProvider?: () => LandmarkSequence;
}

export function DictionaryExplorer({
  reverseSearchTestProps,
}: {
  reverseSearchTestProps?: ReverseSearchTestProps;
} = {}) {
  const { client } = useApi();
  const { locale, t } = usePreferences();
  const isEn = locale === "en";
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlQuery = searchParams?.get("q") ?? "";
  const urlTopic = searchParams?.get("topic") ?? "";

  const [queryInput, setQueryInput] = useState(urlQuery);
  const [topic, setTopic] = useState(urlTopic);
  const [state, setState] = useState<DictionaryState>({ status: "loading" });
  const [reverseOpen, setReverseOpen] = useState(false);
  const reverseTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setQueryInput(urlQuery);
    setTopic(urlTopic);
  }, [urlQuery, urlTopic]);

  const syncUrl = useCallback(
    (nextQ: string, nextTopic: string) => {
      const params = new URLSearchParams();
      if (nextQ.trim()) params.set("q", nextQ.trim());
      if (nextTopic) params.set("topic", nextTopic);
      const qs = params.toString();
      router.replace(qs ? `/dictionary?${qs}` : "/dictionary", {
        scroll: false,
      });
    },
    [router],
  );

  const fetchSigns = useCallback(
    async (qValue: string, topicValue: string) => {
      setState({ status: "loading" });
      try {
        const res = await client.signs({
          q: qValue.trim() || undefined,
          topic: topicValue || undefined,
          limit: 50,
        });
        let items = [...res.items];
        if (res.next_cursor) {
          const page2 = await client.signs({
            q: qValue.trim() || undefined,
            topic: topicValue || undefined,
            limit: 50,
            cursor: res.next_cursor,
          });
          items = [...items, ...page2.items];
        }
        setState({ status: "ready", items });
      } catch {
        setState({
          status: "error",
          message: "Không thể tải danh sách từ điển. Vui lòng thử lại.",
        });
      }
    },
    [client],
  );

  useEffect(() => {
    void fetchSigns(queryInput, topic);
  }, [fetchSigns, queryInput, topic]);

  const handleQueryChange = (value: string) => {
    setQueryInput(value);
    syncUrl(value, topic);
  };

  const handleTopicChange = (nextTopic: string) => {
    setTopic(nextTopic);
    syncUrl(queryInput, nextTopic);
  };

  const handleClearFilters = () => {
    setQueryInput("");
    setTopic("");
    router.replace("/dictionary", { scroll: false });
  };

  const hasActiveFilter = useMemo(
    () => Boolean(queryInput.trim() || topic),
    [queryInput, topic],
  );

  const handleCloseReverse = useCallback(() => {
    setReverseOpen(false);
    queueMicrotask(() => {
      reverseTriggerRef.current?.focus();
    });
  }, []);

  return (
    <div className="space-y-6">
      <PageBanner
        kicker={t.banners.dictionary.kicker}
        title={t.banners.dictionary.title}
        subtitle={t.banners.dictionary.subtitle}
        icon={<AiVisionIcon className="h-4 w-4" />}
        action={
          <button
            ref={reverseTriggerRef}
            type="button"
            aria-expanded={reverseOpen}
            onClick={() =>
              reverseOpen ? handleCloseReverse() : setReverseOpen(true)
            }
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0F172A] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-black dark:bg-white dark:text-[#07131F]"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>{isEn ? "Reverse Camera Search" : "Tra ngược bằng camera"}</span>
          </button>
        }
      />

      <ReverseSearchPanel
        isOpen={reverseOpen}
        onClose={handleCloseReverse}
        requestStream={reverseSearchTestProps?.requestStream}
        captureLandmarksProvider={
          reverseSearchTestProps?.captureLandmarksProvider
        }
      />

      {/* Search & Topic Filters */}
      <section
        aria-label="Tìm kiếm và lọc từ điển"
        className="rounded-panel border border-border bg-surface p-5 shadow-sm"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-end">
          <div className="flex-1">
            <label
              htmlFor="dictionary-search"
              className="block text-sm font-semibold text-ink"
            >
              {isEn
                ? "Search by English gloss or Vietnamese meaning"
                : "Tìm theo nghĩa Việt hoặc tiếng Anh"}
            </label>
            <div className="relative mt-2">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                id="dictionary-search"
                type="search"
                value={queryInput}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder={isEn ? "e.g. hello, thankyou, water..." : "Ví dụ: nước, nuoc, water..."}
                className="min-h-[44px] w-full rounded-input border border-border-strong bg-canvas pl-10 pr-4 text-base text-ink placeholder:text-ink-muted/70"
              />
            </div>
          </div>

          <div className="w-full md:w-64">
            <label
              htmlFor="dictionary-topic"
              className="block text-sm font-semibold text-ink"
            >
              {isEn ? "Topic" : "Chủ đề"}
            </label>
            <select
              id="dictionary-topic"
              value={topic}
              onChange={(e) => handleTopicChange(e.target.value)}
              className="mt-2 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-3 text-base text-ink"
            >
              {TOPIC_OPTIONS.map((opt) => (
                <option key={opt.value || "all"} value={opt.value}>
                  {isEn ? opt.labelEn : opt.labelVi}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilter ? (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>{isEn ? "Clear filters" : "Xóa bộ lọc"}</span>
            </button>
          ) : null}
        </div>
      </section>

      {/* Results */}
      {state.status === "loading" ? (
        <div
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          aria-busy="true"
          aria-label="Đang tìm ký hiệu"
        >
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-panel border border-border bg-surface"
            />
          ))}
        </div>
      ) : state.status === "error" ? (
        <div
          role="alert"
          className="rounded-panel border border-error/30 bg-error-bg p-6"
        >
          <p className="text-base font-medium text-error">{state.message}</p>
        </div>
      ) : state.items.length === 0 ? (
        <div className="rounded-panel border border-border bg-surface p-8 text-center shadow-sm">
          <h2 className="text-[24px] font-semibold leading-[32px] text-ink">
            Không tìm thấy ký hiệu phù hợp
          </h2>
          <p className="mt-2 text-base text-ink-muted">
            Thử từ khóa khác (không dấu hoặc tiếng Anh) hoặc xóa bộ lọc hiện
            tại.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
          >
            <span>Xóa bộ lọc</span>
          </button>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {state.items.map((sign) => (
            <li
              key={sign.id}
              className="flex flex-col justify-between rounded-panel border border-border bg-surface p-5 shadow-sm transition-colors duration-state hover:border-primary/50"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {sign.topic}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold text-ink">
                      {sign.gloss.toUpperCase()}
                    </h2>
                    <p className="text-base text-ink-muted">
                      {sign.meaning_vi}
                    </p>
                  </div>
                </div>

                <div>
                  {sign.practice_available ? (
                    <span className="inline-flex items-center gap-1.5 rounded-input bg-success-bg px-2.5 py-1 text-xs font-semibold text-success">
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hỗ trợ luyện camera</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-input bg-canvas px-2.5 py-1 text-xs font-medium text-ink-muted">
                      Chỉ xem mẫu
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-border">
                <Link
                  href={`/dictionary/${sign.id}`}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
                >
                  Xem chi tiết
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
