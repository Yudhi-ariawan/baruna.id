import { Link, useLocation } from "@tanstack/react-router";
import { ChevronRight, ExternalLink, LogOut, Menu, ShieldAlert, ShieldCheck, User, X, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { ConsoleUser } from "./useConsoleSession";
import { LoadingSkeleton } from "./LoadingSkeleton";
import { InsideConsoleContext } from "@/components/baruna/loading/console-context";

export interface ConsoleNavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Items waiting in this queue; shown as a count when above 0. */
  badge?: number;
}

function NavBadge({ count, active }: { count: number; active: boolean }) {
  return (
    <span
      title={`${count} menunggu tindakan`}
      className={`ml-auto inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-none ${
        active ? "bg-white text-navy" : "bg-red-500 text-white"
      }`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export interface ConsoleNavGroup {
  group: string;
  items: ConsoleNavItem[];
}

/** Sidebar + header layout shared by the admin portal (/admin) and the curation console (/governance). */
export function ConsoleShell({
  brandTitle,
  brandSubtitle,
  sectionLabel,
  navGroups,
  user,
  onSignOut,
  children,
}: {
  brandTitle: string;
  brandSubtitle: string;
  sectionLabel: string;
  navGroups: ConsoleNavGroup[];
  user: ConsoleUser | null;
  onSignOut: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  // On phones the sidebar is closed: a dot on the menu button says something waits.
  const anyBadge = navGroups.some((g) => g.items.some((i) => (i.badge ?? 0) > 0));

  // Close mobile sidebar on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-navy/60 backdrop-blur-xs md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Modern Left Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-in-out md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-navy to-marine text-white shadow-xs">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <span className="font-display text-sm font-extrabold text-navy tracking-tight block">{brandTitle}</span>
              <span className="text-[10px] font-semibold text-marine uppercase tracking-wider block">{brandSubtitle}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="md:hidden rounded-lg p-1.5 text-muted-foreground hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Items */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {navGroups.map((group) => (
            <div key={group.group} className="space-y-1">
              <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{group.group}</span>
              <div className="space-y-0.5 pt-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.exact
                    ? location.pathname === item.to
                    : location.pathname.startsWith(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`group flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                        isActive
                          ? "bg-navy text-white shadow-xs font-bold"
                          : "text-slate-600 hover:bg-slate-100 hover:text-navy"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          isActive ? "text-white" : "text-slate-400 group-hover:text-navy"
                        }`}
                      />
                      <div className="min-w-0 flex-1 truncate">{item.label}</div>
                      {item.badge ? <NavBadge count={item.badge} active={isActive} /> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Bottom Sidebar Profile & Links */}
        <div className="border-t border-slate-100 p-3 space-y-2 bg-slate-50/50">
          <Link
            to="/"
            className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white hover:text-navy hover:shadow-2xs transition"
          >
            <span className="flex items-center gap-2">
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
              Kembali ke Web Publik
            </span>
            <ChevronRight className="h-3 w-3 text-slate-300" />
          </Link>

          {/* User Account & Logout */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-marine/10 text-xs font-bold text-marine uppercase">
                {user?.name?.[0] || "A"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-navy leading-tight">{user?.name || "Pengguna"}</p>
                <p className="truncate text-[10px] text-muted-foreground">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Keluar"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-destructive/10 hover:text-destructive transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white/95 px-4 sm:px-8 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="relative md:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label={anyBadge ? "Menu (ada antrean menunggu)" : "Menu"}
            >
              <Menu className="h-5 w-5" />
              {anyBadge ? <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" /> : null}
            </button>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="font-semibold text-navy">{sectionLabel}</span>
              <span>/</span>
              <span className="capitalize font-medium text-slate-700">
                {location?.pathname ? location.pathname.split("/")[2]?.replace(/-/g, " ") || "Dashboard" : "Dashboard"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Sistem Aktif
            </span>
            <Link
              to="/account/profile"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
            >
              <User className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">Profil Saya</span>
            </Link>
          </div>
        </header>

        {/* Page Content Body */}
        <main className="flex-1 p-4 sm:p-8">
          <div className="mx-auto max-w-7xl">
            {/* Child pages that are still loading show the content skeleton only, not the public Navbar. */}
            <InsideConsoleContext.Provider value={true}>{children}</InsideConsoleContext.Provider>
          </div>
        </main>
      </div>
    </div>
  );
}

/** Console-shaped skeleton (sidebar + content) while access is checked. */
export function ConsoleLoading({ message }: { message: string }) {
  return (
    <div role="status" aria-live="polite" className="flex h-screen bg-slate-50">
      <span className="sr-only">{message}</span>
      <aside className="hidden w-72 shrink-0 flex-col gap-3 border-r border-border bg-white p-5 lg:flex">
        <div className="flex items-center gap-3">
          <SkeletonBar className="h-10 w-10 rounded-xl" />
          <div className="flex-1 space-y-2"><SkeletonBar className="h-3.5 w-2/3" /><SkeletonBar className="h-3 w-1/2" /></div>
        </div>
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 9 }, (_, i) => <SkeletonBar key={i} className={`h-8 ${i % 3 === 0 ? "w-1/3" : "w-full"}`} />)}
        </div>
      </aside>
      <main className="flex-1 space-y-6 p-6">
        <SkeletonBar className="h-6 w-48" />
        <p className="flex items-center gap-2 text-xs font-semibold text-navy/70"><ShieldCheck className="h-4 w-4" /> {message}</p>
        <LoadingSkeleton rows={4} label={message} />
      </main>
    </div>
  );
}

function SkeletonBar({ className }: { className?: string }) {
  return <div aria-hidden className={`skeleton-shimmer rounded-md ${className ?? ""}`} />;
}

export function ConsoleAccessDenied({
  title,
  message,
  onSignOut,
  action,
}: {
  title: string;
  message: string;
  onSignOut: () => void;
  /** Optional primary action, e.g. a link to the console the account may use. */
  action?: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-xl px-6 py-24 text-center">
      <span className="inline-flex rounded-2xl bg-amber-100 p-4 text-amber-700 shadow-xs mb-4">
        <ShieldAlert className="h-10 w-10" />
      </span>
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {action}
        <Link
          to="/"
          className="rounded-xl bg-navy px-5 py-2.5 text-xs font-semibold text-white hover:bg-marine transition shadow-xs"
        >
          Kembali ke Beranda Publik
        </Link>
        <button
          type="button"
          onClick={onSignOut}
          className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted transition"
        >
          Ganti Akun
        </button>
      </div>
    </main>
  );
}
