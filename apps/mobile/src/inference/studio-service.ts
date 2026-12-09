import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import type { SignBridgeMobileClient } from "@/lib/api/client";

type SignSummary = z.infer<typeof contracts.signSummary>;

export interface StudioComposeOutcome {
  status: "ok" | "fallback";
  requestId: string | null;
  sentence: string | null;
  tokens: string[];
  fallbackReason: string | null;
}

export interface MobileTextToSignItem {
  id: string;
  rawToken: string;
  matchedSign: SignSummary | null;
  missing: boolean;
}

export function normalizeVietnameseText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\u0111/g, "d")
    .replace(/[.,!?;:"'()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function composeStudioSentence(params: {
  client: SignBridgeMobileClient;
  isOnline: boolean;
  tokens: string[];
  locale: "vi" | "en";
  preserveNegation: boolean;
}): Promise<StudioComposeOutcome> {
  const safeTokens = params.tokens.slice(0, 64);
  if (safeTokens.length === 0) {
    return {
      status: "fallback",
      requestId: null,
      sentence: null,
      tokens: [],
      fallbackReason: "empty_tokens",
    };
  }

  if (!params.isOnline) {
    return {
      status: "fallback",
      requestId: null,
      sentence: null,
      tokens: safeTokens,
      fallbackReason: "offline",
    };
  }

  try {
    const res = await params.client.studioCompose({
      tokens: safeTokens,
      locale: params.locale,
      preserve_negation: params.preserveNegation,
    });
    if (res.status === "ok" && res.sentence) {
      return {
        status: "ok",
        requestId: res.request_id,
        sentence: res.sentence,
        tokens: res.tokens,
        fallbackReason: null,
      };
    }
    return {
      status: "fallback",
      requestId: res.request_id,
      sentence: null,
      tokens: res.tokens.length > 0 ? res.tokens : safeTokens,
      fallbackReason: res.fallback_reason ?? "llm_fallback",
    };
  } catch {
    return {
      status: "fallback",
      requestId: null,
      sentence: null,
      tokens: safeTokens,
      fallbackReason: "network_or_timeout",
    };
  }
}

export function matchTextToSignSequence(
  inputText: string,
  catalog: readonly SignSummary[],
): MobileTextToSignItem[] {
  const cleaned = inputText
    .replace(/[.,!?;:"'()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  const rawWords = cleaned.split(" ");
  const normalizedWords = rawWords.map(normalizeVietnameseText);

  const phraseEntries: Array<{ words: string[]; sign: SignSummary }> = [];
  const singleWordMap = new Map<string, SignSummary>();

  for (const sign of catalog) {
    const candidates = [
      sign.gloss,
      sign.meaning_vi,
      ...(sign.synonyms ?? []),
    ];
    for (const candidate of candidates) {
      const norm = normalizeVietnameseText(candidate);
      if (!norm) continue;
      const parts = norm.split(" ");
      if (parts.length > 1) {
        phraseEntries.push({ words: parts, sign });
      } else if (!singleWordMap.has(norm)) {
        singleWordMap.set(norm, sign);
      }
    }
  }

  phraseEntries.sort((a, b) => b.words.length - a.words.length);

  const results: MobileTextToSignItem[] = [];
  let cursor = 0;
  let idx = 1;

  while (cursor < rawWords.length) {
    let matchedPhrase: { length: number; sign: SignSummary } | null = null;
    for (const entry of phraseEntries) {
      if (cursor + entry.words.length <= normalizedWords.length) {
        const matches = entry.words.every(
          (word, offset) => normalizedWords[cursor + offset] === word,
        );
        if (matches) {
          matchedPhrase = { length: entry.words.length, sign: entry.sign };
          break;
        }
      }
    }

    if (matchedPhrase) {
      results.push({
        id: `mob-t2s-${idx}`,
        rawToken: rawWords
          .slice(cursor, cursor + matchedPhrase.length)
          .join(" "),
        matchedSign: matchedPhrase.sign,
        missing: false,
      });
      cursor += matchedPhrase.length;
      idx += 1;
      continue;
    }

    const raw = rawWords[cursor]!;
    const norm = normalizedWords[cursor]!;
    const single = singleWordMap.get(norm) ?? null;
    results.push({
      id: `mob-t2s-${idx}`,
      rawToken: raw,
      matchedSign: single,
      missing: single === null,
    });
    cursor += 1;
    idx += 1;
  }

  return results;
}
