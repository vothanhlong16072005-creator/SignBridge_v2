import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import type { ReactNode } from "react";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { PreferencesProvider } from "@/components/providers/PreferencesProvider";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SignBridge — Master Sign Language Visually",
  description:
    "Bilingual EN / VI ASL learning platform with real sign videos, on-device hand tracking AI, and spaced repetition.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={beVietnamPro.variable}>
      <body className="bg-canvas font-sans text-ink antialiased">
        <PreferencesProvider>
          <ApiProvider>{children}</ApiProvider>
        </PreferencesProvider>
      </body>
    </html>
  );
}

