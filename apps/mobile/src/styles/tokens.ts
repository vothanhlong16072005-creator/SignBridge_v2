/**
 * Design tokens from docs/06-STYLE-GUIDE.md
 * Warm calm canvas surrounding high-clarity sign video & camera preview.
 */
export const COLORS = {
  canvas: "#FAF8F3",
  surface: "#FFFFFF",
  ink: "#172B29",
  inkMuted: "#435954",
  primary: "#07594F",
  primaryPressed: "#05443C",
  primaryForeground: "#FFFFFF",
  focus: "#214EAF",
  success: "#176045",
  successBg: "#E6F3EE",
  warning: "#784900",
  warningBg: "#FDF2DC",
  error: "#A12D32",
  errorBg: "#FCEBEC",
  cameraSurround: "#14201F",
  border: "#D8DDD8",
  borderStrong: "#95A49F",
} as const;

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
  input: 8,
  video: 12,
  panel: 12,
} as const;

export const TOUCH_TARGET = {
  minWidth: 48,
  minHeight: 48,
} as const;

export const MOTION_MS = {
  state: 160,
} as const;

