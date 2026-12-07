import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#FAF8F3",
        surface: "#FFFFFF",
        ink: {
          DEFAULT: "#172B29",
          muted: "#435954",
        },
        primary: {
          DEFAULT: "#07594F",
          hover: "#06473F",
          foreground: "#FFFFFF",
        },
        focus: "#214EAF",
        success: {
          DEFAULT: "#176045",
          bg: "#E9F5EF",
        },
        warning: {
          DEFAULT: "#784900",
          bg: "#FEF5E4",
        },
        error: {
          DEFAULT: "#A12D32",
          bg: "#FDECEC",
        },
        camera: {
          surround: "#14201F",
        },
        border: {
          DEFAULT: "#DDD7CA",
          strong: "#C4BCB0",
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
        input: "8px",
        panel: "12px",
        video: "12px",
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
      transitionDuration: {
        state: "160ms",
      },
    },
  },
  plugins: [],
};

export default config;

