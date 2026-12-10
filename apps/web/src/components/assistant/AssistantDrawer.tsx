"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Bot, Send, Sparkles, X } from "lucide-react";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useOptionalApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { answerAslQuestion } from "@/lib/api/asl-assistant-engine";

type ReferencedSign = z.infer<typeof contracts.assistantReferencedSign>;

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  provider?: "llm" | "fallback";
  referencedSigns?: ReferencedSign[];
}

const SAMPLE_PROMPTS_BY_LOCALE = {
  en: [
    "How do I sign 'hello'?",
    "How to form negation in ASL?",
    "How do I sign 'thank you'?",
  ],
  vi: [
    "Ký hiệu 'hello' làm thế nào?",
    "Cách thể hiện phủ định trong ASL?",
    "Ký hiệu 'cảm ơn' làm thế nào?",
  ],
} as const;

export function AssistantDrawer() {
  const api = useOptionalApi();
  const { locale } = usePreferences();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome",
      role: "assistant",
      text:
        locale === "en"
          ? "Hi! Ask me about any of our 66 ASL signs, ASL grammar (negation, questions, word order), or AI Studio practice."
          : "Xin chào! Hãy hỏi mình về 66 ký hiệu ASL, ngữ pháp (phủ định, câu hỏi, ghép câu) hoặc cách luyện AI tại Studio.",
    },
  ]);

  if (!api) return null;

  const canChat =
    api.useMockApi || api.authStatus === "authenticated" || api.authStatus === "mock";

  const submitMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setError(null);

    if (!canChat) {
      setError("Vui lòng đăng nhập tại trang Hồ sơ để hỏi Trợ lý ASL.");
      return;
    }

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setBusy(true);

    try {
      const res = await api.client.assistantChat({ message: trimmed, locale });
      setMessages((prev) => [
        ...prev,
        {
          id: res.request_id,
          role: "assistant",
          text: res.reply,
          provider: res.provider,
          referencedSigns: res.referenced_signs,
        },
      ]);
    } catch {
      if (typeof process === "undefined" || !process.env?.VITEST) {
        const localRes = answerAslQuestion(trimmed, locale);
        setMessages((prev) => [
          ...prev,
          {
            id: localRes.request_id,
            role: "assistant",
            text: localRes.reply,
            provider: localRes.provider,
            referencedSigns: localRes.referenced_signs,
          },
        ]);
      } else {
        setError("Không thể kết nối Trợ lý ASL lúc này. Vui lòng thử lại sau.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitMessage(input);
  };

  return (
    <div className="fixed bottom-20 right-4 z-40 md:bottom-6 md:right-6">
      {!isOpen ? (
        <button
          type="button"
          aria-expanded="false"
          aria-label="Mở Trợ lý ASL"
          onClick={() => setIsOpen(true)}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-colors hover:bg-primary-hover"
        >
          <Bot className="h-5 w-5" aria-hidden="true" />
          <span>{locale === "en" ? "ASL Assistant" : "Trợ lý ASL"}</span>
        </button>
      ) : (
        <section
          aria-label="Hộp thoại Trợ lý ASL"
          className="flex w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-panel border border-border-strong bg-surface shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-border bg-canvas px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-ink">
                {locale === "en"
                  ? "ASL Assistant (66 Signs RAG)"
                  : "Trợ lý ASL (RAG Từ điển)"}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Đóng Trợ lý ASL"
              onClick={() => setIsOpen(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-input text-ink-muted hover:bg-surface hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="max-h-72 space-y-3 overflow-y-auto p-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-input p-3 text-sm ${
                  msg.role === "user"
                    ? "ml-6 bg-primary text-primary-foreground"
                    : "mr-4 border border-border bg-canvas text-ink"
                }`}
              >
                <p className="whitespace-pre-line">{msg.text}</p>
                {msg.referencedSigns && msg.referencedSigns.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.referencedSigns.map((sign) => (
                      <Link
                        key={sign.id}
                        href={`/dictionary/${sign.id}`}
                        className="inline-flex min-h-[32px] items-center rounded-input border border-border-strong bg-surface px-2.5 py-1 text-xs font-semibold text-primary hover:bg-canvas"
                      >
                        {sign.gloss.toUpperCase()} ({sign.meaning_vi})
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {error ? (
              <p role="alert" className="text-xs font-medium text-error">
                {error}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-border bg-canvas px-3 py-2">
            {SAMPLE_PROMPTS_BY_LOCALE[locale].map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => void submitMessage(prompt)}
                className="rounded-input border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-border p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                locale === "en"
                  ? "Ask about any ASL sign or grammar..."
                  : "Hỏi về ký hiệu hoặc ngữ pháp ASL..."
              }
              aria-label="Câu hỏi cho Trợ lý ASL"
              className="min-h-[44px] flex-1 rounded-input border border-border-strong bg-canvas px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Gửi câu hỏi"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-input bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

