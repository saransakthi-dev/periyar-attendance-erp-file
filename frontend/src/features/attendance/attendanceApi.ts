import { apiClient } from "@/services/api";
import type { PaginatedResponse } from "@/types/academics";
import type {
  AttendanceCorrectionRequest,
  AttendanceSession,
  AttendanceStatusType,
  MarkingMethodType,
} from "@/types/attendance";

export async function listAttendanceSessionsPaginated(params?: {
  page?: number;
  page_size?: number;
  class_section?: string;
  course?: string;
  semester?: string;
  subject?: string;
  status?: string;
  academic_date?: string;
  start_date?: string;
  end_date?: string;
  period_number?: number;
  registration_number?: string;
  drafts_only?: boolean;
}) {
  const { data } = await apiClient.get<PaginatedResponse<AttendanceSession>>(
    "/attendance/sessions/",
    { params: { page_size: 25, ...params } }
  );
  return data;
}

export async function fetchAttendanceSession(sessionId: string) {
  const { data } = await apiClient.get<AttendanceSession>(`/attendance/sessions/${sessionId}/`);
  return data;
}

export async function listAttendanceSessions() {
  const data = await listAttendanceSessionsPaginated({ page_size: 100 });
  return data.results;
}

export async function openAttendanceSession(payload: {
  timetable_session: string;
  academic_date?: string;
}) {
  const { data } = await apiClient.post<AttendanceSession>(
    "/attendance/sessions/open/",
    payload
  );
  return data;
}

export async function openExtraAttendanceSession(payload: {
  class_section: string;
  subject: string;
  period_number: number;
  start_time: string;
  end_time: string;
  academic_date?: string;
}) {
  const { data } = await apiClient.post<AttendanceSession>(
    "/attendance/sessions/open-extra/",
    payload
  );
  return data;
}

export async function saveAttendanceDraft(
  sessionId: string,
  payload: {
    expected_version?: number;
    records: {
      student_enrollment: string;
      status: AttendanceStatusType;
      remarks?: string;
      marking_method?: MarkingMethodType;
    }[];
  }
) {
  const { data } = await apiClient.post<AttendanceSession>(
    `/attendance/sessions/${sessionId}/save-draft/`,
    payload
  );
  return data;
}

export async function listAttendanceCorrectionRequests(status?: string) {
  const { data } = await apiClient.get<PaginatedResponse<AttendanceCorrectionRequest>>(
    "/attendance/correction-requests/",
    { params: { page_size: 50, ...(status ? { status } : {}) } }
  );
  return data.results;
}

export async function createAttendanceCorrectionRequest(payload: {
  attendance_session: string;
  reason: string;
  changes: { student_enrollment: string; requested_status: "PRESENT" | "ABSENT" | "OD" | "EXEMPTED"; remarks?: string }[];
}) {
  const { data } = await apiClient.post<AttendanceCorrectionRequest>(
    "/attendance/correction-requests/",
    payload
  );
  return data;
}

export async function reviewAttendanceCorrectionRequest(
  requestId: string,
  payload: { decision: "APPROVED" | "REJECTED"; review_remarks?: string }
) {
  const { data } = await apiClient.post<AttendanceCorrectionRequest>(
    `/attendance/correction-requests/${requestId}/review/`,
    payload
  );
  return data;
}

export async function submitAttendanceSession(
  sessionId: string,
  payload: {
    lock_immediately: boolean;
    expected_version?: number;
    records: {
      student_enrollment: string;
      status: AttendanceStatusType;
      remarks?: string;
      marking_method?: MarkingMethodType;
    }[];
  }
) {
  const { data } = await apiClient.post<AttendanceSession>(
    `/attendance/sessions/${sessionId}/submit/`,
    payload
  );
  return data;
}

export async function correctAttendanceRecords(
  sessionId: string,
  payload: {
    reason: string;
    corrections: { student_enrollment: string; status: AttendanceStatusType; remarks?: string }[];
  }
) {
  const { data } = await apiClient.post<AttendanceSession>(
    `/attendance/sessions/${sessionId}/correct/`,
    payload
  );
  return data;
}

export async function cancelAttendanceSession(sessionId: string, cancellation_reason: string) {
  const { data } = await apiClient.post<AttendanceSession>(
    `/attendance/sessions/${sessionId}/cancel/`,
    { cancellation_reason }
  );
  return data;
}

export interface ScanQrResponse {
  sessionId: string;
  already_marked: boolean;
  message?: string;
  scanned_student: {
    student_enrollment: string;
    registration_number: string;
    full_name: string;
    roll_number: string;
    status: AttendanceStatusType;
    marking_method?: MarkingMethodType;
    marked_at?: string;
  };
  present_count: number;
  total_count: number;
  session: AttendanceSession;
}

export interface PeriodMatrixResponse {
  date: string;
  class_section: string | null;
  class_section_label?: string;
  periods: Array<{
    period_number: number;
    label: string;
    subject_code: string | null;
    status: string;
  }>;
  rows: Array<{
    student_enrollment: string;
    roll_number: string;
    registration_number: string;
    full_name: string;
    cells: Record<number, string>;
  }>;
}

export interface AdminMonitoringResponse {
  date: string;
  kpis: {
    scheduled_periods: number;
    conducted_periods: number;
    submitted_attendance: number;
    pending_attendance: number;
    cancelled_periods: number;
    present_records: number;
    absent_records: number;
    od_records: number;
    exempted_records: number;
    low_attendance_count: number;
  };
  low_attendance_alerts: Array<{
    registration_number: string;
    full_name: string;
    present: number;
    conducted: number;
    percentage: number;
  }>;
  sessions: Array<
    AttendanceSession & {
      summary: {
        total: number;
        present: number;
        absent: number;
        od: number;
        exempted: number;
        qr_count: number;
        manual_count: number;
        correction_count: number;
        is_substituted: boolean;
      };
    }
  >;
}

export async function fetchPeriodMatrix(params: { date?: string; class_section: string }) {
  const { data } = await apiClient.get<PeriodMatrixResponse>("/attendance/period-matrix/", {
    params,
  });
  return data;
}

export async function fetchAdminMonitoring(params?: {
  date?: string;
  start_date?: string;
  end_date?: string;
  department?: string;
  course?: string;
  semester?: string;
  class_section?: string;
  subject?: string;
  staff?: string;
  period_number?: number;
  registration_number?: string;
}) {
  const { data } = await apiClient.get<AdminMonitoringResponse>("/attendance/admin-monitoring/", {
    params,
  });
  return data;
}

export async function scanStudentQrAttendance(
  sessionId: string,
  payload: { qr_code: string; status?: "PRESENT" | "OD" }
) {
  const { data } = await apiClient.post<ScanQrResponse>(
    `/attendance/sessions/${sessionId}/scan-qr/`,
    payload
  );
  return data;
}
