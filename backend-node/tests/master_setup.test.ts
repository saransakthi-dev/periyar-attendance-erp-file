import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { createUserWithRole } from "../src/modules/accounts/auth.service.js";
import { RoleChoices } from "../src/modules/accounts/permissions.js";
import { CookieClient, resetDatabase } from "./helpers.js";

describe("SUPER_ADMIN End-to-End Master Setup & Module Creation Workflow", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp({ logger: false, rateLimitMax: 5000 });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it("allows SUPER_ADMIN with no university/department role scoping to create all 11 modules cleanly", async () => {
    await createUserWithRole({
      email: "admin@unipulse.edu",
      username: "admin",
      full_name: "Super Admin",
      password: "CampusVault#2026!",
      role: RoleChoices.SUPER_ADMIN,
    });

    const client = new CookieClient(app);
    await client.inject({ method: "GET", url: "/api/v1/auth/csrf/" });
    const loginRes = await client.inject({
      method: "POST",
      url: "/api/v1/auth/login/",
      payload: { identifier: "admin", password: "CampusVault#2026!" },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().roles).toEqual(["SUPER_ADMIN"]);

    // 1. University
    const univRes = await client.inject({
      method: "POST",
      url: "/api/v1/universities/",
      payload: { name: "Periyar University", code: "PU", timezone: "Asia/Kolkata" },
    });
    expect(univRes.statusCode).toBe(201);
    const univId = univRes.json().id;

    // Duplicate university code check
    const dupUniv = await client.inject({
      method: "POST",
      url: "/api/v1/universities/",
      payload: { name: "Periyar Univ 2", code: "pu", timezone: "Asia/Kolkata" },
    });
    expect(dupUniv.statusCode).toBe(400);
    expect(dupUniv.json().error.details.code[0]).toMatch(/already exists/i);

    // 2. Department
    const deptRes = await client.inject({
      method: "POST",
      url: "/api/v1/departments/",
      payload: { university: univId, name: "Computer Science", code: "CS" },
    });
    expect(deptRes.statusCode).toBe(201);
    const deptId = deptRes.json().id;

    // 3. Course
    const courseRes = await client.inject({
      method: "POST",
      url: "/api/v1/courses/",
      payload: { department: deptId, name: "B.Sc. Computer Science", code: "BSCCS", duration_years: 3 },
    });
    expect(courseRes.statusCode).toBe(201);
    const courseId = courseRes.json().id;

    // 4. Academic Year
    const ayRes = await client.inject({
      method: "POST",
      url: "/api/v1/academic-years/",
      payload: { university: univId, name: "2026-2027", start_date: "2026-07-01", end_date: "2027-05-31", is_current: true },
    });
    expect(ayRes.statusCode).toBe(201);
    const ayId = ayRes.json().id;

    // 5. Semester
    const semRes = await client.inject({
      method: "POST",
      url: "/api/v1/semesters/",
      payload: { academic_year: ayId, name: "Semester 1", number: 1, start_date: "2026-07-01", end_date: "2026-12-31", is_current: true },
    });
    expect(semRes.statusCode).toBe(201);
    const semId = semRes.json().id;

    // 6. Class Section
    const classRes = await client.inject({
      method: "POST",
      url: "/api/v1/classes/",
      payload: { course: courseId, semester: semId, name: "A", room_code: "CS-101" },
    });
    expect(classRes.statusCode).toBe(201);
    const classId = classRes.json().id;

    // 7. Staff
    const staffRes = await client.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Prof. Karthik",
        username: "karthik.cs",
        email: "karthik@pu.edu",
        password: "TeachingStaff#2026!",
        department: deptId,
        employee_code: "PU-CS-001",
        role: "TEACHING_STAFF",
      },
    });
    expect(staffRes.statusCode).toBe(201);
    const staffId = staffRes.json().id;

    // 8. Student
    const studentRes = await client.inject({
      method: "POST",
      url: "/api/v1/students/",
      payload: {
        department: deptId,
        class_section: classId,
        registration_number: "26PUCS001",
        full_name: "Ananya K",
        roll_number: "01",
      },
    });
    expect(studentRes.statusCode).toBe(201);

    // 9. Subject & Staff Assignment
    const subjectRes = await client.inject({
      method: "POST",
      url: "/api/v1/subjects/",
      payload: {
        department: deptId,
        course: courseId,
        academic_year: ayId,
        semester: semId,
        code: "CS101",
        name: "Data Structures",
        subject_type: "THEORY",
        max_internal_marks: "25.00",
      },
    });
    expect(subjectRes.statusCode).toBe(201);
    const subjectId = subjectRes.json().id;

    const assignRes = await client.inject({
      method: "POST",
      url: "/api/v1/staff-assignments/",
      payload: { staff: staffId, class_section: classId, subject: subjectId, is_primary: true },
    });
    expect(assignRes.statusCode).toBe(201);

    // 10. Timetable (Draft -> Session -> Publish)
    const draftRes = await client.inject({
      method: "POST",
      url: "/api/v1/timetable/versions/",
      payload: { class_section: classId, is_saturday_custom: false },
    });
    expect(draftRes.statusCode).toBe(201);
    const versionId = draftRes.json().id;

    const slotRes = await client.inject({
      method: "POST",
      url: "/api/v1/timetable/sessions/",
      payload: {
        timetable_version: versionId,
        day_of_week: 0,
        period_number: 1,
        start_time: "09:00:00",
        end_time: "09:50:00",
        subject: subjectId,
        staff: staffId,
        room_code: "CS-101",
        is_break: false,
      },
    });
    expect(slotRes.statusCode).toBe(201);

    const publishRes = await client.inject({
      method: "POST",
      url: `/api/v1/timetable/versions/${versionId}/publish/`,
      payload: { effective_from: "2026-07-01" },
    });
    expect(publishRes.statusCode).toBe(200);

    // 11. Attendance (Extra session open + check)
    const attRes = await client.inject({
      method: "POST",
      url: "/api/v1/attendance/sessions/open-extra/",
      payload: {
        class_section: classId,
        subject: subjectId,
        period_number: 2,
        start_time: "10:00:00",
        end_time: "10:50:00",
        academic_date: "2026-07-06",
      },
    });
    expect(attRes.statusCode).toBe(200);
    expect(attRes.json().records).toHaveLength(1);
  });
});
