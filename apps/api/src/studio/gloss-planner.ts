import { normalizeSearch } from "../../prisma/search-text.js";

export interface CatalogSignWithMedia {
  id: string;
  gloss: string;
  meaning_vi: string;
  aliases: string[];
  hasVideo: boolean;
}

export interface PlannedGlossToken {
  sourceToken: string;
  gloss: string;
  signId?: string;
  meaningVi: string;
  isFingerspelled: boolean;
}

export interface GlossPlanResult {
  ordered: PlannedGlossToken[];
  missingTokens: string[];
}

const ENGLISH_LEMMA: Record<string, string> = {
  going: "go",
  went: "go",
  goes: "go",
  drinking: "drink",
  drank: "drink",
  drinks: "drink",
  eating: "eat",
  ate: "eat",
  eats: "eat",
  sleeping: "sleep",
  slept: "sleep",
  working: "work",
  worked: "work",
  helping: "help",
  helped: "help",
  wanting: "want",
  wanted: "want",
  needing: "need",
  needed: "need",
  liking: "like",
  liked: "like",
  understanding: "understand",
  understood: "understand",
  friends: "friend",
  schools: "school",
  homes: "home",
  mothers: "mother",
  mom: "mother",
  fathers: "father",
  dad: "father",
  babies: "baby",
  "don't": "no",
  "doesn't": "no",
  "didn't": "no",
  not: "no",
  never: "no",
  "thank-you": "thankyou",
  thanks: "thankyou",
  thank: "thankyou",
  hi: "hello",
  bye: "goodbye",
  "good-bye": "goodbye",
};

const VI_PHRASE_REPLACEMENTS: readonly [string, string][] = [
  ["xin chao", "hello"],
  ["chao tam biet", "goodbye"],
  ["tam biet", "goodbye"],
  ["cam on", "thankyou"],
  ["xin loi", "sorry"],
  ["lam on", "please"],
  ["vui long", "please"],
  ["giup do", "help"],
  ["lam viec", "work"],
  ["truong hoc", "school"],
  ["em be", "baby"],
  ["ban be", "friend"],
  ["buoi sang", "morning"],
  ["ngay mai", "tomorrow"],
  ["dong y", "yes"],
  ["khong co", "no"],
  ["xanh duong", "blue"],
  ["xanh la", "green"],
  ["mau do", "red"],
  ["so mot", "one"],
  ["so hai", "two"],
  ["so ba", "three"],
  ["so nam", "five"],
  ["so muoi", "ten"],
];

const VI_WORD_SYNONYMS: Record<string, string> = {
  chao: "hello",
  toi: "i",
  minh: "i",
  ban: "friend",
  uong: "drink",
  nuoc: "water",
  an: "eat",
  ngu: "sleep",
  nha: "home",
  me: "mother",
  ma: "mother",
  bo: "father",
  cha: "father",
  muon: "want",
  can: "need",
  thich: "like",
  hieu: "understand",
  giup: "help",
  khong: "no",
  co: "yes",
  mai: "tomorrow",
  sang: "morning",
  tao: "apple",
  sach: "book",
  sua: "milk",
  ca: "fish",
  cho: "dog",
  meo: "cat",
  chim: "bird",
};

const STOPWORDS = new Set([
  "a", "an", "the", "am", "is", "are", "was", "were", "be", "been",
  "to", "of", "at", "by", "for", "with", "about", "in", "on", "and",
  "or", "but", "so", "do", "does", "did",
  "va", "cua", "la", "thi", "ma", "nhung", "de", "cho", "tai", "o",
]);

const TIME_GLOSSES = new Set(["morning", "tomorrow", "today", "yesterday"]);
const NEGATION_GLOSSES = new Set(["no"]);

export function planAslGlossSequence(
  text: string,
  catalog: readonly CatalogSignWithMedia[],
  fallbackFingerspell = true,
): GlossPlanResult {
  const byGloss = new Map<string, CatalogSignWithMedia>();
  const byAlias = new Map<string, CatalogSignWithMedia>();
  for (const item of catalog) {
    const g = item.gloss.toLowerCase();
    const prevG = byGloss.get(g);
    if (!prevG || (!prevG.hasVideo && item.hasVideo)) {
      byGloss.set(g, item);
    }
    const candidates = [normalizeSearch(item.meaning_vi), ...item.aliases.map(normalizeSearch)];
    for (const alias of candidates) {
      if (!alias) continue;
      const prevA = byAlias.get(alias);
      if (!prevA || (!prevA.hasVideo && item.hasVideo)) {
        byAlias.set(alias, item);
      }
    }
  }

  let normalized = normalizeSearch(text);
  for (const [phrase, replacement] of VI_PHRASE_REPLACEMENTS) {
    normalized = normalized.replaceAll(phrase, ` ${replacement} `);
  }

  const rawTokens = normalized.split(/\s+/).filter(Boolean);
  const matched: PlannedGlossToken[] = [];
  const missingTokens: string[] = [];

  for (const raw of rawTokens) {
    if (STOPWORDS.has(raw)) continue;
    const mapped = ENGLISH_LEMMA[raw] ?? VI_WORD_SYNONYMS[raw] ?? raw;
    const found = byGloss.get(mapped) ?? byGloss.get(raw) ?? byAlias.get(mapped) ?? byAlias.get(raw);

    if (found && found.hasVideo) {
      matched.push({
        sourceToken: raw,
        gloss: found.gloss.toUpperCase(),
        signId: found.id,
        meaningVi: found.meaning_vi,
        isFingerspelled: false,
      });
      continue;
    }

    if (fallbackFingerspell && /^[a-z]{2,12}$/.test(raw)) {
      const letters = raw.split("");
      const letterItems = letters.map(ch => byGloss.get(ch));
      if (letterItems.every(item => item && item.hasVideo)) {
        for (let i = 0; i < letters.length; i++) {
          const item = letterItems[i]!;
          matched.push({
            sourceToken: letters[i]!,
            gloss: `FS:${letters[i]!.toUpperCase()}`,
            signId: item.id,
            meaningVi: item.meaning_vi,
            isFingerspelled: true,
          });
        }
        continue;
      }
    }

    missingTokens.push(raw);
  }

  // ASL word-order normalization: TIME markers first, NEGATION after main predicate
  const timeTokens: PlannedGlossToken[] = [];
  const coreTokens: PlannedGlossToken[] = [];
  const negTokens: PlannedGlossToken[] = [];
  for (const tok of matched) {
    const key = tok.gloss.toLowerCase();
    if (TIME_GLOSSES.has(key)) timeTokens.push(tok);
    else if (NEGATION_GLOSSES.has(key)) negTokens.push(tok);
    else coreTokens.push(tok);
  }

  return {
    ordered: [...timeTokens, ...coreTokens, ...negTokens],
    missingTokens,
  };
}

