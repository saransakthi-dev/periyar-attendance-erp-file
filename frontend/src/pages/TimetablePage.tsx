import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { DisabledReasonsHint, QueryErrorAlert } from "@/components/FormHelpers";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  listClassSections,
  listDepartments,
  listUniversities,
} from "@/features/academics/academicsApi";
import { useAuth } from "@/features/auth/AuthContext";
import { listStaff } from "@/features/staff/staffApi";
import { listStaffAssignments, listSubjects } from "@/features/subjects/subjectsApi";
import {
  cloneTimetableVersion,
  createPeriodTemplate,
  createSaturdayOverride,
  createTimetableSession,
  createTimetableVersion,
  deletePeriodTemplate,
  deleteSaturdayOverride,
  deleteTimetableSession,
  fetchMyPersonalSchedule,
  fetchTimetablePrerequisites,
  listPeriodTemplates,
  listSaturdayOverrides,
  listTimetableConfigs,
  listTimetableVersions,
  publishTimetableVersion,
  saveTimetableConfig,
  updateTimetableSession,
} from "@/features/timetable/timetableApi";
import { extractApiErrorMessage } from "@/services/api";
import type { PeriodTemplate, TimetableSession } from "@/types/timetable";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_FULL = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const DEFAULT_SIX_PERIODS: Array<{
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
}> = [
  { period_number: 1, name: "Hour 1", start_time: "09:00", end_time: "09:50", is_break: false },
  { period_number: 2, name: "Hour 2", start_time: "09:50", end_time: "10:40", is_break: false },
  { period_number: 3, name: "Hour 3", start_time: "10:55", end_time: "11:45", is_break: false },
  { period_number: 4, name: "Hour 4", start_time: "11:45", end_time: "12:35", is_break: false },
  { period_number: 5, name: "Hour 5", start_time: "13:30", end_time: "14:20", is_break: false },
  { period_number: 6, name: "Hour 6", start_time: "14:20", end_time: "15:10", is_break: false },
];

interface PeriodColumn {
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
}

interface CellEditorState {
  day_of_week: number;
  period_number: number;
  sessionId: string | null;
  start_time: string;
  end_time: string;
  subject: string;
  staff: string;
  room_code: string;
  is_break: boolean;
}

function buildPeriodColumns(
  templates: PeriodTemplate[],
  sessions: TimetableSession[]
): PeriodColumn[] {
  const byNumber = new Map<number, PeriodColumn>();
  const activeTemplates = templates.filter((t) => t.is_active && !t.is_break);

  if (activeTemplates.length > 0) {
    for (const t of activeTemplates) {
      byNumber.set(t.period_number, {
        period_number: t.period_number,
        name: t.name || `Hour ${t.period_number}`,
        start_time: t.start_time.slice(0, 5),
        end_time: t.end_time.slice(0, 5),
      });
    }
  } else {
    // Fallback template grid when university has not defined custom period templates yet
    for (const def of DEFAULT_SIX_PERIODS) {
      byNumber.set(def.period_number, {
        period_number: def.period_number,
        name: def.name,
        start_time: def.start_time,
        end_time: def.end_time,
      });
    }
  }

  for (const s of sessions) {
    if (!byNumber.has(s.period_number)) {
      byNumber.set(s.period_number, {
        period_number: s.period_number,
        name: `Hour ${s.period_number}`,
        start_time: s.start_time.slice(0, 5),
        end_time: s.end_time.slice(0, 5),
      });
    }
  }

  return Array.from(byNumber.values()).sort((a, b) => a.period_number - b.period_number);
}

export function TimetablePage() {
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const viewParam = searchParams.get("view");
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"]);
  const isUnivAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN"]);
  const [userPickedMode, setUserPickedMode] = useState<"personal" | "manage" | null>(null);
  const viewMode = userPickedMode ?? (isAdmin ? "manage" : "personal");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [isSaturdayCustomDraft, setIsSaturdayCustomDraft] = useState(false);
  const [showSaturdayRow, setShowSaturdayRow] = useState(false);
  const [showPeriodConfig, setShowPeriodConfig] = useState(false);
  const [publishEffectiveFrom, setPublishEffectiveFrom] = useState("");
  const [editingCell, setEditingCell] = useState<CellEditorState | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const universities = useQuery({
    queryKey: ["universities"],
    queryFn: listUniversities,
    enabled: isAdmin,
  });
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: listDepartments,
    enabled: isAdmin,
  });
  const classes = useQuery({
    queryKey: ["classes"],
    queryFn: listClassSections,
    enabled: isAdmin,
  });
  const periodTemplates = useQuery({
    queryKey: ["period-templates"],
    queryFn: listPeriodTemplates,
  });

  const effectiveClassId = selectedClass || classes.data?.[0]?.id || "";
  const selectedClassObj = (classes.data || []).find((c) => c.id === effectiveClassId);
  const selectedDeptObj = (departments.data || []).find(
    (d) => d.id === selectedClassObj?.department_id
  );

  const subjects = useQuery({
    queryKey: ["subjects"],
    queryFn: listSubjects,
    enabled: isAdmin,
  });
  const staff = useQuery({
    queryKey: ["staff"],
    queryFn: () => listStaff(),
    enabled: isAdmin,
  });
  const classAssignments = useQuery({
    queryKey: ["staff-assignments", effectiveClassId],
    queryFn: () => listStaffAssignments(effectiveClassId),
    enabled: isAdmin && Boolean(effectiveClassId),
  });
  const versions = useQuery({
    queryKey: ["timetable-versions", effectiveClassId],
    queryFn: () => listTimetableVersions(effectiveClassId),
    enabled: isAdmin && Boolean(effectiveClassId),
  });
  const satOverrides = useQuery({
    queryKey: ["saturday-overrides"],
    queryFn: listSaturdayOverrides,
    enabled: isAdmin,
  });
  const mySchedule = useQuery({
    queryKey: ["my-schedule"],
    queryFn: fetchMyPersonalSchedule,
  });
  const myAssignments = useQuery({
    queryKey: ["staff-assignments", "my"],
    queryFn: () => listStaffAssignments(),
    enabled: !isAdmin,
  });
  const timetableConfigs = useQuery({
    queryKey: ["timetable-configs"],
    queryFn: listTimetableConfigs,
    enabled: isAdmin,
  });
  const prerequisites = useQuery({
    queryKey: ["timetable-prerequisites", effectiveClassId],
    queryFn: () => fetchTimetablePrerequisites({ class_section: effectiveClassId || undefined }),
    enabled: isAdmin,
  });

  const [periodForm, setPeriodForm] = useState({
    university: "",
    period_number: 1,
    name: "Hour 1",
    start_time: "09:00",
    end_time: "09:50",
    is_break: false,
  });
  const [workingWeekdays, setWorkingWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);

  const myAssignedClasses = useMemo(() => {
    const map = new Map<string, { classId: string; label: string; subjects: Set<string> }>();
    for (const a of myAssignments.data || []) {
      const existing = map.get(a.class_section) || {
        classId: a.class_section,
        label: a.class_section_label,
        subjects: new Set<string>(),
      };
      existing.subjects.add(`${a.subject_code} — ${a.subject_name}`);
      map.set(a.class_section, existing);
    }
    return Array.from(map.values());
  }, [myAssignments.data]);

  const [satForm, setSatForm] = useState({
    university: "",
    class_section: "",
    academic_date: "",
    mode: "FOLLOW_WEEKDAY" as
      | "FOLLOW_WEEKDAY"
      | "CUSTOM_VERSION"
      | "SPECIAL_WORKING_DAY"
      | "NO_CLASSES",
    follow_weekday: 0,
    custom_timetable_version: "",
    reason: "",
  });

  const activeUniversities = useMemo(
    () => (universities.data || []).filter((u) => u.is_active),
    [universities.data]
  );

  useEffect(() => {
    if (activeUniversities.length === 1) {
      const onlyUniv = activeUniversities[0].id;
      setSatForm((p) => (p.university === onlyUniv ? p : { ...p, university: onlyUniv }));
      setPeriodForm((p) => (p.university === onlyUniv ? p : { ...p, university: onlyUniv }));
    }
  }, [activeUniversities]);

  const effectiveConfigUniversity =
    periodForm.university || selectedDeptObj?.university || activeUniversities[0]?.id || "";
  const activeUnivConfig = (timetableConfigs.data || []).find(
    (c) => c.university === effectiveConfigUniversity
  );

  useEffect(() => {
    if (activeUnivConfig?.regular_weekdays?.length) {
      setWorkingWeekdays(activeUnivConfig.regular_weekdays);
    }
  }, [activeUnivConfig?.id]);

  const effectiveSatUniversity = satForm.university || selectedDeptObj?.university || "";
  const effectiveSatDept = selectedClassObj?.department_id || "";
  const activeVersion =
    (versions.data || []).find((v) => v.id === selectedVersionId) || (versions.data || [])[0];

  const filteredSubjects = useMemo(
    () =>
      (subjects.data || []).filter(
        (sb) =>
          !selectedClassObj ||
          (sb.course === selectedClassObj.course && sb.semester === selectedClassObj.semester)
      ),
    [subjects.data, selectedClassObj]
  );

  const assignedStaffBySubject = useMemo(() => {
    const map = new Map<string, Array<{ staffId: string; isPrimary: boolean; name: string }>>();
    for (const a of classAssignments.data || []) {
      if (!a.is_active) continue;
      const list = map.get(a.subject) ?? [];
      list.push({ staffId: a.staff, isPrimary: a.is_primary, name: a.staff_name });
      map.set(a.subject, list);
    }
    return map;
  }, [classAssignments.data]);

  const universityTemplates = useMemo(() => {
    const univId = selectedDeptObj?.university;
    return (periodTemplates.data || []).filter((t) => !univId || t.university === univId);
  }, [periodTemplates.data, selectedDeptObj?.university]);

  const adminPeriodColumns = useMemo(
    () => buildPeriodColumns(universityTemplates, activeVersion?.sessions ?? []),
    [universityTemplates, activeVersion?.sessions]
  );

  const personalPeriodColumns = useMemo(
    () => buildPeriodColumns(periodTemplates.data || [], mySchedule.data?.sessions ?? []),
    [periodTemplates.data, mySchedule.data?.sessions]
  );

  const adminSessionMap = useMemo(() => {
    const map = new Map<string, TimetableSession>();
    for (const s of activeVersion?.sessions ?? []) {
      map.set(`${s.day_of_week}:${s.period_number}`, s);
    }
    return map;
  }, [activeVersion?.sessions]);

  const personalSessionMap = useMemo(() => {
    const map = new Map<string, TimetableSession>();
    for (const s of mySchedule.data?.sessions ?? []) {
      map.set(`${s.day_of_week}:${s.period_number}`, s);
    }
    return map;
  }, [mySchedule.data?.sessions]);

  const configuredWeekdays =
    activeUnivConfig?.regular_weekdays && activeUnivConfig.regular_weekdays.length > 0
      ? activeUnivConfig.regular_weekdays
      : [0, 1, 2, 3, 4];

  const includeSatInAdminGrid =
    showSaturdayRow ||
    configuredWeekdays.includes(5) ||
    Boolean(activeVersion?.is_saturday_custom) ||
    Boolean(activeVersion?.sessions.some((s) => s.day_of_week === 5));
  const adminWeekdays = useMemo(() => {
    const set = new Set<number>(configuredWeekdays);
    if (includeSatInAdminGrid) set.add(5);
    for (const s of activeVersion?.sessions ?? []) {
      set.add(s.day_of_week);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [configuredWeekdays, includeSatInAdminGrid, activeVersion?.sessions]);

  const includeSatInPersonalGrid = Boolean(
    mySchedule.data?.sessions.some((s) => s.day_of_week === 5)
  );
  const personalWeekdays = includeSatInPersonalGrid ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4];

  const customSatVersions = (versions.data || []).filter(
    (v) => v.is_saturday_custom && v.status === "PUBLISHED"
  );

  const createVersionMut = useMutation({
    mutationFn: () =>
      createTimetableVersion({
        class_section: effectiveClassId,
        is_saturday_custom: isSaturdayCustomDraft,
      }),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["timetable-versions"] });
      setSelectedVersionId(v.id);
      setEditingCell(null);
      setIsSaturdayCustomDraft(false);
      setFeedback({ type: "ok", msg: `Created draft v${v.version_number}. Click any grid cell to assign periods.` });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const saveCellMut = useMutation({
    mutationFn: async (cell: CellEditorState) => {
      const payload = {
        day_of_week: cell.day_of_week,
        period_number: cell.period_number,
        start_time: cell.start_time.length === 5 ? `${cell.start_time}:00` : cell.start_time,
        end_time: cell.end_time.length === 5 ? `${cell.end_time}:00` : cell.end_time,
        subject: cell.is_break ? null : cell.subject || null,
        staff: cell.is_break ? null : cell.staff || null,
        room_code: cell.is_break ? "" : cell.room_code,
        is_break: cell.is_break,
      };
      if (cell.sessionId) {
        return updateTimetableSession(cell.sessionId, payload);
      }
      return createTimetableSession({
        timetable_version: activeVersion!.id,
        ...payload,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["timetable-versions"] });
      qc.invalidateQueries({ queryKey: ["my-schedule"] });
      setEditingCell(null);
      setFeedback({ type: "ok", msg: "Timetable slot saved." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const deleteCellMut = useMutation({
    mutationFn: (sessionId: string) => deleteTimetableSession(sessionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["timetable-versions"] });
      setEditingCell(null);
      setFeedback({ type: "ok", msg: "Period slot cleared." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const publishMut = useMutation({
    mutationFn: (id: string) =>
      publishTimetableVersion(id, publishEffectiveFrom ? { effective_from: publishEffectiveFrom } : undefined),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["timetable-versions"] });
      qc.invalidateQueries({ queryKey: ["timetable-prerequisites"] });
      qc.invalidateQueries({ queryKey: ["my-schedule"] });
      qc.invalidateQueries({ queryKey: ["todays-effective-sessions"] });
      setEditingCell(null);
      setFeedback({ type: "ok", msg: `Published timetable v${v.version_number}.` });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const saveConfigMut = useMutation({
    mutationFn: () =>
      saveTimetableConfig({
        university: effectiveConfigUniversity,
        regular_weekdays: workingWeekdays,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["timetable-configs"] });
      qc.invalidateQueries({ queryKey: ["timetable-prerequisites"] });
      qc.invalidateQueries({ queryKey: ["todays-effective-sessions"] });
      setFeedback({ type: "ok", msg: "University working days configuration saved." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const createPeriodMut = useMutation({
    mutationFn: () =>
      createPeriodTemplate({
        university: effectiveConfigUniversity,
        name: periodForm.name.trim(),
        period_number: periodForm.period_number,
        start_time: periodForm.start_time,
        end_time: periodForm.end_time,
        is_break: periodForm.is_break,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["period-templates"] });
      qc.invalidateQueries({ queryKey: ["timetable-prerequisites"] });
      setPeriodForm((p) => ({
        ...p,
        period_number: p.period_number + 1,
        name: `Hour ${p.period_number + 1}`,
      }));
      setFeedback({ type: "ok", msg: "Period template added." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const deletePeriodMut = useMutation({
    mutationFn: (id: string) => deletePeriodTemplate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["period-templates"] });
      qc.invalidateQueries({ queryKey: ["timetable-prerequisites"] });
      setFeedback({ type: "ok", msg: "Period template removed." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const cloneMut = useMutation({
    mutationFn: (id: string) => cloneTimetableVersion(id),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["timetable-versions"] });
      setSelectedVersionId(v.id);
      setEditingCell(null);
      setFeedback({
        type: "ok",
        msg: `Cloned to editable draft v${v.version_number}. Click any cell in the grid to edit.`,
      });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const satMut = useMutation({
    mutationFn: () =>
      createSaturdayOverride({
        university: effectiveSatUniversity,
        department: effectiveSatDept || null,
        class_section: satForm.class_section || null,
        academic_date: satForm.academic_date,
        mode: satForm.mode,
        follow_weekday:
          satForm.mode === "FOLLOW_WEEKDAY" || satForm.mode === "SPECIAL_WORKING_DAY"
            ? satForm.follow_weekday
            : null,
        custom_timetable_version:
          satForm.mode === "CUSTOM_VERSION" ? satForm.custom_timetable_version || null : null,
        reason: satForm.reason,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["saturday-overrides"] });
      qc.invalidateQueries({ queryKey: ["my-schedule"] });
      qc.invalidateQueries({ queryKey: ["todays-effective-sessions"] });
      setSatForm((f) => ({ ...f, academic_date: "", reason: "" }));
      setFeedback({ type: "ok", msg: "Unexpected Saturday timetable rule saved." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const deleteSatMut = useMutation({
    mutationFn: (id: string) => deleteSaturdayOverride(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["saturday-overrides"] });
      qc.invalidateQueries({ queryKey: ["my-schedule"] });
      qc.invalidateQueries({ queryKey: ["todays-effective-sessions"] });
      setFeedback({ type: "ok", msg: "Saturday override removed." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  function openCellEditor(dayOfWeek: number, col: PeriodColumn, existing?: TimetableSession) {
    if (!activeVersion || activeVersion.status !== "DRAFT") return;
    setFeedback(null);
    setEditingCell({
      day_of_week: dayOfWeek,
      period_number: col.period_number,
      sessionId: existing?.id ?? null,
      start_time: existing ? existing.start_time.slice(0, 5) : col.start_time,
      end_time: existing ? existing.end_time.slice(0, 5) : col.end_time,
      subject: existing?.subject ?? "",
      staff: existing?.staff ?? "",
      room_code: existing?.room_code || selectedClassObj?.room_code || "",
      is_break: existing?.is_break ?? false,
    });
  }

  function handleCellSubjectChange(subjectId: string) {
    if (!editingCell) return;
    const assignedList = assignedStaffBySubject.get(subjectId) ?? [];
    const primary = assignedList.find((a) => a.isPrimary) || assignedList[0];
    setEditingCell({
      ...editingCell,
      subject: subjectId,
      staff: primary ? primary.staffId : editingCell.staff,
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Timetable Management</h1>
          <p className="text-sm text-muted-foreground">
            Dynamic weekly timetable grid with configurable periods, working days, conflict checks, and Saturday rules.
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            {isUnivAdmin && (
              <Button
                variant={showPeriodConfig ? "default" : "outline"}
                size="sm"
                onClick={() => setShowPeriodConfig((s) => !s)}
              >
                <Settings2 className="mr-1.5 h-4 w-4" /> Periods &amp; Working Days
              </Button>
            )}
            <Button
              variant={viewMode === "manage" ? "default" : "outline"}
              size="sm"
              onClick={() => setUserPickedMode("manage")}
            >
              Timetable Grid Builder
            </Button>
            <Button
              variant={viewMode === "personal" ? "default" : "outline"}
              size="sm"
              onClick={() => setUserPickedMode("personal")}
            >
              My Personal Schedule
            </Button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-md border px-4 py-2 text-sm ${
            feedback.type === "err"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {viewMode === "personal" && (
        <div className="space-y-6">
          {(viewParam === "classes" || myAssignedClasses.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">My Assigned Classes & Subjects</CardTitle>
              </CardHeader>
              <CardContent>
                {myAssignments.isError && (
                  <QueryErrorAlert
                    label="assigned classes"
                    error={myAssignments.error}
                    onRetry={() => myAssignments.refetch()}
                    isFetching={myAssignments.isFetching}
                  />
                )}
                {myAssignedClasses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No classes have been assigned to you yet. Please contact your department administrator.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {myAssignedClasses.map((cls) => (
                      <div key={cls.classId} className="rounded-lg border p-3 text-sm">
                        <p className="font-semibold text-[#0F172A]">{cls.label}</p>
                        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                          {Array.from(cls.subjects).map((sub) => (
                            <li key={sub}>{sub}</li>
                          ))}
                        </ul>
                        <div className="mt-3 flex gap-2">
                          <Link to="/students" className="text-xs font-medium text-[#2563EB] hover:underline">
                            View Students
                          </Link>
                          <Link
                            to={`/attendance?class_section=${encodeURIComponent(cls.classId)}`}
                            className="text-xs font-medium text-[#2563EB] hover:underline"
                          >
                            Take Attendance
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
          <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-4 w-4 text-primary" /> My Weekly Teaching Timetable ({personalPeriodColumns.length} Periods / Day)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {mySchedule.isError && (
              <QueryErrorAlert
                label="personal timetable"
                error={mySchedule.error}
                onRetry={() => mySchedule.refetch()}
                isFetching={mySchedule.isFetching}
              />
            )}
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[880px] border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-muted/50 text-left">
                    <th scope="col" className="w-24 border-r px-3 py-2.5 font-semibold text-foreground">
                      Day
                    </th>
                    {personalPeriodColumns.map((col) => (
                      <th key={col.period_number} scope="col" className="border-r px-2.5 py-2 text-center last:border-r-0">
                        <div className="font-semibold text-foreground">
                          P{col.period_number} ({col.name})
                        </div>
                        <div className="font-normal text-[11px] text-muted-foreground">
                          {col.start_time}–{col.end_time}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {personalWeekdays.map((dayIdx) => (
                    <tr key={dayIdx} className="hover:bg-muted/20">
                      <th scope="row" className="border-r bg-muted/20 px-3 py-3 text-left font-semibold text-foreground">
                        {WEEKDAY_FULL[dayIdx]}
                      </th>
                      {personalPeriodColumns.map((col) => {
                        const s = personalSessionMap.get(`${dayIdx}:${col.period_number}`);
                        return (
                          <td key={col.period_number} className="border-r p-2 align-top last:border-r-0">
                            {s ? (
                              <div className="rounded-md border border-primary/25 bg-primary/5 p-2">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-semibold text-primary">{s.subject_code}</span>
                                  <span className="text-[11px] text-muted-foreground">
                                    {s.room_code ? `Rm ${s.room_code}` : ""}
                                  </span>
                                </div>
                                <p className="mt-0.5 line-clamp-2 font-medium text-foreground">
                                  {s.subject_name}
                                </p>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  {s.class_section_label}
                                </p>
                                <Link
                                  to={`/attendance?timetable_session=${encodeURIComponent(s.id)}`}
                                  className="mt-1 inline-block text-[11px] font-semibold text-[#2563EB] hover:underline"
                                >
                                  Mark Attendance →
                                </Link>
                              </div>
                            ) : (
                              <div className="flex h-16 items-center justify-center text-muted-foreground/70">
                                Free
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(mySchedule.data?.substitute_assignments || []).length > 0 && (
              <div className="rounded-md border bg-amber-500/10 p-3 text-xs">
                <p className="font-semibold text-amber-800">Approved Substitute Coverage Duties</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {mySchedule.data!.substitute_assignments!.map((sub) => (
                    <span key={sub.id} className="rounded border border-amber-500/30 bg-background px-2 py-1">
                      {sub.valid_date} • P{sub.timetable_session.period_number} — {sub.timetable_session.subject_code} ({sub.timetable_session.class_section_label})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {viewMode === "manage" && isAdmin && (
        <div className="space-y-6">
          {prerequisites.data && !prerequisites.data.ready && (
            <Card className="border-amber-300 bg-amber-50/60">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-[#D97706]" />
                  Attendance &amp; Timetable Prerequisite Checklist ({prerequisites.data.missing_items.length} pending)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                {prerequisites.data.items.map((item) => (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 ${
                      item.ok
                        ? "border-emerald-200 bg-white/80 text-[#0F172A]"
                        : "border-amber-300 bg-white text-amber-950"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        {item.ok ? "✓ " : "! "}
                        {item.label}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">{item.detail}</p>
                    </div>
                    {!item.ok && (
                      <Link to={item.route} className="shrink-0 font-semibold text-[#2563EB] hover:underline">
                        Fix →
                      </Link>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {showPeriodConfig && isUnivAdmin && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Configure Working Days &amp; Period Templates</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Define any number of daily periods (start/end times) and regular working weekdays for your university.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2 rounded-md border p-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    1. Regular Working Weekdays
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    {WEEKDAY_FULL.map((dayName, idx) => (
                      <label key={dayName} className="flex items-center gap-1.5 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={workingWeekdays.includes(idx)}
                          onChange={(e) => {
                            setWorkingWeekdays((prev) =>
                              e.target.checked
                                ? Array.from(new Set([...prev, idx])).sort((a, b) => a - b)
                                : prev.filter((d) => d !== idx)
                            );
                          }}
                        />
                        {dayName.slice(0, 3)}
                      </label>
                    ))}
                    <Button
                      size="sm"
                      disabled={!effectiveConfigUniversity || workingWeekdays.length === 0 || saveConfigMut.isPending}
                      onClick={() => saveConfigMut.mutate()}
                    >
                      {saveConfigMut.isPending ? "Saving..." : "Save Working Days"}
                    </Button>
                  </div>
                </div>

                <div className="space-y-3 rounded-md border p-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    2. Period Templates ({universityTemplates.length} configured)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-6 items-end">
                    <div>
                      <Label>Period #</Label>
                      <Input
                        type="number"
                        min={1}
                        max={20}
                        value={periodForm.period_number}
                        onChange={(e) =>
                          setPeriodForm({ ...periodForm, period_number: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div>
                      <Label>Label / Name</Label>
                      <Input
                        value={periodForm.name}
                        onChange={(e) => setPeriodForm({ ...periodForm, name: e.target.value })}
                        placeholder="Hour 1"
                      />
                    </div>
                    <div>
                      <Label>Start Time</Label>
                      <Input
                        type="time"
                        value={periodForm.start_time}
                        onChange={(e) => setPeriodForm({ ...periodForm, start_time: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label>End Time</Label>
                      <Input
                        type="time"
                        value={periodForm.end_time}
                        onChange={(e) => setPeriodForm({ ...periodForm, end_time: e.target.value })}
                      />
                    </div>
                    <label className="flex items-center gap-1.5 pb-2 text-xs">
                      <input
                        type="checkbox"
                        checked={periodForm.is_break}
                        onChange={(e) => setPeriodForm({ ...periodForm, is_break: e.target.checked })}
                      />
                      Break Slot
                    </label>
                    <Button
                      size="sm"
                      disabled={!effectiveConfigUniversity || !periodForm.name.trim() || createPeriodMut.isPending}
                      onClick={() => createPeriodMut.mutate()}
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" /> Add Period
                    </Button>
                  </div>

                  {universityTemplates.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {universityTemplates.map((pt) => (
                        <div
                          key={pt.id}
                          className="flex items-center gap-2 rounded border bg-slate-50 px-2.5 py-1 text-xs"
                        >
                          <span className="font-semibold">
                            P{pt.period_number} ({pt.name})
                          </span>
                          <span className="text-muted-foreground">
                            {pt.start_time.slice(0, 5)}–{pt.end_time.slice(0, 5)}
                            {pt.is_break ? " • Break" : ""}
                          </span>
                          <button
                            type="button"
                            aria-label={`Delete period ${pt.period_number}`}
                            className="text-destructive hover:opacity-75"
                            onClick={() => deletePeriodMut.mutate(pt.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  Class Weekly Timetable Grid ({adminPeriodColumns.length} Periods / Day)
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  View all Mon–Fri hours at a glance. In a DRAFT version, click any table cell to assign or edit directly in place.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select class section"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={effectiveClassId}
                  onChange={(e) => {
                    setSelectedClass(e.target.value);
                    setSelectedVersionId("");
                    setEditingCell(null);
                  }}
                >
                  {(classes.data || []).length === 0 && <option value="">No classes available</option>}
                  {(classes.data || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.course_code} {c.name} ({c.semester_name})
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={isSaturdayCustomDraft}
                    onChange={(e) => setIsSaturdayCustomDraft(e.target.checked)}
                  />
                  Custom Sat
                </label>
                <Button
                  size="sm"
                  disabled={!effectiveClassId || createVersionMut.isPending}
                  onClick={() => createVersionMut.mutate()}
                >
                  <Plus className="mr-1 h-4 w-4" /> New Draft
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {classes.isError && (
                <QueryErrorAlert
                  label="class sections"
                  error={classes.error}
                  onRetry={() => classes.refetch()}
                  isFetching={classes.isFetching}
                />
              )}
              {!classes.isLoading && !classes.isError && (classes.data || []).length === 0 && (
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  No class sections found. Create a University, Department, Course, Academic Year, Semester, and Class Section in Academic Setup first.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  {(versions.data || []).map((v) => (
                    <Button
                      key={v.id}
                      variant={activeVersion?.id === v.id ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setSelectedVersionId(v.id);
                        setEditingCell(null);
                      }}
                    >
                      v{v.version_number} ({v.status}
                      {v.is_saturday_custom ? " • Sat" : ""})
                    </Button>
                  ))}
                  {(versions.data || []).length === 0 && effectiveClassId && (
                    <span className="text-xs text-muted-foreground">
                      No timetable versions yet for this class. Click <strong>New Draft</strong> to create one.
                    </span>
                  )}
                </div>

                {activeVersion && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={includeSatInAdminGrid}
                        onChange={(e) => setShowSaturdayRow(e.target.checked)}
                      />
                      Show Saturday
                    </label>
                    {activeVersion.status === "DRAFT" ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          type="date"
                          aria-label="Effective from date"
                          className="h-8 w-36 text-xs"
                          title="Optional effective from date"
                          value={publishEffectiveFrom}
                          onChange={(e) => setPublishEffectiveFrom(e.target.value)}
                        />
                        <Button
                          size="sm"
                          disabled={publishMut.isPending}
                          onClick={() => publishMut.mutate(activeVersion.id)}
                        >
                          <CheckCircle2 className="mr-1 h-4 w-4" /> Publish Version
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cloneMut.isPending}
                        onClick={() => cloneMut.mutate(activeVersion.id)}
                      >
                        <Copy className="mr-1 h-4 w-4" /> Clone to Editable Draft
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {activeVersion && (
                <div className="space-y-3 border-t pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <p className="font-semibold text-sm">
                      {activeVersion.class_section_label} — v{activeVersion.version_number} [{activeVersion.status}]
                    </p>
                    {activeVersion.status === "DRAFT" ? (
                      <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700">
                        Draft Editable: Click any cell below to set / update Subject & Staff
                      </span>
                    ) : (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground">
                        Read-only ({activeVersion.status}) — Click &quot;Clone to Editable Draft&quot; to modify slots
                      </span>
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full min-w-[980px] border-collapse text-xs">
                      <thead>
                        <tr className="border-b bg-muted/60 text-left">
                          <th scope="col" className="w-28 border-r px-3 py-2.5 font-semibold text-foreground">
                            Day / Hour
                          </th>
                          {adminPeriodColumns.map((col) => (
                            <th
                              key={col.period_number}
                              scope="col"
                              className="min-w-[155px] border-r px-2.5 py-2 text-center last:border-r-0"
                            >
                              <div className="font-semibold text-foreground">
                                P{col.period_number} • {col.name}
                              </div>
                              <div className="mt-0.5 flex items-center justify-center gap-1 font-normal text-[11px] text-muted-foreground">
                                <Clock className="h-3 w-3" />
                                {col.start_time}–{col.end_time}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {adminWeekdays.map((dayIdx) => (
                          <tr key={dayIdx} className="hover:bg-muted/10">
                            <th
                              scope="row"
                              className="border-r bg-muted/25 px-3 py-3 text-left font-semibold text-foreground align-middle"
                            >
                              <div>{WEEKDAY_FULL[dayIdx]}</div>
                              <div className="text-[11px] font-normal text-muted-foreground">
                                {WEEKDAYS[dayIdx]}
                              </div>
                            </th>

                            {adminPeriodColumns.map((col) => {
                              const session = adminSessionMap.get(`${dayIdx}:${col.period_number}`);
                              const isEditing =
                                editingCell?.day_of_week === dayIdx &&
                                editingCell?.period_number === col.period_number;
                              const isDraft = activeVersion.status === "DRAFT";

                              if (isEditing && editingCell) {
                                const assignedList = editingCell.subject
                                  ? assignedStaffBySubject.get(editingCell.subject) ?? []
                                  : [];
                                const assignedIds = new Set(assignedList.map((a) => a.staffId));
                                const sortedStaff = [...(staff.data || [])].sort((a, b) => {
                                  const aAssigned = assignedIds.has(a.id) ? 0 : 1;
                                  const bAssigned = assignedIds.has(b.id) ? 0 : 1;
                                  if (aAssigned !== bAssigned) return aAssigned - bAssigned;
                                  return a.full_name.localeCompare(b.full_name);
                                });

                                return (
                                  <td
                                    key={col.period_number}
                                    className="min-w-[220px] border-r bg-primary/5 p-2 align-top ring-2 ring-inset ring-primary/40 last:border-r-0"
                                  >
                                    <div className="space-y-1.5">
                                      <div className="flex items-center justify-between">
                                        <span className="font-semibold text-primary">
                                          {WEEKDAYS[dayIdx]} • P{col.period_number}
                                        </span>
                                        <button
                                          type="button"
                                          aria-label="Close cell editor"
                                          onClick={() => setEditingCell(null)}
                                          className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                        </button>
                                      </div>

                                      <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                        <input
                                          type="checkbox"
                                          checked={editingCell.is_break}
                                          onChange={(e) =>
                                            setEditingCell({ ...editingCell, is_break: e.target.checked })
                                          }
                                        />
                                        Break slot
                                      </label>

                                      {!editingCell.is_break && (
                                        <>
                                          <select
                                            aria-label={`Subject for ${WEEKDAYS[dayIdx]} Period ${col.period_number}`}
                                            className="h-8 w-full rounded border bg-background px-1.5 text-xs"
                                            value={editingCell.subject}
                                            onChange={(e) => handleCellSubjectChange(e.target.value)}
                                          >
                                            <option value="">Select Subject...</option>
                                            {filteredSubjects.map((sb) => (
                                              <option key={sb.id} value={sb.id}>
                                                {sb.code} — {sb.name}
                                              </option>
                                            ))}
                                          </select>

                                          <select
                                            aria-label={`Staff for ${WEEKDAYS[dayIdx]} Period ${col.period_number}`}
                                            className="h-8 w-full rounded border bg-background px-1.5 text-xs"
                                            value={editingCell.staff}
                                            onChange={(e) =>
                                              setEditingCell({ ...editingCell, staff: e.target.value })
                                            }
                                          >
                                            <option value="">Select Staff...</option>
                                            {sortedStaff.map((st) => (
                                              <option key={st.id} value={st.id}>
                                                {assignedIds.has(st.id) ? "★ " : ""}
                                                {st.full_name}
                                              </option>
                                            ))}
                                          </select>
                                          {editingCell.subject && assignedList.length === 0 && (
                                            <p className="text-[10px] text-amber-700">
                                              Tip: Assign a teacher under Subjects if save reports no assignment.
                                            </p>
                                          )}
                                        </>
                                      )}

                                      <div className="grid grid-cols-2 gap-1">
                                        <Input
                                          type="time"
                                          aria-label="Start time"
                                          className="h-7 px-1 text-[11px]"
                                          value={editingCell.start_time}
                                          onChange={(e) =>
                                            setEditingCell({ ...editingCell, start_time: e.target.value })
                                          }
                                        />
                                        <Input
                                          type="time"
                                          aria-label="End time"
                                          className="h-7 px-1 text-[11px]"
                                          value={editingCell.end_time}
                                          onChange={(e) =>
                                            setEditingCell({ ...editingCell, end_time: e.target.value })
                                          }
                                        />
                                      </div>

                                      {!editingCell.is_break && (
                                        <Input
                                          aria-label="Room code"
                                          className="h-7 px-2 text-xs"
                                          placeholder="Room (e.g. CS-201)"
                                          value={editingCell.room_code}
                                          onChange={(e) =>
                                            setEditingCell({ ...editingCell, room_code: e.target.value })
                                          }
                                        />
                                      )}

                                      <div className="flex items-center gap-1 pt-0.5">
                                        <Button
                                          size="sm"
                                          className="h-7 flex-1 px-2 text-xs"
                                          disabled={
                                            saveCellMut.isPending ||
                                            (!editingCell.is_break && (!editingCell.subject || !editingCell.staff))
                                          }
                                          onClick={() => saveCellMut.mutate(editingCell)}
                                        >
                                          {saveCellMut.isPending ? "Saving..." : "Save"}
                                        </Button>
                                        {editingCell.sessionId && (
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            className="h-7 px-2 text-xs"
                                            disabled={deleteCellMut.isPending}
                                            onClick={() => deleteCellMut.mutate(editingCell.sessionId!)}
                                            aria-label="Clear slot"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </Button>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                );
                              }

                              return (
                                <td key={col.period_number} className="border-r p-1.5 align-top last:border-r-0">
                                  {session ? (
                                    session.is_break ? (
                                      <div
                                        onClick={() => isDraft && openCellEditor(dayIdx, col, session)}
                                        className={`flex h-20 flex-col items-center justify-center rounded-md border border-dashed bg-amber-500/10 p-2 text-center text-amber-800 ${
                                          isDraft ? "cursor-pointer hover:bg-amber-500/20" : ""
                                        }`}
                                      >
                                        <span className="font-semibold">Break</span>
                                        <span className="text-[11px]">
                                          {session.start_time.slice(0, 5)}–{session.end_time.slice(0, 5)}
                                        </span>
                                      </div>
                                    ) : (
                                      <div
                                        role={isDraft ? "button" : undefined}
                                        tabIndex={isDraft ? 0 : undefined}
                                        aria-label={
                                          isDraft
                                            ? `Edit ${WEEKDAY_FULL[dayIdx]} Period ${col.period_number}`
                                            : undefined
                                        }
                                        onClick={() => isDraft && openCellEditor(dayIdx, col, session)}
                                        onKeyDown={(e) => {
                                          if (isDraft && (e.key === "Enter" || e.key === " ")) {
                                            e.preventDefault();
                                            openCellEditor(dayIdx, col, session);
                                          }
                                        }}
                                        className={`group relative flex h-full min-h-[82px] flex-col justify-between rounded-md border bg-card p-2 ${
                                          isDraft
                                            ? "cursor-pointer border-primary/30 hover:border-primary hover:bg-primary/5"
                                            : "border-border"
                                        }`}
                                      >
                                        <div>
                                          <div className="flex items-start justify-between gap-1">
                                            <span className="font-bold text-primary">
                                              {session.subject_code}
                                            </span>
                                            {isDraft && (
                                              <span className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100">
                                                <Pencil className="h-3 w-3 text-muted-foreground" />
                                                <button
                                                  type="button"
                                                  aria-label={`Remove ${WEEKDAY_FULL[dayIdx]} Period ${col.period_number}`}
                                                  className="rounded p-0.5 text-destructive hover:bg-destructive/10"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteCellMut.mutate(session.id);
                                                  }}
                                                >
                                                  <Trash2 className="h-3 w-3" />
                                                </button>
                                              </span>
                                            )}
                                          </div>
                                          <p className="mt-0.5 line-clamp-2 font-medium text-foreground">
                                            {session.subject_name}
                                          </p>
                                        </div>

                                        <div className="mt-1.5 flex items-center justify-between gap-1 border-t pt-1 text-[11px] text-muted-foreground">
                                          <span className="truncate">{session.staff_name || "Unassigned"}</span>
                                          {session.room_code && (
                                            <span className="shrink-0 font-medium">{session.room_code}</span>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  ) : isDraft ? (
                                    <button
                                      type="button"
                                      aria-label={`Set ${WEEKDAY_FULL[dayIdx]} Period ${col.period_number}`}
                                      onClick={() => openCellEditor(dayIdx, col)}
                                      className="flex min-h-[82px] w-full flex-col items-center justify-center rounded-md border border-dashed border-muted-foreground/35 bg-muted/15 p-2 text-muted-foreground transition-colors hover:border-primary hover:bg-primary/5 hover:text-primary"
                                    >
                                      <Plus className="h-4 w-4" />
                                      <span className="mt-1 text-[11px] font-medium">Set P{col.period_number}</span>
                                    </button>
                                  ) : (
                                    <div className="flex min-h-[82px] items-center justify-center rounded-md border border-dashed border-border/50 text-muted-foreground/60">
                                      — Free —
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Unexpected Working Saturday & Weekday Timetable Overrides
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Map an unexpected working Saturday to follow any existing weekday timetable (Mon–Fri) or a Custom Saturday version.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {classes.isError && (
                <QueryErrorAlert
                  label="class sections"
                  error={classes.error}
                  onRetry={() => classes.refetch()}
                  isFetching={classes.isFetching}
                />
              )}
              {!classes.isLoading && !classes.isError && (classes.data || []).length === 0 && (
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  No class sections found. Create a University, Department, Course, Academic Year, Semester, and Class Section in Academic Setup first.
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
                <div>
                  <Label htmlFor="sat-univ">University</Label>
                  <select
                    id="sat-univ"
                    aria-label="Saturday override university"
                    className="mt-1 h-10 w-full rounded-md border px-2 text-sm"
                    value={effectiveSatUniversity}
                    onChange={(e) => setSatForm({ ...satForm, university: e.target.value })}
                  >
                    {activeUniversities.length === 0 && (
                      <option value="">No active universities</option>
                    )}
                    {activeUniversities.length > 1 && <option value="">Select university...</option>}
                    {activeUniversities.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Saturday / Working Date</Label>
                  <Input
                    type="date"
                    value={satForm.academic_date}
                    onChange={(e) => setSatForm({ ...satForm, academic_date: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Mode</Label>
                  <select
                    aria-label="Override mode"
                    className="mt-1 h-10 w-full rounded-md border px-2 text-sm"
                    value={satForm.mode}
                    onChange={(e) =>
                      setSatForm({ ...satForm, mode: e.target.value as "FOLLOW_WEEKDAY" })
                    }
                  >
                    <option value="FOLLOW_WEEKDAY">Follow Weekday Timetable</option>
                    <option value="SPECIAL_WORKING_DAY">Special Working Day</option>
                    <option value="CUSTOM_VERSION">Custom Saturday Version</option>
                    <option value="NO_CLASSES">No Classes (Holiday/Off)</option>
                  </select>
                </div>
                {satForm.mode === "CUSTOM_VERSION" ? (
                  <div>
                    <Label>Custom Timetable Version</Label>
                    <select
                      aria-label="Custom timetable version"
                      className="mt-1 h-10 w-full rounded-md border px-2 text-sm"
                      value={satForm.custom_timetable_version}
                      onChange={(e) =>
                        setSatForm({ ...satForm, custom_timetable_version: e.target.value })
                      }
                    >
                      <option value="">Select version...</option>
                      {customSatVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.class_section_label} v{v.version_number}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <Label>Follow Weekday</Label>
                    <select
                      aria-label="Follow weekday"
                      className="mt-1 h-10 w-full rounded-md border px-2 text-sm"
                      value={satForm.follow_weekday}
                      onChange={(e) =>
                        setSatForm({ ...satForm, follow_weekday: Number(e.target.value) })
                      }
                    >
                      {WEEKDAYS.slice(0, 5).map((d, i) => (
                        <option key={d} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <Button
                  disabled={!effectiveSatUniversity || !satForm.academic_date || satMut.isPending}
                  onClick={() => satMut.mutate()}
                >
                  Save Saturday Rule
                </Button>
              </div>
              <DisabledReasonsHint
                reasons={[
                  ...(!effectiveSatUniversity ? ["Select a university."] : []),
                  ...(!satForm.academic_date ? ["Select a Saturday/working date."] : []),
                ]}
                isPending={satMut.isPending}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Class Override (Optional — leave blank for University/Dept wide)</Label>
                  <select
                    aria-label="Class override scope"
                    className="mt-1 h-10 w-full rounded-md border px-2 text-sm"
                    value={satForm.class_section}
                    onChange={(e) => setSatForm({ ...satForm, class_section: e.target.value })}
                  >
                    <option value="">All Classes in Scope</option>
                    {(classes.data || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.course_code} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Reason / Note</Label>
                  <Input
                    value={satForm.reason}
                    onChange={(e) => setSatForm({ ...satForm, reason: e.target.value })}
                    placeholder="e.g. Make-up class following Monday timetable"
                  />
                </div>
              </div>
              <ul className="divide-y text-sm">
                {(satOverrides.data || []).map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <span className="font-medium">
                        {o.academic_date} — {o.mode}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        [{o.class_section_label || o.department_name || "University-wide"}]
                        {o.follow_weekday !== null ? ` • Follows ${WEEKDAYS[o.follow_weekday]}` : ""}
                        {o.reason ? ` • ${o.reason}` : ""}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete override ${o.academic_date}`}
                      disabled={deleteSatMut.isPending}
                      onClick={() => deleteSatMut.mutate(o.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
