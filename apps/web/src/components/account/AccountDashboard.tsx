"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  CheckCircle2,
  Download,
  Flame,
  HelpCircle,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import type { ConsentPurpose } from "@signbridge/shared-domain";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { PageBanner } from "@/components/ui/PageBanner";
import { GreetingHandsIcon } from "@/components/ui/SignBridgeIcons";
import {
  getActiveLocalAccount,
  listLocalAccounts,
  saveLocalAccount,
  setActiveLocalAccountId,
  type LocalLearnerAccount,
} from "@/lib/api/rich-browser-catalog";
import {
  loadCloudUserProfile,
  saveCloudUserProfile,
} from "@/lib/auth/firestore-sync";
import { getOrCreateInstallationId } from "@/lib/storage/installation";

type Profile = z.infer<typeof contracts.profile>;
type Progress = z.infer<typeof contracts.progress>;
type ConsentRecord = z.infer<typeof contracts.consent>;
type LearnerAnalytics = z.infer<typeof contracts.learnerAnalytics>;
type LeaderboardResult = z.infer<typeof contracts.leaderboardResult>;

const ROLE_LABELS: Record<Profile["role"], string> = {
  learner: "Học viên",
  editor: "Biên tập viên",
  reviewer: "Người duyệt",
  admin: "Quản trị viên",
};

interface ConsentMeta {
  purpose: ConsentPurpose;
  title: string;
  description: string;
  scopeNote: string;
}

const CONSENT_ITEMS: readonly ConsentMeta[] = [
  {
    purpose: "camera",
    title: "Camera trên thiết bị này",
    description:
      "Cho phép dùng webcam khi luyện ký hiệu. Hình ảnh chỉ xử lý cục bộ trong trình duyệt, không lưu hay gửi khung hình ra ngoài.",
    scopeNote: "Phạm vi: Theo thiết bị này",
  },
  {
    purpose: "reverse_landmarks",
    title: "Tra ngược ký hiệu bằng tọa độ tay",
    description:
      "Cho phép gửi chuỗi tọa độ bàn tay và cơ thể (không phải video) khi bạn chủ động dùng tính năng tra ngược ở Wave sau.",
    scopeNote: "Phạm vi: Toàn tài khoản",
  },
  {
    purpose: "training_contribution",
    title: "Đóng góp dữ liệu cải thiện mô hình",
    description:
      "Mặc định tắt. Chỉ bật nếu bạn tự nguyện đóng góp dữ liệu đã ẩn danh để cải thiện độ chính xác nhận diện.",
    scopeNote: "Phạm vi: Toàn tài khoản (mặc định tắt)",
  },
];

type LoadState =
  | { status: "loading" }
  | {
      status: "ready";
      profile: Profile;
      progressList: Progress[];
      savedCount: number;
      analytics: LearnerAnalytics;
      leaderboard: LeaderboardResult;
      consents: Record<ConsentPurpose, ConsentRecord>;
      installationId: string;
    }
  | { status: "error"; message: string };

interface PendingTermsChange {
  purpose: ConsentPurpose;
  granted: boolean;
  termsVersion: string;
}

function buildConsentMap(
  items: ConsentRecord[],
  installationId: string,
): Record<ConsentPurpose, ConsentRecord> {
  const fallback = (
    purpose: ConsentPurpose,
    scope_key: string,
  ): ConsentRecord => ({
    purpose,
    scope_key,
    granted: false,
    terms_version: "v1",
    granted_at: null,
    revoked_at: null,
    expires_at: null,
  });

  const map: Record<ConsentPurpose, ConsentRecord> = {
    camera: fallback("camera", installationId),
    reverse_landmarks: fallback("reverse_landmarks", "account"),
    training_contribution: fallback("training_contribution", "account"),
  };

  for (const item of items) {
    map[item.purpose] = item;
  }
  return map;
}

export function AccountDashboard() {
  const {
    client,
    useMockApi,
    authStatus,
    user,
    authError,
    isFirebaseConfigured,
    signInWithEmail,
    registerWithEmail,
    signInWithGoogle,
    signOut,
    updateDisplayName,
    sendPasswordReset,
    clearAuthError,
  } = useApi();
  const { locale, t } = usePreferences();
  const isEn = locale === "en";

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [localAccount, setLocalAccount] = useState<LocalLearnerAccount>(() =>
    getActiveLocalAccount(),
  );
  const [localAccounts, setLocalAccounts] = useState<LocalLearnerAccount[]>(() =>
    listLocalAccounts(),
  );
  const [editName, setEditName] = useState(() => getActiveLocalAccount().displayName);
  const [editEmail, setEditEmail] = useState(() => getActiveLocalAccount().email);
  const [editLevel, setEditLevel] = useState<"beginner" | "intermediate" | "advanced">(
    () => getActiveLocalAccount().level,
  );
  const [editDailyXp, setEditDailyXp] = useState(() => getActiveLocalAccount().dailyGoalXp);
  const [savingProfile, setSavingProfile] = useState(false);
  const [newAccName, setNewAccName] = useState("");
  const [newAccEmail, setNewAccEmail] = useState("");
  const [pendingPurpose, setPendingPurpose] = useState<ConsentPurpose | null>(
    null,
  );
  const [pendingTermsChange, setPendingTermsChange] =
    useState<PendingTermsChange | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [authMode, setAuthMode] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const needsSignIn =
    !useMockApi &&
    (authStatus === "unauthenticated" || authStatus === "session_expired");

  const loadAccount = useCallback(async () => {
    if (!useMockApi && authStatus !== "authenticated") {
      return;
    }
    setState({ status: "loading" });
    const installationId = getOrCreateInstallationId();
    try {
      const [profile, progressRes, savedRes, consentsList, analytics, leaderboard, lp, cloudProfile] =
        await Promise.all([
          client.me(),
          client.progress(),
          client.savedSigns(),
          client.consents(installationId),
          client.analytics(),
          client.leaderboard(),
          client.learningProfile().catch(() => null),
          user?.uid ? loadCloudUserProfile(user.uid) : Promise.resolve(null),
        ]);

      const activeLocal = getActiveLocalAccount();
      setLocalAccount(activeLocal);
      setLocalAccounts(listLocalAccounts());
      setEditName(
        cloudProfile?.displayName ||
          user?.displayName ||
          profile.display_name ||
          activeLocal.displayName,
      );
      setEditEmail(cloudProfile?.email ?? user?.email ?? activeLocal.email);
      if (cloudProfile?.level) {
        setEditLevel(cloudProfile.level);
      } else if (lp) {
        setEditLevel(lp.level);
      }
      if (cloudProfile?.dailyGoalXp) {
        setEditDailyXp(cloudProfile.dailyGoalXp);
      } else if (lp) {
        setEditDailyXp(lp.daily_goal_xp);
      }

      setState({
        status: "ready",
        profile,
        progressList: progressRes.items,
        savedCount: savedRes.items.length,
        analytics,
        leaderboard,
        consents: buildConsentMap(consentsList, installationId),
        installationId,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setState({
          status: "error",
          message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
        });
        return;
      }
      setState({
        status: "error",
        message: "Không thể tải thông tin hồ sơ. Vui lòng thử lại.",
      });
    }
  }, [authStatus, client, useMockApi]);

  useEffect(() => {
    if (authStatus === "loading" || needsSignIn) {
      return;
    }
    void loadAccount();
  }, [authStatus, loadAccount, needsSignIn]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (authBusy || !email.trim() || !password) return;
    setAuthBusy(true);
    clearAuthError();
    try {
      if (authMode === "signin") {
        await signInWithEmail(email.trim(), password);
      } else {
        await registerWithEmail(email.trim(), password);
      }
      setPassword("");
    } catch {
      // Safe Vietnamese message is already captured in authError
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    clearAuthError();
    try {
      await signInWithGoogle();
    } catch {
      // Safe Vietnamese message is already captured in authError
    } finally {
      setAuthBusy(false);
    }
  };

  const submitConsent = async (
    purpose: ConsentPurpose,
    nextGranted: boolean,
    termsVersion: string,
  ) => {
    if (state.status !== "ready" || pendingPurpose) return;
    const scopeKey =
      purpose === "camera" ? state.installationId : "account";

    setPendingPurpose(purpose);
    setNotice(null);

    try {
      const updated = await client.setConsent(purpose, {
        scope_key: scopeKey,
        granted: nextGranted,
        terms_version: termsVersion,
      });

      setPendingTermsChange(null);
      setState((prev) => {
        if (prev.status !== "ready") return prev;
        return {
          ...prev,
          consents: {
            ...prev.consents,
            [purpose]: updated,
          },
        };
      });

      setNotice({
        kind: "success",
        text: nextGranted
          ? "Đã cập nhật: Đã bật quyền."
          : "Đã cập nhật: Đã thu hồi quyền.",
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const nextVersion = err.termsVersion ?? "v2";
        setPendingTermsChange({
          purpose,
          granted: nextGranted,
          termsVersion: nextVersion,
        });
        setNotice({
          kind: "error",
          text: `Điều khoản đã cập nhật lên phiên bản ${nextVersion}. Vui lòng xác nhận phiên bản mới để lưu lựa chọn.`,
        });
      } else {
        setNotice({
          kind: "error",
          text: "Không thể lưu thay đổi quyền. Vui lòng thử lại.",
        });
      }
    } finally {
      setPendingPurpose(null);
    }
  };

  const handleToggleConsent = async (purpose: ConsentPurpose) => {
    if (state.status !== "ready" || pendingPurpose) return;
    const current = state.consents[purpose];
    await submitConsent(
      purpose,
      !current.granted,
      current.terms_version || "v1",
    );
  };

  const handleSaveProfileSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (savingProfile || !editName.trim()) return;
    setSavingProfile(true);
    setNotice(null);
    try {
      const updatedAccount: LocalLearnerAccount = {
        ...localAccount,
        displayName: editName.trim(),
        email: editEmail.trim() || localAccount.email,
        level: editLevel,
        dailyGoalXp: editDailyXp,
        updatedAt: new Date().toISOString(),
      };
      const nextList = saveLocalAccount(updatedAccount);
      setLocalAccount(updatedAccount);
      setLocalAccounts(nextList);

      if (user) {
        await updateDisplayName(editName.trim()).catch(() => {});
        await saveCloudUserProfile(user.uid, {
          displayName: editName.trim(),
          email: user.email ?? editEmail.trim(),
          level: editLevel,
          dailyGoalXp: editDailyXp,
          preferredTopics: updatedAccount.preferredTopics,
          totalXp: state.status === "ready" ? state.analytics.total_xp : 60,
          streakDays:
            state.status === "ready" ? state.analytics.current_streak_days : 3,
        });
      }

      await client
        .saveLearningProfile({
          daily_goal_xp: editDailyXp,
          level: editLevel,
          preferred_topics: updatedAccount.preferredTopics,
        })
        .catch(() => {});

      await loadAccount();
      setNotice({
        kind: "success",
        text: user
          ? isEn
            ? "Saved profile & synced to Firebase Cloud!"
            : "Đã lưu hồ sơ và đồng bộ lên Firebase!"
          : isEn
            ? "Saved profile details and daily XP goal."
            : "Đã lưu thông tin tài khoản và mục tiêu XP hằng ngày.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateLocalAccount = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newAccName.trim();
    if (!trimmed) return;
    const created: LocalLearnerAccount = {
      id:
        typeof globalThis.crypto?.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `1d51725d-915a-4b1f-9449-${Date.now().toString().slice(-12)}`,
      displayName: trimmed,
      email: newAccEmail.trim() || `${trimmed.toLowerCase().replace(/\s+/g, ".")}@signbridge.local`,
      avatarColor: "#0284C7",
      role: "learner",
      level: "beginner",
      dailyGoalXp: 30,
      preferredTopics: ["greetings"],
      updatedAt: new Date().toISOString(),
    };
    const nextList = saveLocalAccount(created);
    setLocalAccount(created);
    setLocalAccounts(nextList);
    setNewAccName("");
    setNewAccEmail("");
    await loadAccount();
    setNotice({
      kind: "success",
      text:
        locale === "en"
          ? `Switched to new learner account: ${created.displayName}.`
          : `Đã tạo và chuyển sang tài khoản học viên: ${created.displayName}.`,
    });
  };

  const handleSwitchLocalAccount = async (accountId: string) => {
    const switched = setActiveLocalAccountId(accountId);
    setLocalAccount(switched);
    await loadAccount();
  };

  const handleExportLearningData = () => {
    if (state.status !== "ready" || typeof window === "undefined") return;
    const payload = {
      exported_at: new Date().toISOString(),
      account: localAccount,
      profile: state.profile,
      analytics: state.analytics,
      progress: state.progressList,
      consents: state.consents,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `signbridge-profile-${localAccount.displayName.toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authStatus === "loading") {
    return (
      <div
        className="space-y-6"
        aria-busy="true"
        aria-label="Đang kiểm tra trạng thái đăng nhập"
      >
        <div className="h-36 animate-pulse rounded-panel border border-border bg-surface" />
        <div className="h-64 animate-pulse rounded-panel border border-border bg-surface" />
      </div>
    );
  }

  if (needsSignIn) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <header className="space-y-2">
          <p className="text-sm font-medium text-primary">Tài khoản &amp; Quyền</p>
          <h1 className="text-[32px] font-semibold leading-[40px] text-ink">
            {authStatus === "session_expired"
              ? "Phiên đăng nhập đã hết hạn"
              : "Chưa đăng nhập"}
          </h1>
          <p className="text-base leading-6 text-ink-muted">
            {authStatus === "session_expired"
              ? "Phiên làm việc của bạn đã hết hạn hoặc không thể làm mới. Vui lòng đăng nhập lại đúng tài khoản để tiếp tục."
              : "Đăng nhập bằng tài khoản SignBridge để đồng bộ tiến độ học, danh sách từ đã lưu và quyền riêng tư."}
          </p>
        </header>

        {authError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-input border border-error/30 bg-error-bg px-4 py-3 text-sm font-medium text-error"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{authError}</span>
          </div>
        ) : null}

        {!isFirebaseConfigured ? (
          <div
            role="status"
            className="rounded-panel border border-warning/30 bg-warning-bg p-5 text-sm text-warning"
          >
            Chưa cấu hình đầy đủ biến môi trường Firebase (`NEXT_PUBLIC_FIREBASE_*`)
            cho chế độ API thật. Kiểm tra `apps/web/.env.example`.
          </div>
        ) : null}

        <section
          aria-labelledby="auth-form-heading"
          className="rounded-panel border border-border bg-surface p-6 shadow-sm"
        >
          <div className="flex items-center justify-between gap-4">
            <h2
              id="auth-form-heading"
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              {authMode === "signin" ? "Đăng nhập" : "Tạo tài khoản"}
            </h2>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setAuthMode((m) => (m === "signin" ? "register" : "signin"));
              }}
              className="text-sm font-semibold text-primary hover:underline"
            >
              {authMode === "signin"
                ? "Chưa có tài khoản? Đăng ký"
                : "Đã có tài khoản? Đăng nhập"}
            </button>
          </div>

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-sm font-semibold text-ink"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hocvien@signbridge.vn"
                className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-sm font-semibold text-ink"
              >
                Mật khẩu
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                autoComplete={
                  authMode === "signin" ? "current-password" : "new-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] w-full rounded-input border border-border-strong bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button
                type="submit"
                disabled={authBusy || !isFirebaseConfigured}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-base font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>
                  {authBusy
                    ? "Đang xử lý…"
                    : authMode === "signin"
                      ? "Đăng nhập"
                      : "Đăng ký tài khoản"}
                </span>
              </button>

              <button
                type="button"
                disabled={authBusy || !isFirebaseConfigured}
                onClick={() => void handleGoogleSignIn()}
                className="inline-flex min-h-[48px] items-center justify-center rounded-input border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-60"
              >
                Tiếp tục với Google
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  if (state.status === "loading") {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Đang tải hồ sơ">
        <div className="h-36 animate-pulse rounded-panel border border-border bg-surface" />
        <div className="h-64 animate-pulse rounded-panel border border-border bg-surface" />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div
        role="alert"
        className="rounded-panel border border-error/30 bg-error-bg p-6"
      >
        <h1 className="text-[24px] font-semibold leading-[32px] text-error">
          Không tải được hồ sơ
        </h1>
        <p className="mt-2 text-base text-ink">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadAccount()}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Thử lại</span>
        </button>
      </div>
    );
  }

  const completedCount = state.progressList.filter(
    (p) => p.status === "completed",
  ).length;
  const inProgressCount = state.progressList.filter(
    (p) => p.status === "in_progress",
  ).length;

  return (
    <div className="space-y-8">
      <PageBanner
        kicker={t.banners.account.kicker}
        title={t.banners.account.title}
        subtitle={t.banners.account.subtitle}
        icon={<GreetingHandsIcon className="h-4 w-4" />}
        action={
          user ? (
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm font-bold text-ink shadow-sm transition-colors duration-state hover:bg-canvas"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{isEn ? "Sign Out" : "Đăng xuất"}</span>
            </button>
          ) : null
        }
      />

      {isFirebaseConfigured && !user ? (
        <section
          aria-label={isEn ? "Firebase Account Sign In" : "Đăng nhập tài khoản Firebase"}
          className="rounded-panel border border-primary/30 bg-surface p-6 shadow-sm"
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
            <div className="max-w-lg space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>SignBridge Cloud · Firebase Auth</span>
              </span>
              <h2 className="text-xl font-bold text-ink">
                {isEn
                  ? "Sign in or create an account to sync your progress"
                  : "Đăng nhập hoặc tạo tài khoản để đồng bộ dữ liệu học"}
              </h2>
              <p className="text-sm text-ink-muted">
                {isEn
                  ? "Connected to Firebase project signbridge-c0b9c. Sign in with Google or Email to save XP, saved words, and goals across devices."
                  : "Kết nối Firebase project signbridge-c0b9c để đồng bộ XP, từ đã lưu và mục tiêu học tập trên mọi thiết bị."}
              </p>
              {authError ? (
                <div
                  role="alert"
                  className="rounded-input border border-error/30 bg-error-bg px-3 py-2 text-xs font-semibold text-error"
                >
                  {authError}
                </div>
              ) : null}
            </div>

            <div className="w-full max-w-md space-y-3 rounded-panel border border-border bg-canvas p-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setAuthMode("signin");
                  }}
                  className={`flex-1 rounded-full py-1.5 text-xs font-bold ${
                    authMode === "signin"
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface text-ink-muted"
                  }`}
                >
                  {isEn ? "Sign In" : "Đăng nhập"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setAuthMode("register");
                  }}
                  className={`flex-1 rounded-full py-1.5 text-xs font-bold ${
                    authMode === "register"
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface text-ink-muted"
                  }`}
                >
                  {isEn ? "Create Account" : "Đăng ký"}
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-2.5">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  aria-label="Firebase email"
                  className="min-h-[42px] w-full rounded-input border border-border-strong bg-surface px-3 text-sm text-ink"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isEn ? "Password (min 6 chars)" : "Mật khẩu (tối thiểu 6 ký tự)"}
                  aria-label="Firebase password"
                  className="min-h-[42px] w-full rounded-input border border-border-strong bg-surface px-3 text-sm text-ink"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                  >
                    {authBusy
                      ? isEn
                        ? "Please wait..."
                        : "Đang xử lý..."
                      : authMode === "signin"
                        ? isEn
                          ? "Sign In with Email"
                          : "Đăng nhập Email"
                        : isEn
                          ? "Create Account"
                          : "Tạo tài khoản"}
                  </button>
                  {email.trim() && authMode === "signin" ? (
                    <button
                      type="button"
                      onClick={() => {
                        void sendPasswordReset(email.trim())
                          .then(() =>
                            setNotice({
                              kind: "success",
                              text: isEn
                                ? `Password reset email sent to ${email.trim()}.`
                                : `Đã gửi email đặt lại mật khẩu tới ${email.trim()}.`,
                            }),
                          )
                          .catch(() =>
                            setNotice({
                              kind: "error",
                              text: isEn
                                ? "Could not send password reset email."
                                : "Không gửi được email đặt lại mật khẩu.",
                            }),
                          );
                      }}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      {isEn ? "Forgot password?" : "Quên mật khẩu?"}
                    </button>
                  ) : null}
                </div>
              </form>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-xs font-bold text-ink hover:bg-canvas disabled:opacity-60"
              >
                <span>{isEn ? "Continue with Google" : "Tiếp tục với Google"}</span>
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Learner Profile & Progress Overview */}
      <section
        aria-labelledby="profile-overview-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="profile-overview-heading"
                className="text-[24px] font-semibold leading-[32px] text-ink"
              >
                {user?.displayName || state.profile.display_name}
              </h2>
              {user ? (
                <span className="rounded-full bg-success-bg px-2.5 py-0.5 text-xs font-bold text-success">
                  Firebase Cloud Sync Active
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {isEn ? "Role" : "Vai trò"}:{" "}
              {isEn ? state.profile.role : ROLE_LABELS[state.profile.role]} ·{" "}
              {isEn ? "Display" : "Ngôn ngữ giao diện"}: {locale.toUpperCase()}
              {user?.email ? ` · ${user.email}` : ""}
            </p>
          </div>
          <Link
            href="/dictionary"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-state hover:bg-canvas"
          >
            <Bookmark className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              {isEn
                ? `Saved Signs (${state.savedCount})`
                : `Từ đã lưu (${state.savedCount})`}
            </span>
          </Link>
        </div>

        <dl className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">
              {isEn ? "In-progress lessons" : "Bài đang học"}
            </dt>
            <dd className="mt-1 text-[24px] font-semibold leading-[32px] text-ink">
              {inProgressCount}
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">
              {isEn ? "Completed lessons" : "Bài đã hoàn thành"}
            </dt>
            <dd className="mt-1 text-[24px] font-semibold leading-[32px] text-ink">
              {completedCount}
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">
              {isEn ? "Saved vocabulary" : "Từ vựng đã lưu"}
            </dt>
            <dd className="mt-1 text-[24px] font-semibold leading-[32px] text-ink">
              {state.savedCount}
            </dd>
          </div>
        </dl>
      </section>

      {/* Account & Profile Management */}
      <section
        aria-labelledby="account-management-heading"
        className="grid gap-6 rounded-panel border border-border bg-surface p-6 shadow-sm lg:grid-cols-12"
      >
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="account-management-heading"
              className="text-[20px] font-bold leading-[28px] text-ink"
            >
              {locale === "en"
                ? "Edit Profile & Learning Goals"
                : "Chỉnh sửa tài khoản & Mục tiêu học"}
            </h2>
            <button
              type="button"
              onClick={handleExportLearningData}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border-strong bg-canvas px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-surface"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{locale === "en" ? "Export JSON" : "Xuất dữ liệu (.json)"}</span>
            </button>
          </div>

          <form onSubmit={handleSaveProfileSettings} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-display-name" className="block text-xs font-semibold text-ink">
                {locale === "en" ? "Display Name" : "Tên hiển thị"}
              </label>
              <input
                id="profile-display-name"
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="profile-email" className="block text-xs font-semibold text-ink">
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-3 text-sm text-ink"
              />
            </div>

            <div>
              <label htmlFor="profile-level" className="block text-xs font-semibold text-ink">
                {locale === "en" ? "Current Level" : "Trình độ hiện tại"}
              </label>
              <select
                id="profile-level"
                value={editLevel}
                onChange={(e) =>
                  setEditLevel(e.target.value as "beginner" | "intermediate" | "advanced")
                }
                className="mt-1 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-3 text-sm text-ink"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <div>
              <label htmlFor="profile-daily-xp" className="block text-xs font-semibold text-ink">
                {locale === "en" ? "Daily XP Goal" : "Mục tiêu XP / ngày"}
              </label>
              <select
                id="profile-daily-xp"
                value={editDailyXp}
                onChange={(e) => setEditDailyXp(Number(e.target.value))}
                className="mt-1 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-3 text-sm text-ink"
              >
                <option value={30}>30 XP / day</option>
                <option value={50}>50 XP / day</option>
                <option value={100}>100 XP / day</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingProfile || !editName.trim()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-6 py-2 text-sm font-bold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
              >
                {savingProfile
                  ? locale === "en"
                    ? "Saving..."
                    : "Đang lưu..."
                  : locale === "en"
                    ? "Save Profile Settings"
                    : "Lưu thông tin tài khoản"}
              </button>
            </div>
          </form>
        </div>

        {/* Account Switcher & New Local Account */}
        <div className="space-y-4 border-t border-border pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            <h3 className="text-base font-bold text-ink">
              {locale === "en" ? "Learner Accounts" : "Quản lý & Chuyển tài khoản"}
            </h3>
          </div>

          <ul className="space-y-2">
            {localAccounts.map((acc) => {
              const isCurrent = acc.id === localAccount.id;
              return (
                <li key={acc.id}>
                  <button
                    type="button"
                    onClick={() => void handleSwitchLocalAccount(acc.id)}
                    className={`flex w-full items-center justify-between rounded-input border px-3 py-2 text-left text-xs transition-colors ${
                      isCurrent
                        ? "border-primary bg-primary/10 font-bold text-ink"
                        : "border-border bg-canvas text-ink-muted hover:text-ink"
                    }`}
                  >
                    <span>
                      {acc.displayName} · <span className="opacity-75">{acc.email}</span>
                    </span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold">
                      {isCurrent
                        ? locale === "en"
                          ? "Active"
                          : "Đang dùng"
                        : locale === "en"
                          ? "Switch"
                          : "Chuyển"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <form onSubmit={handleCreateLocalAccount} className="space-y-2 border-t border-border pt-3">
            <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <UserPlus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{locale === "en" ? "Add Learner Profile" : "Tạo hồ sơ học viên mới"}</span>
            </p>
            <input
              type="text"
              value={newAccName}
              onChange={(e) => setNewAccName(e.target.value)}
              placeholder={locale === "en" ? "Full name (e.g. Minh Anh)" : "Họ tên (vd: Minh Anh)"}
              aria-label={locale === "en" ? "New learner full name" : "Tên hồ sơ mới"}
              className="min-h-[40px] w-full rounded-input border border-border-strong bg-canvas px-3 text-xs text-ink"
            />
            <div className="flex gap-2">
              <input
                type="email"
                value={newAccEmail}
                onChange={(e) => setNewAccEmail(e.target.value)}
                placeholder="Email (optional)"
                aria-label="Email (optional)"
                className="min-h-[40px] flex-1 rounded-input border border-border-strong bg-canvas px-3 text-xs text-ink"
              />
              <button
                type="submit"
                disabled={!newAccName.trim()}
                className="inline-flex min-h-[40px] items-center rounded-input border border-border-strong bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas disabled:opacity-50"
              >
                {locale === "en" ? "Create" : "Tạo mới"}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Real Learner Analytics & Streak */}
      <section
        aria-labelledby="analytics-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2
            id="analytics-heading"
            className="text-[24px] font-semibold leading-[32px] text-ink"
          >
            {isEn
              ? "Learning Analytics & Streak"
              : "Thống kê học tập & Chuỗi ngày"}
          </h2>
        </div>

        <dl className="mt-4 grid gap-4 sm:grid-cols-4">
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="flex items-center gap-1.5 text-sm text-ink-muted">
              <Flame className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{isEn ? "Current streak" : "Chuỗi hiện tại"}</span>
            </dt>
            <dd className="mt-1 text-[24px] font-semibold text-ink">
              {state.analytics.current_streak_days} {isEn ? "days" : "ngày"}
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">
              {isEn ? "Total XP" : "Tổng XP"}
            </dt>
            <dd className="mt-1 text-[24px] font-semibold text-ink">
              {state.analytics.total_xp} XP
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">
              {isEn ? "Accuracy" : "Độ chính xác"}
            </dt>
            <dd className="mt-1 text-[24px] font-semibold text-ink">
              {state.analytics.accuracy_percent}%
            </dd>
          </div>
          <div className="rounded-input border border-border bg-canvas p-4">
            <dt className="text-sm text-ink-muted">
              {isEn ? "Total attempts" : "Tổng lượt luyện"}
            </dt>
            <dd className="mt-1 text-[24px] font-semibold text-ink">
              {state.analytics.total_attempts}
            </dd>
          </div>
        </dl>

        {state.analytics.daily_xp.length > 0 ? (
          <div className="mt-4 space-y-2">
            <p className="text-sm font-medium text-ink-muted">XP theo ngày gần đây</p>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {state.analytics.daily_xp.slice(-7).map((entry) => (
                <li
                  key={entry.date}
                  className="flex items-center justify-between rounded-input border border-border bg-canvas px-3 py-2 text-sm"
                >
                  <span className="text-ink-muted">{entry.date}</span>
                  <span className="font-semibold text-ink">{entry.xp} XP</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {/* Real Leaderboard */}
      <section
        aria-labelledby="leaderboard-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2
              id="leaderboard-heading"
              className="text-[24px] font-semibold leading-[32px] text-ink"
            >
              {isEn ? "Learner Leaderboard" : "Bảng xếp hạng học viên"}
            </h2>
          </div>
          <span className="rounded-input bg-canvas px-3 py-1 text-sm font-semibold text-ink">
            {state.leaderboard.my_rank
              ? isEn
                ? `Your rank: #${state.leaderboard.my_rank}`
                : `Hạng của bạn: #${state.leaderboard.my_rank}`
              : isEn
                ? "Unranked"
                : "Chưa xếp hạng"}{" "}
            · {state.leaderboard.my_total_xp} XP
          </span>
        </div>

        {state.leaderboard.entries.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">
            Chưa có dữ liệu XP trên bảng xếp hạng.
          </p>
        ) : (
          <ol className="mt-4 divide-y divide-border">
            {state.leaderboard.entries.map((entry) => (
              <li
                key={entry.user_id}
                className={`flex items-center justify-between gap-4 py-3 ${
                  entry.is_me ? "font-semibold text-primary" : "text-ink"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-canvas text-xs font-bold text-ink">
                    #{entry.rank}
                  </span>
                  <span>
                    {entry.display_name}
                    {entry.is_me ? " (Bạn)" : ""}
                  </span>
                </div>
                <span className="text-sm font-semibold">{entry.total_xp} XP</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Help & Privacy Quick Links */}
      <section
        aria-label="Hỗ trợ và Chính sách"
        className="flex flex-wrap gap-3 rounded-panel border border-border bg-surface p-5 shadow-sm"
      >
        <Link
          href="/help"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-canvas px-4 py-2 text-sm font-semibold text-ink hover:bg-surface"
        >
          <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Hướng dẫn &amp; Câu hỏi thường gặp (/help)</span>
        </Link>
        <Link
          href="/privacy"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-canvas px-4 py-2 text-sm font-semibold text-ink hover:bg-surface"
        >
          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Chính sách quyền riêng tư (/privacy)</span>
        </Link>
      </section>

      {/* 3 Independent Consent Switches */}
      <section
        aria-labelledby="consents-heading"
        className="rounded-panel border border-border bg-surface p-6 shadow-sm"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2
            id="consents-heading"
            className="text-[24px] font-semibold leading-[32px] text-ink"
          >
            {isEn ? "Privacy & Camera Consents" : "Quản lý quyền riêng tư"}
          </h2>
        </div>
        <p className="mt-2 text-sm leading-5 text-ink-muted">
          {isEn
            ? "Each permission below is independent. Toggle or revoke any permission at any time without affecting lessons or dictionary lookup."
            : "Ba quyền dưới đây hoạt động độc lập. Bạn có thể bật hoặc thu hồi từng quyền bất kỳ lúc nào mà không ảnh hưởng đến việc học nghĩa và tra từ điển."}
        </p>

        {notice ? (
          <div
            role={notice.kind === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-input border px-4 py-3 text-sm font-medium ${
              notice.kind === "success"
                ? "border-success/30 bg-success-bg text-success"
                : "border-error/30 bg-error-bg text-error"
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice.text}</span>
            </div>
            {pendingTermsChange ? (
              <button
                type="button"
                disabled={pendingPurpose !== null}
                onClick={() =>
                  void submitConsent(
                    pendingTermsChange.purpose,
                    pendingTermsChange.granted,
                    pendingTermsChange.termsVersion,
                  )
                }
                className="inline-flex min-h-[40px] items-center rounded-input bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover disabled:opacity-60"
              >
                Xác nhận điều khoản {pendingTermsChange.termsVersion}
              </button>
            ) : null}
          </div>
        ) : null}

        <ul className="mt-6 divide-y divide-border">
          {CONSENT_ITEMS.map((item) => {
            const record = state.consents[item.purpose];
            const isBusy = pendingPurpose === item.purpose;
            const switchId = `consent-switch-${item.purpose}`;
            const descId = `consent-desc-${item.purpose}`;

            return (
              <li
                key={item.purpose}
                className="flex flex-col justify-between gap-4 py-5 first:pt-2 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="max-w-2xl space-y-1">
                  <label
                    htmlFor={switchId}
                    className="block text-base font-semibold text-ink"
                  >
                    {item.title}
                  </label>
                  <p id={descId} className="text-sm leading-5 text-ink-muted">
                    {item.description}
                  </p>
                  <p className="text-xs font-medium text-ink-muted">
                    {item.scopeNote} · Điều khoản {record.terms_version}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-sm font-medium text-ink">
                    {record.granted ? "Đang bật" : "Đang tắt"}
                  </span>
                  <button
                    id={switchId}
                    type="button"
                    role="switch"
                    aria-checked={record.granted}
                    aria-describedby={descId}
                    disabled={isBusy}
                    onClick={() => void handleToggleConsent(item.purpose)}
                    className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-state disabled:cursor-not-allowed disabled:opacity-60 ${
                      record.granted ? "bg-primary" : "bg-border-strong"
                    }`}
                  >
                    <span className="sr-only">{item.title}</span>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-surface shadow transition-transform duration-state ${
                        record.granted ? "translate-x-6" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
