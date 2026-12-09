import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";

type SignSummary = z.infer<typeof contracts.signSummary>;

export interface TextToSignItem {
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

export function matchTextToCatalog(
  inputText: string,
  catalog: readonly SignSummary[],
): TextToSignItem[] {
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

  const results: TextToSignItem[] = [];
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
        id: `t2s-${idx}`,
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
      id: `t2s-${idx}`,
      rawToken: raw,
      matchedSign: single,
      missing: single === null,
    });
    cursor += 1;
    idx += 1;
  }

  return results;
}

