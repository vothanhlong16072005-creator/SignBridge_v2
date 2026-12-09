"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  FileEdit,
  GraduationCap,
  RotateCcw,
  Sparkles,
  UserCircle,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AssistantDrawer } from "@/components/assistant/AssistantDrawer";
import { useOptionalApi } from "@/components/providers/ApiProvider";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  matchPrefix?: string;
}

export const SHELL_NAV_ITEMS: readonly NavItem[] = [
  { href: "/learn", label: "Học", icon: GraduationCap, matchPrefix: "/learn" },
  {
    href: "/dictionary",
    label: "Từ điển",
    icon: BookOpen,
    matchPrefix: "/dictionary",
  },
  { href: "/review", label: "Ôn tập", icon: RotateCcw, matchPrefix: "/review" },
  { href: "/studio", label: "Studio", icon: Sparkles, matchPrefix: "/studio" },
  { href: "/room", label: "Phòng 1-1", icon: Video, matchPrefix: "/room" },
  { href: "/account", label: "Hồ sơ", icon: UserCircle, matchPrefix: "/account" },
];

export const STAFF_NAV_ITEM: NavItem = {
  href: "/staff",
  label: "CMS",
  icon: FileEdit,
  matchPrefix: "/staff",
};

const STAFF_PERMISSIONS = new Set(["edit", "publish", "revoke"]);

export function hasStaffCmsPermission(permissions: readonly string[]): boolean {
  return permissions.some((permission) => STAFF_PERMISSIONS.has(permission));
}

function isRouteActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.href) return true;
  if (item.matchPrefix && pathname.startsWith(item.matchPrefix + "/")) {
    return true;
  }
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
        if (active) {
          setPermissions(profile.permissions);
        }
      })
      .catch(() => {
        if (active) {
          setPermissions([]);
        }
      });
    return () => {
      active = false;
    };
  }, [api, staffPermissionsOverride]);

  const navItems = useMemo(() => {
    if (hasStaffCmsPermission(permissions)) {
      return [...SHELL_NAV_ITEMS, STAFF_NAV_ITEM];
    }
    return SHELL_NAV_ITEMS;
  }, [permissions]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-input focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink"
      >
        Chuyển đến nội dung chính
      </a>

      {/* Mobile / Narrow Header (< 1024px) */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link
            href="/learn"
            className="flex items-center gap-2 rounded-input font-semibold text-ink"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-input bg-primary text-sm font-bold text-primary-foreground">
              SB
            </span>
            <span className="text-base tracking-tight">SignBridge</span>
          </Link>

          {/* Tablet horizontal nav (768px - 1023px) */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-1 md:flex"
          >
            {navItems.map((item) => {
              const active = isRouteActive(pathname, item);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-input px-3 py-2 text-sm font-medium transition-colors duration-state ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-ink-muted hover:bg-canvas hover:text-ink"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <div className="mx-auto flex min-h-screen max-w-[1280px] flex-col lg:flex-row">
        {/* Desktop Left Sidebar (>= 1024px) */}
        <aside
          aria-label="Thanh điều hướng bên trái"
          className="hidden w-64 shrink-0 border-r border-border bg-surface px-4 py-6 lg:flex lg:flex-col lg:justify-between"
        >
          <div>
            <Link
              href="/learn"
              className="flex items-center gap-3 rounded-input px-3 py-2 font-semibold text-ink"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-input bg-primary text-sm font-bold text-primary-foreground">
                SB
              </span>
              <div>
                <p className="text-base leading-5 text-ink">SignBridge</p>
                <p className="text-xs font-normal text-ink-muted">
                  Học qua quan sát
                </p>
              </div>
            </Link>

            <nav aria-label="Điều hướng chính" className="mt-8 space-y-2">
              {navItems.map((item) => {
                const active = isRouteActive(pathname, item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[48px] items-center gap-3 rounded-input px-3 py-2.5 text-sm font-semibold transition-colors duration-state ${
                      active
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-ink-muted hover:bg-canvas hover:text-ink"
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="rounded-panel border border-border bg-canvas p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Học linh hoạt
            </p>
            <p className="mt-1 text-sm leading-5 text-ink">
              Bạn vẫn có thể học nghĩa và tra từ điển ngay cả khi không bật
              camera.
            </p>
          </div>
        </aside>

        {/* Main Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 pb-24 pt-6 focus:outline-none md:px-6 md:pb-10 lg:px-8 lg:py-8"
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav (< 768px) */}
      <nav
        aria-label="Điều hướng dưới màn hình"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur md:hidden"
      >
        <ul
          className={`grid gap-1 px-2 py-1.5 ${
            navItems.length >= 6
              ? "grid-cols-6"
              : navItems.length === 5
                ? "grid-cols-5"
                : "grid-cols-4"
          }`}
        >
          {navItems.map((item) => {
            const active = isRouteActive(pathname, item);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-input px-1 py-1.5 text-xs font-medium transition-colors duration-state ${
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
