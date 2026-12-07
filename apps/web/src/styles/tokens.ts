export const DESIGN_TOKENS = {
  colors: {
    canvas: "#FAF8F3",
    surface: "#FFFFFF",
    ink: "#172B29",
    inkMuted: "#435954",
    primary: "#07594F",
    primaryHover: "#06473F",
    primaryForeground: "#FFFFFF",
    focus: "#214EAF",
    success: "#176045",
    warning: "#784900",
    error: "#A12D32",
    cameraSurround: "#14201F",
  },
  typography: {
    fontFamily:
      'var(--font-be-vietnam-pro), "Be Vietnam Pro", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    scale: {
      label: { size: "14px", lineHeight: "20px" },
      body: { size: "16px", lineHeight: "24px" },
      sectionHeading: { size: "24px", lineHeight: "32px" },
      pageTitle: { size: "32px", lineHeight: "40px" },
    },
  },
  spacingUnitPx: 4,
  spacingScalePx: [4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const,
  radiiPx: {
    input: 8,
    panel: 12,
    video: 12,
  },
  focusRing: {
    widthPx: 3,
    offsetPx: 2,
    color: "#214EAF",
  },
  motionMs: {
    stateTransition: 160,
  },
} as const;

