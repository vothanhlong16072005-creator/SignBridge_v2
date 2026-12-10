"use client";

import type { ReactNode } from "react";
import { RevealSection } from "@/components/motion/MotionPrimitives";

export function PageBanner({
  kicker,
  title,
  subtitle,
  icon,
  action,
}: {
  kicker: string;
  title: string;
  subtitle: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <RevealSection>
      <header className="relative overflow-hidden rounded-panel sb-hero-gradient p-6 shadow-ocean md:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/15 blur-2xl"
        />
        <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/80 px-3 py-1 text-xs font-bold uppercase tracking-wide text-[#0B1220] dark:border-white/20 dark:bg-white/10 dark:text-white">
              {icon}
              <span>{kicker}</span>
            </div>
            <h1 className="text-[28px] font-bold leading-[36px] tracking-tight md:text-[34px] md:leading-[42px]">
              {title}
            </h1>
            <p className="text-sm leading-6 opacity-90 md:text-base">{subtitle}</p>
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </header>
    </RevealSection>
  );
}

