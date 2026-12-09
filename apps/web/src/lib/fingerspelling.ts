export const SPELLING_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
export const SPELLING_BLANK_INDEX = 0;

export function decodeCtcGreedyIndices(
  indices: readonly number[],
  blankIndex = SPELLING_BLANK_INDEX,
): string {
  const chars: string[] = [];
  let prev: number | null = null;
  for (const idx of indices) {
    if (idx !== blankIndex && idx !== prev && idx >= 1 && idx <= SPELLING_ALPHABET.length) {
      const ch = SPELLING_ALPHABET[idx - 1];
      if (ch) chars.push(ch);
    }
    prev = idx;
  }
  return chars.join("");
}

export function normalizeSpellingText(text: string): string {
  return text.toUpperCase().replace(/[^A-Z]/g, "");
}

export function editDistance(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  let prev = Array.from({ length: lb + 1 }, (_, i) => i);
  for (let i = 1; i <= la; i++) {
    const curr = [i, ...new Array<number>(lb).fill(0)];
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? lb) + 1,
        (curr[j - 1] ?? lb) + 1,
        (prev[j - 1] ?? lb) + cost,
      );
    }
    prev = curr;
  }
  return prev[lb] ?? lb;
}

export function computeCer(
  pairs: readonly { reference: string; hypothesis: string }[],
): { samples: number; totalEdits: number; totalChars: number; cer: number } {
  let totalEdits = 0;
  let totalChars = 0;
  let samples = 0;
  for (const pair of pairs) {
    const ref = normalizeSpellingText(pair.reference);
    if (!ref) continue;
    const hyp = normalizeSpellingText(pair.hypothesis);
    totalEdits += editDistance(ref, hyp);
    totalChars += ref.length;
    samples += 1;
  }
  return {
    samples,
    totalEdits,
    totalChars,
    cer: totalChars > 0 ? totalEdits / totalChars : 0,
  };
}

