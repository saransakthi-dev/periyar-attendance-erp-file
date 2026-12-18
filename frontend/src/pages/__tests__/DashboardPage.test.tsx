import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "@/features/auth/authApi";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as reportsApi from "@/features/reports/reportsApi";
import { DashboardPage } from "@/pages/DashboardPage";

function renderDashboard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider>
          <DashboardPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("DashboardPage Teaching Staff Workspace", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValue({
      id: "staff-u1",
      username: "prof.anitha",
      email: "anitha@pu.edu",
      full_name: "Prof. Anitha",
      is_active: true,
      roles: ["TEACHING_STAFF"],
      role_assignments: [],
    });
  });

  it("renders personalized greeting, staff profile info, and TODAY'S CLASS SCHEDULE", async () => {
    vi.spyOn(reportsApi, "fetchDashboardSummary").mockResolvedValue({
      role_view: "STAFF",
      date: "2026-12-17",
      current_time: "09:30 AM",
      staff_profile: {
        id: "st-1",
        employee_code: "PU101",
        designation: "Assistant Professor",
        department_id: "dept-1",
        department_name: "Computer Science",
        university_id: "univ-1",
        university_name: "Periyar University",
        current_academic_year: "2026-2027",
      },
      assigned_classes_count: 2,
      assigned_subjects_count: 3,
      todays_periods_count: 2,
      completed_attendance_count: 1,
      pending_attendance_count: 1,
      todays_timetable: [
        {
          timetable_session_id: "tt-1",
          class_section_id: "cls-1",
          subject_id: "sub-1",
          class_section: "MCA A (Sem 1)",
          course_name: "Master of Computer Applications",
          semester_name: "Semester I",
          subject_code: "MCA101",
          subject_name: "Database Management Systems",
          period_number: 1,
          start_time: "09:00:00",
          end_time: "09:50:00",
          attendance_status: "AVAILABLE",
          is_substitute: false,
        },
      ],
      attendance_tasks: [],
      upcoming_classes: [],
      recent_attendance_activity: [],
      my_leaves: [],
      my_substitutions: [],
      upcoming_holidays: [],
      recent_notifications: [],
      unread_notifications_count: 0,
    });

    renderDashboard();

    expect(await screen.findByText(/Welcome, Prof\. Anitha/i)).toBeInTheDocument();
    expect(screen.getByText(/PU101/)).toBeInTheDocument();
    expect(screen.getByText(/Computer Science/)).toBeInTheDocument();
    expect(screen.getByText(/Today's Class Schedule/i)).toBeInTheDocument();
    expect(screen.getByText(/MCA101/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Mark Attendance/i }).length).toBeGreaterThanOrEqual(1);
  });

  it("shows empty assignments guidance when staff has no assigned classes", async () => {
    vi.spyOn(reportsApi, "fetchDashboardSummary").mockResolvedValue({
      role_view: "STAFF",
      date: "2026-12-17",
      current_time: "09:30 AM",
      staff_profile: {
        id: "st-2",
        employee_code: "PU102",
        designation: "Lecturer",
        department_id: "dept-1",
        department_name: "Computer Science",
        university_id: "univ-1",
        university_name: "Periyar University",
        current_academic_year: null,
      },
      assigned_classes_count: 0,
      assigned_subjects_count: 0,
      todays_periods_count: 0,
      completed_attendance_count: 0,
      pending_attendance_count: 0,
      todays_timetable: [],
      attendance_tasks: [],
      upcoming_classes: [],
      recent_attendance_activity: [],
      my_leaves: [],
      my_substitutions: [],
      upcoming_holidays: [],
      recent_notifications: [],
      unread_notifications_count: 0,
    });

    renderDashboard();

    expect(
      await screen.findByText(/No classes have been assigned to you yet/i)
    ).toBeInTheDocument();
  });
});
