import { describe, expect, it } from "vitest";
import { COLORS, DARK_COLORS, getThemeColors } from "@/styles/tokens";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("Mobile Ocean Sky Light & Dark theme tokens", () => {
  it("switches cleanly between Light and Dark Ocean Sky themes with >= 4.5:1 WCAG AA contrast", () => {
    const light = getThemeColors("light");
    const dark = getThemeColors("dark");

    expect(light).toEqual(COLORS);
    expect(dark).toEqual(DARK_COLORS);

    expect(contrastRatio(light.ink, light.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.inkMuted, light.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(light.primaryForeground, light.primary)).toBeGreaterThanOrEqual(4.5);

    expect(contrastRatio(dark.ink, dark.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.inkMuted, dark.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.primaryForeground, dark.primary)).toBeGreaterThanOrEqual(4.5);
  });
});

