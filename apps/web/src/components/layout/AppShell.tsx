"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  FileEdit,
  Flame,
  Globe,
  GraduationCap,
  Moon,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCircle,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AssistantDrawer } from "@/components/assistant/AssistantDrawer";
import { IntroReveal } from "@/components/motion/IntroReveal";
import { useOptionalApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { BrandHandLogo } from "@/components/ui/SignBridgeIcons";

export interface NavItem {
  href: string;
  key: "learn" | "dictionary" | "review" | "studio" | "room" | "account";
  icon: LucideIcon;
  matchPrefix?: string;
}

export const SHELL_NAV_ITEMS: readonly NavItem[] = [
  { href: "/learn", key: "learn", icon: GraduationCap, matchPrefix: "/learn" },
  { href: "/dictionary", key: "dictionary", icon: BookOpen, matchPrefix: "/dictionary" },
  { href: "/review", key: "review", icon: RotateCcw, matchPrefix: "/review" },
  { href: "/studio", key: "studio", icon: Sparkles, matchPrefix: "/studio" },
  { href: "/room", key: "room", icon: Video, matchPrefix: "/room" },
  { href: "/account", key: "account", icon: UserCircle, matchPrefix: "/account" },
];

const STAFF_PERMISSIONS = new Set(["edit", "publish", "revoke"]);

export function hasStaffCmsPermission(permissions: readonly string[]): boolean {
  return permissions.some((permission) => STAFF_PERMISSIONS.has(permission));
}

function isRouteActive(pathname: string, href: string, matchPrefix?: string): boolean {
  if (pathname === href) return true;
  if (matchPrefix && pathname.startsWith(matchPrefix + "/")) return true;
  return false;
}

export function AppShell({
  children,
  staffPermissionsOverride,
}: {
  children: ReactNode;
  staffPermissionsOverride?: readonly string[];
}) {
  const pathname = usePathname() ?? "/learn";
  const api = useOptionalApi();
  const { theme, locale, t, toggleTheme, toggleLocale } = usePreferences();
  const [permissions, setPermissions] = useState<readonly string[]>(
    () => staffPermissionsOverride ?? [],
  );

  useEffect(() => {
    if (staffPermissionsOverride) {
      setPermissions(staffPermissionsOverride);
      return;
    }
    if (!api) return;
    if (
      !api.useMockApi &&
      api.authStatus !== "authenticated" &&
      api.authStatus !== "mock"
    ) {
      setPermissions([]);
      return;
    }
    let active = true;
    void api.client
      .me()
      .then((profile) => {
        if (active) setPermissions(profile.permissions);
      })
      .catch(() => {
        if (active) setPermissions([]);
      });
    return () => {
      active = false;
    };
  }, [api, staffPermissionsOverride]);

  const navLinks = useMemo(() => {
    const items: Array<{ href: string; label: string; icon: LucideIcon; matchPrefix?: string }> =
      SHELL_NAV_ITEMS.map((item) => ({
        href: item.href,
        label: t.nav[item.key],
        icon: item.icon,
        matchPrefix: item.matchPrefix,
      }));
    if (hasStaffCmsPermission(permissions)) {
      items.push({
        href: "/staff",
        label: t.nav.staff,
        icon: FileEdit,
        matchPrefix: "/staff",
      });
    }
    return items;
  }, [permissions, t]);

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-ink">
      <IntroReveal />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-input focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        {t.skipToMain}
      </a>

      {/* Preply-style Full-Width Sticky Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3 md:px-6 lg:px-8">
          <Link
            href="/learn"
            className="flex shrink-0 items-center gap-2.5 rounded-input font-bold text-ink transition-opacity hover:opacity-90"
          >
            <BrandHandLogo className="h-9 w-9 shrink-0 shadow-sm" />
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-ink">
                SignBridge
              </span>
              <span className="hidden text-[11px] font-medium text-ink-muted sm:block">
                {t.brandSubtitle}
              </span>
            </div>
          </Link>

          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-1 md:flex"
          >
            {navLinks.map((item) => {
              const active = isRouteActive(pathname, item.href, item.matchPrefix);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-all duration-state ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-ink-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Quick Search, Streak, EN/VI & Light/Dark Controls */}
          <div className="flex shrink-0 items-center gap-2">
            <form
              action="/dictionary"
              method="GET"
              role="search"
              className="hidden items-center gap-1.5 rounded-full border border-border-strong bg-canvas px-3 py-1 xl:flex"
            >
              <Search className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <input
                type="search"
                name="q"
                placeholder={locale === "en" ? "Search 66 signs..." : "Tìm 66 ký hiệu..."}
                aria-label={locale === "en" ? "Quick sign search" : "Tìm nhanh ký hiệu"}
                className="w-32 bg-transparent text-xs text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </form>

            <Link
              href="/account"
              aria-label={locale === "en" ? "Learning streak 3 days" : "Chuỗi học 3 ngày"}
              className="hidden items-center gap-1 rounded-full bg-warning-bg px-2.5 py-1.5 text-xs font-bold text-warning transition-opacity hover:opacity-90 sm:inline-flex"
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>3d</span>
            </Link>

            <button
              type="button"
              onClick={toggleLocale}
              aria-label={t.controls.switchLocale}
              data-testid="locale-toggle"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border-strong bg-canvas px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ink transition-colors hover:bg-surface"
            >
              <Globe className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{locale.toUpperCase()}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "light" ? t.controls.switchThemeDark : t.controls.switchThemeLight
              }
              data-testid="theme-toggle"
              className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-full border border-border-strong bg-canvas text-ink transition-colors hover:bg-surface"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4 text-primary" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              )}
            </button>

            {api?.isFirebaseConfigured && !api.user ? (
              <Link
                href="/account"
                className="inline-flex min-h-[38px] items-center rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover"
              >
                {locale === "en" ? "Sign In" : "Đăng nhập"}
              </Link>
            ) : (
              <Link
                href="/account"
                title={api?.user?.displayName || api?.user?.email || "Profile"}
                aria-label={locale === "en" ? "Open profile & settings" : "Mở hồ sơ & cài đặt"}
                className="hidden h-[38px] w-[38px] items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm transition-transform hover:scale-105 sm:inline-flex"
              >
                {(api?.user?.displayName?.[0] || api?.user?.email?.[0] || "S").toUpperCase()}B
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1280px] px-4 pb-10 pt-6 focus:outline-none md:px-6 lg:px-8"
      >
        {children}
      </main>

      {/* Global Ocean Sky Footer */}
      <footer className="border-t border-border bg-surface pb-24 pt-10 text-sm text-ink-muted md:pb-10">
        <div className="mx-auto grid max-w-[1280px] gap-8 px-4 md:grid-cols-4 md:px-6 lg:px-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <BrandHandLogo className="h-8 w-8 shrink-0" />
              <span className="text-base font-bold text-ink">SignBridge v2</span>
            </div>
            <p className="text-xs leading-5 text-ink-muted">
              {locale === "en"
                ? "Visual-first bilingual ASL platform with 51 native sign demos, on-device MediaPipe + ONNX AI, and accessible SM-2 spaced repetition."
                : "Nền tảng học ngôn ngữ ký hiệu ASL song ngữ trực quan với 51 video người thật, AI MediaPipe + ONNX trên thiết bị và lặp lại ngắt quãng SM-2."}
            </p>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              {locale === "en" ? "Platform" : "Tính năng"}
            </h2>
            <ul className="space-y-1.5 text-xs">
              <li><Link href="/learn" className="hover:text-primary hover:underline">{t.nav.learn}</Link></li>
              <li><Link href="/dictionary" className="hover:text-primary hover:underline">{t.nav.dictionary}</Link></li>
              <li><Link href="/review" className="hover:text-primary hover:underline">{t.nav.review}</Link></li>
              <li><Link href="/studio" className="hover:text-primary hover:underline">{t.nav.studio}</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              {locale === "en" ? "Community & Support" : "Cộng đồng & Hỗ trợ"}
            </h2>
            <ul className="space-y-1.5 text-xs">
              <li><Link href="/room" className="hover:text-primary hover:underline">{t.nav.room}</Link></li>
              <li><Link href="/account" className="hover:text-primary hover:underline">{t.nav.account}</Link></li>
              <li><Link href="/help" className="hover:text-primary hover:underline">{locale === "en" ? "Help Center" : "Trợ giúp & Hướng dẫn"}</Link></li>
              <li><Link href="/privacy" className="hover:text-primary hover:underline">{locale === "en" ? "Privacy Policy" : "Quyền riêng tư"}</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              {locale === "en" ? "On-Device Privacy" : "Bảo mật trên thiết bị"}
            </h2>
            <div className="flex items-start gap-2 rounded-input border border-border bg-canvas p-3 text-xs">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>
                {locale === "en"
                  ? "Camera frames stay inside your browser WebAssembly runtime. Zero raw video uploaded."
                  : "Khung hình camera xử lý hoàn toàn trong trình duyệt. Không tải video thô ra ngoài."}
              </span>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-8 flex max-w-[1280px] flex-wrap items-center justify-between gap-2 border-t border-border px-4 pt-6 text-xs text-ink-muted md:px-6 lg:px-8">
          <span>© 2026 SignBridge v2 · Ocean Sky Edition</span>
          <span>EN / VI Bilingual · WCAG AA Contrast</span>
        </div>
      </footer>

      {/* Mobile Bottom Nav (< 768px) */}
      <nav
        aria-label="Điều hướng dưới màn hình"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur-md md:hidden"
      >
        <ul
          className={`grid gap-1 px-2 py-1.5 ${
            navLinks.length >= 6
              ? "grid-cols-6"
              : navLinks.length === 5
                ? "grid-cols-5"
                : "grid-cols-4"
          }`}
        >
          {navLinks.map((item) => {
            const active = isRouteActive(pathname, item.href, item.matchPrefix);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-input px-1 py-1.5 text-[11px] font-semibold transition-colors duration-state ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-ink-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <AssistantDrawer />
    </div>
  );
}
