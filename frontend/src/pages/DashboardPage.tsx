import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  GraduationCap,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchDashboardSummary } from "@/features/reports/reportsApi";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getStaffPeriodStatusMeta(row: {
  attendance_status: string;
  is_substitute?: boolean;
  start_time: string;
  end_time: string;
  current_time?: string;
}) {
  if (row.attendance_status === "LOCKED" || row.attendance_status === "SUBMITTED") {
    return {
      label: "Completed",
      badgeClass: "bg-emerald-50 text-[#16A34A] border-emerald-200",
      actionLabel: "View Attendance",
    };
  }
  if (row.attendance_status === "CANCELLED") {
    return {
      label: "Cancelled",
      badgeClass: "bg-rose-50 text-[#DC2626] border-rose-200",
      actionLabel: "View Attendance",
    };
  }
  if (row.attendance_status === "PENDING") {
    return {
      label: "In Progress",
      badgeClass: "bg-amber-50 text-[#D97706] border-amber-200",
      actionLabel: "Continue Attendance",
    };
  }
  if (row.is_substitute) {
    return {
      label: "Substitution",
      badgeClass: "bg-purple-50 text-[#7C3AED] border-purple-200",
      actionLabel: "Mark Attendance",
    };
  }
  const nowHhMm = row.current_time || "";
  if (nowHhMm && row.start_time > nowHhMm) {
    return {
      label: "Upcoming",
      badgeClass: "bg-slate-100 text-[#64748B] border-slate-200",
      actionLabel: "Mark Attendance",
    };
  }
  return {
    label: "Available",
    badgeClass: "bg-blue-50 text-[#2563EB] border-blue-200",
    actionLabel: "Mark Attendance",
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const dash = useQuery({ queryKey: ["dashboard-summary"], queryFn: fetchDashboardSummary });
  const [trendMode, setTrendMode] = useState<"daily" | "weekly" | "monthly">("daily");
  const [clockTime, setClockTime] = useState(() =>
    new Date().toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockTime(
        new Date().toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      );
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const data = dash.data;

  if (dash.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <QueryErrorAlert
          label="dashboard summary"
          error={dash.error}
          onRetry={() => dash.refetch()}
          isFetching={dash.isFetching}
        />
      </div>
    );
  }

  if (data?.role_view === "STAFF") {
    const sp = data.staff_profile;
    const hasAssignments =
      data.assigned_classes_count > 0 ||
      data.assigned_subjects_count > 0 ||
      data.todays_timetable.length > 0;

    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 rounded-lg border border-[#E2E8F0] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#2563EB]">
              Teaching Staff Workspace
            </p>
            <h1 className="text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
              Welcome, {user?.full_name}
            </h1>
            <p className="mt-0.5 text-xs text-[#64748B]">
              {sp
                ? `${sp.employee_code} • ${sp.designation} • ${sp.department_name} (${sp.university_name})`
                : "Active Teaching Staff"}
              {sp?.current_academic_year ? ` • AY ${sp.current_academic_year}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 rounded-md border bg-[#F8FAFC] px-2.5 py-1 font-medium text-[#0F172A]">
              <Calendar className="h-3.5 w-3.5 text-[#2563EB]" />
              {data.date}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border bg-[#F8FAFC] px-2.5 py-1 font-medium text-[#0F172A]">
              <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
              {clockTime} (IST)
            </span>
          </div>
        </div>

        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          <Card>
            <CardHeader className="pb-1 pt-3">
              <CardTitle className="text-xs font-medium text-[#64748B]">My Classes</CardTitle>
            </CardHeader>
            <CardContent className="pb-3">
              <p className="text-2xl font-bold text-[#0F172A]">{data.assigned_classes_count}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 pt-3">
              <CardTitle className="text-xs font-medium text-[#64748B]">My Subjects</CardTitle>
            </CardHeader>
            <CardContent className="pb-3">
              <p className="text-2xl font-bold text-[#0F172A]">{data.assigned_subjects_count}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 pt-3">
              <CardTitle className="text-xs font-medium text-[#64748B]">Today&apos;s Periods</CardTitle>
            </CardHeader>
            <CardContent className="pb-3">
              <p className="text-2xl font-bold text-[#2563EB]">
                {data.todays_periods_count ?? data.todays_timetable.length}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 pt-3">
              <CardTitle className="text-xs font-medium text-[#64748B]">Completed Attendance</CardTitle>
            </CardHeader>
            <CardContent className="pb-3">
              <p className="text-2xl font-bold text-[#16A34A]">
                {data.completed_attendance_count ?? 0}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1 pt-3">
              <CardTitle className="text-xs font-medium text-[#64748B]">Pending Attendance</CardTitle>
            </CardHeader>
            <CardContent className="pb-3">
              <p className="text-2xl font-bold text-[#D97706]">
                {data.pending_attendance_count ?? data.attendance_tasks.length}
              </p>
            </CardContent>
          </Card>
        </div>

        {!hasAssignments ? (
          <Card className="border-amber-200 bg-amber-50/40">
            <CardContent className="py-8 text-center">
              <BookOpen className="mx-auto h-8 w-8 text-[#D97706]" />
              <p className="mt-2 text-sm font-semibold text-[#0F172A]">
                No classes have been assigned to you yet. Please contact your department administrator.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">TODAY&apos;S CLASS SCHEDULE</CardTitle>
                <p className="text-xs text-[#64748B]">
                  Select an assigned period to mark or review attendance.
                </p>
              </div>
              <Link to="/attendance">
                <Button size="sm" variant="outline">
                  Open Attendance Workspace
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-[#64748B]">
                    <th className="py-2 pr-3">Period</th>
                    <th className="pr-3">Time</th>
                    <th className="pr-3">Course / Sem</th>
                    <th className="pr-3">Class</th>
                    <th className="pr-3">Subject</th>
                    <th className="pr-3">Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.todays_timetable.map((t) => {
                    const meta = getStaffPeriodStatusMeta({
                      ...t,
                      current_time: data.current_time,
                    });
                    const attUrl = `/attendance?timetable_session=${encodeURIComponent(
                      t.timetable_session_id
                    )}&date=${encodeURIComponent(data.date)}`;
                    return (
                      <tr key={t.timetable_session_id} className="border-b last:border-b-0">
                        <td className="py-2.5 pr-3 font-semibold">P{t.period_number}</td>
                        <td className="pr-3 whitespace-nowrap text-xs text-[#64748B]">
                          {t.start_time}–{t.end_time}
                        </td>
                        <td className="pr-3 text-xs">
                          <div>{t.course_name || "—"}</div>
                          <div className="text-[#64748B]">{t.semester_name || ""}</div>
                        </td>
                        <td className="pr-3 font-medium">{t.class_section}</td>
                        <td className="pr-3">
                          <div className="font-medium">{t.subject_code}</div>
                          <div className="text-xs text-[#64748B]">{t.subject_name}</div>
                        </td>
                        <td className="pr-3">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-1.5">
                            <Link to={attUrl}>
                              <Button
                                size="sm"
                                variant={
                                  meta.label === "Completed" || meta.label === "Cancelled"
                                    ? "outline"
                                    : "default"
                                }
                              >
                                {meta.actionLabel}
                              </Button>
                            </Link>
                            <Link to="/students">
                              <Button size="sm" variant="ghost">
                                View Students
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {data.todays_timetable.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-sm text-[#64748B]">
                        {data.schedule_diagnostics?.message || "No classes scheduled for today."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Upcoming Weekly Classes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {(data.upcoming_classes || []).map((uc, idx) => (
                <div key={idx} className="flex items-center justify-between rounded border p-2">
                  <div>
                    <p className="font-semibold">
                      {WEEKDAYS[uc.day_of_week] ?? ""} P{uc.period_number} ({uc.start_time}–{uc.end_time})
                    </p>
                    <p className="text-[#64748B]">
                      {uc.class_section} • {uc.subject_code}
                    </p>
                  </div>
                </div>
              ))}
              {(data.upcoming_classes || []).length === 0 && (
                <p className="text-[#64748B]">No upcoming classes scheduled.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Recent Attendance Activity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {(data.recent_attendance_activity || []).map((ra) => (
                <div key={ra.id} className="flex items-center justify-between rounded border p-2">
                  <div>
                    <p className="font-semibold">
                      {ra.academic_date} • P{ra.period_number} ({ra.subject_code})
                    </p>
                    <p className="text-[#64748B]">
                      {ra.class_section} • {ra.present_count}/{ra.total_count} present
                    </p>
                  </div>
                  <span className="font-semibold text-[#16A34A]">{ra.status}</span>
                </div>
              ))}
              {(data.recent_attendance_activity || []).length === 0 && (
                <p className="text-[#64748B]">No attendance sessions recorded yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Leaves, Holidays &amp; Notifications
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <p className="mb-1 font-semibold uppercase text-[#64748B]">Recent Leaves</p>
                {data.my_leaves.slice(0, 3).map((l) => (
                  <p key={l.id} className="border-b py-1">
                    {l.start_date} to {l.end_date} — <strong>{l.status}</strong>
                  </p>
                ))}
                {data.my_leaves.length === 0 && <p className="text-[#64748B]">No leave requests.</p>}
              </div>
              <div>
                <p className="mb-1 font-semibold uppercase text-[#64748B]">Upcoming Holidays</p>
                {(data.upcoming_holidays || []).slice(0, 3).map((h) => (
                  <p key={h.id} className="border-b py-1">
                    {h.date} — {h.title}
                  </p>
                ))}
                {(data.upcoming_holidays || []).length === 0 && (
                  <p className="text-[#64748B]">No upcoming holidays.</p>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Link to="/attendance">
                  <Button size="sm" variant="outline">
                    Mark Attendance
                  </Button>
                </Link>
                <Link to="/leaves">
                  <Button size="sm" variant="outline">
                    Apply Leave
                  </Button>
                </Link>
                <Link to="/reports">
                  <Button size="sm" variant="outline">
                    My Reports
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // Admin Dashboard
  const admin = data?.role_view === "ADMIN" ? data : undefined;
  const trendData =
    trendMode === "daily"
      ? (admin?.daily_trend || []).map((d) => ({ label: d.date.slice(5), percentage: d.percentage }))
      : trendMode === "weekly"
        ? (admin?.weekly_trend || []).map((w) => ({ label: w.week.slice(5), percentage: w.percentage }))
        : (admin?.monthly_trend || []).map((m) => ({ label: m.month, percentage: m.percentage }));

  const shortageColors = ["#DC2626", "#D97706", "#16A34A"];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            University Administration Dashboard
          </h1>
          <p className="text-xs text-[#64748B]">
            {dash.isLoading && !admin
              ? "Loading live university metrics..."
              : `Periyar University • Live operational overview — ${admin?.date ?? "Today"} (Asia/Kolkata)`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/staff">
            <Button size="sm" variant="outline">
              <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Add Staff
            </Button>
          </Link>
          <Link to="/students">
            <Button size="sm" variant="outline">
              <GraduationCap className="mr-1.5 h-3.5 w-3.5" /> Add Student
            </Button>
          </Link>
          <Link to="/subjects">
            <Button size="sm" variant="outline">
              <BookOpen className="mr-1.5 h-3.5 w-3.5" /> Create Subject
            </Button>
          </Link>
          <Link to="/timetable">
            <Button size="sm" variant="outline">
              <CalendarPlus className="mr-1.5 h-3.5 w-3.5" /> Create Timetable
            </Button>
          </Link>
          <Link to="/attendance">
            <Button size="sm" variant="outline">
              <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" /> View Attendance
            </Button>
          </Link>
          <Link to="/reports">
            <Button size="sm">
              <FileText className="mr-1.5 h-3.5 w-3.5" /> Generate Report
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Row 1: Academic & People Counts */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Total Students</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">{admin?.total_students ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Total Teaching Staff</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">{admin?.total_staff ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Total Departments</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">{admin?.total_departments ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Total Courses</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">{admin?.total_courses ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Total Subjects</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">{admin?.total_subjects ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Total Classes</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">{admin?.active_classes ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      {/* KPI Row 2: Live Attendance & Approvals */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Today&apos;s Scheduled</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold text-[#2563EB]">{admin?.todays_scheduled_sessions ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Completed / Pending</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold">
              <span className="text-[#16A34A]">{admin?.completed_attendance_sessions ?? 0}</span>
              {" / "}
              <span className="text-[#D97706]">{admin?.pending_attendance_sessions ?? 0}</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Today&apos;s Present (Records)</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold text-[#16A34A]">{admin?.todays_present_records ?? 0}</p>
            <p className="text-[11px] text-[#64748B]">
              {admin?.todays_unique_present_students ?? 0} unique students
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Today&apos;s Absent (Records)</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold text-[#DC2626]">{admin?.todays_absent_records ?? 0}</p>
            <p className="text-[11px] text-[#64748B]">
              {admin?.todays_unique_absent_students ?? 0} unique students
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Overall Attendance %</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold text-[#0F172A]">{admin?.attendance_percentage ?? 0}%</p>
            <p className="text-[11px] text-[#64748B]">Student-period records</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1 pt-3">
            <CardTitle className="text-xs font-medium text-[#64748B]">Pending Leave / Corr</CardTitle>
          </CardHeader>
          <CardContent className="pb-3">
            <p className="text-2xl font-bold text-[#D97706]">
              {admin?.pending_leave_requests ?? 0} / {admin?.pending_correction_requests ?? 0}
            </p>
            <p className="text-[11px] text-[#64748B]">
              Sub: {admin?.pending_substitute_requests ?? 0} • Enroll: {admin?.pending_enrollment_requests ?? 0}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <BarChart3 className="h-4 w-4 text-[#2563EB]" /> Attendance Trend (%)
            </CardTitle>
            <div className="flex gap-1">
              {(["daily", "weekly", "monthly"] as const).map((m) => (
                <Button
                  key={m}
                  size="sm"
                  variant={trendMode === m ? "default" : "outline"}
                  className="h-7 px-2 text-xs capitalize"
                  onClick={() => setTrendMode(m)}
                >
                  {m}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="h-56">
            {trendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                No submitted attendance records yet for trend analysis.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="percentage" stroke="#2563EB" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <Users className="h-4 w-4 text-[#7C3AED]" /> Attendance Shortage Distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            {(admin?.shortage_distribution || []).every((s) => s.count === 0) ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                No student attendance data recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={admin?.shortage_distribution || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {(admin?.shortage_distribution || []).map((_, idx) => (
                      <Cell key={idx} fill={shortageColors[idx % shortageColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Class-wise & Subject-wise Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Class-wise Attendance (%)</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            {(admin?.class_wise_attendance || []).length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                No class attendance records yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={admin?.class_wise_attendance || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="class_section" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="percentage" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Subject-wise Attendance (%)</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            {(admin?.subject_wise_attendance || []).length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                No subject attendance records yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={admin?.subject_wise_attendance || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="subject" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="percentage" fill="#16A34A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Sections */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 text-[#16A34A]" /> Today&apos;s Attendance Sessions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(admin?.todays_timetable || []).map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded border p-2">
                <div>
                  <p className="font-semibold">
                    P{s.period_number} • {s.class_section} ({s.subject_code})
                  </p>
                  <p className="text-[#64748B]">
                    {s.staff_name} • {s.start_time}–{s.end_time}
                  </p>
                </div>
                <span className="font-semibold">{s.status}</span>
              </div>
            ))}
            {(admin?.todays_timetable || []).length === 0 && (
              <p className="text-[#64748B]">No sessions opened today.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 text-[#DC2626]" /> Low Attendance Alerts (&lt;75%)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(admin?.low_attendance_alerts || []).map((st) => (
              <div
                key={st.registration_number}
                className="flex items-center justify-between rounded border border-rose-200 bg-rose-50/50 p-2"
              >
                <div>
                  <p className="font-semibold">{st.full_name}</p>
                  <p className="text-[#64748B]">{st.registration_number}</p>
                </div>
                <span className="font-bold text-[#DC2626]">{st.percentage}%</span>
              </div>
            ))}
            {(admin?.low_attendance_alerts || []).length === 0 && (
              <p className="text-[#64748B]">No low-attendance alerts currently.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Recent Activity &amp; Holidays</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div>
              <p className="mb-1 font-semibold uppercase text-[#64748B]">Recent Audit Events</p>
              {(admin?.recent_audit_activity || []).slice(0, 5).map((a) => (
                <div key={a.id} className="flex justify-between border-b py-1">
                  <span>
                    <strong>{a.action}</strong> {a.entity_type}
                  </span>
                  <span className="text-[#64748B]">{a.actor}</span>
                </div>
              ))}
              {(admin?.recent_audit_activity || []).length === 0 && (
                <p className="text-[#64748B]">No audit events yet.</p>
              )}
            </div>
            <div>
              <p className="mb-1 font-semibold uppercase text-[#64748B]">Upcoming Holidays</p>
              {(admin?.upcoming_holidays || []).map((h) => (
                <div key={h.id} className="flex justify-between border-b py-1">
                  <span>{h.title}</span>
                  <span className="text-[#64748B]">{h.date}</span>
                </div>
              ))}
              {(admin?.upcoming_holidays || []).length === 0 && (
                <p className="text-[#64748B]">No upcoming holidays.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
