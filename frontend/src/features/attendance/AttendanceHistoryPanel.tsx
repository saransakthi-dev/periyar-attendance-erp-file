import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, Grid3X3 } from "lucide-react";
import { QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination";
import { fetchPeriodMatrix } from "@/features/attendance/attendanceApi";
import { exportReportFile } from "@/features/reports/reportsApi";
import { extractApiErrorMessage } from "@/services/api";
import type { PaginatedResponse } from "@/types/academics";
import type { AttendanceSession } from "@/types/attendance";
import type { ClassSection, Course, Semester } from "@/types/academics";
import type { Subject } from "@/types/timetable";

interface AttendanceHistoryPanelProps {
  title: string;
  isAdmin: boolean;
  draftsOnly?: boolean;
  sessionsData?: PaginatedResponse<AttendanceSession>;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  onRetry: () => void;
  page: number;
  onPageChange: (p: number) => void;
  filters: {
    status: string;
    course: string;
    semester: string;
    class_section: string;
    subject: string;
    start_date: string;
    end_date: string;
    period_number: string;
    registration_number: string;
  };
  onFiltersChange: (next: AttendanceHistoryPanelProps["filters"]) => void;
  courses: Course[];
  semesters: Semester[];
  classes: ClassSection[];
  subjects: Subject[];
  onOpenSession: (sess: AttendanceSession) => void;
  defaultMatrixDate: string;
}

export function AttendanceHistoryPanel({
  title,
  isAdmin,
  draftsOnly,
  sessionsData,
  isLoading,
  isError,
  error,
  isFetching,
  onRetry,
  page,
  onPageChange,
  filters,
  onFiltersChange,
  courses,
  semesters,
  classes,
  subjects,
  onOpenSession,
  defaultMatrixDate,
}: AttendanceHistoryPanelProps) {
  const [exportErr, setExportErr] = useState<string | null>(null);
  const [matrixClass, setMatrixClass] = useState(filters.class_section || classes[0]?.id || "");
  const [matrixDate, setMatrixDate] = useState(filters.start_date || defaultMatrixDate);

  const effectiveMatrixClass = matrixClass || classes[0]?.id || "";
  const effectiveMatrixDate = matrixDate || defaultMatrixDate;

  const matrixQuery = useQuery({
    queryKey: ["period-matrix", effectiveMatrixClass, effectiveMatrixDate],
    queryFn: () =>
      fetchPeriodMatrix({
        class_section: effectiveMatrixClass,
        date: effectiveMatrixDate || undefined,
      }),
    enabled: Boolean(effectiveMatrixClass) && !draftsOnly,
  });

  const handleExport = async (fmt: "pdf" | "xlsx") => {
    setExportErr(null);
    try {
      const params: Record<string, string> = { type: "period_wise_attendance" };
      if (filters.course) params.course = filters.course;
      if (filters.semester) params.semester = filters.semester;
      if (filters.class_section) params.class_section = filters.class_section;
      if (filters.subject) params.subject = filters.subject;
      if (filters.start_date) params.start_date = filters.start_date;
      if (filters.end_date) params.end_date = filters.end_date;

      const blob = await exportReportFile(params, fmt);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance_history.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportErr(extractApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              {title} ({sessionsData?.count ?? 0})
            </CardTitle>
            {!draftsOnly && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => handleExport("xlsx")}>
                  <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Export Excel
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleExport("pdf")}>
                  <FileText className="mr-1.5 h-3.5 w-3.5" /> Download PDF
                </Button>
              </div>
            )}
          </div>

          {exportErr && (
            <p role="alert" className="rounded border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
              {exportErr}
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Input
              type="date"
              aria-label="Filter start date"
              value={filters.start_date}
              onChange={(e) => {
                onFiltersChange({ ...filters, start_date: e.target.value });
                onPageChange(1);
              }}
            />
            <Input
              type="date"
              aria-label="Filter end date"
              value={filters.end_date}
              onChange={(e) => {
                onFiltersChange({ ...filters, end_date: e.target.value });
                onPageChange(1);
              }}
            />
            <select
              aria-label="Filter class"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.class_section}
              onChange={(e) => {
                onFiltersChange({ ...filters, class_section: e.target.value });
                onPageChange(1);
              }}
            >
              <option value="">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.course_code} {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter subject"
              className="h-10 rounded-md border px-2 text-xs"
              value={filters.subject}
              onChange={(e) => {
                onFiltersChange({ ...filters, subject: e.target.value });
                onPageChange(1);
              }}
            >
              <option value="">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
            <Input
              aria-label="Filter by student register number"
              placeholder="Student reg no or name..."
              value={filters.registration_number}
              onChange={(e) => {
                onFiltersChange({ ...filters, registration_number: e.target.value });
                onPageChange(1);
              }}
            />
            {isAdmin && (
              <>
                <select
                  aria-label="Filter course"
                  className="h-10 rounded-md border px-2 text-xs"
                  value={filters.course}
                  onChange={(e) => {
                    onFiltersChange({ ...filters, course: e.target.value });
                    onPageChange(1);
                  }}
                >
                  <option value="">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter semester"
                  className="h-10 rounded-md border px-2 text-xs"
                  value={filters.semester}
                  onChange={(e) => {
                    onFiltersChange({ ...filters, semester: e.target.value });
                    onPageChange(1);
                  }}
                >
                  <option value="">All Semesters</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            <Input
              type="number"
              min={1}
              max={20}
              aria-label="Filter period number"
              placeholder="Period #"
              value={filters.period_number}
              onChange={(e) => {
                onFiltersChange({ ...filters, period_number: e.target.value });
                onPageChange(1);
              }}
            />
            {!draftsOnly && (
              <select
                aria-label="Filter status"
                className="h-10 rounded-md border px-2 text-xs"
                value={filters.status}
                onChange={(e) => {
                  onFiltersChange({ ...filters, status: e.target.value });
                  onPageChange(1);
                }}
              >
                <option value="">All Statuses</option>
                <option value="LOCKED">Locked</option>
                <option value="SUBMITTED">Submitted</option>
                <option value="PENDING">Pending / Draft</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {isError && (
            <QueryErrorAlert
              label="attendance history"
              error={error}
              onRetry={onRetry}
              isFetching={isFetching}
            />
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2">Date</th>
                  <th>Period</th>
                  <th>Class</th>
                  <th>Subject</th>
                  <th>Total</th>
                  <th>Present / Absent / OD</th>
                  <th>%</th>
                  <th>Submitted Time</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(sessionsData?.results || []).map((sess) => {
                  const pCount = sess.records.filter((r) => r.status === "PRESENT").length;
                  const odCount = sess.records.filter((r) => r.status === "OD").length;
                  const aCount = sess.records.filter((r) => r.status === "ABSENT").length;
                  const denom = pCount + odCount + aCount;
                  const pct =
                    denom > 0 ? Math.round(((pCount + odCount) / denom) * 1000) / 10 : 0;
                  return (
                    <tr key={sess.id} className="border-b last:border-b-0">
                      <td className="py-2 font-medium">{sess.academic_date}</td>
                      <td>
                        P{sess.period_number} ({sess.start_time.slice(0, 5)})
                      </td>
                      <td>{sess.class_section_label}</td>
                      <td>{sess.subject_code}</td>
                      <td>{sess.records.length}</td>
                      <td className="text-xs">
                        <span className="font-semibold text-[#16A34A]">{pCount}P</span> /{" "}
                        <span className="font-semibold text-[#DC2626]">{aCount}A</span>
                        {odCount > 0 && (
                          <>
                            {" "}
                            / <span className="font-semibold text-[#7C3AED]">{odCount}OD</span>
                          </>
                        )}
                      </td>
                      <td className="font-semibold text-[#2563EB]">{denom > 0 ? `${pct}%` : "—"}</td>
                      <td className="text-xs text-muted-foreground">
                        {sess.submitted_at
                          ? sess.submitted_at.slice(0, 16).replace("T", " ")
                          : sess.last_draft_saved_at
                            ? `Draft ${sess.last_draft_saved_at.slice(11, 16)}`
                            : "—"}
                      </td>
                      <td>
                        <span className="text-xs font-semibold">
                          {sess.status === "PENDING" && sess.is_draft_saved ? "DRAFT" : sess.status}
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onOpenSession(sess)}
                          >
                            {sess.status === "PENDING"
                              ? "Continue Draft"
                              : !isAdmin && (sess.status === "SUBMITTED" || sess.status === "LOCKED")
                                ? "View / Correct"
                                : "View Details"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!isLoading && !isError && (sessionsData?.results || []).length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-6 text-center text-muted-foreground">
                      {draftsOnly
                        ? "No saved attendance drafts found."
                        : "No attendance sessions found."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={page}
            pageSize={25}
            totalCount={sessionsData?.count ?? 0}
            onPageChange={onPageChange}
          />
        </CardContent>
      </Card>

      {/* Period-wise Daily Attendance Matrix */}
      {!draftsOnly && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Grid3X3 className="h-4 w-4 text-[#2563EB]" /> Period-wise Daily Attendance Matrix
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                P = Present, A = Absent, OD = Official Duty, EX = Exempted, - = No conducted attendance
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Matrix class section"
                className="h-9 rounded-md border px-2 text-xs"
                value={effectiveMatrixClass}
                onChange={(e) => setMatrixClass(e.target.value)}
              >
                {classes.length === 0 && <option value="">No classes</option>}
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.course_code} {c.name}
                  </option>
                ))}
              </select>
              <Input
                type="date"
                aria-label="Matrix date"
                className="h-9 w-40 text-xs"
                value={effectiveMatrixDate}
                onChange={(e) => setMatrixDate(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent>
            {matrixQuery.isError && (
              <QueryErrorAlert
                label="period attendance matrix"
                error={matrixQuery.error}
                onRetry={() => matrixQuery.refetch()}
                isFetching={matrixQuery.isFetching}
              />
            )}
            {matrixQuery.data && (
              <div className="overflow-x-auto rounded border">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50">
                    <tr className="border-b text-left text-[#64748B]">
                      <th className="px-3 py-2">Register Number</th>
                      <th className="pr-3">Student</th>
                      {matrixQuery.data.periods.map((p) => (
                        <th key={p.period_number} className="px-2 py-2 text-center">
                          <div>{p.label}</div>
                          {p.subject_code && (
                            <div className="text-[10px] font-normal">{p.subject_code}</div>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrixQuery.data.rows.map((row) => (
                      <tr key={row.student_enrollment} className="border-b last:border-b-0">
                        <td className="px-3 py-2 font-mono font-semibold">
                          {row.registration_number}
                        </td>
                        <td className="pr-3 font-medium">{row.full_name}</td>
                        {matrixQuery.data!.periods.map((p) => {
                          const val = row.cells[p.period_number] ?? "-";
                          const cls =
                            val === "P"
                              ? "text-[#16A34A] font-bold"
                              : val === "A"
                                ? "text-[#DC2626] font-bold"
                                : val === "OD"
                                  ? "text-[#7C3AED] font-bold"
                                  : val === "EX"
                                    ? "text-[#2563EB] font-bold"
                                    : "text-muted-foreground";
                          return (
                            <td key={p.period_number} className={`px-2 py-2 text-center ${cls}`}>
                              {val}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    {matrixQuery.data.rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={2 + matrixQuery.data.periods.length}
                          className="py-6 text-center text-muted-foreground"
                        >
                          No active enrolled students in this class section.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
