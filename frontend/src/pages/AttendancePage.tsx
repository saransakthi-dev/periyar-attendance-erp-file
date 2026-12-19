import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  ClipboardCheck,
  FilePenLine,
  History,
  LayoutDashboard,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Square,
  Users,
  XCircle,
} from "lucide-react";
import { DisabledReasonsHint, QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  listClassSections,
  listCourses,
  listDepartments,
  listSemesters,
} from "@/features/academics/academicsApi";
import { AdminMonitoringPanel } from "@/features/attendance/AdminMonitoringPanel";
import {
  cancelAttendanceSession,
  correctAttendanceRecords,
  createAttendanceCorrectionRequest,
  fetchAttendanceSession,
  listAttendanceCorrectionRequests,
  listAttendanceSessionsPaginated,
  openAttendanceSession,
  openExtraAttendanceSession,
  reviewAttendanceCorrectionRequest,
  saveAttendanceDraft,
  scanStudentQrAttendance,
  submitAttendanceSession,
} from "@/features/attendance/attendanceApi";
import { AttendanceHistoryPanel } from "@/features/attendance/AttendanceHistoryPanel";
import { LastScannedInfo, QrScannerPanel } from "@/features/attendance/QrScannerPanel";
import { useAuth } from "@/features/auth/AuthContext";
import { listStaff } from "@/features/staff/staffApi";
import { listStaffAssignments, listSubjects } from "@/features/subjects/subjectsApi";
import {
  fetchTimetablePrerequisites,
  fetchTodaysEffectiveSessions,
} from "@/features/timetable/timetableApi";
import { extractApiErrorMessage } from "@/services/api";
import type {
  AttendanceSession,
  AttendanceStatusType,
  MarkingMethodType,
  StudentAttendanceRecord,
} from "@/types/attendance";
import type { EffectiveTimetableSessionItem } from "@/types/timetable";

type WorkspaceTab = "mark" | "periods" | "history" | "drafts" | "summary" | "monitoring";
type AttendanceMethodTab = "manual" | "qr";
type RosterFilter = "ALL" | "PRESENT" | "PENDING" | "ABSENT" | "OD" | "EXEMPTED";

function getLocalIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getWeekdayName(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

function sortRecordsByRollNumber(records: StudentAttendanceRecord[]): StudentAttendanceRecord[] {
  return [...records].sort((a, b) => {
    const rollA = (a.roll_number || "").trim();
    const rollB = (b.roll_number || "").trim();
    if (rollA && rollB) {
      const cmp = rollA.localeCompare(rollB, undefined, { numeric: true, sensitivity: "base" });
      if (cmp !== 0) return cmp;
    } else if (rollA && !rollB) {
      return -1;
    } else if (!rollA && rollB) {
      return 1;
    }
    return a.registration_number.localeCompare(b.registration_number, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
}

function mapPeriodLifecycleBadge(
  item: EffectiveTimetableSessionItem,
  selectedDate: string,
  todayDate: string
): { label: string; className: string } {
  if (item.attendance_status === "LOCKED") {
    return { label: "Locked", className: "bg-slate-200 text-slate-700 border-slate-300" };
  }
  if (item.attendance_status === "SUBMITTED") {
    return { label: "Submitted", className: "bg-emerald-100 text-emerald-800 border-emerald-200" };
  }
  if (item.attendance_status === "CANCELLED") {
    return { label: "Cancelled", className: "bg-red-100 text-red-700 border-red-200" };
  }
  if (item.attendance_status === "PENDING") {
    return { label: "In Progress / Draft", className: "bg-amber-100 text-amber-800 border-amber-200" };
  }
  if (selectedDate > todayDate) {
    return { label: "Upcoming", className: "bg-blue-50 text-blue-700 border-blue-200" };
  }
  return { label: "Available", className: "bg-blue-100 text-blue-800 border-blue-200" };
}

function statusBadgeStyle(status: AttendanceStatusType, sessionEditable: boolean): { label: string; className: string } {
  if (status === "PRESENT") {
    return { label: "Present", className: "bg-[#16A34A]/15 text-[#16A34A] border-[#16A34A]/30" };
  }
  if (status === "ABSENT") {
    return { label: "Absent", className: "bg-[#DC2626]/15 text-[#DC2626] border-[#DC2626]/30" };
  }
  if (status === "OD") {
    return { label: "OD", className: "bg-[#7C3AED]/15 text-[#7C3AED] border-[#7C3AED]/30" };
  }
  if (status === "EXEMPTED") {
    return { label: "Exempted", className: "bg-blue-100 text-blue-700 border-blue-200" };
  }
  return {
    label: sessionEditable ? "Unmarked" : "Pending",
    className: "bg-[#D97706]/15 text-[#D97706] border-[#D97706]/30",
  };
}

export function AttendancePage() {
  const { user, hasAnyRole } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const isAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"]);

  const urlView = (searchParams.get("view") || "").toLowerCase();
  const initialTab: WorkspaceTab =
    urlView === "periods" ||
    urlView === "history" ||
    urlView === "drafts" ||
    urlView === "summary" ||
    (urlView === "monitoring" && isAdmin)
      ? (urlView as WorkspaceTab)
      : "mark";

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>(initialTab);
  const [methodTab, setMethodTab] = useState<AttendanceMethodTab>("manual");
  const todayLocal = useMemo(() => getLocalIsoDate(), []);
  const [academicDate, setAcademicDate] = useState<string>(
    () => searchParams.get("date") || todayLocal
  );
  const userChangedDateRef = useRef<boolean>(Boolean(searchParams.get("date")));
  const userChangedCourseRef = useRef<boolean>(Boolean(searchParams.get("course")));

  // Sync URL ?view changes (e.g. clicking sidebar Mark Attendance vs Attendance History)
  useEffect(() => {
    const v = (searchParams.get("view") || "").toLowerCase();
    if (
      v === "mark" ||
      v === "periods" ||
      v === "history" ||
      v === "drafts" ||
      v === "summary" ||
      (v === "monitoring" && isAdmin)
    ) {
      setWorkspaceTab(v as WorkspaceTab);
    } else if (!v && searchParams.has("timetable_session")) {
      setWorkspaceTab("mark");
    }
  }, [searchParams, isAdmin]);

  const switchWorkspaceTab = useCallback(
    (tab: WorkspaceTab) => {
      setWorkspaceTab(tab);
      const next = new URLSearchParams(searchParams);
      next.set("view", tab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Context dropdowns
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => searchParams.get("course") || ""
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => searchParams.get("subject") || ""
  );
  const [selectedClassId, setSelectedClassId] = useState<string>(
    () => searchParams.get("class_section") || ""
  );
  const [selectedTimetableSessionId, setSelectedTimetableSessionId] = useState<string>(
    () => searchParams.get("timetable_session") || ""
  );

  // Active AttendanceSession & synchronized local state
  const [activeSession, setActiveSession] = useState<AttendanceSession | null>(null);
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatusType>>({});
  const [methodMap, setMethodMap] = useState<Record<string, MarkingMethodType>>({});
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveErrorText, setSaveErrorText] = useState<string | null>(null);

  const dirtyEnrollmentsRef = useRef<Set<string>>(new Set());
  const sessionVersionRef = useRef<number>(1);
  const isSavingRef = useRef<boolean>(false);
  const editRevisionRef = useRef<number>(0);

  // UI controls & modals
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>("ALL");
  const [manualQrInput, setManualQrInput] = useState("");
  const [scanLog, setScanLog] = useState<Array<{ text: string; ok: boolean; ts?: string }>>([]);
  const [lastScanned, setLastScanned] = useState<LastScannedInfo | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err" | "warn"; text: string } | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState<boolean>(false);

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [confirmAllAbsent, setConfirmAllAbsent] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionTargets, setCorrectionTargets] = useState<Record<string, AttendanceStatusType>>({});
  const [reviewRemarks, setReviewRemarks] = useState<Record<string, string>>({});

  // Extra session form (Admin only)
  const [showExtraForm, setShowExtraForm] = useState(false);
  const [extraClassId, setExtraClassId] = useState("");
  const [extraSubjectId, setExtraSubjectId] = useState("");
  const [extraPeriodNumber, setExtraPeriodNumber] = useState(1);
  const [extraStartTime, setExtraStartTime] = useState("15:30:00");
  const [extraEndTime, setExtraEndTime] = useState("16:20:00");

  // History & Drafts queries
  const [historyPage, setHistoryPage] = useState(1);
  const [draftsPage, setDraftsPage] = useState(1);
  const [historyFilters, setHistoryFilters] = useState({
    status: "",
    course: "",
    semester: "",
    class_section: "",
    subject: "",
    start_date: "",
    end_date: "",
    period_number: "",
    registration_number: "",
  });

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasUnsavedChanges]);

  // Core data queries
  const effectiveQuery = useQuery({
    queryKey: ["effective-sessions", academicDate],
    queryFn: () => fetchTodaysEffectiveSessions({ date: academicDate }),
    placeholderData: (prev) => prev,
  });

  const prerequisitesQuery = useQuery({
    queryKey: ["timetable-prerequisites", selectedClassId || "all", academicDate],
    queryFn: () =>
      fetchTimetablePrerequisites({
        class_section: selectedClassId || undefined,
        date: academicDate,
      }),
    enabled: isAdmin || (effectiveQuery.isSuccess && effectiveQuery.data.sessions.length === 0),
  });

  const departmentsQuery = useQuery({
    queryKey: ["departments"],
    queryFn: listDepartments,
  });
  const coursesQuery = useQuery({
    queryKey: ["courses"],
    queryFn: listCourses,
  });
  const semestersQuery = useQuery({
    queryKey: ["semesters"],
    queryFn: listSemesters,
  });
  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: listClassSections,
  });
  const subjectsQuery = useQuery({
    queryKey: ["subjects"],
    queryFn: listSubjects,
  });
  const assignmentsQuery = useQuery({
    queryKey: ["staff-assignments"],
    queryFn: () => listStaffAssignments(),
  });
  const staffQuery = useQuery({
    queryKey: ["staff-list-attendance"],
    queryFn: () => listStaff(),
    enabled: isAdmin,
  });

  const historyQuery = useQuery({
    queryKey: ["attendance-sessions-history", historyPage, historyFilters],
    queryFn: () =>
      listAttendanceSessionsPaginated({
        page: historyPage,
        page_size: 15,
        status: historyFilters.status || undefined,
        course: historyFilters.course || undefined,
        semester: historyFilters.semester || undefined,
        class_section: historyFilters.class_section || undefined,
        subject: historyFilters.subject || undefined,
        start_date: historyFilters.start_date || undefined,
        end_date: historyFilters.end_date || undefined,
        period_number: historyFilters.period_number ? Number(historyFilters.period_number) : undefined,
        registration_number: historyFilters.registration_number.trim() || undefined,
      }),
  });

  const draftsQuery = useQuery({
    queryKey: ["attendance-sessions-drafts", draftsPage],
    queryFn: () =>
      listAttendanceSessionsPaginated({
        page: draftsPage,
        page_size: 15,
        status: "PENDING",
        drafts_only: true,
      }),
  });

  const correctionRequestsQuery = useQuery({
    queryKey: ["attendance-correction-requests"],
    queryFn: () => listAttendanceCorrectionRequests(),
  });

  const effectiveSessions = effectiveQuery.data?.sessions || [];
  const blockedClasses = effectiveQuery.data?.blocked_classes || [];
  const diagnostics = effectiveQuery.data?.diagnostics || null;

  // Sync default Attendance Date to backend university-local date unless user picked one
  useEffect(() => {
    const serverDate = effectiveQuery.data?.date;
    if (serverDate && !userChangedDateRef.current && academicDate !== serverDate) {
      setAcademicDate(serverDate);
    }
  }, [effectiveQuery.data?.date, academicDate]);
  const departments = departmentsQuery.data || [];
  const courses = coursesQuery.data || [];
  const semesters = semestersQuery.data || [];
  const classes = classesQuery.data || [];
  const subjects = subjectsQuery.data || [];
  const assignments = assignmentsQuery.data || [];

  // Hydrate or merge AttendanceSession into local state cleanly
  const applySessionFromServer = useCallback(
    (sess: AttendanceSession, mode: "replace" | "merge_preserves_dirty") => {
      sessionVersionRef.current = sess.version ?? 1;
      setActiveSession(sess);

      if (mode === "replace") {
        const nextStatus: Record<string, AttendanceStatusType> = {};
        const nextMethod: Record<string, MarkingMethodType> = {};
        const nextRemarks: Record<string, string> = {};
        for (const r of sess.records) {
          nextStatus[r.student_enrollment] = r.status;
          nextMethod[r.student_enrollment] = r.marking_method || "MANUAL";
          nextRemarks[r.student_enrollment] = r.remarks || "";
        }
        setStatusMap(nextStatus);
        setMethodMap(nextMethod);
        setRemarksMap(nextRemarks);
        dirtyEnrollmentsRef.current.clear();
        setHasUnsavedChanges(false);
        setLastSavedAt(sess.last_draft_saved_at || null);
        setSaveStatus(sess.is_draft_saved ? "saved" : "idle");
        setSaveErrorText(null);
      } else {
        setStatusMap((prev) => {
          const next = { ...prev };
          for (const r of sess.records) {
            if (!dirtyEnrollmentsRef.current.has(r.student_enrollment)) {
              next[r.student_enrollment] = r.status;
            }
          }
          return next;
        });
        setMethodMap((prev) => {
          const next = { ...prev };
          for (const r of sess.records) {
            if (!dirtyEnrollmentsRef.current.has(r.student_enrollment) && r.marking_method) {
              next[r.student_enrollment] = r.marking_method;
            }
          }
          return next;
        });
        setRemarksMap((prev) => {
          const next = { ...prev };
          for (const r of sess.records) {
            if (!dirtyEnrollmentsRef.current.has(r.student_enrollment)) {
              next[r.student_enrollment] = r.remarks || "";
            }
          }
          return next;
        });
        if (sess.last_draft_saved_at) {
          setLastSavedAt(sess.last_draft_saved_at);
        }
      }
    },
    []
  );

  // Derive dependent Course -> Subject -> Class -> Period options directly from effectiveSessions
  const availableCourses = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const s of effectiveSessions) {
      const cls = classes.find((c) => c.id === s.class_section_id);
      const courseId = s.course_id || cls?.course || "";
      if (!courseId || map.has(courseId)) continue;
      const fullCourse = courses.find((c) => c.id === courseId);
      map.set(courseId, {
        id: courseId,
        code: s.course_code || fullCourse?.code || cls?.course_code || "",
        name: s.course_name || fullCourse?.name || cls?.course_name || "Course",
      });
    }
    return Array.from(map.values());
  }, [effectiveSessions, classes, courses]);

  const sessionsForCourse = useMemo(() => {
    if (!selectedCourseId) return effectiveSessions;
    return effectiveSessions.filter((s) => {
      const cId = s.course_id || classes.find((c) => c.id === s.class_section_id)?.course;
      return cId === selectedCourseId;
    });
  }, [effectiveSessions, selectedCourseId, classes]);

  const availableSubjects = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const s of sessionsForCourse) {
      if (s.subject && !map.has(s.subject)) {
        map.set(s.subject, {
          id: s.subject,
          code: s.subject_code || "",
          name: s.subject_name || "Subject",
        });
      }
    }
    return Array.from(map.values());
  }, [sessionsForCourse]);

  const sessionsForCourseAndSubject = useMemo(() => {
    if (!selectedSubjectId) return sessionsForCourse;
    return sessionsForCourse.filter((s) => s.subject === selectedSubjectId);
  }, [sessionsForCourse, selectedSubjectId]);

  const availableClasses = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const s of sessionsForCourseAndSubject) {
      if (!map.has(s.class_section_id)) {
        map.set(s.class_section_id, {
          id: s.class_section_id,
          label: s.class_section_label,
        });
      }
    }
    return Array.from(map.values());
  }, [sessionsForCourseAndSubject]);

  const filteredPeriodSessions = useMemo(() => {
    return sessionsForCourseAndSubject
      .filter((s) => !selectedClassId || s.class_section_id === selectedClassId)
      .sort((a, b) => a.period_number - b.period_number);
  }, [sessionsForCourseAndSubject, selectedClassId]);

  // Auto-select valid options safely
  useEffect(() => {
    if (availableCourses.length > 0 && !selectedCourseId && !userChangedCourseRef.current) {
      setSelectedCourseId(availableCourses[0].id);
    } else if (
      selectedCourseId &&
      availableCourses.length > 0 &&
      !availableCourses.some((c) => c.id === selectedCourseId)
    ) {
      setSelectedCourseId(availableCourses.length === 1 ? availableCourses[0].id : "");
    }
  }, [availableCourses, selectedCourseId]);

  useEffect(() => {
    if (availableSubjects.length === 1 && !selectedSubjectId) {
      setSelectedSubjectId(availableSubjects[0].id);
    } else if (selectedSubjectId && availableSubjects.length > 0 && !availableSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId("");
    }
  }, [availableSubjects, selectedSubjectId]);

  useEffect(() => {
    if (availableClasses.length === 1 && !selectedClassId) {
      setSelectedClassId(availableClasses[0].id);
    } else if (selectedClassId && availableClasses.length > 0 && !availableClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId("");
    }
  }, [availableClasses, selectedClassId]);

  useEffect(() => {
    if (filteredPeriodSessions.length === 1 && !selectedTimetableSessionId) {
      setSelectedTimetableSessionId(filteredPeriodSessions[0].id);
    } else if (
      selectedTimetableSessionId &&
      filteredPeriodSessions.length > 0 &&
      !filteredPeriodSessions.some((p) => p.id === selectedTimetableSessionId)
    ) {
      setSelectedTimetableSessionId(filteredPeriodSessions[0].id);
    }
  }, [filteredPeriodSessions, selectedTimetableSessionId]);

  const selectedEffectivePeriod = useMemo(
    () => effectiveSessions.find((s) => s.id === selectedTimetableSessionId) || null,
    [effectiveSessions, selectedTimetableSessionId]
  );

  // Mutations
  const openOrLoadSession = useCallback(
    async (item: EffectiveTimetableSessionItem) => {
      setFeedback(null);
      setSubmittedBanner(false);
      setScanLog([]);
      setLastScanned(null);
      try {
        let loaded: AttendanceSession;
        if (
          item.attendance_session_id &&
          ["SUBMITTED", "LOCKED", "CANCELLED"].includes(item.attendance_status)
        ) {
          loaded = await fetchAttendanceSession(item.attendance_session_id);
        } else {
          loaded = await openAttendanceSession({
            timetable_session: item.id,
            academic_date: academicDate,
          });
        }
        applySessionFromServer(loaded, "replace");
        setSelectedTimetableSessionId(item.id);
        if (item.course_id) setSelectedCourseId(item.course_id);
        if (item.subject) setSelectedSubjectId(item.subject);
        setSelectedClassId(item.class_section_id);
      } catch (err) {
        setFeedback({ type: "err", text: extractApiErrorMessage(err) });
      }
    },
    [academicDate, applySessionFromServer]
  );

  // Deep link handler (?session=... or ?timetable_session=... or ?class_section=...)
  const handledDeepLinkRef = useRef<string>("");
  useEffect(() => {
    const paramSessionId = searchParams.get("session");
    const paramTimetableId = searchParams.get("timetable_session");
    const key = `${paramSessionId || ""}:${paramTimetableId || ""}:${academicDate}`;
    if (!paramSessionId && !paramTimetableId) return;
    if (handledDeepLinkRef.current === key) return;

    if (paramSessionId) {
      handledDeepLinkRef.current = key;
      fetchAttendanceSession(paramSessionId)
        .then((sess) => {
          applySessionFromServer(sess, "replace");
          setWorkspaceTab("mark");
        })
        .catch((err) => setFeedback({ type: "err", text: extractApiErrorMessage(err) }));
      return;
    }

    if (paramTimetableId && effectiveSessions.length > 0) {
      const match = effectiveSessions.find((s) => s.id === paramTimetableId);
      if (match) {
        handledDeepLinkRef.current = key;
        openOrLoadSession(match);
      }
    }
  }, [searchParams, academicDate, effectiveSessions, applySessionFromServer, openOrLoadSession]);

  const openExtraMutation = useMutation({
    mutationFn: openExtraAttendanceSession,
    onSuccess: (sess) => {
      applySessionFromServer(sess, "replace");
      setShowExtraForm(false);
      setFeedback({ type: "ok", text: `Extra session opened for Period ${sess.period_number}.` });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions-history"] });
    },
    onError: (err) => setFeedback({ type: "err", text: extractApiErrorMessage(err) }),
  });

  // Serialized Draft Save helper (used by both manual "Save Draft" and debounced autosave)
  const executeSaveDraft = useCallback(
    async (sess: AttendanceSession, explicitRecords?: typeof statusMap) => {
      if (isSavingRef.current || sess.status !== "PENDING") return;
      isSavingRef.current = true;
      setSaveStatus("saving");
      setSaveErrorText(null);
      const revAtStart = editRevisionRef.current;
      const sourceStatuses = explicitRecords || statusMap;

      const payloadRecords = sess.records.map((r) => ({
        student_enrollment: r.student_enrollment,
        status: sourceStatuses[r.student_enrollment] ?? r.status,
        remarks: remarksMap[r.student_enrollment] ?? r.remarks ?? "",
        marking_method: methodMap[r.student_enrollment] ?? r.marking_method ?? "MANUAL",
      }));

      try {
        const updated = await saveAttendanceDraft(sess.id, {
          expected_version: sessionVersionRef.current,
          records: payloadRecords,
        });
        sessionVersionRef.current = updated.version ?? sessionVersionRef.current + 1;
        setActiveSession(updated);
        // Only clear dirty flags if user didn't edit again while save was in-flight
        if (editRevisionRef.current === revAtStart) {
          dirtyEnrollmentsRef.current.clear();
          setHasUnsavedChanges(false);
        }
        setLastSavedAt(updated.last_draft_saved_at || new Date().toISOString());
        setSaveStatus("saved");
        queryClient.invalidateQueries({ queryKey: ["effective-sessions"] });
        queryClient.invalidateQueries({ queryKey: ["attendance-sessions-drafts"] });
      } catch (err) {
        const msg = extractApiErrorMessage(err);
        // Handle 409 optimistic concurrency conflict cleanly
        if (msg.toLowerCase().includes("modified by another") || msg.toLowerCase().includes("refresh")) {
          try {
            const latest = await fetchAttendanceSession(sess.id);
            applySessionFromServer(latest, "merge_preserves_dirty");
            setFeedback({
              type: "warn",
              text: "Concurrent update detected (for example from a QR scan). Latest records were merged without losing your manual edits.",
            });
          } catch {
            // keep existing error
          }
        }
        setSaveStatus("error");
        setSaveErrorText(msg);
      } finally {
        isSavingRef.current = false;
      }
    },
    [statusMap, remarksMap, methodMap, applySessionFromServer, queryClient]
  );

  // Debounced autosave (1.5s after manual edit)
  useEffect(() => {
    if (!activeSession || activeSession.status !== "PENDING" || !hasUnsavedChanges) return;
    const timer = window.setTimeout(() => {
      executeSaveDraft(activeSession);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [activeSession, hasUnsavedChanges, statusMap, remarksMap, executeSaveDraft]);

  const scanQrMutation = useMutation({
    mutationFn: ({ sessionId, qr_code }: { sessionId: string; qr_code: string }) =>
      scanStudentQrAttendance(sessionId, { qr_code, status: "PRESENT" }),
    onSuccess: (res) => {
      const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const stu = res.scanned_student;

      // Update just the scanned student without clobbering manual dirty edits
      setStatusMap((prev) => ({
        ...prev,
        [stu.student_enrollment]: stu.status,
      }));
      setMethodMap((prev) => ({
        ...prev,
        [stu.student_enrollment]: stu.marking_method || (stu.status === "PRESENT" ? "QR" : "MANUAL"),
      }));
      dirtyEnrollmentsRef.current.delete(stu.student_enrollment);

      applySessionFromServer(res.session, "merge_preserves_dirty");

      setLastScanned({
        registration_number: stu.registration_number,
        full_name: stu.full_name,
        status: stu.status,
        already_marked: res.already_marked,
        timestamp: ts,
      });

      const logMsg = res.already_marked
        ? `Already marked: ${stu.full_name} (${stu.registration_number}) — ${res.message || "Attendance already marked."}`
        : `Marked ${stu.status} via QR: ${stu.full_name} (${stu.registration_number})`;

      setScanLog((prev) => [{ text: logMsg, ok: !res.already_marked, ts }, ...prev.slice(0, 14)]);
      setManualQrInput("");
      setFeedback({ type: res.already_marked ? "warn" : "ok", text: logMsg });
      queryClient.invalidateQueries({ queryKey: ["effective-sessions"] });
    },
    onError: (err) => {
      const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const msg = extractApiErrorMessage(err);
      setScanLog((prev) => [{ text: `Scan rejected: ${msg}`, ok: false, ts }, ...prev.slice(0, 14)]);
      setFeedback({ type: "err", text: msg });
    },
  });

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!activeSession) throw new Error("No active attendance session");
      const records = activeSession.records.map((r) => {
        const current = statusMap[r.student_enrollment] ?? r.status;
        const finalized: AttendanceStatusType =
          current === "PENDING" ? "ABSENT" : current;
        return {
          student_enrollment: r.student_enrollment,
          status: finalized,
          remarks: remarksMap[r.student_enrollment] ?? r.remarks ?? "",
          marking_method: methodMap[r.student_enrollment] ?? r.marking_method ?? "MANUAL",
        };
      });
      return submitAttendanceSession(activeSession.id, {
        lock_immediately: true,
        expected_version: sessionVersionRef.current,
        records,
      });
    },
    onSuccess: (submitted) => {
      applySessionFromServer(submitted, "replace");
      setReviewModalOpen(false);
      setSubmittedBanner(true);
      setFeedback({ type: "ok", text: "Attendance submitted successfully." });
      queryClient.invalidateQueries({ queryKey: ["effective-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions-history"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
      queryClient.invalidateQueries({ queryKey: ["admin-attendance-monitoring"] });
      queryClient.invalidateQueries({ queryKey: ["period-matrix"] });
    },
    onError: async (err) => {
      const msg = extractApiErrorMessage(err);
      if (activeSession && msg.toLowerCase().includes("modified by another")) {
        try {
          const latest = await fetchAttendanceSession(activeSession.id);
          applySessionFromServer(latest, "merge_preserves_dirty");
        } catch {
          // ignore
        }
      }
      setFeedback({ type: "err", text: msg });
    },
  });

  const cancelSessionMutation = useMutation({
    mutationFn: ({ sessionId, reason }: { sessionId: string; reason: string }) =>
      cancelAttendanceSession(sessionId, reason),
    onSuccess: (cancelled) => {
      applySessionFromServer(cancelled, "replace");
      setFeedback({ type: "warn", text: "Period attendance session marked as CANCELLED." });
      queryClient.invalidateQueries({ queryKey: ["effective-sessions"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => setFeedback({ type: "err", text: extractApiErrorMessage(err) }),
  });

  const requestCorrectionMutation = useMutation({
    mutationFn: createAttendanceCorrectionRequest,
    onSuccess: () => {
      setCorrectionModalOpen(false);
      setCorrectionReason("");
      setCorrectionTargets({});
      setFeedback({ type: "ok", text: "Correction request submitted for administrator approval." });
      queryClient.invalidateQueries({ queryKey: ["attendance-correction-requests"] });
    },
    onError: (err) => setFeedback({ type: "err", text: extractApiErrorMessage(err) }),
  });

  const directCorrectionMutation = useMutation({
    mutationFn: ({
      sessionId,
      reason,
      corrections,
    }: {
      sessionId: string;
      reason: string;
      corrections: Array<{ student_enrollment: string; status: AttendanceStatusType }>;
    }) => correctAttendanceRecords(sessionId, { reason, corrections }),
    onSuccess: (updated) => {
      applySessionFromServer(updated, "replace");
      setCorrectionModalOpen(false);
      setCorrectionReason("");
      setCorrectionTargets({});
      setFeedback({ type: "ok", text: "Authorized attendance correction applied and audited." });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions-history"] });
      queryClient.invalidateQueries({ queryKey: ["admin-attendance-monitoring"] });
      queryClient.invalidateQueries({ queryKey: ["period-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => setFeedback({ type: "err", text: extractApiErrorMessage(err) }),
  });

  const reviewCorrectionMutation = useMutation({
    mutationFn: ({
      requestId,
      decision,
      remarks,
    }: {
      requestId: string;
      decision: "APPROVED" | "REJECTED";
      remarks: string;
    }) => reviewAttendanceCorrectionRequest(requestId, { decision, review_remarks: remarks }),
    onSuccess: (req) => {
      setFeedback({ type: "ok", text: `Correction request ${req.status.toLowerCase()}.` });
      queryClient.invalidateQueries({ queryKey: ["attendance-correction-requests"] });
      queryClient.invalidateQueries({ queryKey: ["attendance-sessions-history"] });
      queryClient.invalidateQueries({ queryKey: ["admin-attendance-monitoring"] });
      queryClient.invalidateQueries({ queryKey: ["period-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => setFeedback({ type: "err", text: extractApiErrorMessage(err) }),
  });

  // Roster computations
  const sessionEditable = activeSession?.status === "PENDING";

  const sortedRoster = useMemo(
    () => (activeSession ? sortRecordsByRollNumber(activeSession.records) : []),
    [activeSession]
  );

  const visibleRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return sortedRoster.filter((r) => {
      const st = statusMap[r.student_enrollment] ?? r.status;
      if (rosterFilter !== "ALL") {
        if (rosterFilter === "ABSENT") {
          // When editable, ABSENT filter previews students who will become absent (ABSENT or PENDING)
          if (sessionEditable ? st !== "ABSENT" && st !== "PENDING" : st !== "ABSENT") return false;
        } else if (st !== rosterFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.registration_number.toLowerCase().includes(q) ||
        (r.roll_number || "").toLowerCase().includes(q)
      );
    });
  }, [sortedRoster, statusMap, rosterSearch, rosterFilter, sessionEditable]);

  const counts = useMemo(() => {
    let total = sortedRoster.length;
    let present = 0;
    let absentFinal = 0;
    let unmarked = 0;
    let od = 0;
    let exempted = 0;

    for (const r of sortedRoster) {
      const st = statusMap[r.student_enrollment] ?? r.status;
      if (st === "PRESENT") present++;
      else if (st === "ABSENT") absentFinal++;
      else if (st === "OD") od++;
      else if (st === "EXEMPTED") exempted++;
      else unmarked++;
    }

    const absentOnSubmission = absentFinal + unmarked;
    const eligibleForRate = total - exempted;
    const attendedForRate = present + od;
    const percentage =
      eligibleForRate > 0 ? Number(((attendedForRate / eligibleForRate) * 100).toFixed(2)) : 0;
    const markedProgressCount = present + od + exempted + (sessionEditable ? 0 : absentFinal);
    const coveragePct = total > 0 ? Math.round((markedProgressCount / total) * 100) : 0;

    return {
      total,
      present,
      absentFinal,
      absentOnSubmission,
      unmarked,
      od,
      exempted,
      percentage,
      coveragePct,
      ordinaryCount: total - od - exempted,
    };
  }, [sortedRoster, statusMap, sessionEditable]);

  const absentPreviewList = useMemo(
    () =>
      sortedRoster.filter((r) => {
        const st = statusMap[r.student_enrollment] ?? r.status;
        return st === "PENDING" || st === "ABSENT";
      }),
    [sortedRoster, statusMap]
  );

  // Header checkbox state for visible ordinary students
  const visibleOrdinaryRecords = useMemo(
    () =>
      visibleRoster.filter((r) => {
        const st = statusMap[r.student_enrollment] ?? r.status;
        return st !== "OD" && st !== "EXEMPTED";
      }),
    [visibleRoster, statusMap]
  );

  const visibleCheckedCount = useMemo(
    () =>
      visibleOrdinaryRecords.filter(
        (r) => (statusMap[r.student_enrollment] ?? r.status) === "PRESENT"
      ).length,
    [visibleOrdinaryRecords, statusMap]
  );

  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!headerCheckboxRef.current) return;
    headerCheckboxRef.current.indeterminate =
      visibleCheckedCount > 0 && visibleCheckedCount < visibleOrdinaryRecords.length;
  }, [visibleCheckedCount, visibleOrdinaryRecords.length]);

  // Selection handlers
  const handleToggleStudent = useCallback(
    (enrollmentId: string, checked: boolean) => {
      if (!sessionEditable) return;
      const current = statusMap[enrollmentId];
      if (current === "OD" || current === "EXEMPTED") return;
      editRevisionRef.current += 1;
      dirtyEnrollmentsRef.current.add(enrollmentId);
      setHasUnsavedChanges(true);
      setStatusMap((prev) => ({
        ...prev,
        [enrollmentId]: checked ? "PRESENT" : "PENDING",
      }));
      setMethodMap((prev) => ({
        ...prev,
        [enrollmentId]: "MANUAL",
      }));
    },
    [sessionEditable, statusMap]
  );

  const handleBulkSelect = useCallback(
    (targetRecords: StudentAttendanceRecord[], targetStatus: "PRESENT" | "PENDING") => {
      if (!sessionEditable) return;
      editRevisionRef.current += 1;
      setStatusMap((prev) => {
        const next = { ...prev };
        for (const r of targetRecords) {
          const cur = prev[r.student_enrollment] ?? r.status;
          if (cur === "OD" || cur === "EXEMPTED") continue;
          next[r.student_enrollment] = targetStatus;
          dirtyEnrollmentsRef.current.add(r.student_enrollment);
        }
        return next;
      });
      setMethodMap((prev) => {
        const next = { ...prev };
        for (const r of targetRecords) {
          const cur = statusMap[r.student_enrollment] ?? r.status;
          if (cur === "OD" || cur === "EXEMPTED") continue;
          next[r.student_enrollment] = "MANUAL";
        }
        return next;
      });
      setHasUnsavedChanges(true);
    },
    [sessionEditable, statusMap]
  );

  const handleClearSelectionClick = useCallback(() => {
    if (!sessionEditable) return;
    if (counts.present > 0) {
      setClearConfirmOpen(true);
    } else {
      handleBulkSelect(sortedRoster, "PENDING");
    }
  }, [sessionEditable, counts.present, handleBulkSelect, sortedRoster]);

  const handleQrScanSubmit = useCallback(
    (rawCode: string) => {
      if (!activeSession || !sessionEditable) return;
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      scanQrMutation.mutate({ sessionId: activeSession.id, qr_code: cleaned });
    },
    [activeSession, sessionEditable, scanQrMutation]
  );

  const nextAvailablePeriod = useMemo(() => {
    if (!activeSession) return null;
    return (
      effectiveSessions.find(
        (s) =>
          s.id !== activeSession.timetable_session &&
          s.period_number > activeSession.period_number &&
          (s.attendance_status === "NOT_OPENED" || s.attendance_status === "PENDING")
      ) ||
      effectiveSessions.find(
        (s) =>
          s.id !== activeSession.timetable_session &&
          (s.attendance_status === "NOT_OPENED" || s.attendance_status === "PENDING")
      ) ||
      null
    );
  }, [effectiveSessions, activeSession]);

  // Context Metadata display values (from activeSession or selectedEffectivePeriod)
  const contextDisplay = useMemo(() => {
    if (activeSession) {
      const cls = classes.find((c) => c.id === activeSession.class_section);
      return {
        date: activeSession.academic_date,
        day: getWeekdayName(activeSession.academic_date),
        department: activeSession.department_name || "—",
        course:
          activeSession.course_name ||
          (activeSession.course_code ? `${activeSession.course_code}` : cls?.course_name || "—"),
        academicYear: activeSession.academic_year_name || "—",
        yearOfStudy: activeSession.year_of_study ? `Year ${activeSession.year_of_study}` : "—",
        semester: activeSession.semester_name || cls?.semester_name || "—",
        classSection: activeSession.class_section_label,
        subjectCode: activeSession.subject_code,
        subjectName: activeSession.subject_name,
        staffName: activeSession.marked_by_name || activeSession.scheduled_staff_name,
        employeeCode:
          activeSession.marked_by_employee_code || activeSession.scheduled_staff_employee_code || "—",
        periodNumber: `Period ${activeSession.period_number}`,
        startTime: activeSession.start_time.slice(0, 5),
        endTime: activeSession.end_time.slice(0, 5),
      };
    }
    if (selectedEffectivePeriod) {
      return {
        date: academicDate,
        day: getWeekdayName(academicDate),
        department: selectedEffectivePeriod.department_name || "—",
        course:
          selectedEffectivePeriod.course_name || selectedEffectivePeriod.course_code || "—",
        academicYear: selectedEffectivePeriod.academic_year_name || "—",
        yearOfStudy: selectedEffectivePeriod.year_of_study
          ? `Year ${selectedEffectivePeriod.year_of_study}`
          : "—",
        semester: selectedEffectivePeriod.semester_name || "—",
        classSection: selectedEffectivePeriod.class_section_label,
        subjectCode: selectedEffectivePeriod.subject_code || "—",
        subjectName: selectedEffectivePeriod.subject_name || "—",
        staffName: selectedEffectivePeriod.staff_name || user?.full_name || "—",
        employeeCode: selectedEffectivePeriod.staff_employee_code || "—",
        periodNumber: `Period ${selectedEffectivePeriod.period_number}`,
        startTime: selectedEffectivePeriod.start_time.slice(0, 5),
        endTime: selectedEffectivePeriod.end_time.slice(0, 5),
      };
    }
    return null;
  }, [activeSession, selectedEffectivePeriod, classes, academicDate, user]);

  // Review disabled reasons
  const submitDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (!activeSession) reasons.push("Load a period session first.");
    else if (!sessionEditable) reasons.push(`Session is already ${activeSession.status}.`);
    else if (sortedRoster.length === 0) reasons.push("No eligible enrolled students found.");
    if (submitMutation.isPending) reasons.push("Submission in progress.");
    return reasons;
  }, [activeSession, sessionEditable, sortedRoster.length, submitMutation.isPending]);

  const pendingCorrections = useMemo(
    () => (correctionRequestsQuery.data || []).filter((r) => r.status === "PENDING"),
    [correctionRequestsQuery.data]
  );

  // Admin extra class subjects
  const extraSubjects = useMemo(() => {
    if (!extraClassId) return subjects;
    const assignedIds = new Set(
      assignments.filter((a) => a.class_section === extraClassId && a.is_active).map((a) => a.subject)
    );
    return assignedIds.size > 0 ? subjects.filter((s) => assignedIds.has(s.id)) : subjects;
  }, [extraClassId, assignments, subjects]);

  return (
    <div className="space-y-5 pb-20">
      {/* Page Header & Workspace Sub-Navigation */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Mark Student Attendance
          </h1>
          <p className="mt-0.5 text-sm text-[#64748B]">
            Select an assigned class and period to record student attendance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={workspaceTab === "mark" ? "default" : "outline"}
            size="sm"
            onClick={() => switchWorkspaceTab("mark")}
            className={workspaceTab === "mark" ? "bg-[#2563EB] hover:bg-[#1D4ED8]" : ""}
          >
            <ClipboardCheck className="mr-1.5 h-4 w-4" />
            Mark Attendance
          </Button>
          <Button
            type="button"
            variant={workspaceTab === "periods" ? "default" : "outline"}
            size="sm"
            onClick={() => switchWorkspaceTab("periods")}
            className={workspaceTab === "periods" ? "bg-[#2563EB] hover:bg-[#1D4ED8]" : ""}
          >
            <CalendarDays className="mr-1.5 h-4 w-4" />
            Today&apos;s Periods ({effectiveSessions.length})
          </Button>
          <Button
            type="button"
            variant={workspaceTab === "history" ? "default" : "outline"}
            size="sm"
            onClick={() => switchWorkspaceTab("history")}
            className={workspaceTab === "history" ? "bg-[#2563EB] hover:bg-[#1D4ED8]" : ""}
          >
            <History className="mr-1.5 h-4 w-4" />
            Attendance History
          </Button>
          <Button
            type="button"
            variant={workspaceTab === "drafts" ? "default" : "outline"}
            size="sm"
            onClick={() => switchWorkspaceTab("drafts")}
            className={workspaceTab === "drafts" ? "bg-[#2563EB] hover:bg-[#1D4ED8]" : ""}
          >
            <FilePenLine className="mr-1.5 h-4 w-4" />
            Saved Drafts
          </Button>
          <Button
            type="button"
            variant={workspaceTab === "summary" ? "default" : "outline"}
            size="sm"
            onClick={() => switchWorkspaceTab("summary")}
            className={workspaceTab === "summary" ? "bg-[#2563EB] hover:bg-[#1D4ED8]" : ""}
          >
            <Users className="mr-1.5 h-4 w-4" />
            Attendance Summary
          </Button>
          {isAdmin && (
            <Button
              type="button"
              variant={workspaceTab === "monitoring" ? "default" : "outline"}
              size="sm"
              onClick={() => switchWorkspaceTab("monitoring")}
              className={workspaceTab === "monitoring" ? "bg-[#2563EB] hover:bg-[#1D4ED8]" : ""}
            >
              <ShieldAlert className="mr-1.5 h-4 w-4" />
              Admin Monitoring
            </Button>
          )}
        </div>
      </div>

      {/* Feedback & Submission Success Banner */}
      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : feedback.type === "warn"
                ? "border-amber-200 bg-amber-50 text-amber-800"
                : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {submittedBanner && activeSession && (
        <Card className="border-emerald-300 bg-emerald-50/70">
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#16A34A]" />
              <div>
                <p className="font-semibold text-emerald-900">
                  Attendance submitted successfully.
                </p>
                <p className="text-xs text-emerald-800">
                  {activeSession.class_section_label} · {activeSession.subject_code} · Period{" "}
                  {activeSession.period_number} ({counts.present} Present, {counts.absentFinal} Absent,{" "}
                  {counts.percentage}% attendance)
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSubmittedBanner(false)}
              >
                View Attendance
              </Button>
              {nextAvailablePeriod && (
                <Button
                  type="button"
                  size="sm"
                  className="bg-[#2563EB] hover:bg-[#1D4ED8]"
                  onClick={() => openOrLoadSession(nextAvailablePeriod)}
                >
                  Go to Next Period (P{nextAvailablePeriod.period_number})
                  <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => switchWorkspaceTab("history")}
              >
                Attendance History
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigate("/dashboard")}
              >
                <LayoutDashboard className="mr-1 h-3.5 w-3.5" />
                Back to Dashboard
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 1: MARK ATTENDANCE */}
      {workspaceTab === "mark" && (
        <div className="space-y-5">
          {/* Section A: Attendance Context & Dependent Dropdowns */}
          <Card className="border-[#E2E8F0]">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base font-semibold text-slate-900">
                  Select Course, Subject &amp; Period
                </CardTitle>
                <p className="text-xs text-[#64748B]">
                  Choose a scheduled period for {academicDate} ({getWeekdayName(academicDate)}) to load eligible students.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    effectiveQuery.refetch();
                    prerequisitesQuery.refetch();
                  }}
                  disabled={effectiveQuery.isFetching}
                >
                  <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${effectiveQuery.isFetching ? "animate-spin" : ""}`} />
                  Refresh Schedule
                </Button>
                {isAdmin && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowExtraForm((v) => !v)}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Extra Class
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {effectiveQuery.isError && (
                <QueryErrorAlert
                  label="scheduled periods"
                  error={effectiveQuery.error}
                  onRetry={() => effectiveQuery.refetch()}
                  isFetching={effectiveQuery.isFetching}
                />
              )}

              {/* Extra Session Form (Admin Only) */}
              {isAdmin && showExtraForm && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                  <h3 className="mb-3 text-sm font-semibold text-slate-800">
                    Open Approved Extra Attendance Session
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <Label htmlFor="extra-class">Class</Label>
                      <Select
                        id="extra-class"
                        value={extraClassId}
                        onChange={(e) => {
                          setExtraClassId(e.target.value);
                          setExtraSubjectId("");
                        }}
                      >
                        <option value="">Select class...</option>
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.course_code} - {c.name} ({c.semester_name})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="extra-subject">Subject</Label>
                      <Select
                        id="extra-subject"
                        value={extraSubjectId}
                        onChange={(e) => setExtraSubjectId(e.target.value)}
                      >
                        <option value="">Select subject...</option>
                        {extraSubjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} - {s.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="extra-period">Period #</Label>
                      <Input
                        id="extra-period"
                        type="number"
                        min={1}
                        max={12}
                        value={extraPeriodNumber}
                        onChange={(e) => setExtraPeriodNumber(Number(e.target.value) || 1)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="extra-start">Start Time</Label>
                      <Input
                        id="extra-start"
                        value={extraStartTime}
                        onChange={(e) => setExtraStartTime(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="extra-end">End Time</Label>
                      <Input
                        id="extra-end"
                        value={extraEndTime}
                        onChange={(e) => setExtraEndTime(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => setShowExtraForm(false)}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!extraClassId || !extraSubjectId || openExtraMutation.isPending}
                      onClick={() =>
                        openExtraMutation.mutate({
                          class_section: extraClassId,
                          subject: extraSubjectId,
                          period_number: extraPeriodNumber,
                          start_time: extraStartTime,
                          end_time: extraEndTime,
                          academic_date: academicDate,
                        })
                      }
                    >
                      {openExtraMutation.isPending ? "Opening..." : "Open Extra Session"}
                    </Button>
                  </div>
                </div>
              )}

              {/* Dependent Dropdown Row */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <Label htmlFor="att-date">Attendance Date</Label>
                  <Input
                    id="att-date"
                    type="date"
                    value={academicDate}
                    max={todayLocal}
                    onChange={(e) => {
                      if (hasUnsavedChanges && !window.confirm("Switch date and discard unsaved local selections?")) {
                        return;
                      }
                      userChangedDateRef.current = true;
                      setAcademicDate(e.target.value || todayLocal);
                      setActiveSession(null);
                      setSelectedTimetableSessionId("");
                    }}
                  />
                </div>

                <div>
                  <Label htmlFor="att-course">1. Choose Course</Label>
                  <Select
                    id="att-course"
                    value={selectedCourseId}
                    onChange={(e) => {
                      userChangedCourseRef.current = true;
                      setSelectedCourseId(e.target.value);
                      setSelectedSubjectId("");
                      setSelectedClassId("");
                      setSelectedTimetableSessionId("");
                    }}
                  >
                    <option value="">All Courses ({availableCourses.length})</option>
                    {availableCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="att-subject">2. Subject</Label>
                  <Select
                    id="att-subject"
                    value={selectedSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setSelectedTimetableSessionId("");
                    }}
                  >
                    <option value="">All Subjects ({availableSubjects.length})</option>
                    {availableSubjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} - {s.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="att-class">3. Class Section</Label>
                  <Select
                    id="att-class"
                    value={selectedClassId}
                    onChange={(e) => {
                      setSelectedClassId(e.target.value);
                      setSelectedTimetableSessionId("");
                    }}
                  >
                    <option value="">All Classes ({availableClasses.length})</option>
                    {availableClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="att-period">4. Scheduled Period</Label>
                  <div className="flex gap-2">
                    <Select
                      id="att-period"
                      value={selectedTimetableSessionId}
                      onChange={(e) => setSelectedTimetableSessionId(e.target.value)}
                    >
                      <option value="">Select period...</option>
                      {filteredPeriodSessions.map((p) => (
                        <option key={p.id} value={p.id}>
                          Period {p.period_number} ({p.start_time.slice(0, 5)}-{p.end_time.slice(0, 5)}) ·{" "}
                          {p.subject_code} [{p.attendance_status}]
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!selectedEffectivePeriod}
                      onClick={() => selectedEffectivePeriod && openOrLoadSession(selectedEffectivePeriod)}
                      className="shrink-0 bg-[#2563EB] hover:bg-[#1D4ED8]"
                    >
                      Load Students
                    </Button>
                  </div>
                </div>
              </div>

              {/* Empty & Diagnostic States */}
              {!effectiveQuery.isLoading && !effectiveQuery.isError && effectiveSessions.length === 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                    <div className="space-y-1.5">
                      <p className="font-semibold">
                        {diagnostics && !diagnostics.has_published_timetable
                          ? "No timetable has been configured for this class. Please contact the administrator."
                          : "No classes scheduled for the selected date."}
                      </p>
                      {diagnostics?.message && <p className="text-xs text-amber-800">{diagnostics.message}</p>}
                      {prerequisitesQuery.data && !prerequisitesQuery.data.ready && (
                        <div className="mt-2 rounded border border-amber-300 bg-white/80 p-2.5 text-xs">
                          <p className="mb-1 font-semibold text-slate-800">
                            Admin Prerequisite Checklist:
                          </p>
                          <ul className="space-y-1">
                            {prerequisitesQuery.data.items.map((item) => (
                              <li key={item.key} className="flex items-center justify-between gap-2">
                                <span className={item.ok ? "text-emerald-700" : "text-red-700 font-medium"}>
                                  {item.ok ? "OK" : "Missing"}: {item.label} — {item.detail}
                                </span>
                                {isAdmin && !item.ok && (
                                  <button
                                    type="button"
                                    className="text-blue-600 underline"
                                    onClick={() => navigate(item.route)}
                                  >
                                    Configure
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {blockedClasses.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <strong>Blocked classes for {academicDate}:</strong>{" "}
                  {blockedClasses.map((b) => `${b.class_section_label} (${b.reason})`).join("; ")}
                </div>
              )}

              {/* Period Cards Selector */}
              {filteredPeriodSessions.length > 0 && (
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {filteredPeriodSessions.map((item) => {
                    const isSelected = activeSession?.timetable_session === item.id;
                    const badge = mapPeriodLifecycleBadge(item, academicDate, todayLocal);
                    const buttonLabel =
                      item.attendance_status === "LOCKED"
                        ? "LOCKED"
                        : item.attendance_status === "SUBMITTED"
                          ? "View Attendance"
                          : item.attendance_status === "PENDING"
                            ? "Continue Attendance"
                            : "Open & Scan QR";

                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col justify-between rounded-lg border p-3.5 transition ${
                          isSelected
                            ? "border-[#2563EB] bg-blue-50/40 ring-1 ring-[#2563EB]"
                            : "border-[#E2E8F0] bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              Hour {item.period_number}
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-slate-800">
                            {item.subject_code} — {item.subject_name}
                          </p>
                          <p className="text-xs text-[#64748B]">
                            {item.class_section_label} · {item.start_time.slice(0, 5)} – {item.end_time.slice(0, 5)}
                            {item.is_substitute ? " · Approved Substitute" : ""}
                          </p>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={item.attendance_status === "LOCKED" ? "outline" : "default"}
                            onClick={() => openOrLoadSession(item)}
                            className={
                              item.attendance_status === "NOT_OPENED" || item.attendance_status === "PENDING"
                                ? "bg-[#2563EB] hover:bg-[#1D4ED8]"
                                : ""
                            }
                          >
                            {buttonLabel}
                          </Button>
                          {(item.attendance_status === "SUBMITTED" || item.attendance_status === "LOCKED") &&
                            item.attendance_session_id && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={async () => {
                                  await openOrLoadSession(item);
                                  setCorrectionModalOpen(true);
                                }}
                              >
                                Request Correction
                              </Button>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Section A: Complete 15-field Attendance Context Strip */}
              {contextDisplay && (
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                      Attendance Context Details
                    </span>
                    {activeSession && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                          Session Status: {activeSession.status}
                        </span>
                        {activeSession.status === "PENDING" && isAdmin && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const reason = window.prompt("Reason for cancelling this period attendance session:", "Holiday / Cancelled class");
                              if (reason !== null && reason.trim()) {
                                cancelSessionMutation.mutate({ sessionId: activeSession.id, reason: reason.trim() });
                              }
                            }}
                          >
                            <XCircle className="mr-1 h-3.5 w-3.5 text-red-600" />
                            Cancel Period
                          </Button>
                        )}
                        {(activeSession.status === "SUBMITTED" || activeSession.status === "LOCKED") && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setCorrectionModalOpen(true)}
                          >
                            <FilePenLine className="mr-1 h-3.5 w-3.5" />
                            {isAdmin ? "Correct Attendance" : "Request Correction"}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-5">
                    <div><span className="text-[#64748B]">Date:</span> <strong>{contextDisplay.date}</strong></div>
                    <div><span className="text-[#64748B]">Day:</span> <strong>{contextDisplay.day}</strong></div>
                    <div><span className="text-[#64748B]">Department:</span> <strong>{contextDisplay.department}</strong></div>
                    <div><span className="text-[#64748B]">Course:</span> <strong>{contextDisplay.course}</strong></div>
                    <div><span className="text-[#64748B]">Academic Year:</span> <strong>{contextDisplay.academicYear}</strong></div>
                    <div><span className="text-[#64748B]">Year of Study:</span> <strong>{contextDisplay.yearOfStudy}</strong></div>
                    <div><span className="text-[#64748B]">Semester:</span> <strong>{contextDisplay.semester}</strong></div>
                    <div><span className="text-[#64748B]">Class Section:</span> <strong>{contextDisplay.classSection}</strong></div>
                    <div><span className="text-[#64748B]">Subject Code:</span> <strong>{contextDisplay.subjectCode}</strong></div>
                    <div><span className="text-[#64748B]">Subject Name:</span> <strong>{contextDisplay.subjectName}</strong></div>
                    <div><span className="text-[#64748B]">Staff Name:</span> <strong>{contextDisplay.staffName}</strong></div>
                    <div><span className="text-[#64748B]">Employee Code:</span> <strong>{contextDisplay.employeeCode}</strong></div>
                    <div><span className="text-[#64748B]">Period:</span> <strong>{contextDisplay.periodNumber}</strong></div>
                    <div><span className="text-[#64748B]">Start Time:</span> <strong>{contextDisplay.startTime}</strong></div>
                    <div><span className="text-[#64748B]">End Time:</span> <strong>{contextDisplay.endTime}</strong></div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Active Session Workspace: Summary Cards + Method Switcher + Roster / Scanner */}
          {activeSession && (
            <div className="space-y-4">
              {/* Live Summary KPIs & Coverage Progress Bar */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                <Card className="border-[#E2E8F0]">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-[#64748B]">Total Students</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">{counts.total}</p>
                  </CardContent>
                </Card>
                <Card className="border-[#16A34A]/30 bg-[#16A34A]/5">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-[#16A34A]">Present</p>
                    <p className="mt-1 text-2xl font-bold text-[#16A34A]">{counts.present}</p>
                  </CardContent>
                </Card>
                <Card className="border-[#DC2626]/30 bg-[#DC2626]/5">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-[#DC2626]">
                      {sessionEditable ? "Absent on Submission" : "Absent"}
                    </p>
                    <p className="mt-1 text-2xl font-bold text-[#DC2626]">
                      {sessionEditable ? counts.absentOnSubmission : counts.absentFinal}
                    </p>
                  </CardContent>
                </Card>
                <Card className="border-[#D97706]/30 bg-[#D97706]/5">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-[#D97706]">Unmarked</p>
                    <p className="mt-1 text-2xl font-bold text-[#D97706]">{counts.unmarked}</p>
                  </CardContent>
                </Card>
                <Card className="border-[#7C3AED]/30 bg-[#7C3AED]/5">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-[#7C3AED]">OD</p>
                    <p className="mt-1 text-2xl font-bold text-[#7C3AED]">{counts.od}</p>
                  </CardContent>
                </Card>
                <Card className="border-blue-200 bg-blue-50/70">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-blue-700">Exempted</p>
                    <p className="mt-1 text-2xl font-bold text-blue-700">{counts.exempted}</p>
                  </CardContent>
                </Card>
                <Card className="border-[#E2E8F0]">
                  <CardContent className="p-3.5">
                    <p className="text-xs font-medium text-[#64748B]">Attendance %</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {counts.percentage.toFixed(2)}%
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Coverage Progress Bar & Autosave Indicator */}
              <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700">
                    Attendance Coverage: {counts.coveragePct}% ({counts.present + counts.od + counts.exempted} marked / {counts.total} total)
                  </span>
                  <div className="flex items-center gap-2 text-[#64748B]">
                    {saveStatus === "saving" && <span>Saving draft...</span>}
                    {saveStatus === "saved" && lastSavedAt && (
                      <span className="text-emerald-700">
                        Draft saved at {new Date(lastSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </span>
                    )}
                    {saveStatus === "error" && (
                      <span className="flex items-center gap-1.5 text-red-600">
                        Autosave failed: {saveErrorText}
                        <button
                          type="button"
                          className="underline font-medium"
                          onClick={() => activeSession && executeSaveDraft(activeSession)}
                        >
                          Retry Save
                        </button>
                      </span>
                    )}
                    {hasUnsavedChanges && saveStatus !== "saving" && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                        Unsaved edits
                      </span>
                    )}
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-200"
                    style={{ width: `${counts.coveragePct}%` }}
                  />
                </div>
              </div>

              {/* Method Segmented Control: Manual Checkbox (Default) vs QR Scanner */}
              <Card className="border-[#E2E8F0]">
                <CardHeader className="border-b border-[#E2E8F0] bg-[#F8FAFC]/60 py-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div role="tablist" aria-label="Attendance Method" className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-1">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={methodTab === "manual"}
                        onClick={() => setMethodTab("manual")}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                          methodTab === "manual"
                            ? "bg-[#2563EB] text-white shadow-sm"
                            : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <CheckSquare className="h-4 w-4" />
                        Manual Checkbox Attendance
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={methodTab === "qr"}
                        onClick={() => setMethodTab("qr")}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                          methodTab === "qr"
                            ? "bg-[#2563EB] text-white shadow-sm"
                            : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <QrCode className="h-4 w-4" />
                        QR Scanner Attendance
                      </button>
                    </div>

                    {!sessionEditable && (
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                        <Lock className="h-3.5 w-3.5" />
                        Session is {activeSession.status} and read-only.
                      </div>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-4">
                  {/* METHOD 1: MANUAL CHECKBOX ATTENDANCE */}
                  {methodTab === "manual" && (
                    <div className="space-y-4">
                      {/* Search, Filter & Bulk Actions */}
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="relative flex-1 max-w-md">
                          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                          <Input
                            aria-label="Search roster by name or register number"
                            placeholder="Search roster by name, roll or register number..."
                            className="pl-9"
                            value={rosterSearch}
                            onChange={(e) => setRosterSearch(e.target.value)}
                          />
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              ["ALL", `All (${counts.total})`],
                              ["PRESENT", `Present (${counts.present})`],
                              ["PENDING", `Unmarked (${counts.unmarked})`],
                              ["ABSENT", `Absent (${sessionEditable ? counts.absentOnSubmission : counts.absentFinal})`],
                              ["OD", `OD (${counts.od})`],
                              ["EXEMPTED", `Exempted (${counts.exempted})`],
                            ] as Array<[RosterFilter, string]>
                          ).map(([fKey, fLabel]) => (
                            <Button
                              key={fKey}
                              type="button"
                              size="sm"
                              variant={rosterFilter === fKey ? "default" : "outline"}
                              onClick={() => setRosterFilter(fKey)}
                              className={rosterFilter === fKey ? "bg-[#0F172A] text-white" : ""}
                            >
                              {fLabel}
                            </Button>
                          ))}
                        </div>
                      </div>

                      {sessionEditable && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleBulkSelect(sortedRoster, "PRESENT")}
                              title="Marks all eligible ordinary students in the full class roster as Present (preserves OD/Exempted)."
                            >
                              <CheckSquare className="mr-1.5 h-3.5 w-3.5 text-[#16A34A]" />
                              Select All Present ({counts.ordinaryCount})
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={visibleOrdinaryRecords.length === 0}
                              onClick={() => handleBulkSelect(visibleRoster, "PRESENT")}
                              title="Marks only the currently filtered visible ordinary students as Present."
                            >
                              Select Visible Students ({visibleOrdinaryRecords.length})
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={handleClearSelectionClick}
                              title="Unchecks ordinary students back to Unmarked (preserves OD/Exempted)."
                            >
                              <Square className="mr-1.5 h-3.5 w-3.5 text-slate-600" />
                              Clear Selection
                            </Button>
                          </div>
                          <span className="text-xs text-[#64748B]">
                            Protected OD / Exempted statuses are never overwritten by bulk actions.
                          </span>
                        </div>
                      )}

                      {sortedRoster.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-[#64748B]">
                          No eligible students are actively enrolled in this class for {academicDate}. Attendance cannot be submitted with an empty roster.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                          <table className="w-full text-left text-sm">
                            <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase text-[#64748B]">
                              <tr>
                                <th className="w-12 px-3 py-2.5">#</th>
                                <th className="w-14 px-3 py-2.5">
                                  <input
                                    ref={headerCheckboxRef}
                                    type="checkbox"
                                    aria-label="Toggle all visible ordinary students"
                                    disabled={!sessionEditable || visibleOrdinaryRecords.length === 0}
                                    checked={
                                      visibleOrdinaryRecords.length > 0 &&
                                      visibleCheckedCount === visibleOrdinaryRecords.length
                                    }
                                    onChange={(e) =>
                                      handleBulkSelect(visibleRoster, e.target.checked ? "PRESENT" : "PENDING")
                                    }
                                    className="h-5 w-5 cursor-pointer accent-[#2563EB]"
                                  />
                                </th>
                                <th className="px-3 py-2.5">Roll No</th>
                                <th className="px-3 py-2.5">Register No</th>
                                <th className="px-3 py-2.5">Student Name</th>
                                <th className="px-3 py-2.5">Status</th>
                                <th className="px-3 py-2.5">Method</th>
                                <th className="px-3 py-2.5">Remarks</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E2E8F0] bg-white">
                              {visibleRoster.map((rec, idx) => {
                                const curStatus = statusMap[rec.student_enrollment] ?? rec.status;
                                const curMethod = methodMap[rec.student_enrollment] ?? rec.marking_method ?? "MANUAL";
                                const isProtected = curStatus === "OD" || curStatus === "EXEMPTED";
                                const isChecked = curStatus === "PRESENT";
                                const badge = statusBadgeStyle(curStatus, !!sessionEditable);
                                const cbId = `att-cb-${rec.student_enrollment}`;

                                return (
                                  <tr
                                    key={rec.student_enrollment}
                                    className={`transition-colors hover:bg-slate-50 ${
                                      isChecked ? "bg-emerald-50/30" : ""
                                    }`}
                                  >
                                    <td className="px-3 py-2.5 text-xs text-[#64748B]">{idx + 1}</td>
                                    <td className="px-3 py-2.5">
                                      <input
                                        id={cbId}
                                        type="checkbox"
                                        aria-label={`Mark ${rec.full_name} (${rec.registration_number}) present`}
                                        disabled={!sessionEditable || isProtected}
                                        checked={isChecked}
                                        onChange={(e) =>
                                          handleToggleStudent(rec.student_enrollment, e.target.checked)
                                        }
                                        className="h-5 w-5 cursor-pointer rounded border-slate-300 accent-[#16A34A] disabled:cursor-not-allowed disabled:opacity-50"
                                      />
                                    </td>
                                    <td className="px-3 py-2.5 font-mono text-xs font-medium text-slate-700">
                                      {rec.roll_number || "—"}
                                    </td>
                                    <td className="px-3 py-2.5 font-mono text-xs text-slate-700">
                                      {rec.registration_number}
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <label
                                        htmlFor={cbId}
                                        className={`font-medium text-slate-900 ${
                                          sessionEditable && !isProtected ? "cursor-pointer" : ""
                                        }`}
                                      >
                                        {rec.full_name}
                                      </label>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}>
                                        {badge.label}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2.5 text-xs text-[#64748B]">
                                      {curStatus === "PENDING" ? "—" : curMethod}
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <Input
                                        aria-label={`Remarks for ${rec.registration_number}`}
                                        disabled={!sessionEditable}
                                        value={remarksMap[rec.student_enrollment] ?? ""}
                                        onChange={(e) => {
                                          editRevisionRef.current += 1;
                                          dirtyEnrollmentsRef.current.add(rec.student_enrollment);
                                          setHasUnsavedChanges(true);
                                          setRemarksMap((prev) => ({
                                            ...prev,
                                            [rec.student_enrollment]: e.target.value,
                                          }));
                                        }}
                                        placeholder="Optional remark"
                                        className="h-8 text-xs"
                                      />
                                    </td>
                                  </tr>
                                );
                              })}
                              {visibleRoster.length === 0 && (
                                <tr>
                                  <td colSpan={8} className="px-4 py-6 text-center text-sm text-[#64748B]">
                                    No students match the current search or filter.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* METHOD 2: QR SCANNER ATTENDANCE */}
                  {methodTab === "qr" && (
                    <QrScannerPanel
                      disabled={!sessionEditable}
                      isScanningApi={scanQrMutation.isPending}
                      isCameraTabActive={workspaceTab === "mark" && methodTab === "qr" && !!sessionEditable}
                      markedCount={counts.present}
                      remainingCount={counts.unmarked}
                      manualQrInput={manualQrInput}
                      onManualQrInputChange={setManualQrInput}
                      onSubmitQrCode={handleQrScanSubmit}
                      onSwitchToManual={() => setMethodTab("manual")}
                      scanLog={scanLog}
                      lastScanned={lastScanned}
                    />
                  )}
                </CardContent>
              </Card>

              {/* Sticky Bottom Action Bar */}
              <div className="sticky bottom-3 z-20 flex flex-col gap-2 rounded-xl border border-[#E2E8F0] bg-white/95 p-3.5 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5 text-xs text-slate-700">
                  <div className="font-semibold">
                    {activeSession.class_section_label} · Period {activeSession.period_number} · Present:{" "}
                    <span className="text-[#16A34A]">{counts.present}</span> / {counts.total} ·{" "}
                    {sessionEditable ? "Absent on Submission:" : "Absent:"}{" "}
                    <span className="text-[#DC2626]">
                      {sessionEditable ? counts.absentOnSubmission : counts.absentFinal}
                    </span>
                  </div>
                  <DisabledReasonsHint reasons={submitDisabledReasons} isPending={submitMutation.isPending} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {sessionEditable && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saveStatus === "saving"}
                      onClick={() => executeSaveDraft(activeSession)}
                    >
                      <Save className="mr-1.5 h-4 w-4" />
                      {saveStatus === "saving" ? "Saving..." : "Save Draft"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    disabled={submitDisabledReasons.length > 0}
                    onClick={() => {
                      setConfirmAllAbsent(false);
                      setReviewModalOpen(true);
                    }}
                    className="bg-[#16A34A] hover:bg-[#15803D]"
                  >
                    <Send className="mr-1.5 h-4 w-4" />
                    Review &amp; Submit Attendance
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TODAY'S PERIODS */}
      {workspaceTab === "periods" && (
        <Card className="border-[#E2E8F0]">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Scheduled Periods for {academicDate}</CardTitle>
              <p className="text-xs text-[#64748B]">
                Each period creates and maintains its own independent attendance session.
              </p>
            </div>
            <Input
              type="date"
              className="w-auto"
              value={academicDate}
              onChange={(e) => setAcademicDate(e.target.value || todayLocal)}
            />
          </CardHeader>
          <CardContent className="space-y-3">
            {effectiveQuery.isError && (
              <QueryErrorAlert
                label="today's periods"
                error={effectiveQuery.error}
                onRetry={() => effectiveQuery.refetch()}
                isFetching={effectiveQuery.isFetching}
              />
            )}
            {effectiveSessions.length === 0 ? (
              <p className="text-sm text-[#64748B]">
                {diagnostics?.message || "No classes scheduled for the selected date."}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b bg-[#F8FAFC] text-xs uppercase text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2.5">Period</th>
                      <th className="px-3 py-2.5">Time</th>
                      <th className="px-3 py-2.5">Class</th>
                      <th className="px-3 py-2.5">Subject</th>
                      <th className="px-3 py-2.5">Staff</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {effectiveSessions.map((item) => {
                      const badge = mapPeriodLifecycleBadge(item, academicDate, todayLocal);
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5 font-semibold">Period {item.period_number}</td>
                          <td className="px-3 py-2.5 text-xs">
                            <Clock className="mr-1 inline h-3.5 w-3.5 text-slate-400" />
                            {item.start_time.slice(0, 5)} – {item.end_time.slice(0, 5)}
                          </td>
                          <td className="px-3 py-2.5">{item.class_section_label}</td>
                          <td className="px-3 py-2.5">
                            {item.subject_code} — {item.subject_name}
                          </td>
                          <td className="px-3 py-2.5 text-xs">{item.staff_name || "—"}</td>
                          <td className="px-3 py-2.5">
                            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              onClick={async () => {
                                await openOrLoadSession(item);
                                switchWorkspaceTab("mark");
                              }}
                            >
                              {item.attendance_status === "PENDING"
                                ? "Continue Attendance"
                                : item.attendance_status === "NOT_OPENED"
                                  ? "Start Attendance"
                                  : "View Attendance"}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: ATTENDANCE HISTORY & PERIOD MATRIX */}
      {workspaceTab === "history" && (
        <div className="space-y-5">
          <AttendanceHistoryPanel
            title="Attendance History & Daily Period Matrix"
            isAdmin={isAdmin}
            sessionsData={historyQuery.data}
            isLoading={historyQuery.isLoading}
            isError={historyQuery.isError}
            error={historyQuery.error}
            isFetching={historyQuery.isFetching}
            onRetry={() => historyQuery.refetch()}
            page={historyPage}
            onPageChange={setHistoryPage}
            filters={historyFilters}
            onFiltersChange={(next) => {
              setHistoryFilters(next);
              setHistoryPage(1);
            }}
            courses={courses}
            semesters={semesters}
            classes={classes}
            subjects={subjects}
            defaultMatrixDate={academicDate}
            onOpenSession={(sess) => {
              applySessionFromServer(sess, "replace");
              setAcademicDate(sess.academic_date);
              switchWorkspaceTab("mark");
            }}
          />

          {/* Correction Requests Queue */}
          <Card className="border-[#E2E8F0]">
            <CardHeader>
              <CardTitle className="text-base">
                Attendance Correction Requests ({correctionRequestsQuery.data?.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {correctionRequestsQuery.isError && (
                <QueryErrorAlert
                  label="correction requests"
                  error={correctionRequestsQuery.error}
                  onRetry={() => correctionRequestsQuery.refetch()}
                />
              )}
              {(correctionRequestsQuery.data || []).length === 0 ? (
                <p className="text-sm text-[#64748B]">No attendance correction requests submitted.</p>
              ) : (
                <div className="space-y-2">
                  {(correctionRequestsQuery.data || []).map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-col gap-2 rounded-lg border border-[#E2E8F0] p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="font-semibold text-slate-900">
                          {req.academic_date} · P{req.period_number} · {req.class_section_label} · {req.subject_code}
                          <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{req.status}</span>
                        </div>
                        <p className="text-xs text-[#64748B]">
                          Requested by {req.requested_by_name} — Reason: {req.reason}
                        </p>
                        <div className="text-xs text-slate-700">
                          {req.requested_changes.map((c) => (
                            <span key={c.student_enrollment} className="mr-3 inline-block">
                              {c.registration_number}: {c.previous_status} &rarr; <strong>{c.requested_status}</strong>
                            </span>
                          ))}
                        </div>
                      </div>
                      {isAdmin && req.status === "PENDING" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            placeholder="Review remarks..."
                            className="h-8 w-44 text-xs"
                            value={reviewRemarks[req.id] || ""}
                            onChange={(e) =>
                              setReviewRemarks((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                          />
                          <Button
                            type="button"
                            size="sm"
                            className="bg-[#16A34A] hover:bg-[#15803D]"
                            disabled={reviewCorrectionMutation.isPending}
                            onClick={() =>
                              reviewCorrectionMutation.mutate({
                                requestId: req.id,
                                decision: "APPROVED",
                                remarks: reviewRemarks[req.id] || "",
                              })
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={reviewCorrectionMutation.isPending}
                            onClick={() =>
                              reviewCorrectionMutation.mutate({
                                requestId: req.id,
                                decision: "REJECTED",
                                remarks: reviewRemarks[req.id] || "",
                              })
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: SAVED DRAFTS */}
      {workspaceTab === "drafts" && (
        <AttendanceHistoryPanel
          title="Saved Attendance Drafts"
          isAdmin={isAdmin}
          draftsOnly
          sessionsData={draftsQuery.data}
          isLoading={draftsQuery.isLoading}
          isError={draftsQuery.isError}
          error={draftsQuery.error}
          isFetching={draftsQuery.isFetching}
          onRetry={() => draftsQuery.refetch()}
          page={draftsPage}
          onPageChange={setDraftsPage}
          filters={historyFilters}
          onFiltersChange={setHistoryFilters}
          courses={courses}
          semesters={semesters}
          classes={classes}
          subjects={subjects}
          defaultMatrixDate={academicDate}
          onOpenSession={(sess) => {
            applySessionFromServer(sess, "replace");
            setAcademicDate(sess.academic_date);
            switchWorkspaceTab("mark");
          }}
        />
      )}

      {/* TAB 5: ATTENDANCE SUMMARY */}
      {workspaceTab === "summary" && (
        <Card className="border-[#E2E8F0]">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Attendance Summary Overview</CardTitle>
            <Button type="button" size="sm" variant="outline" onClick={() => navigate("/reports")}>
              Open Full Reports &amp; Exports
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border p-3.5">
                <p className="text-xs text-[#64748B]">Today&apos;s Scheduled Periods</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{effectiveSessions.length}</p>
              </div>
              <div className="rounded-lg border p-3.5">
                <p className="text-xs text-[#64748B]">Submitted / Locked Today</p>
                <p className="mt-1 text-2xl font-bold text-[#16A34A]">
                  {
                    effectiveSessions.filter(
                      (s) => s.attendance_status === "SUBMITTED" || s.attendance_status === "LOCKED"
                    ).length
                  }
                </p>
              </div>
              <div className="rounded-lg border p-3.5">
                <p className="text-xs text-[#64748B]">Saved Draft Sessions</p>
                <p className="mt-1 text-2xl font-bold text-[#D97706]">
                  {draftsQuery.data?.count ?? 0}
                </p>
              </div>
              <div className="rounded-lg border p-3.5">
                <p className="text-xs text-[#64748B]">Pending Correction Requests</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{pendingCorrections.length}</p>
              </div>
            </div>
            <p className="text-xs text-[#64748B]">
              Submitted attendance counts immediately toward student percentage, shortage alerts, and Internal Assessment eligibility rules.
            </p>
          </CardContent>
        </Card>
      )}

      {/* TAB 6: ADMIN MONITORING */}
      {workspaceTab === "monitoring" && isAdmin && (
        <AdminMonitoringPanel
          defaultDate={academicDate}
          departments={departments}
          courses={courses}
          semesters={semesters}
          classes={classes}
          subjects={subjects}
          staffList={(staffQuery.data || []).map((s) => ({
            id: s.id,
            employee_code: s.employee_code,
            full_name: s.full_name,
          }))}
          onInspectSession={(sess) => {
            applySessionFromServer(sess, "replace");
            setAcademicDate(sess.academic_date);
            switchWorkspaceTab("mark");
          }}
        />
      )}

      {/* CONFIRMATION MODAL: REVIEW & SUBMIT ATTENDANCE */}
      {reviewModalOpen && activeSession && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-[#E2E8F0] shadow-xl">
            <CardHeader className="border-b">
              <CardTitle id="confirm-modal-title">Confirm Attendance Submission</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#F8FAFC] p-3 text-xs sm:grid-cols-3">
                <div><span className="text-[#64748B]">Date:</span> <strong>{activeSession.academic_date}</strong></div>
                <div><span className="text-[#64748B]">Class:</span> <strong>{activeSession.class_section_label}</strong></div>
                <div><span className="text-[#64748B]">Subject:</span> <strong>{activeSession.subject_code}</strong></div>
                <div><span className="text-[#64748B]">Period:</span> <strong>{activeSession.period_number}</strong></div>
                <div><span className="text-[#64748B]">Staff:</span> <strong>{contextDisplay?.staffName}</strong></div>
                <div><span className="text-[#64748B]">Attendance %:</span> <strong>{counts.percentage.toFixed(2)}%</strong></div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
                <div className="rounded border p-2">
                  <div className="text-xs text-[#64748B]">Total</div>
                  <div className="text-lg font-bold">{counts.total}</div>
                </div>
                <div className="rounded border border-[#16A34A]/30 bg-[#16A34A]/5 p-2">
                  <div className="text-xs text-[#16A34A]">Present</div>
                  <div className="text-lg font-bold text-[#16A34A]">{counts.present}</div>
                </div>
                <div className="rounded border border-[#DC2626]/30 bg-[#DC2626]/5 p-2">
                  <div className="text-xs text-[#DC2626]">Absent</div>
                  <div className="text-lg font-bold text-[#DC2626]">{counts.absentOnSubmission}</div>
                </div>
                <div className="rounded border border-[#7C3AED]/30 bg-[#7C3AED]/5 p-2">
                  <div className="text-xs text-[#7C3AED]">OD</div>
                  <div className="text-lg font-bold text-[#7C3AED]">{counts.od}</div>
                </div>
                <div className="rounded border border-blue-200 bg-blue-50 p-2">
                  <div className="text-xs text-blue-700">Exempted</div>
                  <div className="text-lg font-bold text-blue-700">{counts.exempted}</div>
                </div>
              </div>

              {counts.present === 0 && counts.ordinaryCount > 0 && (
                <div role="alert" className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                  <p>
                    <strong>Warning: All {counts.ordinaryCount} ordinary student(s) will be marked ABSENT</strong> on submission. Confirm explicitly if zero students attended this period.
                  </p>
                  <label className="flex items-center gap-2 font-medium text-red-900">
                    <input
                      type="checkbox"
                      checked={confirmAllAbsent}
                      onChange={(e) => setConfirmAllAbsent(e.target.checked)}
                    />
                    Confirm all-absent submission for Period {activeSession.period_number}
                  </label>
                </div>
              )}

              <div>
                <p className="mb-1.5 text-sm font-semibold text-slate-900">
                  Students who will be marked ABSENT ({absentPreviewList.length})
                </p>
                {absentPreviewList.length === 0 ? (
                  <p className="text-xs text-emerald-700">All eligible ordinary students are present.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-lg border border-[#E2E8F0] divide-y text-xs">
                    {absentPreviewList.map((r) => (
                      <div key={r.student_enrollment} className="flex items-center justify-between px-3 py-1.5">
                        <span className="font-medium text-slate-800">
                          {r.roll_number ? `#${r.roll_number} · ` : ""}
                          {r.full_name}
                        </span>
                        <span className="font-mono text-[#64748B]">{r.registration_number}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitMutation.isPending}
                  onClick={() => setReviewModalOpen(false)}
                >
                  Go Back
                </Button>
                <Button
                  type="button"
                  disabled={
                    submitMutation.isPending ||
                    (counts.present === 0 && counts.ordinaryCount > 0 && !confirmAllAbsent)
                  }
                  onClick={() => submitMutation.mutate()}
                  className="bg-[#16A34A] hover:bg-[#15803D]"
                >
                  {submitMutation.isPending ? "Submitting..." : "Confirm and Submit"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* CONFIRMATION MODAL: CLEAR SELECTION */}
      {clearConfirmOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md border-[#E2E8F0]">
            <CardHeader>
              <CardTitle className="text-base">Clear Marked Selections?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-[#64748B]">
                {counts.present} ordinary students are currently marked Present. Clearing selection will reset them to Unmarked (OD and Exempted records are preserved).
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setClearConfirmOpen(false)}>
                  Keep Selections
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    handleBulkSelect(sortedRoster, "PENDING");
                    setClearConfirmOpen(false);
                  }}
                >
                  Confirm Clear
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* CORRECTION REQUEST / DIRECT CORRECTION MODAL */}
      {correctionModalOpen && activeSession && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-[#E2E8F0]">
            <CardHeader>
              <CardTitle className="text-base">
                {isAdmin ? "Authorized Attendance Correction" : "Request Attendance Correction"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="corr-reason">Mandatory Reason</Label>
                <Input
                  id="corr-reason"
                  placeholder="Enter reason for attendance status change..."
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                />
              </div>

              <div className="max-h-64 overflow-y-auto rounded-lg border border-[#E2E8F0] divide-y text-xs">
                {sortedRoster.map((rec) => {
                  const chosen = correctionTargets[rec.student_enrollment] ?? rec.status;
                  return (
                    <div key={rec.student_enrollment} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div>
                        <span className="font-medium text-slate-900">{rec.full_name}</span>
                        <span className="ml-2 font-mono text-[#64748B]">{rec.registration_number}</span>
                        <span className="ml-2 text-slate-500">(Current: {rec.status})</span>
                      </div>
                      <Select
                        aria-label={`Requested status for ${rec.registration_number}`}
                        className="h-8 w-36 text-xs"
                        value={chosen}
                        onChange={(e) =>
                          setCorrectionTargets((prev) => ({
                            ...prev,
                            [rec.student_enrollment]: e.target.value as AttendanceStatusType,
                          }))
                        }
                      >
                        <option value="PRESENT">PRESENT</option>
                        <option value="ABSENT">ABSENT</option>
                        <option value="OD">OD</option>
                        <option value="EXEMPTED">EXEMPTED</option>
                      </Select>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCorrectionModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={
                    !correctionReason.trim() ||
                    requestCorrectionMutation.isPending ||
                    directCorrectionMutation.isPending
                  }
                  onClick={() => {
                    const changes = sortedRoster
                      .filter((r) => {
                        const t = correctionTargets[r.student_enrollment];
                        return t && t !== r.status && t !== "PENDING";
                      })
                      .map((r) => ({
                        student_enrollment: r.student_enrollment,
                        status: correctionTargets[r.student_enrollment]!,
                        requested_status: correctionTargets[r.student_enrollment] as
                          | "PRESENT"
                          | "ABSENT"
                          | "OD"
                          | "EXEMPTED",
                      }));
                    if (changes.length === 0) {
                      setFeedback({ type: "warn", text: "Change at least one student status before submitting." });
                      return;
                    }
                    if (isAdmin) {
                      directCorrectionMutation.mutate({
                        sessionId: activeSession.id,
                        reason: correctionReason.trim(),
                        corrections: changes.map((c) => ({
                          student_enrollment: c.student_enrollment,
                          status: c.status,
                        })),
                      });
                    } else {
                      requestCorrectionMutation.mutate({
                        attendance_session: activeSession.id,
                        reason: correctionReason.trim(),
                        changes: changes.map((c) => ({
                          student_enrollment: c.student_enrollment,
                          requested_status: c.requested_status,
                        })),
                      });
                    }
                  }}
                >
                  {isAdmin ? "Apply Correction" : "Submit Request"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
