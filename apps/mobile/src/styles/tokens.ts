/**
 * SignBridge Ocean Sky Edition tokens synchronized with DESIGN.md & docs/06-STYLE-GUIDE.md
 */
export type MobileTheme = "light" | "dark";
export type MobileLocale = "en" | "vi";

export const COLORS = {
  canvas: "#F4F9FD",
  surface: "#FFFFFF",
  ink: "#0F172A",
  inkMuted: "#475569",
  primary: "#0369A1",
  primaryPressed: "#075985",
  primaryForeground: "#FFFFFF",
  heroStart: "#38BDF8",
  heroEnd: "#0EA5E9",
  heroInk: "#0B1220",
  focus: "#0284C7",
  success: "#156A4A",
  successBg: "#E6F6EF",
  warning: "#854D0E",
  warningBg: "#FEF6E4",
  error: "#B4232C",
  errorBg: "#FDECEC",
  cameraSurround: "#0B1520",
  border: "#D7E4F0",
  borderStrong: "#94AEC8",
} as const;

export const DARK_COLORS = {
  canvas: "#07131F",
  surface: "#0E1F31",
  ink: "#F1F7FC",
  inkMuted: "#9BB4CC",
  primary: "#38BDF8",
  primaryPressed: "#0284C7",
  primaryForeground: "#07131F",
  heroStart: "#082F49",
  heroEnd: "#0369A1",
  heroInk: "#FFFFFF",
  focus: "#38BDF8",
  success: "#34D399",
  successBg: "#063A2E",
  warning: "#FBBF24",
  warningBg: "#422B0A",
  error: "#F87171",
  errorBg: "#48161C",
  cameraSurround: "#050C14",
  border: "#1E3A54",
  borderStrong: "#32587B",
} as const;

export type ThemeColors = {
  readonly [K in keyof typeof COLORS]: string;
};

export function getThemeColors(theme: MobileTheme): ThemeColors {
  return theme === "dark" ? DARK_COLORS : COLORS;
}

export const TYPOGRAPHY = {
  pageTitle: { fontSize: 32, lineHeight: 40, fontWeight: "700" as const },
  sectionTitle: { fontSize: 24, lineHeight: 32, fontWeight: "600" as const },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" as const },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "500" as const },
} as const;

export const SPACING = {
  unit: 4,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
} as const;

export const RADII = {
  input: 10,
  video: 16,
  panel: 16,
  pill: 9999,
} as const;

export const TOUCH_TARGET = {
  minWidth: 48,
  minHeight: 48,
} as const;

export const MOTION_MS = {
  state: 180,
} as const;
