import { apiClient } from "@/services/api";
import type { PaginatedResponse, StaffProfile } from "@/types/academics";

export async function listStaff(
  departmentIdOrParams?:
    | string
    | { department?: string; search?: string; role?: string; is_active?: boolean }
) {
  const params =
    typeof departmentIdOrParams === "string"
      ? { department: departmentIdOrParams }
      : departmentIdOrParams || {};
  const { data } = await apiClient.get<PaginatedResponse<StaffProfile>>("/staff/", {
    params: {
      page_size: 200,
      ...(params.department ? { department: params.department } : {}),
      ...(params.search ? { search: params.search } : {}),
      ...(params.role ? { role: params.role } : {}),
      ...(params.is_active !== undefined ? { is_active: String(params.is_active) } : {}),
    },
  });
  return data.results;
}

export interface StaffDetail extends StaffProfile {
  department_code?: string;
  subject_assignments: {
    id: string;
    class_section_label: string;
    subject_code: string;
    subject_name: string;
    is_primary: boolean;
  }[];
  timetable_sessions: {
    id: string;
    day_of_week: number;
    period_number: number;
    start_time: string;
    end_time: string;
    subject_code: string;
    subject_name: string;
    class_section_label: string;
  }[];
}

export async function getStaffDetail(staffId: string) {
  const { data } = await apiClient.get<StaffDetail>(`/staff/${staffId}/`);
  return data;
}

export interface StaffColleague {
  id: string;
  full_name: string;
  employee_code: string;
  designation: string;
  department_name: string;
}

export async function listStaffColleagues() {
  const { data } = await apiClient.get<StaffColleague[]>("/staff/colleagues/");
  return data;
}

export async function createStaff(payload: {
  email: string;
  username: string;
  full_name: string;
  password: string;
  department: string;
  employee_code: string;
  designation?: string;
  phone?: string;
  role: "TEACHING_STAFF" | "DEPARTMENT_ADMIN";
}) {
  const { data } = await apiClient.post<StaffProfile>("/staff/", payload);
  return data;
}

export async function updateStaff(
  staffId: string,
  payload: {
    full_name?: string;
    email?: string;
    department?: string;
    designation?: string;
    phone?: string;
    role?: "TEACHING_STAFF" | "DEPARTMENT_ADMIN";
    is_active?: boolean;
  }
) {
  const { data } = await apiClient.patch<StaffProfile>(`/staff/${staffId}/`, payload);
  return data;
}

export async function resetStaffPassword(
  staffId: string,
  payload: { new_password: string; reason?: string }
) {
  const { data } = await apiClient.post<{ detail: string }>(
    `/staff/${staffId}/reset-password/`,
    payload
  );
  return data;
}
