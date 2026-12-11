import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock3,
  MailPlus,
  Pencil,
  Search,
  Shield,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FieldError, FieldErrorSummary } from "@/components/baruna/forms/FieldError";
import { fieldErrorCls, focusField } from "@/components/baruna/forms/field-errors";
import { CREATE_USER_LABELS, createUserErrors, emailTakenMessage } from "@/components/admin/users/create-user-validation";
import {
  FLOW_MANAGED_ROLES,
  assignUserRole,
  createUser,
  getAdminAccess,
  inviteUser,
  listRoles,
  listUserAccessHistory,
  listUsers,
  revokeUserRole,
  setUserSuspended,
  updateUserProfile,
  updateUserRoles,
} from "@/lib/admin/users.functions";
import type {
  AdminAccess,
  AdminAuditEvent,
  AdminRole,
  AdminRoleCode,
  AdminUser,
} from "@/lib/admin/users.functions";
import { LoadingSkeleton } from "@/components/baruna/console/LoadingSkeleton";
import { LinesSkeleton } from "@/components/baruna/loading/Skeletons";

export const Route = createFileRoute("/admin/users")({
  component: UsersPage,
  errorComponent: ({ error, reset }) => (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-800 space-y-3">
      <h2 className="text-lg font-bold">Terjadi Kendala Memuat Data Pengguna</h2>
      <p className="text-xs text-red-600 font-mono">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <button
        onClick={() => reset()}
        className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition"
      >
        Coba Lagi
      </button>
    </div>
  ),
});

type UserRow = AdminUser;

function messageOf(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  const translations: Record<string, string> = {
    forbidden: "You do not have permission for this action.",
    self_lockout_protected: "Anda tidak bisa menonaktifkan akun sendiri atau mencabut peran Anda sendiri.",
    last_super_admin_protected: "The last active super-admin is protected.",
    expert_role_managed_by_flow:
      "Peran expert tidak bisa dicentang manual. Peran ini diberikan saat pendaftaran expert disetujui dan dicabut lewat Arsip di menu persetujuan expert.",
    role_assignment_forbidden:
      "Akun tidak dibuat: akun Anda tidak berwenang memberi peran selain Registered User. Buat akun dengan peran Registered User saja, atau minta Admin.",
    high_role_super_admin_only:
      "Hanya Super Admin yang dapat memberi atau mencabut peran Admin dan Super Admin, atau menonaktifkan akun pemegang peran itu. Tidak ada perubahan yang disimpan.",
  };
  return translations[message] ?? message;
}

function isFlowManagedRole(role: string) {
  return (FLOW_MANAGED_ROLES as readonly string[]).includes(role);
}

function formatDate(value: string | null) {
  if (!value) return "—";
  try {
    const d = new Date(value);
    if (isNaN(d.getTime())) return "—";
    return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(d);
  } catch {
    return "—";
  }
}

function roleCodeOf(role: unknown): string {
  if (!role) return "";
  if (typeof role === "string") return role;
  return (role as { code?: string })?.code || (role as { name?: string })?.name || String(role || "");
}

function initials(user: UserRow) {
  const source = (user.displayName || user.email || "User").trim();
  return (
    source
      .split(/\s+|@/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "U"
  );
}

function getRoleBadgeStyle(rawRole: unknown) {
  const r = roleCodeOf(rawRole).toLowerCase();
  if (r === "expert") return "bg-teal-50 text-teal-800 border-teal-200";
  if (r === "admin" || r === "super_admin") return "bg-indigo-50 text-indigo-800 border-indigo-200";
  if (r === "reviewer" || r === "verifier" || r === "approver") return "bg-amber-50 text-amber-800 border-amber-200";
  if (r === "participant") return "bg-emerald-50 text-emerald-800 border-emerald-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

/** Pause after the last keystroke before the user list is searched (CATATAN 2dw). */
const SEARCH_DEBOUNCE_MS = 350;

function UsersPage() {
  const queryClient = useQueryClient();
  const usersFn = useServerFn(listUsers);
  const rolesFn = useServerFn(listRoles);
  const accessFn = useServerFn(getAdminAccess);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Search while typing: the list follows 350 ms after the last keystroke (Enter / Cari
  // still search at once). The previous result stays on screen while the next loads.
  useEffect(() => {
    const next = input.trim();
    if (next === search) return;
    const t = window.setTimeout(() => setSearch(next), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [input, search]);
  const usersQuery = useQuery({
    queryKey: ["admin", "users", search],
    queryFn: () => usersFn({ data: { search } }),
    retry: false,
    placeholderData: keepPreviousData,
  });
  const rolesQuery = useQuery({
    queryKey: ["admin", "roles"],
    queryFn: () => rolesFn(),
    retry: false,
  });
  const accessQuery = useQuery({
    queryKey: ["admin", "access"],
    queryFn: () => accessFn(),
    retry: false,
  });
  const users = useMemo(() => usersQuery.data?.users ?? [], [usersQuery.data?.users]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const uRoles = (u.roles || []).map(roleCodeOf);
      if (roleFilter !== "all") {
        if (!uRoles.includes(roleFilter)) return false;
      }
      if (statusFilter === "active" && !u.isActive) return false;
      if (statusFilter === "suspended" && u.isActive) return false;
      return true;
    });
  }, [users, roleFilter, statusFilter]);

  const selected = useMemo(
    () => users.find((user) => user.id === selectedId) ?? null,
    [users, selectedId],
  );

  useEffect(() => {
    if (selectedId && !selected) setSelectedId(null);
  }, [selected, selectedId]);

  function refresh(text: string) {
    setNotice({ type: "ok", text });
    queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "history"] });
  }

  // Quick stats
  const totalCount = users.length;
  const expertCount = users.filter((u) =>
    (u.roles || []).some((r) => roleCodeOf(r) === "expert"),
  ).length;
  const adminCount = users.filter((u) =>
    (u.roles || []).some((r) => {
      const code = roleCodeOf(r);
      return code === "admin" || code === "super_admin";
    }),
  ).length;
  const activeCount = users.filter((u) => u.isActive).length;

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-marine/10 p-1.5 text-marine">
              <Users className="h-5 w-5" />
            </span>
            <h1 className="font-display text-2xl font-extrabold text-navy">
              Manajemen Pengguna &amp; Akses
            </h1>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            Kelola data autentikasi, status aktif, dan penugasan peran (RBAC) seluruh pengguna platform BARUNA.
          </p>
        </div>

        {accessQuery.data?.canInviteUsers ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-navy/90 transition cursor-pointer"
            >
              <UserPlus className="h-4 w-4" /> Tambah User
            </button>
            <button
              type="button"
              onClick={() => setShowInvite(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
            >
              <MailPlus className="h-4 w-4 text-marine" /> Undang User
            </button>
          </div>
        ) : null}
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Akun</span>
          <p className="mt-1 font-display text-2xl font-extrabold text-navy">{totalCount}</p>
          <span className="text-[11px] text-muted-foreground">Terdaftar di Auth</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pakar &amp; Instruktur</span>
          <p className="mt-1 font-display text-2xl font-extrabold text-teal-700">{expertCount}</p>
          <span className="text-[11px] text-muted-foreground">Role Expert</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Administrator</span>
          <p className="mt-1 font-display text-2xl font-extrabold text-indigo-700">{adminCount}</p>
          <span className="text-[11px] text-muted-foreground">Akses Admin/Super</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status Aktif</span>
          <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700">{activeCount}</p>
          <span className="text-[11px] text-muted-foreground">Akun Normal</span>
        </div>
      </div>

      {notice ? (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss" className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Main Table Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        {/* Filter Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Search Bar */}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setSearch(input.trim());
              }}
              className="flex w-full sm:max-w-md gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Cari nama, email, instansi, UID…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-8 text-xs sm:text-sm outline-none focus:border-marine focus:bg-white transition"
                />
                {input && (
                  <button
                    type="button"
                    onClick={() => {
                      setInput("");
                      setSearch("");
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white hover:bg-marine transition shrink-0 cursor-pointer"
              >
                Cari
              </button>
            </form>

            <span className="text-xs text-muted-foreground">
              Menampilkan <strong className="text-navy font-bold">{filteredUsers.length}</strong> dari {totalCount} akun
            </span>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Filter Role:</span>
            {[
              { id: "all", label: "Semua Role" },
              { id: "expert", label: "Expert" },
              { id: "admin", label: "Admin" },
              { id: "participant", label: "Participant" },
              { id: "registered_user", label: "Registered User" },
            ].map((tab) => {
              const active = roleFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-navy text-white shadow-2xs font-bold"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {usersQuery.isLoading ? (
          <LoadingSkeleton rows={5} label="Memuat data pengguna…" className="p-4" />
        ) : null}
        {usersQuery.isError ? (
          <div className="p-12 text-center text-sm text-red-600">{messageOf(usersQuery.error)}</div>
        ) : null}
        {!usersQuery.isLoading && !usersQuery.isError && filteredUsers.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            Tidak ada pengguna yang sesuai dengan filter atau kata kunci pencarian.
          </div>
        ) : null}
        {filteredUsers.length > 0 ? (
          <>
            {/* Mobile Cards */}
            <div className="block md:hidden divide-y divide-slate-100">
              {filteredUsers.map((user) => (
                <div key={user.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy to-marine text-xs font-bold text-white shadow-2xs">
                        {initials(user)}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-navy truncate">
                          {user.displayName || "Unnamed user"}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">{user.email}</p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        user.isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"
                      }`}
                    >
                      {user.isActive ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                      {user.isActive ? "Active" : "Suspended"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(user.roles || []).length ? (
                      user.roles.map((rawRole, idx) => {
                        const role = roleCodeOf(rawRole);
                        return (
                          <span
                            key={role || idx}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getRoleBadgeStyle(role)}`}
                          >
                            {role}
                          </span>
                        );
                      })
                    ) : (
                      <span className="text-[11px] text-muted-foreground italic">No role</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t border-slate-100">
                    <span className="text-[11px]">Terakhir: {formatDate(user.lastSignInAt)}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedId(user.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-navy hover:bg-slate-50 transition cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" /> Kelola
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5">Pengguna &amp; Identitas</th>
                    <th className="px-6 py-3.5">Peran (Roles)</th>
                    <th className="px-6 py-3.5">Status Akun</th>
                    <th className="px-6 py-3.5">Terakhir Masuk</th>
                    <th className="px-6 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy to-marine text-xs font-bold text-white shadow-2xs">
                            {initials(user)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-xs text-navy leading-snug truncate">
                              {user.displayName || "Pengguna Tanpa Nama"}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">{user.email}</p>
                            <p className="font-mono text-[9px] text-slate-400 truncate">{user.id}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex max-w-xs flex-wrap gap-1">
                          {(user.roles || []).length ? (
                            user.roles.map((rawRole, idx) => {
                              const role = roleCodeOf(rawRole);
                              return (
                                <span
                                  key={role || idx}
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getRoleBadgeStyle(role)}`}
                                >
                                  {role}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Tanpa peran</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                            user.isActive ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-red-50 text-red-700 border-red-200"
                          }`}
                        >
                          {user.isActive ? <CheckCircle2 className="h-3 w-3" /> : <Ban className="h-3 w-3" />}
                          {user.isActive ? "Active" : "Suspended"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-muted-foreground">
                        {formatDate(user.lastSignInAt)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedId(user.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-marine hover:text-marine hover:bg-slate-50 transition cursor-pointer shadow-2xs"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Kelola
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </section>

      {showCreate ? (
        <CreateUserDialog
          availableRoles={((rolesQuery.data ?? []) as AdminRole[])
            .map((role) => role.code as AdminRoleCode)
            .filter((code) => !isFlowManagedRole(code))}
          canAssignRoles={Boolean(accessQuery.data?.canAssignRoles)}
          isSuperAdmin={Boolean(accessQuery.data?.isSuperAdmin)}
          onClose={() => setShowCreate(false)}
          onSuccess={(text) => {
            setShowCreate(false);
            refresh(text);
          }}
          onPartial={(text) => {
            setShowCreate(false);
            refresh(text);
            setNotice({ type: "error", text });
          }}
          onError={(text) => setNotice({ type: "error", text })}
        />
      ) : null}
      {showInvite ? (
        <InviteDialog
          onClose={() => setShowInvite(false)}
          onSuccess={(text) => {
            setShowInvite(false);
            refresh(text);
          }}
          onError={(text) => setNotice({ type: "error", text })}
        />
      ) : null}
      {selected ? (
        <UserDialog
          user={selected}
          roles={((rolesQuery.data ?? []) as AdminRole[]).map((role) => role.code as AdminRoleCode)}
          access={accessQuery.data}
          onClose={() => setSelectedId(null)}
          onSuccess={refresh}
          onError={(text) => setNotice({ type: "error", text })}
        />
      ) : null}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-white px-4 sm:px-6 py-3 sm:py-4">
          <h3 className="font-display text-lg sm:text-xl font-bold text-navy">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 sm:p-2 hover:bg-muted cursor-pointer" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CreateUserDialog({
  availableRoles,
  canAssignRoles,
  isSuperAdmin,
  onClose,
  onSuccess,
  onPartial,
  onError,
}: {
  availableRoles: AdminRoleCode[];
  /** users.assign_role in the database (admin, super admin): other roles than registered_user. */
  canAssignRoles: boolean;
  /** Only a super admin may give admin / super_admin. */
  isSuperAdmin: boolean;
  onClose: () => void;
  onSuccess: (text: string) => void;
  /** Account created but something (a role, the profile) could not be saved. */
  onPartial: (text: string) => void;
  onError: (text: string) => void;
}) {
  const fn = useServerFn(createUser);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [organization, setOrganization] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<AdminRoleCode[]>([
    "registered_user",
  ]);
  const [emailConfirm, setEmailConfirm] = useState(true);
  // Per-field errors (same limits as the server), shown after the first attempt and
  // updated while typing. A duplicate e-mail comes back from the server.
  const [tried, setTried] = useState(false);
  const [emailTaken, setEmailTaken] = useState<{ email: string; msg: string } | null>(null);
  const allErrors = useMemo(() => {
    const e = createUserErrors({ displayName, email, password, organization, jobTitle, phone, roles: selectedRoles });
    if (!e.email && emailTaken && emailTaken.email === email.trim().toLowerCase()) e.email = emailTaken.msg;
    return e;
  }, [displayName, email, password, organization, jobTitle, phone, selectedRoles, emailTaken]);
  const errors: Record<string, string> = tried ? allErrors : {};
  const cls = (k: string) => `input-admin${fieldErrorCls(errors[k])}`;

  function toggleRole(role: AdminRoleCode) {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  }

  const mutation = useMutation({
    mutationFn: () =>
      fn({
        data: {
          email,
          password,
          displayName,
          organization: organization.trim() || undefined,
          jobTitle: jobTitle.trim() || undefined,
          phone: phone.trim() || undefined,
          roles: selectedRoles,
          emailConfirm,
        },
      }),
    onSuccess: (result: any) => {
      const failed: Array<{ role: string; reason: string }> = result?.failedRoles ?? [];
      const created = `Akun ${result?.email ?? email} dibuat dengan peran: ${(result?.roles ?? []).join(", ")}.`;
      if (failed.length > 0 || result?.profileUpdateFailed) {
        // The account exists: close the dialog (no duplicate attempt) and say what is missing.
        const parts = [
          created,
          failed.length
            ? `Peran gagal diberikan: ${failed.map((f) => `${f.role} (${messageOf(new Error(f.reason))})`).join(", ")}. Atur lewat tombol peran pada akun ini.`
            : "",
          result?.profileUpdateFailed ? `Data profil belum tersimpan: ${result.profileUpdateFailed}.` : "",
        ];
        onPartial(parts.filter(Boolean).join(" "));
        return;
      }
      onSuccess(created);
    },
    onError: (error) => {
      const taken = emailTakenMessage(error instanceof Error ? error.message : "");
      if (taken) {
        setEmailTaken({ email: email.trim().toLowerCase(), msg: taken });
        setTried(true);
        setTimeout(() => focusField("email"), 60);
        return;
      }
      onError(messageOf(error));
    },
  });

  return (
    <Modal title="Create new user" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const keys = Object.keys(allErrors);
          if (keys.length) {
            setTried(true);
            setTimeout(() => focusField(keys[0]), 60);
            return;
          }
          mutation.mutate();
        }}
        className="space-y-4 p-4 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name *">
            <input
              required
              minLength={2}
              value={displayName}
              placeholder="e.g. Dr. Budi Santoso"
              onChange={(event) => setDisplayName(event.target.value)}
              className={cls("displayName")}
              data-field="displayName"
            />
            <FieldError msg={errors.displayName} />
          </Field>
          <Field label="Email address *">
            <input
              required
              type="email"
              value={email}
              placeholder="e.g. user@baruna.id"
              onChange={(event) => setEmail(event.target.value)}
              className={cls("email")}
              data-field="email"
            />
            <FieldError msg={errors.email} />
          </Field>
        </div>

        <Field label="Password * (min. 8 characters)">
          <input
            required
            type="password"
            minLength={8}
            value={password}
            placeholder="••••••••"
            onChange={(event) => setPassword(event.target.value)}
            className={cls("password")}
              data-field="password"
          />
          <FieldError msg={errors.password} />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Institution / Organization">
            <input
              value={organization}
              placeholder="e.g. BRIN / KKP"
              onChange={(event) => setOrganization(event.target.value)}
              className={cls("organization")}
              data-field="organization"
            />
            <FieldError msg={errors.organization} />
          </Field>
          <Field label="Job title / Position">
            <input
              value={jobTitle}
              placeholder="e.g. Researcher / Lecturer"
              onChange={(event) => setJobTitle(event.target.value)}
              className={cls("jobTitle")}
              data-field="jobTitle"
            />
            <FieldError msg={errors.jobTitle} />
          </Field>
          <Field label="Phone / WhatsApp">
            <input
              value={phone}
              placeholder="e.g. +62812345678"
              onChange={(event) => setPhone(event.target.value)}
              className={cls("phone")}
              data-field="phone"
            />
            <FieldError msg={errors.phone} />
          </Field>
        </div>

        <div>
          <label className="block text-sm font-medium text-navy">
            Assign Roles *
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Select one or more roles to be assigned to this user immediately.
          </p>
          {!canAssignRoles ? (
            <p className="mt-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
              Akun Anda hanya dapat membuat pengguna dengan peran Registered User. Peran lain diberikan oleh Admin.
            </p>
          ) : !isSuperAdmin ? (
            <p className="mt-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900">
              Peran <b>admin</b> dan <b>super_admin</b> hanya dapat diberikan oleh Super Admin.
            </p>
          ) : null}
          <div data-field="roles" className={`mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 max-h-44 overflow-y-auto p-1 border border-border/60 rounded-lg${fieldErrorCls(errors.roles)}`}>
            {availableRoles.map((role) => {
              const checked = selectedRoles.includes(role);
              const locked = (!canAssignRoles && role !== "registered_user") || (!isSuperAdmin && (role === "admin" || role === "super_admin"));
              return (
                <label
                  key={role}
                  title={locked ? (canAssignRoles ? "Hanya Super Admin yang dapat memberi peran ini" : "Akun Anda tidak berwenang memberi peran ini") : undefined}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    locked
                      ? "cursor-not-allowed border-border bg-slate-50 text-muted-foreground opacity-60"
                      : checked
                        ? "cursor-pointer border-marine bg-blue-50/70 text-marine"
                        : "cursor-pointer border-border bg-white text-foreground hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    onChange={() => toggleRole(role)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-marine focus:ring-marine"
                  />
                  <span>{role}</span>
                </label>
              );
            })}
          </div>
          <FieldError msg={errors.roles} />
        </div>

        <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium text-navy">
          <input
            type="checkbox"
            checked={emailConfirm}
            onChange={(e) => setEmailConfirm(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-marine focus:ring-marine"
          />
          <span>Auto-confirm email (user can sign in immediately without verification email)</span>
        </label>

        <FieldErrorSummary
          errors={errors}
          labels={CREATE_USER_LABELS}
          title={(n) => `Please fix ${n} field${n > 1 ? "s" : ""} marked in red (click to go to the field):`}
        />

        <Actions busy={mutation.isPending} onCancel={onClose} submit="Create user" />
      </form>
    </Modal>
  );
}

function InviteDialog({
  onClose,
  onSuccess,
  onError,
}: {
  onClose: () => void;
  onSuccess: (text: string) => void;
  onError: (text: string) => void;
}) {
  const fn = useServerFn(inviteUser);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const mutation = useMutation({
    mutationFn: () => fn({ data: { email, displayName } }),
    onSuccess: (result: any) => onSuccess(`Invitation sent to ${result?.email ?? email}.`),
    onError: (error) => onError(messageOf(error)),
  });
  return (
    <Modal title="Invite new user" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
        className="space-y-4 p-4 sm:p-6"
      >
        <Field label="Full name">
          <input
            required
            minLength={2}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            className="input-admin"
          />
        </Field>
        <Field label="Email address">
          <input
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="input-admin"
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          Supabase will email a secure invitation link. Roles can be assigned after the user is
          created.
        </p>
        <Actions busy={mutation.isPending} onCancel={onClose} submit="Send invitation" />
      </form>
    </Modal>
  );
}

function UserDialog({
  user,
  roles,
  access,
  onClose,
  onSuccess,
  onError,
}: {
  user: UserRow;
  roles: AdminRoleCode[];
  access: AdminAccess | undefined;
  onClose: () => void;
  onSuccess: (text: string) => void;
  onError: (text: string) => void;
}) {
  const queryClient = useQueryClient();
  const profileFn = useServerFn(updateUserProfile);
  const assignFn = useServerFn(assignUserRole);
  const revokeFn = useServerFn(revokeUserRole);
  const suspendFn = useServerFn(setUserSuspended);
  const historyFn = useServerFn(listUserAccessHistory);
  const [form, setForm] = useState({
    displayName: user.displayName || "Unnamed user",
    phone: user.phone ?? "",
    jobTitle: user.jobTitle ?? "",
    organization: user.organization ?? "",
  });
  const history = useQuery({
    queryKey: ["admin", "history", user.id],
    queryFn: () => historyFn({ data: { userId: user.id } }),
    enabled: Boolean(access?.canReadAudit),
  });
  const profileM = useMutation({
    mutationFn: () =>
      profileFn({
        data: {
          userId: user.id,
          displayName: form.displayName,
          phone: form.phone || null,
          jobTitle: form.jobTitle || null,
          organization: form.organization || null,
        },
      }),
    onSuccess: () => onSuccess("Profile updated."),
    onError: (error) => onError(messageOf(error)),
  });
  const updateRolesFn = useServerFn(updateUserRoles);

  const currentAssignedRoles = useMemo(
    () => (user.roles || []).map(roleCodeOf) as AdminRoleCode[],
    [user.roles],
  );
  const [selectedRoles, setSelectedRoles] = useState<AdminRoleCode[]>(currentAssignedRoles);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    highPrivilegeRoles: AdminRoleCode[];
  } | null>(null);

  useEffect(() => {
    setSelectedRoles((user.roles || []).map(roleCodeOf) as AdminRoleCode[]);
  }, [user.roles]);

  const addedRoles = useMemo(
    () => selectedRoles.filter((r) => !currentAssignedRoles.includes(r)),
    [selectedRoles, currentAssignedRoles],
  );

  const removedRoles = useMemo(
    () => currentAssignedRoles.filter((r) => !selectedRoles.includes(r)),
    [selectedRoles, currentAssignedRoles],
  );

  const hasRoleChanges = addedRoles.length > 0 || removedRoles.length > 0;

  const HIGH_PRIVILEGE_ROLES: AdminRoleCode[] = ["super_admin", "admin"];
  const touchedHighPrivilege = useMemo(
    () => [
      ...addedRoles.filter((r) => HIGH_PRIVILEGE_ROLES.includes(r)),
      ...removedRoles.filter((r) => HIGH_PRIVILEGE_ROLES.includes(r)),
    ],
    [addedRoles, removedRoles],
  );

  const updateRolesM = useMutation({
    mutationFn: () => updateRolesFn({ data: { userId: user.id, roles: selectedRoles } }),
    onSuccess: () => {
      onSuccess("Perubahan peran pengguna berhasil disimpan.");
      queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "history", user.id] });
    },
    onError: (error) => onError(messageOf(error)),
  });

  function handleSaveRoles() {
    if (!hasRoleChanges) return;
    if (selectedRoles.length === 0) {
      onError("Pengguna harus memiliki minimal satu peran aktif (misalnya: registered_user).");
      return;
    }
    if (touchedHighPrivilege.length > 0) {
      setConfirmDialog({
        open: true,
        highPrivilegeRoles: touchedHighPrivilege,
      });
      return;
    }
    updateRolesM.mutate();
  }

  const suspendM = useMutation({
    mutationFn: () => suspendFn({ data: { userId: user.id, suspended: user.isActive } }),
    onSuccess: () => onSuccess(user.isActive ? "User suspended." : "User reactivated."),
    onError: (error) => onError(messageOf(error)),
  });
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ["admin", "history", user.id] });
  }, [user.roles, user.isActive, queryClient, user.id]);
  return (
    <Modal title={user.displayName || user.email} onClose={onClose}>
      <div className="space-y-6 p-4 sm:p-6">
        <div className="rounded-xl bg-slate-50 p-4 text-xs">
          <p className="font-semibold text-navy">{user.email}</p>
          <p className="mt-1 font-mono text-muted-foreground">{user.id}</p>
          <p className="mt-2 text-muted-foreground">
            Created {formatDate(user.createdAt)} · Email confirmed{" "}
            {formatDate(user.emailConfirmedAt)}
          </p>
        </div>
        {access?.canUpdateUsers ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              profileM.mutate();
            }}
            className="space-y-3"
          >
            <SectionTitle icon={<UserRound className="h-4 w-4" />} text="Profile" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Full name">
                <input
                  required
                  minLength={2}
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  className="input-admin"
                />
              </Field>
              <Field label="Phone">
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="input-admin"
                />
              </Field>
              <Field label="Job title">
                <input
                  value={form.jobTitle}
                  onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                  className="input-admin"
                />
              </Field>
              <Field label="Organization">
                <input
                  value={form.organization}
                  onChange={(e) => setForm({ ...form, organization: e.target.value })}
                  className="input-admin"
                />
              </Field>
            </div>
            <button
              disabled={profileM.isPending}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              Save profile
            </button>
          </form>
        ) : null}
        {access?.canAssignRoles ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <SectionTitle icon={<Shield className="h-4 w-4" />} text="Roles & Hak Akses" />
              {hasRoleChanges && (
                <span className="text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
                  Ada perubahan belum disimpan
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Pilih satu atau beberapa peran staf. Anda dapat mencentang atau menghapus centang peran (misal: menambahkan reviewer atau publisher), lalu klik tombol <strong>Simpan Perubahan Peran</strong>.
            </p>
            <p className="text-xs text-muted-foreground">
              Peran <strong>expert</strong> terkunci: diberikan saat pendaftaran expert disetujui (bersama profil expert) dan dicabut lewat <strong>Arsip</strong> di menu persetujuan expert.
            </p>
            {!access?.isSuperAdmin ? (
              <p className="text-xs text-muted-foreground">
                Peran <strong>admin</strong> dan <strong>super_admin</strong> hanya dapat diubah oleh Super Admin (pengaman Slide 16: tidak ada admin yang bisa menaikkan kewenangannya sendiri).
              </p>
            ) : null}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {roles.map((role) => {
                const isSelected = selectedRoles.includes(role);
                const isOriginallyAssigned = currentAssignedRoles.includes(role);
                const isNewlyAdded = isSelected && !isOriginallyAssigned;
                const isNewlyRemoved = !isSelected && isOriginallyAssigned;
                const isHighPrivilege = HIGH_PRIVILEGE_ROLES.includes(role);
                const highLocked = isHighPrivilege && !access?.isSuperAdmin;
                const isLocked = isFlowManagedRole(role) || highLocked;

                return (
                  <label
                    key={role}
                    title={highLocked ? "Hanya Super Admin yang dapat memberi atau mencabut peran ini" : isLocked ? "Diatur lewat alur pendaftaran expert" : undefined}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm transition select-none ${
                      isLocked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                    } ${
                      isSelected
                        ? isHighPrivilege
                          ? "border-indigo-300 bg-indigo-50/70 text-indigo-950 font-medium"
                          : "border-marine bg-blue-50/70 text-marine font-medium"
                        : "border-border bg-white text-foreground hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-navy">{role}</span>
                      {isHighPrivilege && (
                        <span className="text-[9px] font-bold uppercase tracking-wider bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                          Admin Level
                        </span>
                      )}
                      {isLocked && (
                        <span className="text-[9px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          {highLocked ? "Khusus Super Admin" : "Lewat pendaftaran"}
                        </span>
                      )}
                      {isNewlyAdded && (
                        <span className="text-[9px] font-bold text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                          + Ditambahkan
                        </span>
                      )}
                      {isNewlyRemoved && (
                        <span className="text-[9px] font-bold text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded">
                          - Dihapus
                        </span>
                      )}
                    </div>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={updateRolesM.isPending || isLocked}
                      onChange={() => {
                        if (isLocked) return;
                        setSelectedRoles((prev) =>
                          prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
                        );
                      }}
                      className={`h-4 w-4 rounded border-slate-300 text-marine focus:ring-marine ${isLocked ? "cursor-not-allowed" : "cursor-pointer"}`}
                    />
                  </label>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-border/60">
              <div className="text-xs text-muted-foreground">
                {hasRoleChanges ? (
                  <span>
                    Rincian:{" "}
                    {addedRoles.length > 0 && (
                      <span className="text-emerald-700 font-semibold">+{addedRoles.join(", ")} </span>
                    )}
                    {removedRoles.length > 0 && (
                      <span className="text-rose-700 font-semibold">-{removedRoles.join(", ")}</span>
                    )}
                  </span>
                ) : (
                  <span>Tidak ada perubahan peran yang tertunda.</span>
                )}
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                {hasRoleChanges && (
                  <button
                    type="button"
                    onClick={() => setSelectedRoles(currentAssignedRoles)}
                    disabled={updateRolesM.isPending}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  disabled={!hasRoleChanges || updateRolesM.isPending}
                  onClick={handleSaveRoles}
                  className="rounded-lg bg-navy px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-navy-light disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  {updateRolesM.isPending ? "Menyimpan Peran…" : "Simpan Perubahan Peran"}
                </button>
              </div>
            </div>

            {confirmDialog?.open && (
              <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 p-4">
                <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
                  <div className="flex items-center gap-3 text-amber-600">
                    <div className="rounded-full bg-amber-100 p-2">
                      <AlertTriangle className="h-6 w-6" />
                    </div>
                    <h4 className="text-base font-bold text-navy">
                      Konfirmasi Perubahan Peran Administratif
                    </h4>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    Anda sedang melakukan perubahan pada peran tingkat tinggi:{" "}
                    <strong className="text-navy">{confirmDialog.highPrivilegeRoles.join(", ")}</strong> untuk akun{" "}
                    <span className="font-mono font-bold text-navy">{user.email}</span>.
                  </p>
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
                    Peran administratif memberikan wewenang penting untuk mengelola akun lain dan data platform BARUNA. Pastikan tindakan ini disengaja dan sesuai instruksi resmi.
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDialog(null)}
                      className="rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-slate-100"
                    >
                      Batal (Periksa Lagi)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDialog(null);
                        updateRolesM.mutate();
                      }}
                      className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-800"
                    >
                      Ya, Terapkan Peran Ini
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        ) : access ? (
          <section className="space-y-2">
            <SectionTitle icon={<Shield className="h-4 w-4" />} text="Roles & Hak Akses" />
            <p className="text-xs text-muted-foreground">
              Peran saat ini: <strong>{currentAssignedRoles.join(", ") || "—"}</strong>. Perubahan peran hanya dapat
              dilakukan oleh Admin.
            </p>
          </section>
        ) : null}
        {access?.canSuspendUsers ? (
          <section className="rounded-xl border border-red-100 bg-red-50/60 p-4">
            <SectionTitle icon={<Ban className="h-4 w-4" />} text="Account status" />
            <p className="mb-3 text-xs text-muted-foreground">
              Suspension blocks Supabase Auth sign-in and disables permission checks.
            </p>
            <button
              disabled={suspendM.isPending}
              onClick={() => suspendM.mutate()}
              className={`rounded-lg px-4 py-2 text-sm font-bold ${user.isActive ? "bg-red-600 text-white" : "bg-emerald-600 text-white"}`}
            >
              {user.isActive ? "Suspend user" : "Reactivate user"}
            </button>
          </section>
        ) : null}
        {access?.canReadAudit ? (
          <section>
            <SectionTitle icon={<Clock3 className="h-4 w-4" />} text="Access history" />
            {history.isLoading ? (
              <LinesSkeleton lines={3} label="Loading history…" />
            ) : null}
            <div className="space-y-2">
              {((history.data ?? []) as AdminAuditEvent[]).map((event) => (
                <div key={event.id} className="rounded-lg border border-border p-3">
                  <div className="flex justify-between gap-3">
                    <p className="text-sm font-semibold text-navy">
                      {event.event_type.replaceAll("_", " ")}
                    </p>
                    <time className="text-[11px] text-muted-foreground">
                      {formatDate(event.created_at)}
                    </time>
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                    Actor: {event.actor_id ?? "system"}
                  </p>
                </div>
              ))}
              {!history.isLoading && !(history.data ?? []).length ? (
                <p className="text-xs text-muted-foreground">No access changes recorded.</p>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium text-navy">
      {label}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}
function Actions({
  busy,
  onCancel,
  submit,
}: {
  busy: boolean;
  onCancel: () => void;
  submit: string;
}) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button
        type="button"
        onClick={onCancel}
        className="rounded-lg border border-border px-4 py-2 text-sm font-semibold"
      >
        Cancel
      </button>
      <button
        disabled={busy}
        className="rounded-lg bg-marine px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        {busy ? "Processing…" : submit}
      </button>
    </div>
  );
}
function SectionTitle({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <h4 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-navy">
      {icon}
      {text}
    </h4>
  );
}
