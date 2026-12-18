import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { listNotifications, markNotificationRead } from "@/features/reports/reportsApi";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/auth";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  {
    label: "Academics Setup",
    to: "/academics",
    icon: GraduationCap,
    roles: ["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"],
  },
  {
    label: "Staff Directory",
    to: "/staff",
    icon: Users,
    roles: ["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"],
  },
  {
    label: "Students & Enrollments",
    to: "/students",
    icon: FileSpreadsheet,
  },
  {
    label: "Subjects & Assignments",
    to: "/subjects",
    icon: BookOpen,
  },
  {
    label: "Timetable",
    to: "/timetable",
    icon: Calendar,
  },
  {
    label: "Attendance",
    to: "/attendance",
    icon: ClipboardCheck,
  },
  {
    label: "Leaves & Holidays",
    to: "/leaves",
    icon: CalendarClock,
  },
  {
    label: "Rules Engine",
    to: "/rules",
    icon: ShieldCheck,
    roles: ["SUPER_ADMIN", "UNIVERSITY_ADMIN"],
  },
  {
    label: "Internal Assessment",
    to: "/assessments",
    icon: BookOpen,
  },
  {
    label: "Reports & Exports",
    to: "/reports",
    icon: BarChart3,
  },
  {
    label: "Audit Logs",
    to: "/audit-logs",
    icon: History,
    roles: ["SUPER_ADMIN", "UNIVERSITY_ADMIN"],
  },
  {
    label: "Users & Roles",
    to: "/users",
    icon: Users,
    roles: ["SUPER_ADMIN", "UNIVERSITY_ADMIN"],
  },
  {
    label: "Notifications",
    to: "/notifications",
    icon: Bell,
  },
];

const STAFF_NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  { label: "My Classes", to: "/timetable?view=classes", icon: GraduationCap },
  { label: "My Students", to: "/students", icon: Users },
  { label: "My Subjects", to: "/subjects", icon: BookOpen },
  { label: "My Timetable", to: "/timetable", icon: Calendar },
  { label: "Mark Attendance", to: "/attendance", icon: ClipboardCheck },
  { label: "Attendance History", to: "/attendance?view=history", icon: History },
  { label: "Leave and Substitution", to: "/leaves", icon: CalendarClock },
  { label: "Internal Assessment", to: "/assessments", icon: FileSpreadsheet },
  { label: "My Reports", to: "/reports", icon: BarChart3 },
  { label: "Notifications", to: "/notifications", icon: Bell },
  { label: "My Profile", to: "/profile", icon: UserCircle },
];

const BREADCRUMB_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  academics: "Academics Setup",
  staff: "Staff Directory",
  students: "Students & Enrollments",
  import: "Excel Import",
  subjects: "Subjects & Assignments",
  timetable: "Timetable",
  attendance: "Attendance",
  leaves: "Leaves & Substitutions",
  rules: "Rules Engine",
  assessments: "Internal Assessment",
  reports: "Reports & Exports",
  "audit-logs": "Audit Logs",
  users: "Users & Roles",
  notifications: "Notifications",
  profile: "My Profile",
  unauthorized: "Unauthorized",
};

export function DashboardLayout() {
  const { user, hasAnyRole, logout } = useAuth();
  const qc = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const isAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"]);

  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: listNotifications,
    staleTime: 60 * 1000,
  });
  const markReadMut = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unreadCount = (notifications.data || []).filter((n) => !n.is_read).length;

  const visibleNav = useMemo(() => {
    if (!isAdmin) return STAFF_NAV_ITEMS;
    return ADMIN_NAV_ITEMS.filter((item) => !item.roles || hasAnyRole(item.roles));
  }, [isAdmin, hasAnyRole]);

  const breadcrumbs = useMemo(() => {
    const parts = location.pathname.split("/").filter(Boolean);
    return parts.map((seg, idx) => ({
      label: BREADCRUMB_LABELS[seg] || seg,
      to: `/${parts.slice(0, idx + 1).join("/")}`,
    }));
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const isLinkActive = (to: string) => {
    const [path, query] = to.split("?");
    if (query) {
      return location.pathname === path && location.search === `?${query}`;
    }
    return (
      location.pathname.startsWith(path) &&
      (!location.search || !visibleNav.some((item) => item.to === `${path}${location.search}`))
    );
  };

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex flex-1 flex-col justify-between gap-4 p-3">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/periyar-logo.jpg"
              alt="Periyar University Logo"
              className="h-9 w-9 shrink-0 rounded-full bg-white object-contain p-0.5 ring-1 ring-white/20"
            />
            {!isCompact && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight text-white">
                  Periyar University
                </p>
                <p className="truncate text-[11px] font-medium text-slate-300">
                  Academic &amp; Attendance ERP
                </p>
              </div>
            )}
          </div>
          {mobileOpen && (
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/10 md:hidden"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
            >
              <X className="h-5 w-5" />
            </Button>
          )}
        </div>

        <nav className="space-y-1" aria-label="Main Navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = isLinkActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                title={isCompact ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                  isCompact && "justify-center px-2",
                  active
                    ? "bg-[#2563EB] text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!isCompact && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 pt-3">
        {!isCompact && (
          <Link
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className="mb-2 block rounded-md px-2 py-1.5 transition-colors hover:bg-white/10"
          >
            <p className="truncate text-sm font-semibold text-white">{user?.full_name}</p>
            <p className="truncate text-xs text-slate-300">{user?.email}</p>
            <p className="mt-0.5 text-[11px] font-medium text-blue-300">Profile &amp; Password</p>
          </Link>
        )}
        <Button
          variant="ghost"
          size="sm"
          title="Sign Out"
          className={cn(
            "w-full gap-2 border border-white/15 text-slate-200 hover:bg-white/10 hover:text-white",
            isCompact ? "justify-center px-2" : "justify-start"
          )}
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!isCompact && <span>Sign Out</span>}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8FAFC] print:block print:h-auto print:overflow-visible">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary sidebar"
        className={cn(
          "hidden h-full shrink-0 flex-col overflow-y-auto bg-[#0F172A] text-white transition-all duration-200 md:flex print:hidden",
          collapsed ? "w-16" : "w-64"
        )}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden print:hidden">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile sidebar"
            className="relative z-10 flex h-full w-64 flex-col overflow-y-auto bg-[#0F172A] text-white shadow-xl"
          >
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#E2E8F0] bg-white px-4 md:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hidden md:inline-flex"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed((c) => !c)}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-slate-600" />
              ) : (
                <PanelLeftClose className="h-4 w-4 text-slate-600" />
              )}
            </Button>

            {/* Breadcrumbs */}
            <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs sm:flex">
              <Link to="/dashboard" className="font-medium text-[#64748B] hover:text-[#0F172A]">
                Periyar University
              </Link>
              {breadcrumbs.map((bc, idx) => (
                <span key={bc.to} className="flex items-center gap-1">
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  {idx === breadcrumbs.length - 1 ? (
                    <span className="font-semibold text-[#0F172A]">{bc.label}</span>
                  ) : (
                    <Link to={bc.to} className="text-[#64748B] hover:text-[#0F172A]">
                      {bc.label}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
            <span className="truncate text-xs font-bold text-[#0F172A] sm:hidden">
              Periyar University
            </span>
          </div>

          <div className="relative flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() => {
                setNotifOpen((o) => !o);
                setProfileMenuOpen(false);
              }}
              className="relative"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#DC2626] text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Button>

            {notifOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  aria-hidden="true"
                  onClick={() => setNotifOpen(false)}
                />
                <div className="absolute right-0 top-11 z-40 w-80 rounded-lg border bg-card p-3 shadow-lg">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">
                      Notifications
                    </p>
                    <Link
                      to="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
                    {(notifications.data || []).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded border p-2 ${n.is_read ? "opacity-60" : "bg-primary/5"}`}
                      >
                        <div className="flex justify-between font-semibold">
                          <span>{n.title}</span>
                          {!n.is_read && (
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => markReadMut.mutate(n.id)}
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-muted-foreground">{n.message}</p>
                      </div>
                    ))}
                    {(notifications.data || []).length === 0 && (
                      <p className="py-3 text-center text-muted-foreground">No notifications.</p>
                    )}
                  </div>
                </div>
              </>
            )}

            {user?.roles.map((role) => (
              <span
                key={role}
                className="hidden rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#2563EB] sm:inline-flex"
              >
                {role.replace(/_/g, " ")}
              </span>
            ))}

            <div className="relative">
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => {
                  setProfileMenuOpen((p) => !p);
                  setNotifOpen(false);
                }}
              >
                <UserCircle className="h-4 w-4 text-[#2563EB]" />
                <span className="hidden max-w-[120px] truncate md:inline">{user?.full_name}</span>
              </Button>
              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    aria-hidden="true"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-10 z-40 w-52 rounded-lg border bg-card p-2 text-xs shadow-lg">
                    <div className="border-b px-2 py-1.5">
                      <p className="truncate font-semibold">{user?.full_name}</p>
                      <p className="truncate text-muted-foreground">{user?.username}</p>
                    </div>
                    <Link
                      to="/profile"
                      onClick={() => setProfileMenuOpen(false)}
                      className="mt-1 block rounded px-2 py-1.5 hover:bg-accent"
                    >
                      My Profile &amp; Password
                    </Link>
                    <Link
                      to="/notifications"
                      onClick={() => setProfileMenuOpen(false)}
                      className="block rounded px-2 py-1.5 hover:bg-accent"
                    >
                      Notifications
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="mt-1 block w-full rounded px-2 py-1.5 text-left text-destructive hover:bg-destructive/10"
                    >
                      Sign Out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6 print:overflow-visible print:p-0">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
