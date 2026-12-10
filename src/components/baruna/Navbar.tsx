import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { listMyNotifications } from "@/lib/notifications/notifications.functions";
import { LIVE_FALLBACK_MS, useLiveLearningUpdates, useRefreshOnNewNotifications } from "@/lib/notifications/use-live-updates";
import { useReadNotificationIds } from "@/lib/notifications/readState";
import {
  Home,
  GraduationCap,
  BookOpen,
  Users,
  Globe,
  MessagesSquare,
  CalendarDays,
  Handshake,
  Info,
  Search,
  Bell,
  ChevronDown,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCheck,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "./Logo";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { useHomeExperience } from "./home-experience";
import { ProfileAvatar } from "./ProfileAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { useSiteMenu } from "./navbar/useSiteMenu";

const navItems: { key: TranslationKey; href: string; icon: LucideIcon }[] = [
  { key: "nav.home", href: "/", icon: Home },
  { key: "nav.academy", href: "/academy", icon: GraduationCap },
  { key: "nav.knowledgeHub", href: "/knowledge-hub", icon: BookOpen },
  { key: "nav.experts", href: "/experts", icon: Users },
  { key: "nav.fellowship", href: "/fellowship", icon: Globe },
  { key: "nav.community", href: "/community", icon: MessagesSquare },
  { key: "nav.events", href: "/events", icon: CalendarDays },
  { key: "nav.partnership", href: "/partnership", icon: Handshake },
  { key: "nav.about", href: "/about", icon: Info },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { authState, viewer, signOut } = useHomeExperience();
  const { t, language } = useLanguage();
  // CMS menu when one is approved (kurikulum 3.1, CATATAN_PERBAIKAN 2br); built-in menu otherwise.
  const menu = useSiteMenu(
    navItems.map(({ key, href, icon }) => ({ id: key, label: t(key), href, external: false, icon, children: [] })),
    language,
  );
  // From every active role (an expert can also be a reviewer), not only the primary one.
  const isAdmin = Boolean(viewer?.canUseAdminPortal);
  const canUseConsole = Boolean(viewer?.canUseCurationConsole);
  const dashboardUrl = isAdmin
    ? "/admin"
    : viewer?.dashboardUrl ?? (viewer?.primaryRoleCode === "expert" ? "/experts/portal" : "/dashboard");

  const listNotificationsFn = useServerFn(listMyNotifications);
  const readIds = useReadNotificationIds();
  // Decisions arrive live (Realtime); the periodic refresh covers the other sources.
  useLiveLearningUpdates();
  const { data: notifications } = useQuery({
    queryKey: ["notifications", "my-navbar-badge"],
    queryFn: () => listNotificationsFn(),
    enabled: authState === "authenticated",
    staleTime: 15000,
    refetchInterval: LIVE_FALLBACK_MS,
  });
  // A new notification = a decision: refresh the status shown on this page (CATATAN 2dv).
  useRefreshOnNewNotifications(notifications);

  const unreadNotifications =
    notifications?.filter((n) => !n.isRead && !readIds.includes(n.id)) ?? [];

  const revisionCount = unreadNotifications.filter(
    (n) => (n.type === "revision_requested" || n.type === "archived") && n.isLatestForSubject,
  ).length;
  const hasNotifications = unreadNotifications.length > 0;

  const handleSignOut = async () => {
    await signOut();
    await navigate({ to: "/", replace: true });
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur-md transition-all supports-[backdrop-filter]:bg-white/90">
      <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5 sm:py-3 w-full">
        <Link to="/" aria-label="BARUNA home" className="flex min-w-0 shrink items-center">
          <Logo className="h-8 xs:h-9 sm:h-10 xl:h-11 max-w-[135px] xs:max-w-[165px] sm:max-w-[190px] xl:max-w-[210px]" />
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-0 2xl:gap-0.5 xl:flex" aria-label="Main">
          {menu.map(({ id, label, href, external, icon: Icon, children }) => {
            const active = !external && (href === "/" ? pathname === "/" : pathname.startsWith(href));
            const cls = `group flex flex-col items-center rounded-lg px-1.5 2xl:px-2 py-1 text-center transition-colors ${
              active ? "text-marine" : "text-foreground/75 hover:text-marine"
            }`;
            const body = (
              <>
                <Icon className="h-4.5 w-4.5 2xl:h-5 2xl:w-5" strokeWidth={2} />
                <span className="mt-0.5 flex items-center gap-0.5 whitespace-nowrap text-[0.67rem] 2xl:text-[0.7rem] font-semibold">
                  {label}{children.length ? <ChevronDown className="h-3 w-3" /> : null}
                </span>
                <span className={`mt-0.5 h-0.5 w-5 2xl:w-6 rounded-full transition-colors ${active ? "bg-marine" : "bg-transparent group-hover:bg-marine/40"}`} />
              </>
            );
            if (children.length) {
              return (
                <DropdownMenu key={id}>
                  <DropdownMenuTrigger className={cls}>{body}</DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    <DropdownMenuItem onSelect={() => (external ? window.open(href, "_blank", "noopener") : navigate({ to: href }))}>{label}</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {children.map((c) => (
                      <DropdownMenuItem key={c.id} onSelect={() => (c.external ? window.open(c.href, "_blank", "noopener") : navigate({ to: c.href }))}>
                        {c.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            }
            return external ? (
              <a key={id} href={href} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a>
            ) : (
              <Link key={id} to={href} className={cls}>{body}</Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <Link
            to="/search"
            className="grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-muted hover:text-marine"
            aria-label={t("header.search")}
          >
            <Search className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </Link>
          <LanguageSwitcher variant="dropdown" />
          {authState === "authenticated" && (
            <Link
              to="/notifications"
              className="relative grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-muted hover:text-marine"
              aria-label={t("header.notifications")}
            >
              <Bell className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              {revisionCount > 0 ? (
                <span className="absolute 0 top-0.5 right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-extrabold text-white shadow-xs">
                  {revisionCount}
                </span>
              ) : hasNotifications ? (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-marine ring-2 ring-white" />
              ) : null}
            </Link>
          )}
          {authState === "authenticated" && viewer ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-muted"
                  aria-label={t("header.openAccountMenu")}
                >
                  <div className="relative shrink-0">
                    <ProfileAvatar name={viewer.displayName} url={viewer.avatarUrl} />
                    {/* Unread notifications are shown on the bell next to this menu. */}
                  </div>
                  <span className="hidden text-left leading-tight sm:block">
                    <span className="block max-w-20 2xl:max-w-28 truncate text-sm font-semibold text-navy">
                      {viewer.displayName}
                    </span>
                    <span className="block max-w-20 2xl:max-w-28 truncate text-xs text-muted-foreground">
                      {viewer.primaryRoleLabel}
                    </span>
                  </span>
                  <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{viewer.displayName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* Notifications live on the bell next to this menu; an admin's dashboard is the Admin Portal. */}
                <DropdownMenuItem asChild>
                  <Link to="/account/profile">
                    <UserRound className="h-4 w-4" /> {t("header.myProfile")}
                  </Link>
                </DropdownMenuItem>
                {!isAdmin ? (
                  <DropdownMenuItem asChild>
                    <Link to={dashboardUrl}>
                      <LayoutDashboard className="h-4 w-4" /> {t("header.myDashboard")}
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem asChild>
                  <Link to="/knowledge-hub/my-contributions">
                    <BookOpen className="h-4 w-4" /> {t("header.myContributions")}
                  </Link>
                </DropdownMenuItem>
                {isAdmin ? (
                  <DropdownMenuItem asChild>
                    <Link to="/admin">
                      <UserCheck className="h-4 w-4" /> {t("header.adminPortal")}
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                {canUseConsole ? (
                  <DropdownMenuItem asChild>
                    <Link to="/governance">
                      <ClipboardCheck className="h-4 w-4" /> {t("header.curationConsole")}
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void handleSignOut()}>
                  <LogOut className="h-4 w-4" /> {t("header.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : authState === "loading" ? (
            <span
              className="h-9 w-28 animate-pulse rounded-full bg-muted"
              aria-label="Loading account"
            />
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                to="/auth"
                search={{ mode: "signin" }}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-muted"
              >
                {t("header.login")}
              </Link>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="rounded-lg bg-marine px-3 py-2 text-sm font-semibold text-white hover:bg-marine/90"
              >
                {t("header.register")}
              </Link>
            </div>
          )}

          {/* Mobile menu */}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <button
                className="grid h-8 w-8 sm:h-10 sm:w-10 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-muted xl:hidden"
                aria-label={t("header.openMenu")}
              >
                <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72">
              <div className="mb-4 flex items-center justify-between">
                <SheetTitle className="text-navy">{t("header.menu")}</SheetTitle>
                <LanguageSwitcher variant="segmented" />
              </div>
              <nav className="flex flex-col gap-1" aria-label="Mobile">
                {menu.flatMap(({ id, label, href, external, icon: Icon, children }) => {
                  const cls = "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-marine";
                  const row = (key: string, text: string, to: string, ext: boolean, icon: ReactNode, extra = "") =>
                    ext ? (
                      <a key={key} href={to} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={cls + extra}>{icon}{text}</a>
                    ) : (
                      <Link key={key} to={to} onClick={() => setOpen(false)} className={cls + extra} activeProps={{ className: "bg-muted text-marine" }}>{icon}{text}</Link>
                    );
                  return [
                    row(id, label, href, external, <Icon className="h-5 w-5" />),
                    ...children.map((c) => row(c.id, c.label, c.href, c.external, <span className="h-5 w-5" />, " pl-6 text-[13px]")),
                  ];
                })}
                <div className="mt-4 border-t border-border pt-4">
                  {authState === "authenticated" && viewer ? (
                    <div className="space-y-1">
                      <Link
                        to="/account/profile"
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-marine"
                      >
                        <UserRound className="h-5 w-5" /> {t("header.myProfile")}
                      </Link>
                      {!isAdmin ? (
                        <Link
                          to={dashboardUrl}
                          onClick={() => setOpen(false)}
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-marine"
                        >
                          <LayoutDashboard className="h-5 w-5" /> {t("header.myDashboard")}
                        </Link>
                      ) : null}
                      <Link
                        to="/knowledge-hub/my-contributions"
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-marine"
                      >
                        <BookOpen className="h-5 w-5" /> {t("header.myContributions")}
                      </Link>
                      {isAdmin ? (
                        <Link
                          to="/admin"
                          onClick={() => setOpen(false)}
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-marine"
                        >
                          <UserCheck className="h-5 w-5" /> {t("header.adminPortal")}
                        </Link>
                      ) : null}
                      {canUseConsole ? (
                        <Link
                          to="/governance"
                          onClick={() => setOpen(false)}
                          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-marine"
                        >
                          <ClipboardCheck className="h-5 w-5" /> {t("header.curationConsole")}
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          void handleSignOut();
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-muted hover:text-marine"
                      >
                        <LogOut className="h-5 w-5" /> {t("header.signOut")}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Link
                        to="/auth"
                        search={{ mode: "signin" }}
                        onClick={() => setOpen(false)}
                        className="rounded-lg border border-border px-3 py-2 text-center text-sm font-semibold"
                      >
                        {t("header.login")}
                      </Link>
                      <Link
                        to="/auth"
                        search={{ mode: "signup" }}
                        onClick={() => setOpen(false)}
                        className="rounded-lg bg-marine px-3 py-2 text-center text-sm font-semibold text-white"
                      >
                        {t("header.register")}
                      </Link>
                    </div>
                  )}
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
