"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";

const SESSION_KEY = "sb_intro_seen";

function shouldSkipIntro(): boolean {
  if (typeof process !== "undefined" && process.env?.VITEST) return true;
  if (typeof window === "undefined") return true;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return true;
  }
}

export function IntroReveal() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (shouldSkipIntro()) return;
    setVisible(true);
    try {
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Ignore storage error
    }
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 880);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          role="presentation"
          aria-hidden="true"
          initial={{ y: 0, opacity: 1 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-100%", opacity: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          onClick={() => setVisible(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-br from-[#38BDF8] via-[#0EA5E9] to-[#0369A1] text-white"
        >
          <motion.div
            initial={{ scale: 0.84, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center gap-3"
          >
            <svg viewBox="0 0 64 64" fill="none" className="h-16 w-16">
              <motion.rect
                x="4"
                y="4"
                width="56"
                height="56"
                rx="18"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                fill="rgba(255,255,255,0.14)"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.55 }}
              />
              <motion.path
                d="M23 36V22a2.2 2.2 0 0 1 4.4 0v10m0-12a2.2 2.2 0 0 1 4.4 0v12m0-10a2.2 2.2 0 0 1 4.4 0v11m0-7a2.2 2.2 0 0 1 4.4 0v11.5c0 6.5-4.8 11-11 11-4.7 0-8-2.5-10.2-6.6l-2.7-5.1a2.2 2.2 0 0 1 3.6-2.5l2.7 3.2V36Z"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.6 }}
              />
            </svg>
            <span className="text-2xl font-bold tracking-tight">SignBridge</span>
            <span className="text-sm font-medium text-sky-100">Visual ASL &amp; Real-Time AI</span>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

