import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as academicsApi from "@/features/academics/academicsApi";
import * as attendanceApi from "@/features/attendance/attendanceApi";
import * as authApi from "@/features/auth/authApi";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as subjectsApi from "@/features/subjects/subjectsApi";
import * as timetableApi from "@/features/timetable/timetableApi";
import { AttendancePage } from "@/pages/AttendancePage";
import type { AttendanceSession, StudentAttendanceRecord } from "@/types/attendance";

function makeSixtyRecords(): StudentAttendanceRecord[] {
  return Array.from({ length: 60 }, (_, idx) => {
    const num = String(idx + 1).padStart(3, "0");
    return {
      id: `rec-${num}`,
      student_enrollment: `enr-${num}`,
      registration_number: `26PUMCA${num}`,
      full_name: `Student ${num}`,
      roll_number: num,
      status: "PENDING" as const,
      remarks: "",
      marked_at: null,
      correction_logs: [],
    };
  });
}

function makeDraftSession(records = makeSixtyRecords()): AttendanceSession {
  return {
    id: "sess-60",
    timetable_session: "tt-1",
    timetable_version: "tv-1",
    class_section: "cls-1",
    class_section_label: "MCA A (Sem 1)",
    department_name: "Computer Science",
    course_name: "Master of Computer Applications",
    course_code: "MCA",
    academic_year_name: "2026-2027",
    semester_name: "Semester I",
    section_name: "A",
    subject: "sub-1",
    subject_code: "MCA101",
    subject_name: "DBMS",
    scheduled_staff: "st-1",
    scheduled_staff_name: "Prof. Anitha",
    marked_by_staff: "st-1",
    marked_by_name: "Prof. Anitha",
    academic_date: "2026-12-17",
    period_number: 1,
    start_time: "09:00:00",
    end_time: "09:50:00",
    status: "PENDING",
    submitted_at: null,
    locked_at: null,
    cancellation_reason: "",
    records,
  };
}

function renderAttendancePage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AuthProvider>
          <AttendancePage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("AttendancePage 60-student manual checkbox workflow", () => {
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
    vi.spyOn(academicsApi, "listDepartments").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listCourses").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listSemesters").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listClassSections").mockResolvedValue([]);
    vi.spyOn(subjectsApi, "listStaffAssignments").mockResolvedValue([]);
    vi.spyOn(subjectsApi, "listSubjects").mockResolvedValue([
      {
        id: "sub-1",
        department: "dept-1",
        department_name: "CS",
        course: "c-1",
        course_code: "MCA",
        academic_year: "ay-1",
        semester: "sem-1",
        semester_name: "Sem 1",
        code: "MCA101",
        name: "DBMS",
        subject_type: "THEORY",
        max_internal_marks: "25.00",
        is_active: true,
      },
    ]);
    vi.spyOn(attendanceApi, "listAttendanceSessionsPaginated").mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });
    vi.spyOn(attendanceApi, "listAttendanceCorrectionRequests").mockResolvedValue([]);
    vi.spyOn(timetableApi, "fetchTodaysEffectiveSessions").mockResolvedValue({
      date: "2026-12-17",
      weekday: 3,
      sessions: [
        {
          id: "tt-1",
          timetable_version: "tv-1",
          class_section_id: "cls-1",
          class_section_label: "MCA A (Sem 1)",
          course_id: "c-1",
          course_code: "MCA",
          course_name: "Master of Computer Applications",
          day_of_week: 3,
          period_number: 1,
          start_time: "09:00:00",
          end_time: "09:50:00",
          subject: "sub-1",
          subject_code: "MCA101",
          subject_name: "DBMS",
          staff: "st-1",
          staff_name: "Prof. Anitha",
          room_code: "CS-101",
          is_break: false,
          attendance_status: "NOT_OPENED",
          attendance_session_id: null,
        },
      ],
    });
  });

  it(
    "handles 60 students: Select All Present -> uncheck 4 -> filter preserves selection -> confirmation modal -> submit",
    async () => {
    const user = userEvent.setup();
    const draftSession = makeDraftSession();
    const submittedSession: AttendanceSession = {
      ...draftSession,
      status: "LOCKED",
      records: draftSession.records.map((r, i) => ({
        ...r,
        status: i < 56 ? "PRESENT" : "ABSENT",
      })),
    };

    vi.spyOn(attendanceApi, "openAttendanceSession").mockResolvedValue(draftSession);
    const submitSpy = vi
      .spyOn(attendanceApi, "submitAttendanceSession")
      .mockResolvedValue(submittedSession);

    renderAttendancePage();

    const openBtn = await screen.findByRole("button", { name: /open & scan qr/i });
    await user.click(openBtn);

    await screen.findByText(/26PUMCA060/i, {}, { timeout: 5000 });
    expect(screen.getAllByRole("checkbox", { name: /mark student/i }).length).toBe(60);

    await user.click(screen.getByRole("button", { name: /select all present/i }));
    const checkboxes = screen.getAllByRole("checkbox", { name: /mark student/i }) as HTMLInputElement[];
    expect(checkboxes.every((c) => c.checked)).toBe(true);

    await user.click(screen.getByRole("checkbox", { name: /26PUMCA057/i }));
    await user.click(screen.getByRole("checkbox", { name: /26PUMCA058/i }));
    await user.click(screen.getByRole("checkbox", { name: /26PUMCA059/i }));
    await user.click(screen.getByRole("checkbox", { name: /26PUMCA060/i }));

    const headerCb = screen.getByRole("checkbox", { name: /toggle all visible ordinary students/i }) as HTMLInputElement;
    expect(headerCb.indeterminate).toBe(true);

    const searchInput = screen.getByLabelText(/search roster by name or register number/i);
    await user.type(searchInput, "26PUMCA057");
    expect(screen.getAllByRole("checkbox", { name: /mark student/i })).toHaveLength(1);
    expect((screen.getByRole("checkbox", { name: /26PUMCA057/i }) as HTMLInputElement).checked).toBe(false);
    await user.clear(searchInput);
    expect(screen.getAllByRole("checkbox", { name: /mark student/i })).toHaveLength(60);

    await user.click(screen.getByRole("button", { name: /review & submit attendance/i }));
    expect(await screen.findByText(/confirm attendance submission/i)).toBeInTheDocument();
    expect(screen.getByText(/Students who will be marked ABSENT \(4\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /confirm and submit/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        "sess-60",
        expect.objectContaining({
          lock_immediately: true,
        })
      );
    });
    const callRecords = submitSpy.mock.calls[0][1].records;
    expect(callRecords).toHaveLength(60);
    expect(callRecords.filter((r) => r.status === "PRESENT")).toHaveLength(56);
    expect(callRecords.filter((r) => r.status === "ABSENT")).toHaveLength(4);
  }, 15000);

  it("shows strong all-absent warning when submitting with 0 present students", async () => {
    const user = userEvent.setup();
    vi.spyOn(attendanceApi, "openAttendanceSession").mockResolvedValue(makeDraftSession());

    renderAttendancePage();
    await user.click(await screen.findByRole("button", { name: /open & scan qr/i }));
    await screen.findByText(/26PUMCA060/i, {}, { timeout: 5000 });

    await user.click(screen.getByRole("button", { name: /review & submit attendance/i }));
    expect(
      await screen.findByText(/Warning: All 60 ordinary student\(s\) will be marked ABSENT/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /confirm and submit/i })).toBeDisabled();
  });

  it("saves draft manually, protects OD/EXEMPTED rows during bulk actions, and confirms Clear Selection", async () => {
    const user = userEvent.setup();
    const baseRecords = makeSixtyRecords().map((r, i) =>
      i === 0 ? { ...r, status: "OD" as const } : i === 1 ? { ...r, status: "EXEMPTED" as const } : r
    );
    const draftSession = makeDraftSession(baseRecords);

    vi.spyOn(attendanceApi, "openAttendanceSession").mockResolvedValue(draftSession);
    const saveDraftSpy = vi
      .spyOn(attendanceApi, "saveAttendanceDraft")
      .mockResolvedValue({ ...draftSession, version: 2, is_draft_saved: true });

    renderAttendancePage();
    await user.click(await screen.findByRole("button", { name: /open & scan qr/i }));
    await screen.findByText(/26PUMCA060/i, {}, { timeout: 5000 });

    await user.click(screen.getByRole("button", { name: /select all present/i }));
    // Protected OD and EXEMPTED must stay disabled and unchanged
    const odCb = screen.getByRole("checkbox", { name: /26PUMCA001/i }) as HTMLInputElement;
    const exCb = screen.getByRole("checkbox", { name: /26PUMCA002/i }) as HTMLInputElement;
    expect(odCb.disabled).toBe(true);
    expect(exCb.disabled).toBe(true);

    // Clear Selection asks confirmation when students are marked present
    await user.click(screen.getByRole("button", { name: /clear selection/i }));
    expect(await screen.findByText(/Clear Marked Selections\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /keep selections/i }));

    // Save Draft sends protected OD/EXEMPTED plus 58 PRESENT
    await user.click(screen.getByRole("button", { name: /save draft/i }));
    await waitFor(() => expect(saveDraftSpy).toHaveBeenCalledTimes(1));
    const draftPayload = saveDraftSpy.mock.calls[0][1].records;
    expect(draftPayload.filter((r) => r.status === "PRESENT")).toHaveLength(58);
    expect(draftPayload.find((r) => r.student_enrollment === "enr-001")?.status).toBe("OD");
    expect(draftPayload.find((r) => r.student_enrollment === "enr-002")?.status).toBe("EXEMPTED");
  }, 15000);
});
