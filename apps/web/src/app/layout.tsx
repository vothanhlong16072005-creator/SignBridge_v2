import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import type { ReactNode } from "react";
import { ApiProvider } from "@/components/providers/ApiProvider";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SignBridge — Học ngôn ngữ ký hiệu qua quan sát",
  description:
    "Nền tảng học ngôn ngữ ký hiệu qua quan sát video, luyện tập có phản hồi và ôn tập ngắt quãng.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="bg-canvas font-sans text-ink antialiased">
        <ApiProvider>{children}</ApiProvider>
      </body>
    </html>
  );
}

