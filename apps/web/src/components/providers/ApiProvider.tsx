"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createWebApiClient, type SignBridgeClient } from "@/lib/api/client";
import { ensureMockWorkerStarted } from "@/lib/api/msw-browser";
import { getWebEnvConfig } from "@/lib/env";

interface ApiContextValue {
  client: SignBridgeClient;
  isReady: boolean;
  useMockApi: boolean;
}

const ApiContext = createContext<ApiContextValue | null>(null);

function canBootBrowserWorker(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator;
}

export function ApiProvider({
  children,
  clientOverride,
}: {
  children: ReactNode;
  clientOverride?: SignBridgeClient;
}) {
  const env = useMemo(() => getWebEnvConfig(), []);
  const needsBrowserMsw = env.useMockApi && !clientOverride && canBootBrowserWorker();
  const [isReady, setIsReady] = useState<boolean>(() => !needsBrowserMsw);

  useEffect(() => {
    if (!needsBrowserMsw) {
      setIsReady(true);
      return;
    }
    let active = true;
    void ensureMockWorkerStarted(env.apiBaseUrl).finally(() => {
      if (active) setIsReady(true);
    });
    return () => {
      active = false;
    };
  }, [env.apiBaseUrl, needsBrowserMsw]);

  const client = useMemo(
    () => clientOverride ?? createWebApiClient({ baseUrl: env.apiBaseUrl }),
    [clientOverride, env.apiBaseUrl],
  );

  const value = useMemo<ApiContextValue>(
    () => ({
      client,
      isReady,
      useMockApi: env.useMockApi,
    }),
    [client, isReady, env.useMockApi],
  );

  if (!isReady) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center bg-canvas p-6 text-ink"
      >
        <div className="w-full max-w-md rounded-panel border border-border bg-surface p-6 text-center shadow-sm">
          <p className="text-base font-medium text-ink">
            Đang khởi tạo dữ liệu học tập…
          </p>
        </div>
      </div>
    );
  }

  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): ApiContextValue {
  const context = useContext(ApiContext);
  if (!context) {
    throw new Error("useApi must be used within ApiProvider");
  }
  return context;
}

