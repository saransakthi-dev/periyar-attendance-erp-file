import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Eye, RefreshCw } from "lucide-react";
import { QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fetchAdminMonitoring, fetchPeriodMatrix } from "@/features/attendance/attendanceApi";
import type { ClassSection, Course, Department, Semester } from "@/types/academics";
import type { AttendanceSession } from "@/types/attendance";
import type { Subject } from "@/types/timetable";

interface AdminMonitoringPanelProps {
  defaultDate: string;
  departments: Department[];
  courses: Course[];
  semesters: Semester[];
  classes: ClassSection[];
  subjects: Subject[];
  staffList: Array<{ id: string; employee_code: string; full_name: string }>;
  onInspectSession: (sess: AttendanceSession) => void;
}

export function AdminMonitoringPanel({
  defaultDate,
  departments,
  courses,
  semesters,
  classes,
  subjects,
  staffList,
  onInspectSession,
}: AdminMonitoringPanelProps) {
  const [filters, setFilters] = useState({
    date: defaultDate,
    department: "",
    course: "",
    semester: "",
    class_section: "",
    subject: "",
    staff: "",
    period_number: "",
    registration_number: "",
  });

  const monitoringQuery = useQuery({
    queryKey: ["admin-attendance-monitoring", filters],
    queryFn: () =>
      fetchAdminMonitoring({
        date: filters.date || undefined,
        department: filters.department || undefined,
        course: filters.course || undefined,
        semester: filters.semester || undefined,
        class_section: filters.class_section || undefined,
        subject: filters.subject || undefined,
        staff: filters.staff || undefined,
        period_number: filters.period_number ? Number(filters.period_number) : undefined,
        registration_number: filters.registration_number.trim() || undefined,
      }),
  });

  const effectiveMatrixClass = filters.class_section || classes[0]?.id || "";
  const matrixQuery = useQuery({
    queryKey: ["admin-monitoring-matrix", effectiveMatrixClass, filters.date || defaultDate],
    queryFn: () =>
      fetchPeriodMatrix({
        class_section: effectiveMatrixClass,
        date: filters.date || defaultDate || undefined,
      }),
    enabled: Boolean(effectiveMatrixClass),
  });

  const kpis = monitoringQuery.data?.kpis;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Admin Attendance Monitoring</CardTitle>
            <p className="text-xs text-muted-foreground">
              Monitor period-wise attendance across departments, courses, classes, subjects, staff, and students.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={monitoringQuery.isFetching}
            onClick={() => monitoringQuery.refetch()}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Input
              type="date"
              aria-label="Monitoring date"
              value={filters.date || defaultDate}
              onChange={(e) => setFilters({ ...filters, date: e.target.value })}
            />
            <select
              aria-label="Monitoring department"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.department}
              onChange={(e) => setFilters({ ...filters, department: e.target.value })}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Monitoring course"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.course}
              onChange={(e) => setFilters({ ...filters, course: e.target.value })}
            >
              <option value="">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Monitoring semester"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.semester}
              onChange={(e) => setFilters({ ...filters, semester: e.target.value })}
            >
              <option value="">All Semesters</option>
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Monitoring class"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.class_section}
              onChange={(e) => setFilters({ ...filters, class_section: e.target.value })}
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_code} {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Monitoring subject"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.subject}
              onChange={(e) => setFilters({ ...filters, subject: e.target.value })}
            >
              <option value="">All Subjects</option>
              {subjects.map((sb) => (
                <option key={sb.id} value={sb.id}>
                  {sb.code} — {sb.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Monitoring staff"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.staff}
              onChange={(e) => setFilters({ ...filters, staff: e.target.value })}
            >
              <option value="">All Staff</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.employee_code} — {st.full_name}
                </option>
              ))}
            </select>
            <Input
              type="number"
              min={1}
              max={20}
              aria-label="Monitoring period"
              placeholder="Period #"
              value={filters.period_number}
              onChange={(e) => setFilters({ ...filters, period_number: e.target.value })}
            />
            <Input
              aria-label="Monitoring student reg no"
              placeholder="Student reg no / name..."
              value={filters.registration_number}
              onChange={(e) => setFilters({ ...filters, registration_number: e.target.value })}
            />
          </div>

          {monitoringQuery.isError && (
            <QueryErrorAlert
              label="admin attendance monitoring"
              error={monitoringQuery.error}
              onRetry={() => monitoringQuery.refetch()}
              isFetching={monitoringQuery.isFetching}
            />
          )}

          {kpis && (
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4 lg:grid-cols-8">
              <div className="rounded border bg-white p-2.5">
                <p className="text-[#64748B]">Scheduled</p>
                <p className="text-lg font-bold text-[#0F172A]">{kpis.scheduled_periods}</p>
              </div>
              <div className="rounded border bg-white p-2.5">
                <p className="text-[#64748B]">Conducted</p>
                <p className="text-lg font-bold text-[#2563EB]">{kpis.conducted_periods}</p>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5">
                <p className="text-[#16A34A]">Submitted</p>
                <p className="text-lg font-bold text-[#16A34A]">{kpis.submitted_attendance}</p>
              </div>
              <div className="rounded border border-amber-200 bg-amber-50 p-2.5">
                <p className="text-[#D97706]">Pending</p>
                <p className="text-lg font-bold text-[#D97706]">{kpis.pending_attendance}</p>
              </div>
              <div className="rounded border bg-slate-100 p-2.5">
                <p className="text-[#64748B]">Cancelled</p>
                <p className="text-lg font-bold text-[#64748B]">{kpis.cancelled_periods}</p>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50 p-2.5">
                <p className="text-[#16A34A]">Present Recs</p>
                <p className="text-lg font-bold text-[#16A34A]">{kpis.present_records}</p>
              </div>
              <div className="rounded border border-rose-200 bg-rose-50 p-2.5">
                <p className="text-[#DC2626]">Absent Recs</p>
                <p className="text-lg font-bold text-[#DC2626]">{kpis.absent_records}</p>
              </div>
              <div className="rounded border border-rose-200 bg-rose-50 p-2.5">
                <p className="text-[#DC2626]">Low Alerts (&lt;75%)</p>
                <p className="text-lg font-bold text-[#DC2626]">{kpis.low_attendance_count}</p>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded border">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr className="border-b text-left text-[#64748B]">
                  <th className="px-3 py-2">Date / Period</th>
                  <th className="pr-3">Class &amp; Subject</th>
                  <th className="pr-3">Scheduled / Marked By</th>
                  <th className="pr-3">Counts</th>
                  <th className="pr-3">Methods</th>
                  <th className="pr-3">Submitted Time</th>
                  <th className="pr-3">Status</th>
                  <th className="pr-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {(monitoringQuery.data?.sessions || []).map((sess) => {
                  const corrTotal = sess.records.reduce(
                    (acc, r) => acc + r.correction_logs.length,
                    0
                  );
                  return (
                    <tr key={sess.id} className="border-b last:border-b-0">
                      <td className="px-3 py-2 font-medium">
                        {sess.academic_date} • P{sess.period_number} ({sess.start_time.slice(0, 5)})
                      </td>
                      <td className="pr-3">
                        <div className="font-semibold">{sess.class_section_label}</div>
                        <div className="text-[#64748B]">
                          {sess.subject_code} — {sess.subject_name}
                        </div>
                      </td>
                      <td className="pr-3">
                        <div>{sess.scheduled_staff_name}</div>
                        {sess.marked_by_name && (
                          <div className="text-[11px] text-[#64748B]">
                            Marked: {sess.marked_by_name}
                            {sess.summary.is_substituted ? " (Substitute)" : ""}
                          </div>
                        )}
                      </td>
                      <td className="pr-3">
                        <span className="font-semibold text-[#16A34A]">
                          {sess.summary.present}P
                        </span>{" "}
                        /{" "}
                        <span className="font-semibold text-[#DC2626]">
                          {sess.summary.absent}A
                        </span>
                        {sess.summary.od > 0 && (
                          <span className="ml-1 font-semibold text-[#7C3AED]">
                            / {sess.summary.od}OD
                          </span>
                        )}
                      </td>
                      <td className="pr-3 text-[11px]">
                        QR: {sess.summary.qr_count} • Manual: {sess.summary.manual_count}
                        {corrTotal > 0 && ` • Corr: ${corrTotal}`}
                      </td>
                      <td className="pr-3 text-[#64748B]">
                        {sess.submitted_at
                          ? sess.submitted_at.slice(0, 16).replace("T", " ")
                          : "—"}
                      </td>
                      <td className="pr-3 font-semibold">{sess.status}</td>
                      <td className="pr-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onInspectSession(sess)}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" /> Inspect
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {!monitoringQuery.isLoading &&
                  (monitoringQuery.data?.sessions || []).length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-muted-foreground">
                        No attendance sessions match the current filters.
                      </td>
                    </tr>
                  )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {(monitoringQuery.data?.low_attendance_alerts || []).length > 0 && (
        <Card className="border-rose-200">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm text-[#DC2626]">
              <AlertTriangle className="h-4 w-4" /> Low Attendance Alerts (&lt;75%)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            {monitoringQuery.data!.low_attendance_alerts.map((al) => (
              <div
                key={al.registration_number}
                className="flex items-center justify-between rounded border border-rose-200 bg-rose-50/50 p-2"
              >
                <div>
                  <p className="font-semibold">{al.full_name}</p>
                  <p className="text-[#64748B]">
                    {al.registration_number} ({al.present}/{al.conducted})
                  </p>
                </div>
                <span className="font-bold text-[#DC2626]">{al.percentage}%</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {matrixQuery.data && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 text-[#2563EB]" /> Daily Class Attendance Matrix (
              {matrixQuery.data.class_section_label || "Class"} — {matrixQuery.data.date})
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr className="border-b text-left text-[#64748B]">
                  <th className="px-3 py-2">Register Number</th>
                  <th className="pr-3">Student</th>
                  {matrixQuery.data.periods.map((p) => (
                    <th key={p.period_number} className="px-2 py-2 text-center">
                      {p.label} {p.subject_code ? `(${p.subject_code})` : ""}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrixQuery.data.rows.map((r) => (
                  <tr key={r.student_enrollment} className="border-b last:border-b-0">
                    <td className="px-3 py-2 font-mono font-semibold">{r.registration_number}</td>
                    <td className="pr-3">{r.full_name}</td>
                    {matrixQuery.data!.periods.map((p) => (
                      <td key={p.period_number} className="px-2 py-2 text-center font-semibold">
                        {r.cells[p.period_number] ?? "-"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
