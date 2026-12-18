import { apiClient } from "@/services/api";
import type { PaginatedResponse } from "@/types/academics";

export interface AdminDashboardData {
  role_view: "ADMIN";
  date: string;
  total_students: number;
  total_staff: number;
  total_departments: number;
  total_courses?: number;
  total_subjects?: number;
  active_classes: number;
  todays_scheduled_sessions: number;
  completed_attendance_sessions?: number;
  pending_attendance_sessions?: number;
  todays_present_records?: number;
  todays_absent_records?: number;
  todays_unique_present_students?: number;
  todays_unique_absent_students?: number;
  attendance_percentage?: number;
  attendance_summary: Record<string, number>;
  pending_leave_requests: number;
  pending_substitute_requests: number;
  pending_enrollment_requests?: number;
  pending_correction_requests?: number;
  daily_trend?: { date: string; present: number; absent: number; percentage: number }[];
  weekly_trend?: { week: string; percentage: number; total_records: number }[];
  monthly_trend?: { month: string; percentage: number; total_records: number }[];
  class_wise_attendance?: { class_section: string; present: number; total: number; percentage: number }[];
  subject_wise_attendance?: { subject: string; present: number; total: number; percentage: number }[];
  shortage_distribution?: { bucket: string; count: number }[];
  todays_timetable?: {
    id: string;
    period_number: number;
    start_time: string;
    end_time: string;
    class_section: string;
    subject_code: string;
    staff_name: string;
    status: string;
  }[];
  upcoming_holidays?: { id: string; date: string; title: string; holiday_type: string }[];
  low_attendance_alerts?: {
    registration_number: string;
    full_name: string;
    percentage: number;
    present: number;
    total: number;
  }[];
  recent_imports: { id: string; filename: string; status: string; inserted_rows: number; created_at: string }[];
  recent_audit_activity: { id: string; action: string; entity_type: string; actor: string; created_at: string }[];
}

export interface StaffDashboardData {
  role_view: "STAFF";
  date: string;
  current_time?: string;
  staff_profile?: {
    id: string;
    employee_code: string;
    designation: string;
    department_id: string;
    department_name: string;
    university_id: string;
    university_name: string;
    current_academic_year: string | null;
  } | null;
  assigned_classes_count: number;
  assigned_subjects_count: number;
  todays_periods_count?: number;
  completed_attendance_count?: number;
  pending_attendance_count?: number;
  todays_timetable: {
    timetable_session_id: string;
    class_section_id?: string;
    subject_id?: string;
    period_number: number;
    start_time: string;
    end_time: string;
    course_name?: string;
    semester_name?: string;
    room_code?: string;
    subject_code: string;
    subject_name: string;
    class_section: string;
    is_substitute?: boolean;
    attendance_session_id?: string | null;
    attendance_status: string;
  }[];
  schedule_diagnostics?: {
    status_code: string;
    message: string;
  } | null;
  upcoming_classes?: {
    day_of_week: number;
    period_number: number;
    start_time: string;
    end_time: string;
    subject_code: string;
    subject_name: string;
    class_section: string;
  }[];
  attendance_tasks: {
    timetable_session_id: string;
    period_number: number;
    subject_code: string;
    class_section: string;
    attendance_status: string;
  }[];
  recent_attendance_activity?: {
    id: string;
    academic_date: string;
    period_number: number;
    class_section: string;
    subject_code: string;
    status: string;
    present_count: number;
    total_count: number;
  }[];
  my_leaves: { id: string; start_date: string; end_date: string; status: string; reason: string }[];
  my_substitutions: { id: string; academic_date: string; status: string; reason: string }[];
  upcoming_holidays?: { id: string; date: string; title: string; holiday_type: string }[];
  unread_notifications_count?: number;
  recent_notifications?: {
    id: string;
    title: string;
    message: string;
    is_read: boolean;
    created_at: string;
  }[];
}

export type DashboardSummaryData = AdminDashboardData | StaffDashboardData;

export interface GeneratedReport {
  report_type: string;
  title: string;
  columns: string[];
  rows: Record<string, string | number>[];
}

export interface AuditLogEntry {
  id: string;
  actor_username: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  reason: string;
  ip_address: string | null;
  request_id: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  link: string;
  created_at: string;
}

export async function fetchDashboardSummary() {
  const { data } = await apiClient.get<DashboardSummaryData>("/reports/dashboard/");
  return data;
}

export async function generateReport(params: Record<string, string>) {
  const { data } = await apiClient.get<GeneratedReport>("/reports/generate/", { params });
  return data;
}

export async function exportReportFile(params: Record<string, string>, format: "pdf" | "xlsx" | "csv") {
  const { data } = await apiClient.get<Blob>("/reports/export/", {
    params: { ...params, export_format: format },
    responseType: "blob",
  });
  return data;
}

export async function listAuditLogsPaginated(params?: {
  action?: string;
  entity_type?: string;
  page?: number;
  page_size?: number;
}) {
  const { data } = await apiClient.get<PaginatedResponse<AuditLogEntry>>("/audit-logs/", {
    params: { page_size: 25, ...params },
  });
  return data;
}

export async function listAuditLogs(params?: { action?: string; entity_type?: string }) {
  const res = await listAuditLogsPaginated(params);
  return res.results;
}

export async function listNotifications() {
  const { data } = await apiClient.get<PaginatedResponse<NotificationItem>>("/notifications/", {
    params: { page_size: 50 },
  });
  return data.results;
}

export async function markNotificationRead(id: string) {
  const { data } = await apiClient.post<NotificationItem>(`/notifications/${id}/read/`);
  return data;
}
