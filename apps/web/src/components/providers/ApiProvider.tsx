"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createWebApiClient, type SignBridgeClient } from "@/lib/api/client";
import { createResilientFetch } from "@/lib/api/resilient-fetch";
import { ensureMockWorkerStarted } from "@/lib/api/msw-browser";
import {
  createFirebaseWebAuthAdapter,
  mapFirebaseAuthError,
  type AuthUser,
  type WebAuthAdapter,
} from "@/lib/auth/firebase";
import { getWebEnvConfig } from "@/lib/env";

export type AuthStatus =
  | "loading"
  | "mock"
  | "authenticated"
  | "unauthenticated"
  | "session_expired";

interface ApiContextValue {
  client: SignBridgeClient;
  apiBaseUrl: string;
  authorizedFetch: (path: string, init?: RequestInit) => Promise<Response>;
  isReady: boolean;
  useMockApi: boolean;
  authStatus: AuthStatus;
  user: AuthUser | null;
  authError: string | null;
  isFirebaseConfigured: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const ApiContext = createContext<ApiContextValue | null>(null);

function canBootBrowserWorker(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator;
}

export function ApiProvider({
  children,
  clientOverride,
  authAdapterOverride,
  useMockApiOverride,
}: {
  children: ReactNode;
  clientOverride?: SignBridgeClient;
  authAdapterOverride?: WebAuthAdapter;
  useMockApiOverride?: boolean;
}) {
  const env = useMemo(() => getWebEnvConfig(), []);
  const useMockApi = useMockApiOverride ?? env.useMockApi;
  const needsBrowserMsw =
    useMockApi && !clientOverride && canBootBrowserWorker();

  const authAdapter = useMemo<WebAuthAdapter>(
    () => authAdapterOverride ?? createFirebaseWebAuthAdapter(env.firebase),
    [authAdapterOverride, env.firebase],
  );

  const [isReady, setIsReady] = useState<boolean>(() => !needsBrowserMsw);
  const [user, setUser] = useState<AuthUser | null>(() =>
    useMockApi ? null : authAdapter.getCurrentUser(),
  );
  const [authInitialized, setAuthInitialized] = useState<boolean>(() =>
    useMockApi ? true : false,
  );
  const [sessionExpired, setSessionExpired] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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

  useEffect(() => {
    if (useMockApi) {
      setAuthInitialized(true);
      return;
    }

    const unsubscribe = authAdapter.subscribe((nextUser) => {
      setUser(nextUser);
      setAuthInitialized(true);
      if (nextUser) {
        setSessionExpired(false);
        setAuthError(null);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [authAdapter, useMockApi]);

  const handleSessionExpired = useCallback(() => {
    if (useMockApi) return;
    setSessionExpired(true);
    setAuthError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  }, [useMockApi]);

  const resilientFetch = useMemo(
    () =>
      createResilientFetch({
        refreshToken: useMockApi
          ? undefined
          : () => authAdapter.getIdToken(true),
        onSessionExpired: useMockApi ? undefined : handleSessionExpired,
      }),
    [authAdapter, handleSessionExpired, useMockApi],
  );

  const authorizedFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      const url = new URL(env.apiBaseUrl.replace(/\/$/, "") + path);
      const headers = new Headers(init?.headers);
      headers.set("Accept", "application/json");
      const token = useMockApi
        ? env.mockToken
        : await authAdapter.getIdToken(false);
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      return resilientFetch(url, { ...init, headers });
    },
    [authAdapter, env.apiBaseUrl, env.mockToken, resilientFetch, useMockApi],
  );

  const client = useMemo(() => {
    if (clientOverride) return clientOverride;
    if (useMockApi) {
      return createWebApiClient({
        baseUrl: env.apiBaseUrl,
        token: () => env.mockToken,
      });
    }
    return createWebApiClient({
      baseUrl: env.apiBaseUrl,
      token: () => authAdapter.getIdToken(false),
      refreshToken: () => authAdapter.getIdToken(true),
      onSessionExpired: handleSessionExpired,
    });
  }, [
    authAdapter,
    clientOverride,
    env.apiBaseUrl,
    env.mockToken,
    handleSessionExpired,
    useMockApi,
  ]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      setSessionExpired(false);
      try {
        const nextUser = await authAdapter.signInWithEmail(email, password);
        setUser(nextUser);
      } catch (err) {
        setAuthError(mapFirebaseAuthError(err));
        throw err;
      }
    },
    [authAdapter],
  );

  const registerWithEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      setSessionExpired(false);
      try {
        const nextUser = await authAdapter.registerWithEmail(email, password);
        setUser(nextUser);
      } catch (err) {
        setAuthError(mapFirebaseAuthError(err));
        throw err;
      }
    },
    [authAdapter],
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSessionExpired(false);
    try {
      const nextUser = await authAdapter.signInWithGoogle();
      setUser(nextUser);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      throw err;
    }
  }, [authAdapter]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setSessionExpired(false);
    await authAdapter.signOut();
    setUser(null);
  }, [authAdapter]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const authStatus: AuthStatus = useMockApi
    ? "mock"
    : !authInitialized
      ? "loading"
      : sessionExpired
        ? "session_expired"
        : user
          ? "authenticated"
          : "unauthenticated";

  const value = useMemo<ApiContextValue>(
    () => ({
      client,
      apiBaseUrl: env.apiBaseUrl,
      authorizedFetch,
      isReady,
      useMockApi,
      authStatus,
      user,
      authError,
      isFirebaseConfigured: authAdapter.isConfigured,
      signInWithEmail,
      registerWithEmail,
      signInWithGoogle,
      signOut,
      clearAuthError,
    }),
    [
      authAdapter.isConfigured,
      authError,
      authStatus,
      authorizedFetch,
      clearAuthError,
      client,
      env.apiBaseUrl,
      isReady,
      registerWithEmail,
      signInWithEmail,
      signInWithGoogle,
      signOut,
      useMockApi,
      user,
    ],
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

export function useOptionalApi(): ApiContextValue | null {
  return useContext(ApiContext);
}
