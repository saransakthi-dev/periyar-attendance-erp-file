import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { createUserWithRole } from "../src/modules/accounts/auth.service.js";
import { RoleChoices } from "../src/modules/accounts/permissions.js";
import { authHeaderForUser, createStaffWithUser, resetDatabase } from "./helpers.js";

function todayIst(): { dateStr: string; weekday: number } {
  const now = new Date();
  const istStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [y, m, d] = istStr.split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d));
  const jsDay = probe.getUTCDay(); // 0=Sun..6=Sat
  const weekday = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
  return { dateStr: istStr, weekday };
}

describe("Period-wise Manual & QR Attendance Complete End-to-End Suite (Test Cases 1-9)", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp({ logger: false, rateLimitMax: 5000 });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it("executes Test Cases 1-8 across 60 students, 3 independent periods, combined QR+manual, monitoring, exports, and corrections", async () => {
    const superAdmin = await createUserWithRole({
      email: "admin.e2e@pu.edu",
      username: "admin_e2e",
      full_name: "PU Admin",
      password: "Password#2026",
      role: RoleChoices.SUPER_ADMIN,
    });
    const adminHeaders = authHeaderForUser(superAdmin.id);
    const { dateStr, weekday } = todayIst();

    // TEST CASE 1: ADMIN SETUP
    const univ = (
      await app.inject({
        method: "POST",
        url: "/api/v1/universities/",
        headers: adminHeaders,
        payload: { name: "Periyar University", code: "PU", timezone: "Asia/Kolkata" },
      })
    ).json();

    const dept = (
      await app.inject({
        method: "POST",
        url: "/api/v1/departments/",
        headers: adminHeaders,
        payload: { university: univ.id, name: "Computer Science", code: "CS" },
      })
    ).json();

    const ay = (
      await app.inject({
        method: "POST",
        url: "/api/v1/academic-years/",
        headers: adminHeaders,
        payload: {
          university: univ.id,
          name: "2026-2027",
          start_date: "2026-06-01",
          end_date: "2027-05-31",
          is_current: true,
        },
      })
    ).json();

    const sem = (
      await app.inject({
        method: "POST",
        url: "/api/v1/semesters/",
        headers: adminHeaders,
        payload: {
          academic_year: ay.id,
          name: "Semester I",
          number: 1,
          start_date: "2026-06-01",
          end_date: "2027-05-31",
          is_current: true,
        },
      })
    ).json();

    const course = (
      await app.inject({
        method: "POST",
        url: "/api/v1/courses/",
        headers: adminHeaders,
        payload: { department: dept.id, name: "Master of Computer Applications", code: "MCA", duration_years: 2 },
      })
    ).json();

    const clsA = (
      await app.inject({
        method: "POST",
        url: "/api/v1/classes/",
        headers: adminHeaders,
        payload: { course: course.id, semester: sem.id, name: "A", room_code: "CS-101" },
      })
    ).json();

    const clsB = (
      await app.inject({
        method: "POST",
        url: "/api/v1/classes/",
        headers: adminHeaders,
        payload: { course: course.id, semester: sem.id, name: "B", room_code: "CS-102" },
      })
    ).json();

    // Two staff accounts
    const staff1 = await createStaffWithUser({
      email: "staff1@pu.edu",
      username: "staff1",
      full_name: "Dr. Keerthi",
      password: "Password#2026",
      universityId: univ.id,
      departmentId: dept.id,
      employee_code: "EMP101",
    });
    const staff2 = await createStaffWithUser({
      email: "staff2@pu.edu",
      username: "staff2",
      full_name: "Prof. Saran",
      password: "Password#2026",
      universityId: univ.id,
      departmentId: dept.id,
      employee_code: "EMP102",
    });
    const staff1Headers = authHeaderForUser(staff1.user.id);
    const staff2Headers = authHeaderForUser(staff2.user.id);

    // Subjects + Staff assignments
    const subjDS = (
      await app.inject({
        method: "POST",
        url: "/api/v1/subjects/",
        headers: adminHeaders,
        payload: {
          department: dept.id,
          course: course.id,
          academic_year: ay.id,
          semester: sem.id,
          code: "MCA101",
          name: "Data Structures",
          subject_type: "THEORY",
          max_internal_marks: "25.00",
        },
      })
    ).json();

    const subjLab = (
      await app.inject({
        method: "POST",
        url: "/api/v1/subjects/",
        headers: adminHeaders,
        payload: {
          department: dept.id,
          course: course.id,
          academic_year: ay.id,
          semester: sem.id,
          code: "MCA102L",
          name: "Data Structures Lab",
          subject_type: "PRACTICAL",
          max_internal_marks: "50.00",
        },
      })
    ).json();

    await app.inject({
      method: "POST",
      url: "/api/v1/staff-assignments/",
      headers: adminHeaders,
      payload: { staff: staff1.staff.id, class_section: clsA.id, subject: subjDS.id, is_primary: true },
    });
    await app.inject({
      method: "POST",
      url: "/api/v1/staff-assignments/",
      headers: adminHeaders,
      payload: { staff: staff1.staff.id, class_section: clsA.id, subject: subjLab.id, is_primary: true },
    });

    // Enroll 60 students into clsA + 1 into clsB + 1 student missing QR initially
    const studentList: Array<{ id: string; enrollmentId: string; reg: string; qr: string }> = [];
    for (let i = 1; i <= 60; i++) {
      const reg = `26PUMCA${String(i).padStart(3, "0")}`;
      const qr = i === 60 ? "" : `PU_QR:${reg}`;
      const st = await prisma.student.create({
        data: {
          university_id: univ.id,
          department_id: dept.id,
          registration_number: reg,
          full_name: `Student ${String(i).padStart(3, "0")}`,
          metadata: {},
          qr_token: qr || `TEMP_${i}`,
        },
      });
      if (i === 60) {
        // simulate legacy student without QR before backfill
        await prisma.student.update({ where: { id: st.id }, data: { qr_token: "" } });
      }
      const enr = await prisma.studentEnrollment.create({
        data: {
          student_id: st.id,
          academic_year_id: ay.id,
          semester_id: sem.id,
          course_id: course.id,
          class_section_id: clsA.id,
          roll_number: String(i),
          status: "ACTIVE",
        },
      });
      studentList.push({ id: st.id, enrollmentId: enr.id, reg, qr });
    }

    // Backfill QR for student 60
    const backfillRes = await app.inject({
      method: "POST",
      url: "/api/v1/students/backfill-qr/",
      headers: adminHeaders,
    });
    expect(backfillRes.statusCode).toBe(200);
    expect(backfillRes.json().updated_count).toBe(1);
    const reloaded60 = await prisma.student.findUniqueOrThrow({ where: { id: studentList[59].id } });
    expect(reloaded60.qr_token.length).toBeGreaterThan(8);
    studentList[59].qr = reloaded60.qr_token;

    // Outside student in clsB
    await prisma.student.create({
      data: {
        university_id: univ.id,
        department_id: dept.id,
        registration_number: "26PUMCB001",
        full_name: "Wrong Class Student",
        metadata: {},
        qr_token: "PU_QR:26PUMCB001",
        enrollments: {
          create: {
            academic_year_id: ay.id,
            semester_id: sem.id,
            course_id: course.id,
            class_section_id: clsB.id,
            roll_number: "1",
            status: "ACTIVE",
          },
        },
      },
    });

    // Configure dynamic Working Days (Mon-Fri plus today if weekend) + 5 Period Templates
    const workingWeekdays = weekday >= 5 ? [0, 1, 2, 3, 4, weekday] : [0, 1, 2, 3, 4];
    const cfgRes = await app.inject({
      method: "POST",
      url: "/api/v1/timetable/configs/",
      headers: adminHeaders,
      payload: { university: univ.id, regular_weekdays: workingWeekdays },
    });
    expect([200, 201]).toContain(cfgRes.statusCode);

    const periodTimes = [
      ["09:00:00", "09:50:00"],
      ["09:50:00", "10:40:00"],
      ["10:55:00", "11:45:00"],
      ["11:45:00", "12:35:00"],
      ["13:30:00", "14:20:00"],
    ];
    for (let idx = 0; idx < periodTimes.length; idx++) {
      const pt = await app.inject({
        method: "POST",
        url: "/api/v1/timetable/period-templates/",
        headers: adminHeaders,
        payload: {
          university: univ.id,
          name: `Hour ${idx + 1}`,
          period_number: idx + 1,
          start_time: periodTimes[idx][0],
          end_time: periodTimes[idx][1],
          is_break: false,
        },
      });
      expect(pt.statusCode).toBe(201);
    }

    // Create timetable version, add P1, P2, P3 on today's weekday, publish
    const tv = (
      await app.inject({
        method: "POST",
        url: "/api/v1/timetable/versions/",
        headers: adminHeaders,
        payload: { class_section: clsA.id },
      })
    ).json();

    const pSessions: Array<{ id: string; period_number: number }> = [];
    for (let p = 1; p <= 3; p++) {
      const tsRes = await app.inject({
        method: "POST",
        url: "/api/v1/timetable/sessions/",
        headers: adminHeaders,
        payload: {
          timetable_version: tv.id,
          day_of_week: weekday,
          period_number: p,
          start_time: periodTimes[p - 1][0],
          end_time: periodTimes[p - 1][1],
          subject: p === 3 ? subjLab.id : subjDS.id,
          staff: staff1.staff.id,
          room_code: "CS-101",
          is_break: false,
        },
      });
      expect(tsRes.statusCode).toBe(201);
      pSessions.push(tsRes.json());
    }

    const pubRes = await app.inject({
      method: "POST",
      url: `/api/v1/timetable/versions/${tv.id}/publish/`,
      headers: adminHeaders,
    });
    expect(pubRes.statusCode).toBe(200);

    const prereqRes = await app.inject({
      method: "GET",
      url: `/api/v1/timetable/prerequisites/?class_section=${clsA.id}&date=${dateStr}`,
      headers: adminHeaders,
    });
    expect(prereqRes.statusCode).toBe(200);
    expect(prereqRes.json().ready).toBe(true);

    // TEST CASE 2: STAFF ACCESS
    const dashPre = await app.inject({
      method: "GET",
      url: "/api/v1/reports/dashboard/",
      headers: staff1Headers,
    });
    expect(dashPre.statusCode).toBe(200);
    expect(dashPre.json().todays_periods_count).toBe(3);

    const effRes = await app.inject({
      method: "GET",
      url: `/api/v1/timetable/todays-effective-sessions/?date=${dateStr}`,
      headers: staff1Headers,
    });
    expect(effRes.statusCode).toBe(200);
    expect(effRes.json().sessions).toHaveLength(3);

    // TEST CASE 3: PERIOD 1 MANUAL CHECKBOX ATTENDANCE (56P / 4A -> 93.33%)
    const p1Open = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: staff1Headers,
      payload: { timetable_session: pSessions[0].id, academic_date: dateStr },
    });
    expect(p1Open.statusCode).toBe(200);
    const s1Data = p1Open.json();
    expect(s1Data.records).toHaveLength(60);
    // Natural numeric roll_number sort check: "1", "2", ..., "10", ..., "60"
    expect(s1Data.records[0].roll_number).toBe("1");
    expect(s1Data.records[1].roll_number).toBe("2");
    expect(s1Data.records[9].roll_number).toBe("10");

    // Draft save 56 present, 4 pending
    const p1DraftRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s1Data.id}/save-draft/`,
      headers: staff1Headers,
      payload: {
        expected_version: s1Data.version,
        records: studentList.map((st, idx) => ({
          student_enrollment: st.enrollmentId,
          status: idx < 56 ? "PRESENT" : "PENDING",
          marking_method: "MANUAL",
        })),
      },
    });
    expect(p1DraftRes.statusCode).toBe(200);
    expect(p1DraftRes.json().is_draft_saved).toBe(true);

    // Reopen/fetch confirms draft preserved
    const p1Reload = await app.inject({
      method: "GET",
      url: `/api/v1/attendance/sessions/${s1Data.id}/`,
      headers: staff1Headers,
    });
    expect(p1Reload.statusCode).toBe(200);
    const draftRecs = p1Reload.json().records;
    expect(draftRecs.filter((r: { status: string }) => r.status === "PRESENT")).toHaveLength(56);

    // Submit Period 1
    const p1Submit = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s1Data.id}/submit/`,
      headers: staff1Headers,
      payload: {
        lock_immediately: true,
        expected_version: p1Reload.json().version,
        records: studentList.map((st, idx) => ({
          student_enrollment: st.enrollmentId,
          status: idx < 56 ? "PRESENT" : "ABSENT",
          marking_method: "MANUAL",
        })),
      },
    });
    expect(p1Submit.statusCode).toBe(200);
    expect(p1Submit.json().status).toBe("LOCKED");
    expect(p1Submit.json().records).toHaveLength(60);

    // TEST CASE 4 & 5: PERIOD 2 INDEPENDENT + QR + COMBINED MANUAL (40 QR + 16 MANUAL = 56P, 4A)
    const p2Open = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: staff1Headers,
      payload: { timetable_session: pSessions[1].id, academic_date: dateStr },
    });
    expect(p2Open.statusCode).toBe(200);
    const s2Data = p2Open.json();
    // Period 1 must NOT leak into Period 2
    expect(s2Data.id).not.toBe(s1Data.id);
    expect(s2Data.records.every((r: { status: string }) => r.status === "PENDING")).toBe(true);

    // Wrong class QR rejected
    const wrongClassScan = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s2Data.id}/scan-qr/`,
      headers: staff1Headers,
      payload: { qr_code: "PU_QR:26PUMCB001" },
    });
    expect(wrongClassScan.statusCode).toBe(400);
    expect(wrongClassScan.json().error.message).toContain("This student is not enrolled in the selected class");

    // Invalid QR rejected
    const invalidScan = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s2Data.id}/scan-qr/`,
      headers: staff1Headers,
      payload: { qr_code: "NON_EXISTENT_QR" },
    });
    expect(invalidScan.statusCode).toBe(400);

    // Regenerate QR for student 1 (so old QR token becomes revoked) -> scan old QR fails -> scan new QR succeeds
    const oldToken1 = studentList[0].qr;
    const regenRes = await app.inject({
      method: "POST",
      url: `/api/v1/students/${studentList[0].id}/regenerate-qr/`,
      headers: adminHeaders,
      payload: { reason: "Lost card test" },
    });
    expect(regenRes.statusCode).toBe(200);
    const newToken1 = regenRes.json().qr_token;
    expect(newToken1).not.toBe(oldToken1);

    const revokedScan = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s2Data.id}/scan-qr/`,
      headers: staff1Headers,
      payload: { qr_code: oldToken1 },
    });
    expect(revokedScan.statusCode).toBe(400);
    expect(revokedScan.json().error.message.toLowerCase()).toContain("revoked");
    studentList[0].qr = newToken1;

    // Scan first 40 students via QR
    for (let i = 0; i < 40; i++) {
      const scanRes = await app.inject({
        method: "POST",
        url: `/api/v1/attendance/sessions/${s2Data.id}/scan-qr/`,
        headers: staff1Headers,
        payload: { qr_code: studentList[i].qr },
      });
      expect(scanRes.statusCode).toBe(200);
      expect(scanRes.json().already_marked).toBe(false);
    }

    // Duplicate scan of student 0 returns already_marked = true
    const dupScan = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s2Data.id}/scan-qr/`,
      headers: staff1Headers,
      payload: { qr_code: studentList[0].qr },
    });
    expect(dupScan.statusCode).toBe(200);
    expect(dupScan.json().already_marked).toBe(true);
    expect(dupScan.json().message).toBe("Attendance already marked.");

    // Submit combined 40 QR + 16 Manual + 4 Absent
    const s2Refreshed = (
      await app.inject({
        method: "GET",
        url: `/api/v1/attendance/sessions/${s2Data.id}/`,
        headers: staff1Headers,
      })
    ).json();
    const p2Submit = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s2Data.id}/submit/`,
      headers: staff1Headers,
      payload: {
        lock_immediately: true,
        expected_version: s2Refreshed.version,
        records: studentList.map((st, idx) => ({
          student_enrollment: st.enrollmentId,
          status: idx < 56 ? "PRESENT" : "ABSENT",
          marking_method: idx < 40 ? "QR" : "MANUAL",
        })),
      },
    });
    expect(p2Submit.statusCode).toBe(200);
    const p2Recs = p2Submit.json().records;
    expect(p2Recs.filter((r: { status: string }) => r.status === "PRESENT")).toHaveLength(56);
    expect(p2Recs.filter((r: { marking_method: string }) => r.marking_method === "QR")).toHaveLength(40);
    expect(p2Recs.filter((r: { status: string }) => r.status === "ABSENT")).toHaveLength(4);

    // TEST CASE 6: PERIOD 3 (ALL 60 PRESENT) + MATRIX (168P, 12A, 180 TOTAL)
    const p3Open = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: staff1Headers,
      payload: { timetable_session: pSessions[2].id, academic_date: dateStr },
    });
    expect(p3Open.statusCode).toBe(200);
    const s3Data = p3Open.json();
    const p3Submit = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s3Data.id}/submit/`,
      headers: staff1Headers,
      payload: {
        lock_immediately: true,
        records: studentList.map((st) => ({
          student_enrollment: st.enrollmentId,
          status: "PRESENT",
          marking_method: "MANUAL",
        })),
      },
    });
    expect(p3Submit.statusCode).toBe(200);

    const matrixRes = await app.inject({
      method: "GET",
      url: `/api/v1/attendance/period-matrix/?date=${dateStr}&class_section=${clsA.id}`,
      headers: staff1Headers,
    });
    expect(matrixRes.statusCode).toBe(200);
    const matrix = matrixRes.json();
    // 5 dynamic period templates were configured; P1..P3 conducted and P4..P5 unconducted ("-")
    expect(matrix.periods).toHaveLength(5);
    expect(matrix.rows).toHaveLength(60);
    let totalP = 0;
    let totalA = 0;
    for (const row of matrix.rows) {
      expect(row.cells[4]).toBe("-");
      expect(row.cells[5]).toBe("-");
      for (const pNum of [1, 2, 3]) {
        if (row.cells[pNum] === "P") totalP++;
        else if (row.cells[pNum] === "A") totalA++;
      }
    }
    expect(totalP).toBe(172);
    expect(totalA).toBe(8);
    expect(totalP + totalA).toBe(180);

    // Staff Dashboard post-submission KPIs
    const dashPost = await app.inject({
      method: "GET",
      url: "/api/v1/reports/dashboard/",
      headers: staff1Headers,
    });
    expect(dashPost.statusCode).toBe(200);
    expect(dashPost.json().completed_attendance_count).toBe(3);
    expect(dashPost.json().pending_attendance_count).toBe(0);

    // TEST CASE 7: ADMIN MONITORING & EXPORTS
    const monRes = await app.inject({
      method: "GET",
      url: `/api/v1/attendance/admin-monitoring/?date=${dateStr}&class_section=${clsA.id}`,
      headers: adminHeaders,
    });
    expect(monRes.statusCode).toBe(200);
    const mon = monRes.json();
    expect(mon.kpis.scheduled_periods).toBe(3);
    expect(mon.kpis.submitted_attendance).toBe(3);
    expect(mon.kpis.present_records).toBe(172);
    expect(mon.kpis.absent_records).toBe(8);
    expect(mon.sessions[1].summary.qr_count).toBe(40);
    expect(mon.sessions[1].summary.manual_count).toBe(20);

    // Reports & binary XLSX/PDF exports
    const absRep = await app.inject({
      method: "GET",
      url: `/api/v1/reports/generate/?type=absentees&start_date=${dateStr}&end_date=${dateStr}&class_section=${clsA.id}`,
      headers: adminHeaders,
    });
    expect(absRep.statusCode).toBe(200);
    expect(absRep.json().rows.length).toBe(8); // 4 from P1 + 4 from P2

    const xlsxExport = await app.inject({
      method: "GET",
      url: `/api/v1/reports/export/?type=period_wise_attendance&start_date=${dateStr}&end_date=${dateStr}&class_section=${clsA.id}&export_format=xlsx`,
      headers: adminHeaders,
    });
    expect(xlsxExport.statusCode).toBe(200);
    expect(xlsxExport.rawPayload.length).toBeGreaterThan(500);

    const pdfExport = await app.inject({
      method: "GET",
      url: `/api/v1/reports/export/?type=weekly_attendance&start_date=${dateStr}&end_date=${dateStr}&class_section=${clsA.id}&export_format=pdf`,
      headers: adminHeaders,
    });
    expect(pdfExport.statusCode).toBe(200);
    expect(pdfExport.rawPayload.subarray(0, 4).toString()).toBe("%PDF");

    // TEST CASE 8: ATTENDANCE CORRECTION REQUEST + APPROVAL + AUDIT LOG
    // Ordinary staff cannot directly edit locked attendance
    const unauthCorrect = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${s1Data.id}/correct/`,
      headers: staff1Headers,
      payload: {
        reason: "Direct edit attempt",
        corrections: [{ student_enrollment: studentList[59].enrollmentId, status: "PRESENT" }],
      },
    });
    expect(unauthCorrect.statusCode).toBe(403);

    const reqCorr = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/correction-requests/",
      headers: staff1Headers,
      payload: {
        attendance_session: s1Data.id,
        reason: "Student was attending Hackathon on campus",
        changes: [{ student_enrollment: studentList[59].enrollmentId, requested_status: "PRESENT" }],
      },
    });
    expect(reqCorr.statusCode).toBe(201);
    const corrReqId = reqCorr.json().id;

    const appCorr = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/correction-requests/${corrReqId}/review/`,
      headers: adminHeaders,
      payload: { decision: "APPROVED", review_remarks: "Verified event list" },
    });
    expect(appCorr.statusCode).toBe(200);
    expect(appCorr.json().status).toBe("APPROVED");

    const postCorrSess = (
      await app.inject({
        method: "GET",
        url: `/api/v1/attendance/sessions/${s1Data.id}/`,
        headers: adminHeaders,
      })
    ).json();
    const correctedRec = postCorrSess.records.find(
      (r: { student_enrollment: string }) => r.student_enrollment === studentList[59].enrollmentId
    );
    expect(correctedRec.status).toBe("PRESENT");
    expect(correctedRec.marking_method).toBe("AUTHORIZED_CORRECTION");
    expect(correctedRec.correction_logs).toHaveLength(1);
    expect(correctedRec.correction_logs[0].previous_status).toBe("ABSENT");
    expect(correctedRec.correction_logs[0].new_status).toBe("PRESENT");

    // Admin Monitoring updates immediately (173P / 7A)
    const monAfter = (
      await app.inject({
        method: "GET",
        url: `/api/v1/attendance/admin-monitoring/?date=${dateStr}&class_section=${clsA.id}`,
        headers: adminHeaders,
      })
    ).json();
    expect(monAfter.kpis.present_records).toBe(173);
    expect(monAfter.kpis.absent_records).toBe(7);

    // Suppress unused staff2Headers lint if any
    expect(staff2Headers.authorization).toContain("Bearer");
  }, 30000);

  it("executes Test Case 9 Negative & Policy Scenarios: unauth, conflict, empty roster, double-submit, holiday, cancelled, leave+substitute, OD protection", async () => {
    const superAdmin = await createUserWithRole({
      email: "admin.neg@pu.edu",
      username: "admin_neg",
      full_name: "PU Admin Neg",
      password: "Password#2026",
      role: RoleChoices.SUPER_ADMIN,
    });
    const adminHeaders = authHeaderForUser(superAdmin.id);
    const { dateStr, weekday } = todayIst();

    const univ = await prisma.university.create({
      data: { name: "PU", code: "PU", timezone: "Asia/Kolkata" },
    });
    const dept = await prisma.department.create({
      data: { university_id: univ.id, name: "CS", code: "CS" },
    });
    const ay = await prisma.academicYear.create({
      data: {
        university_id: univ.id,
        name: "2026-27",
        start_date: "2026-01-01",
        end_date: "2027-05-31",
        is_current: true,
      },
    });
    const sem = await prisma.semester.create({
      data: {
        academic_year_id: ay.id,
        name: "Sem 1",
        number: 1,
        start_date: "2026-01-01",
        end_date: "2027-05-31",
        is_current: true,
      },
    });
    const course = await prisma.course.create({
      data: { department_id: dept.id, name: "MCA", code: "MCA", duration_years: 2 },
    });
    const emptyClass = await prisma.classSection.create({
      data: { course_id: course.id, semester_id: sem.id, name: "Empty" },
    });
    const cls = await prisma.classSection.create({
      data: { course_id: course.id, semester_id: sem.id, name: "A" },
    });
    const subj = await prisma.subject.create({
      data: {
        department_id: dept.id,
        course_id: course.id,
        academic_year_id: ay.id,
        semester_id: sem.id,
        code: "MCA201",
        name: "Algorithms",
        subject_type: "THEORY",
        max_internal_marks: "25.00",
      },
    });
    const staff1 = await createStaffWithUser({
      email: "s1.neg@pu.edu",
      username: "s1_neg",
      full_name: "Staff One",
      password: "Password#2026",
      universityId: univ.id,
      departmentId: dept.id,
      employee_code: "EMP201",
    });
    const staff2 = await createStaffWithUser({
      email: "s2.neg@pu.edu",
      username: "s2_neg",
      full_name: "Staff Two",
      password: "Password#2026",
      universityId: univ.id,
      departmentId: dept.id,
      employee_code: "EMP202",
    });

    const st1 = await prisma.student.create({
      data: {
        university_id: univ.id,
        department_id: dept.id,
        registration_number: "26NEG001",
        full_name: "OD Student",
        metadata: {},
        qr_token: "QR_NEG_001",
      },
    });
    const enr1 = await prisma.studentEnrollment.create({
      data: {
        student_id: st1.id,
        academic_year_id: ay.id,
        semester_id: sem.id,
        course_id: course.id,
        class_section_id: cls.id,
        roll_number: "1",
        status: "ACTIVE",
      },
    });

    await prisma.timetableConfiguration.create({
      data: {
        university_id: univ.id,
        regular_weekdays: weekday >= 5 ? [0, 1, 2, 3, 4, weekday] : [0, 1, 2, 3, 4],
      },
    });
    await prisma.staffSubjectAssignment.create({
      data: { staff_id: staff1.staff.id, class_section_id: cls.id, subject_id: subj.id, is_primary: true },
    });

    // Missing timetable diagnostics when not configured
    const s1Headers = authHeaderForUser(staff1.user.id);
    const s2Headers = authHeaderForUser(staff2.user.id);
    const noTtRes = await app.inject({
      method: "GET",
      url: `/api/v1/timetable/todays-effective-sessions/?date=${dateStr}`,
      headers: s1Headers,
    });
    expect(noTtRes.statusCode).toBe(200);
    expect(noTtRes.json().sessions).toHaveLength(0);
    expect(noTtRes.json().diagnostics.has_published_timetable).toBe(false);

    // Timetable for emptyClass (empty roster check) + cls
    const tvEmpty = await prisma.timetableVersion.create({
      data: { class_section_id: emptyClass.id, version_number: 1, status: "PUBLISHED", published_at: new Date() },
    });
    const tsEmpty = await prisma.timetableSession.create({
      data: {
        timetable_version_id: tvEmpty.id,
        day_of_week: weekday,
        period_number: 1,
        start_time: "09:00:00",
        end_time: "09:50:00",
        subject_id: subj.id,
        staff_id: staff1.staff.id,
      },
    });
    const emptyOpen = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: adminHeaders,
      payload: { timetable_session: tsEmpty.id, academic_date: dateStr },
    });
    expect(emptyOpen.statusCode).toBe(200);
    expect(emptyOpen.json().records).toHaveLength(0);
    // Cannot submit empty roster
    const emptySub = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${emptyOpen.json().id}/submit/`,
      headers: adminHeaders,
      payload: { lock_immediately: true, records: [] },
    });
    expect(emptySub.statusCode).toBe(400);

    // Timetable for cls with P1 and P2
    const tv = await prisma.timetableVersion.create({
      data: { class_section_id: cls.id, version_number: 1, status: "PUBLISHED", published_at: new Date() },
    });
    const ts1 = await prisma.timetableSession.create({
      data: {
        timetable_version_id: tv.id,
        day_of_week: weekday,
        period_number: 1,
        start_time: "09:00:00",
        end_time: "09:50:00",
        subject_id: subj.id,
        staff_id: staff1.staff.id,
      },
    });
    const ts2 = await prisma.timetableSession.create({
      data: {
        timetable_version_id: tv.id,
        day_of_week: weekday,
        period_number: 2,
        start_time: "09:50:00",
        end_time: "10:40:00",
        subject_id: subj.id,
        staff_id: staff1.staff.id,
      },
    });

    // Unauthorized staff (s2) rejected on open
    const s2Unauth = await app.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open/",
      headers: s2Headers,
      payload: { timetable_session: ts1.id, academic_date: dateStr },
    });
    expect(s2Unauth.statusCode).toBe(403);

    // Open session -> check version conflict (409) & OD protection on QR scan
    const open1 = (
      await app.inject({
        method: "POST",
        url: "/api/v1/attendance/sessions/open/",
        headers: s1Headers,
        payload: { timetable_session: ts1.id, academic_date: dateStr },
      })
    ).json();

    // Mark st1 as OD in draft (version becomes 2)
    const odDraft = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${open1.id}/save-draft/`,
      headers: s1Headers,
      payload: {
        expected_version: open1.version,
        records: [{ student_enrollment: enr1.id, status: "OD" }],
      },
    });
    expect(odDraft.statusCode).toBe(200);
    expect(odDraft.json().version).toBe(open1.version + 1);

    // Stale expected_version returns 409 Conflict
    const staleDraft = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${open1.id}/save-draft/`,
      headers: s1Headers,
      payload: {
        expected_version: open1.version,
        records: [{ student_enrollment: enr1.id, status: "PRESENT" }],
      },
    });
    expect(staleDraft.statusCode).toBe(409);

    // QR scan must NOT overwrite OD
    const odScan = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${open1.id}/scan-qr/`,
      headers: s1Headers,
      payload: { qr_code: "QR_NEG_001" },
    });
    expect(odScan.statusCode).toBe(400);
    expect(odScan.json().error.message).toContain("protected OD status and cannot be overwritten");

    // Submit & verify double-submit blocked
    const sub1 = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${open1.id}/submit/`,
      headers: s1Headers,
      payload: { lock_immediately: true, records: [{ student_enrollment: enr1.id, status: "OD" }] },
    });
    expect(sub1.statusCode).toBe(200);
    const subDup = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${open1.id}/submit/`,
      headers: s1Headers,
      payload: { lock_immediately: true, records: [{ student_enrollment: enr1.id, status: "PRESENT" }] },
    });
    expect(subDup.statusCode).toBe(400);

    // Cancel ts2 session -> monitoring counts cancelled period and excludes from conducted
    const open2 = (
      await app.inject({
        method: "POST",
        url: "/api/v1/attendance/sessions/open/",
        headers: adminHeaders,
        payload: { timetable_session: ts2.id, academic_date: dateStr },
      })
    ).json();
    const cancelRes = await app.inject({
      method: "POST",
      url: `/api/v1/attendance/sessions/${open2.id}/cancel/`,
      headers: adminHeaders,
      payload: { cancellation_reason: "Lab maintenance" },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().status).toBe("CANCELLED");

    const monCancel = (
      await app.inject({
        method: "GET",
        url: `/api/v1/attendance/admin-monitoring/?date=${dateStr}&class_section=${cls.id}`,
        headers: adminHeaders,
      })
    ).json();
    expect(monCancel.kpis.cancelled_periods).toBe(1);
    expect(monCancel.kpis.conducted_periods).toBe(1); // Only ts1

    // Leave & Approved Substitute Workflow on Period 2 via API
    await prisma.leaveRequest.create({
      data: {
        staff_id: staff1.staff.id,
        start_date: dateStr,
        end_date: dateStr,
        reason: "Medical",
        status: "APPROVED",
      },
    });
    const subReqRes = await app.inject({
      method: "POST",
      url: "/api/v1/substitutions/",
      headers: s1Headers,
      payload: {
        proposed_substitute: staff2.staff.id,
        timetable_session: ts2.id,
        academic_date: dateStr,
        reason: "Covering on leave day",
      },
    });
    expect(subReqRes.statusCode).toBe(201);
    const revSub = await app.inject({
      method: "POST",
      url: `/api/v1/substitutions/${subReqRes.json().id}/review/`,
      headers: adminHeaders,
      payload: { decision: "APPROVED", remarks: "Approved substitute" },
    });
    expect(revSub.statusCode).toBe(200);

    // Staff1 is on approved leave -> blocked from effective sessions on dateStr; Staff2 sees ts2!
    const effLeave1 = (
      await app.inject({
        method: "GET",
        url: `/api/v1/timetable/todays-effective-sessions/?date=${dateStr}`,
        headers: s1Headers,
      })
    ).json();
    expect(effLeave1.sessions).toHaveLength(0);

    const effSub2 = (
      await app.inject({
        method: "GET",
        url: `/api/v1/timetable/todays-effective-sessions/?date=${dateStr}`,
        headers: s2Headers,
      })
    ).json();
    expect(effSub2.sessions.some((s: { id: string; is_substitute: boolean }) => s.id === ts2.id && s.is_substitute)).toBe(true);

    // Holiday blocks effective sessions
    await prisma.holiday.create({
      data: {
        university_id: univ.id,
        date: dateStr,
        title: "Declared Holiday",
        holiday_type: "FULL_DAY",
      },
    });
    const effHoliday = (
      await app.inject({
        method: "GET",
        url: `/api/v1/timetable/todays-effective-sessions/?date=${dateStr}`,
        headers: s2Headers,
      })
    ).json();
    expect(effHoliday.sessions).toHaveLength(0);
  }, 20000);
});
