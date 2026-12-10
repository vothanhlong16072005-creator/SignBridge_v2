import type { Config } from "tailwindcss";

const withOpacity = (variable: string) => `rgb(var(${variable}) / <alpha-value>)`;

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: withOpacity("--sb-rgb-canvas"),
        surface: withOpacity("--sb-rgb-surface"),
        ink: {
          DEFAULT: withOpacity("--sb-rgb-ink"),
          muted: withOpacity("--sb-rgb-ink-muted"),
        },
        primary: {
          DEFAULT: withOpacity("--sb-rgb-primary"),
          hover: withOpacity("--sb-rgb-primary-hover"),
          foreground: withOpacity("--sb-rgb-primary-foreground"),
        },
        focus: withOpacity("--sb-rgb-focus"),
        success: {
          DEFAULT: withOpacity("--sb-rgb-success"),
          bg: withOpacity("--sb-rgb-success-bg"),
        },
        warning: {
          DEFAULT: withOpacity("--sb-rgb-warning"),
          bg: withOpacity("--sb-rgb-warning-bg"),
        },
        error: {
          DEFAULT: withOpacity("--sb-rgb-error"),
          bg: withOpacity("--sb-rgb-error-bg"),
        },
        camera: {
          surround: withOpacity("--sb-rgb-camera-surround"),
        },
        border: {
          DEFAULT: withOpacity("--sb-rgb-border"),
          strong: withOpacity("--sb-rgb-border-strong"),
        },
      },
      fontFamily: {
        sans: [
          "var(--font-be-vietnam-pro)",
          "Be Vietnam Pro",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      borderRadius: {
        input: "10px",
        panel: "16px",
        video: "16px",
      },
      spacing: {
        1: "4px",
        2: "8px",
        3: "12px",
        4: "16px",
        5: "20px",
        6: "24px",
        8: "32px",
        10: "40px",
        12: "48px",
        16: "64px",
      },
      boxShadow: {
        ocean: "0 14px 36px -12px rgb(3 105 161 / 0.22)",
        card: "0 8px 24px -10px rgb(15 23 42 / 0.08)",
      },
      transitionDuration: {
        state: "180ms",
      },
    },
  },
  plugins: [],
};

export default config;
