import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createMobileApiClient, type SignBridgeMobileClient } from "@/lib/api/client";
import {
  createFirebaseMobileAuthAdapter,
  mapMobileAuthError,
  type MobileAuthUser,
} from "@/lib/auth/firebase";
import { getMobileEnvConfig } from "@/lib/env";
import { createUuidV4 } from "@/lib/utils/uuid";
import { createExpoPackFileSystem } from "@/storage/expo-pack-fs";
import { OfflineRepository } from "@/storage/offline-repository";
import {
  cleanupOrphanedPacks,
  downloadAndActivatePack,
  type PackFileSystem,
} from "@/storage/pack-downloader";
import { createExpoSqliteExecutor } from "@/storage/sqlite-executor";
import {
  getThemeColors,
  type MobileLocale,
  type MobileTheme,
  type ThemeColors,
} from "@/styles/tokens";
import { SyncWorker, type SyncRunResult } from "@/sync/sync-worker";

export interface MobileContextValue {
  ready: boolean;
  useMockApi: boolean;
  activeUid: string | null;
  user: MobileAuthUser | null;
  authError: string | null;
  isOnline: boolean;
  setIsOnline: (online: boolean) => void;
  theme: MobileTheme;
  locale: MobileLocale;
  colors: ThemeColors;
  toggleTheme: () => void;
  toggleLocale: () => void;
  installationId: string;
  apiBaseUrl: string;
  client: SignBridgeMobileClient;
  repo: OfflineRepository;
  packFs: PackFileSystem;
  syncWorker: SyncWorker;
  lastSyncResult: SyncRunResult | null;
  syncOutboxNow: () => Promise<SyncRunResult>;
  downloadPack: (packId: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const MobileContext = createContext<MobileContextValue | null>(null);

export function MobileProvider({ children }: { children: ReactNode }) {
  const env = useMemo(() => getMobileEnvConfig(), []);
  const authAdapter = useMemo(
    () => createFirebaseMobileAuthAdapter(env.firebase),
    [env.firebase],
  );
  const packFs = useMemo(() => createExpoPackFileSystem(), []);
  const [repo, setRepo] = useState<OfflineRepository | null>(null);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<MobileAuthUser | null>(() =>
    env.useMockApi
      ? {
          uid: `mock-${env.mockToken}`,
          email: "demo-learner@signbridge.local",
          displayName: "Demo learner",
        }
      : authAdapter.getCurrentUser(),
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [theme, setTheme] = useState<MobileTheme>("light");
  const [locale, setLocale] = useState<MobileLocale>(() =>
    typeof process !== "undefined" && Boolean(process.env?.VITEST)
      ? "vi"
      : "en",
  );
  const colors = useMemo(() => getThemeColors(theme), [theme]);
  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }, []);
  const toggleLocale = useCallback(() => {
    setLocale((prev) => (prev === "en" ? "vi" : "en"));
  }, []);
  const [lastSyncResult, setLastSyncResult] = useState<SyncRunResult | null>(
    null,
  );
  const installationId = useMemo(() => createUuidV4(), []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const executor = await createExpoSqliteExecutor("signbridge_offline.db");
      const repository = new OfflineRepository(executor);
      await repository.init();
      await cleanupOrphanedPacks(repository, packFs);
      if (active) {
        setRepo(repository);
        setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [packFs]);

  useEffect(() => {
    if (env.useMockApi) return;
    return authAdapter.subscribe((nextUser) => {
      setUser(nextUser);
    });
  }, [authAdapter, env.useMockApi]);

  const client = useMemo(
    () =>
      createMobileApiClient({
        baseUrl: env.apiBaseUrl,
        token: () =>
          env.useMockApi ? env.mockToken : authAdapter.getIdToken(false),
        refreshToken: env.useMockApi
          ? undefined
          : () => authAdapter.getIdToken(true),
      }),
    [authAdapter, env.apiBaseUrl, env.mockToken, env.useMockApi],
  );

  const activeUid = user?.uid ?? null;

  const syncWorker = useMemo(() => {
    if (!repo) return null;
    return new SyncWorker({
      repo,
      client,
      getActiveUid: () => activeUid,
      isOnline: () => isOnline,
    });
  }, [activeUid, client, isOnline, repo]);

  const syncOutboxNow = useCallback(async (): Promise<SyncRunResult> => {
    if (!syncWorker) {
      return {
        status: "offline",
        attemptsSent: 0,
        attemptsRejected: 0,
        attemptsRemaining: 0,
        progressSynced: 0,
      };
    }
    const res = await syncWorker.syncNow();
    setLastSyncResult(res);
    return res;
  }, [syncWorker]);

  useEffect(() => {
    if (ready && isOnline && activeUid && syncWorker) {
      void syncOutboxNow();
    }
  }, [ready, isOnline, activeUid, syncWorker, syncOutboxNow]);

  const downloadPack = useCallback(
    async (packId: string) => {
      if (!repo || !activeUid) {
        throw new Error("Vui lòng đăng nhập trước khi tải gói học.");
      }
      await downloadAndActivatePack({
        uid: activeUid,
        packId,
        baseUrl: env.apiBaseUrl,
        client,
        repo,
        fs: packFs,
      });
    },
    [activeUid, client, env.apiBaseUrl, packFs, repo],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      try {
        const nextUser = await authAdapter.signInWithEmail(email, password);
        setUser(nextUser);
      } catch (err) {
        setAuthError(mapMobileAuthError(err));
        throw err;
      }
    },
    [authAdapter],
  );

  const signOut = useCallback(async () => {
    setAuthError(null);
    if (!env.useMockApi) {
      await authAdapter.signOut();
    }
    setUser(null);
  }, [authAdapter, env.useMockApi]);

  const value = useMemo<MobileContextValue | null>(() => {
    if (!ready || !repo || !syncWorker) return null;
    return {
      ready,
      useMockApi: env.useMockApi,
      activeUid,
      user,
      authError,
      isOnline,
      setIsOnline,
      theme,
      locale,
      colors,
      toggleTheme,
      toggleLocale,
      installationId,
      apiBaseUrl: env.apiBaseUrl,
      client,
      repo,
      packFs,
      syncWorker,
      lastSyncResult,
      syncOutboxNow,
      downloadPack,
      signInWithEmail,
      signOut,
    };
  }, [
    activeUid,
    authError,
    client,
    downloadPack,
    env.apiBaseUrl,
    env.useMockApi,
    installationId,
    isOnline,
    colors,
    lastSyncResult,
    locale,
    packFs,
    ready,
    repo,
    signInWithEmail,
    signOut,
    syncOutboxNow,
    syncWorker,
    theme,
    toggleLocale,
    toggleTheme,
    user,
  ]);

  if (!value) {
    return null;
  }

  return (
    <MobileContext.Provider value={value}>{children}</MobileContext.Provider>
  );
}

export function useMobile(): MobileContextValue {
  const ctx = useContext(MobileContext);
  if (!ctx) {
    throw new Error("useMobile must be used inside MobileProvider");
  }
  return ctx;
}

