import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { createUserWithRole } from "../src/modules/accounts/auth.service.js";
import { RoleChoices } from "../src/modules/accounts/permissions.js";
import { authHeaderForUser, createStaffWithUser, resetDatabase } from "./helpers.js";

function mostRecentWeekdayIst(): { dateStr: string; weekday: number } {
  // Find today in Asia/Kolkata, then walk backward until Mon..Fri (0..4)
  const now = new Date();
  const istStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [y, m, d] = istStr.split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  for (let i = 0; i < 7; i++) {
    const jsDay = probe.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
    if (jsDay >= 1 && jsDay <= 5) {
      const pyWeekday = jsDay - 1; // 0=Mon..4=Fri
      return {
        dateStr: probe.toISOString().slice(0, 10),
        weekday: pyWeekday,
      };
    }
    probe.setUTCDate(probe.getUTCDate() - 1);
  }
  return { dateStr: istStr, weekday: 0 };
}

describe("Phase 4+: Master PATCH/Delete guards, Staff lifecycle, 60-student Checkbox Attendance, Corrections & Dashboard", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp({ logger: false });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it("supports master PATCH updates, conflict delete guards, staff details/edit/deactivate, 60-student draft+submit+locking, correction workflow, and enriched dashboards", async () => {
    const superAdmin = await createUserWithRole({
      email: "super@pu.edu",
      username: "superadmin",
      full_name: "Super Admin",
      password: "Password#2026",
      role: RoleChoices.SUPER_ADMIN,
    });
    const adminHeaders = authHeaderForUser(superAdmin.id);

    // 1. Master creation & PATCH
    const uRes = await app.inject({
      method: "POST",
      url: "/api/v1/universities/",
      headers: adminHeaders,
      payload: { name: "Periyar Univ Old", code: "PU", timezone: "Asia/Kolkata" },
    });
    expect(uRes.statusCode).toBe(201);
    const univ = uRes.json();

    const uPatch = await app.inject({
      method: "PATCH",
      url: `/api/v1/universities/${univ.id}/`,
      headers: adminHeaders,
      payload: { name: "Periyar University" },
    });
    expect(uPatch.statusCode).toBe(200);
    expect(uPatch.json().name).toBe("Periyar University");

    const dRes = await app.inject({
      method: "POST",
      url: "/api/v1/departments/",
      headers: adminHeaders,
      payload: { university: univ.id, name: "Computer Sci", code: "CS" },
    });
    expect(dRes.statusCode).toBe(201);
    const dept = dRes.json();

    // Deleting referenced university must fail with 409 Conflict
    const uDelFail = await app.inject({
      method: "DELETE",
      url: `/api/v1/universities/${univ.id}/`,
      headers: adminHeaders,
    });
    expect(uDelFail.statusCode).toBe(409);

    const ayRes = await app.inject({
      method: "POST",
      url: "/api/v1/academic-years/",
      headers: adminHeaders,
      payload: {
        university: univ.id,
        name: "2025-2027",
        start_date: "2025-06-01",
        end_date: "2027-05-31",
        is_current: true,
      },
    });
    expect(ayRes.statusCode).toBe(201);
    const ay = ayRes.json();

    const cRes = await app.inject({
      method: "POST",
      url: "/api/v1/courses/",
      headers: adminHeaders,
      payload: { department: dept.id, name: "MCA", code: "MCA", duration_years: 2 },
    });
    expect(cRes.statusCode).toBe(201);
    const course = cRes.json();

    const semRes = await app.inject({
      method: "POST",
      url: "/api/v1/semesters/",
      headers: adminHeaders,
      payload: {
        academic_year: ay.id,
        number: 1,
        name: "Semester I",
        start_date: "2025-06-01",
        end_date: "2027-05-31",
      },
    });
    expect(semRes.statusCode).toBe(201);
    const sem = semRes.json();

    const clsRes = await app.inject({
      method: "POST",
      url: "/api/v1/classes/",
      headers: adminHeaders,
      payload: { course: course.id, academic_year: ay.id, semester: sem.id, name: "A", room_code: "CS-101" },
    });
    expect(clsRes.statusCode).toBe(201);
    const cls = clsRes.json();

    // Other class for wrong-class QR scan negative test
    const otherClsRes = await app.inject({
      method: "POST",
      url: "/api/v1/classes/",
      headers: adminHeaders,
      payload: { course: course.id, academic_year: ay.id, semester: sem.id, name: "B", room_code: "CS-102" },
    });
    expect(otherClsRes.statusCode).toBe(201);
    const otherCls = otherClsRes.json();

    // 2. Staff creation, detail, edit, activate/deactivate, search
    const s1 = await createStaffWithUser({
      email: "anitha@pu.edu",
      username: "prof.anitha",
      full_name: "Prof. Anitha",
      password: "Password#2026",
      universityId: univ.id,
      departmentId: dept.id,
      employee_code: "PU101",
    });
    const s2 = await createStaffWithUser({
      email: "kumar@pu.edu",
      username: "prof.kumar",
      full_name: "Prof. Kumar",
      password: "Password#2026",
      universityId: univ.id,
      departmentId: dept.id,
      employee_code: "PU102",
    });

    const staffDetail = await app.inject({
      method: "GET",
      url: `/api/v1/staff/${s1.staff.id}/`,
      headers: adminHeaders,
    });
    expect(staffDetail.statusCode).toBe(200);
    expect(staffDetail.json().employee_code).toBe("PU101");

    const staffPatch = await app.inject({
      method: "PATCH",
      url: `/api/v1/staff/${s2.staff.id}/`,
      headers: adminHeaders,
      payload: { designation: "Associate Professor", is_active: false },
    });
    expect(staffPatch.statusCode).toBe(200);
    expect(staffPatch.json().is_active).toBe(false);

    // Search active only
    const staffSearch = await app.inject({
      method: "GET",
      url: `/api/v1/staff/?search=Anitha&is_active=true`,
      headers: adminHeaders,
    });
    expect(staffSearch.statusCode).toBe(200);
    expect(staffSearch.json().results).toHaveLength(1);

    // Reactivate s2 for leave/sub tests later if needed
    await app.inject({
      method: "PATCH",
      url: `/api/v1/staff/${s2.staff.id}/`,
      headers: adminHeaders,
      payload: { is_active: true },
    });

    // 3. Create Subject, Assign to Staff, Create 60 synthetic Students, Timetable
    const subRes = await app.inject({
      method: "POST",
      url: "/api/v1/subjects/",
      headers: adminHeaders,
      payload: {
        department: dept.id,
        course: course.id,
        academic_year: ay.id,
        semester: sem.id,
        code: "MCA101",
        name: "Database Management Systems",
        subject_type: "THEORY",
        max_internal_marks: "25.00",
      },
    });
    expect(subRes.statusCode).toBe(201);
    const subject = subRes.json();

    const assignRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff-assignments/",
      headers: adminHeaders,
      payload: {
        staff: s1.staff.id,
        class_section: cls.id,
        subject: subject.id,
        is_primary: true,
      },
    });
    expect(assignRes.statusCode).toBe(201);

    // Bulk create 60 enrolled students in Class A + 1 outside student in Class B
    const enrollments: string[] = [];
    for (let i = 1; i <= 60; i++) {
      const reg = `26PUMCA${String(i).padStart(3, "0")}`;
      const st = await prisma.student.create({
        data: {
          university_id: univ.id,
          department_id: dept.id,
          registration_number: reg,
          full_name: `Student ${i}`,
          metadata: {},
          qr_token: `PU_QR:${reg}`,
        },
      });
      const enr = await prisma.studentEnrollment.create({
        data: {
          student_id: st.id,
          academic_year_id: ay.id,
          semester_id: sem.id,
          course_id: course.id,
          class_section_id: cls.id,
          roll_number: String(i).padStart(2, "0"),
          status: "ACTIVE",
        },
      });
      enrollments.push(enr.id);
    }

    await prisma.student.create({
      data: {
        university_id: univ.id,
        department_id: dept.id,
        registration_number: "26PUMCB001",
        full_name: "Outside Student",
        metadata: {},
        qr_token: "PU_QR:26PUMCB001",
        enrollments: {
          create: {
            academic_year_id: ay.id,
            semester_id: sem.id,
            course_id: course.id,
            class_section_id: otherCls.id,
            roll_number: "01",
            status: "ACTIVE",
          },
        },
      },
    });

    // Timetable draft -> session -> publish on most recent weekday
    const { dateStr, weekday } = mostRecentWeekdayIst();
    const tvRes = await app.inject({
      method: "POST",
      url: "/api/v1/timetable/versions/",
      headers: adminHeaders,
      payload: { class_section: cls.id },
    });
    expect(tvRes.statusCode).toBe(201);
    const tv = tvRes.json();

    const tsRes = await app.inject({
      method: "POST",
      url: "/api/v1/timetable/sessions/",
      headers: adminHeaders,
      payload: {
        timetable_version: tv.id,
        day_of_week: weekday,
        period_number: 1,
        start_time: "09:00:00",
        end_time: "09:50:00",
        subject: subject.id,
        staff: s1.staff.id,
        room_code: "CS-101",
        is_break: false,
      },
    });
    expect(tsRes.statusCode).toBe(201);
    const ts = tsRes.json();

    const pubRes = await app.inject({
      method: "POST",
      url: `/api/v1/timetable/versions/${tv.id}/publish/`,
      headers: adminHeaders,
      payload: { effective_from: dateStr },
    });
    expect(pubRes.statusCode).toBe(200);

    // 4. Staff logs in -> checks Staff Dashboard (before attendance)
    const s1Headers = authHeaderForUser(s1.user.id);
    const staffDashPre = await app.inject({
      method: "GET",
      url: "/api/v1/reports/dashboard/",
      headers: s1Headers,
    });
    expect(staffDashPre.statusCode).toBe(200);
    expect(staffDashPre.json().role_view).toBe("STAFF");
    expect(staffDashPre.json().assigned_classes_count).toBe(1);
    expect(staffDashPre.json().assigned_subjects_count).toBe(1);

    // Unauthorized staff (s2) cannot open s1's class attendance session
    const s2Headers = authHeaderForUser(s2.user.id);
    const openUnauth = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: s2Headers,
      payload: { timetable_session: ts.id, academic_date: dateStr },
    });
    expect(openUnauth.statusCode).toBe(403);

    // s1 opens attendance session
    const openRes = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: s1Headers,
      payload: { timetable_session: ts.id, academic_date: dateStr },
    });
    expect(openRes.statusCode).toBe(200);
    const session = openRes.json();
    expect(session.records).toHaveLength(60);
    expect(session.department_name).toBe("Computer Sci");
    expect(session.course_code).toBe("MCA");

    // Wrong-class QR scan must fail
    const badQrRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${session.id}/scan-qr/`,
      headers: s1Headers,
      payload: { qr_code: "PU_QR:26PUMCB001", status: "PRESENT" },
    });
    expect(badQrRes.statusCode).toBeGreaterThanOrEqual(400);

    // Save draft with first 10 present and 1 OD
    const draftRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${session.id}/save-draft/`,
      headers: s1Headers,
      payload: {
        records: [
          ...enrollments.slice(0, 10).map((id) => ({ student_enrollment: id, status: "PRESENT" })),
          { student_enrollment: enrollments[10], status: "OD" },
        ],
      },
    });
    expect(draftRes.statusCode).toBe(200);
    const draftJson = draftRes.json();
    expect(draftJson.status).toBe("PENDING");
    expect(draftJson.records.filter((r: { status: string }) => r.status === "PRESENT")).toHaveLength(10);
    expect(draftJson.records.filter((r: { status: string }) => r.status === "OD")).toHaveLength(1);

    // Submit 56 PRESENT + 4 ABSENT (total 60)
    const submitRecords = enrollments.map((id, idx) => ({
      student_enrollment: id,
      status: idx < 56 ? "PRESENT" : "ABSENT",
    }));
    const subAttRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${session.id}/submit/`,
      headers: s1Headers,
      payload: { records: submitRecords, lock_immediately: true },
    });
    expect(subAttRes.statusCode).toBe(200);
    const submitted = subAttRes.json();
    expect(submitted.status).toBe("LOCKED");
    expect(submitted.records).toHaveLength(60);
    expect(submitted.records.filter((r: { status: string }) => r.status === "PRESENT")).toHaveLength(56);
    expect(submitted.records.filter((r: { status: string }) => r.status === "ABSENT")).toHaveLength(4);

    // Duplicate submission on locked session rejected
    const dupSubRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${session.id}/submit/`,
      headers: s1Headers,
      payload: { records: submitRecords, lock_immediately: true },
    });
    expect(dupSubRes.statusCode).toBe(400);

    // Locked session direct edit rejected for Teaching Staff
    const directCorrectStaff = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${session.id}/correct/`,
      headers: s1Headers,
      payload: {
        reason: "Direct edit attempt",
        corrections: [{ student_enrollment: enrollments[56], status: "PRESENT" }],
      },
    });
    expect(directCorrectStaff.statusCode).toBe(403);

    // 5. Correction Request Workflow: Staff requests -> Admin approves -> Log + DB updated
    const corrReqRes = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/correction-requests/",
      headers: s1Headers,
      payload: {
        attendance_session: session.id,
        reason: "Student 57 entered late with permission slip",
        changes: [{ student_enrollment: enrollments[56], requested_status: "PRESENT" }],
      },
    });
    expect(corrReqRes.statusCode).toBe(201);
    const corrReq = corrReqRes.json();
    expect(corrReq.status).toBe("PENDING");

    const reviewRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/correction-requests/${corrReq.id}/review/`,
      headers: adminHeaders,
      payload: { decision: "APPROVED", review_remarks: "Verified permission slip" },
    });
    expect(reviewRes.statusCode).toBe(200);
    expect(reviewRes.json().status).toBe("APPROVED");

    const reloadedSession = await app.inject({
      method: "GET",
      url: `/api/v1/attendance/sessions/${session.id}/`,
      headers: s1Headers,
    });
    expect(reloadedSession.statusCode).toBe(200);
    expect(
      reloadedSession.json().records.filter((r: { status: string }) => r.status === "PRESENT")
    ).toHaveLength(57);
    expect(
      reloadedSession.json().records.filter((r: { status: string }) => r.status === "ABSENT")
    ).toHaveLength(3);
    const rec57 = reloadedSession
      .json()
      .records.find((r: { student_enrollment: string }) => r.student_enrollment === enrollments[56]);
    expect(rec57.status).toBe("PRESENT");
    expect(rec57.correction_logs).toHaveLength(1);
    expect(rec57.correction_logs[0].previous_status).toBe("ABSENT");
    expect(rec57.correction_logs[0].new_status).toBe("PRESENT");

    // 6. Verify Enriched Admin & Staff Dashboard metrics
    const adminDash = await app.inject({
      method: "GET",
      url: "/api/v1/reports/dashboard/",
      headers: adminHeaders,
    });
    expect(adminDash.statusCode).toBe(200);
    expect(adminDash.json().role_view).toBe("ADMIN");
    expect(adminDash.json().total_students).toBe(61);
    expect(adminDash.json().total_courses).toBe(1);
    expect(adminDash.json().total_subjects).toBe(1);
    expect(adminDash.json().daily_trend.length).toBeGreaterThanOrEqual(1);

    // Verify audit logs captured CREATE/SUBMIT/APPROVE
    const logsCount = await prisma.auditLog.count();
    expect(logsCount).toBeGreaterThan(0);
  });
});
