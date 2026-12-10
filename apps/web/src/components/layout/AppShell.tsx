"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  FileEdit,
  Globe,
  GraduationCap,
  Moon,
  RotateCcw,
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
    <div className="min-h-screen bg-canvas text-ink">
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

          {/* EN/VI & Light/Dark Controls */}
          <div className="flex shrink-0 items-center gap-2">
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
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1280px] px-4 pb-24 pt-6 focus:outline-none md:px-6 md:pb-12 lg:px-8"
      >
        {children}
      </main>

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
