import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/db/prisma.js";
import { createUserWithRole } from "../src/modules/accounts/auth.service.js";
import { RoleChoices } from "../src/modules/accounts/permissions.js";
import { authHeaderForUser, CookieClient, resetDatabase } from "./helpers.js";

describe("Staff Creation, Department Validation, Duplicate Handling & Login Workflow", () => {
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

  it("fetches only authorized active departments and lets Super Admin create one linked to an existing university", async () => {
    const superAdmin = await createUserWithRole({
      email: "super@unipulse.edu",
      username: "superadmin",
      full_name: "Super Admin",
      password: "StrongPassword!123",
      role: RoleChoices.SUPER_ADMIN,
    });

    const univA = await prisma.university.create({ data: { name: "Univ A", code: "UA" } });
    const univB = await prisma.university.create({ data: { name: "Univ B", code: "UB" } });

    await prisma.department.create({
      data: { university_id: univA.id, name: "Inactive Dept", code: "INACT", is_active: false },
    });

    // Initially 0 active departments
    const emptyRes = await app.inject({
      method: "GET",
      url: "/api/v1/departments/?is_active=true",
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(emptyRes.statusCode).toBe(200);
    expect(emptyRes.json().results).toHaveLength(0);

    // Super Admin creates an active department linked to Univ A
    const createDeptRes = await app.inject({
      method: "POST",
      url: "/api/v1/departments/",
      payload: { university: univA.id, name: "Computer Science", code: "cs" },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(createDeptRes.statusCode).toBe(201);
    expect(createDeptRes.json().code).toBe("CS");
    expect(createDeptRes.json().university).toBe(univA.id);

    // Duplicate department code in same university yields meaningful field error
    const dupDeptRes = await app.inject({
      method: "POST",
      url: "/api/v1/departments/",
      payload: { university: univA.id, name: "Computer Science 2", code: "CS" },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(dupDeptRes.statusCode).toBe(400);
    expect(dupDeptRes.json().error.details.code[0]).toMatch(/already exists/i);

    await prisma.department.create({
      data: { university_id: univB.id, name: "Maths", code: "MATH", is_active: true },
    });

    // University-scoped admin only sees active departments in their own university
    const uaAdmin = await createUserWithRole({
      email: "ua@ua.edu",
      username: "uaadmin",
      full_name: "UA Admin",
      password: "StrongPassword!123",
      role: RoleChoices.UNIVERSITY_ADMIN,
      university_id: univA.id,
    });
    const scopedRes = await app.inject({
      method: "GET",
      url: "/api/v1/departments/?is_active=true",
      headers: authHeaderForUser(uaAdmin.id),
    });
    expect(scopedRes.statusCode).toBe(200);
    expect(scopedRes.json().results).toHaveLength(1);
    expect(scopedRes.json().results[0].code).toBe("CS");
  });

  it("creates User, StaffProfile, and RoleAssignment atomically, enforces department & duplicate checks, and allows Teaching Staff login", async () => {
    const superAdmin = await createUserWithRole({
      email: "super@unipulse.edu",
      username: "superadmin",
      full_name: "Super Admin",
      password: "StrongPassword!123",
      role: RoleChoices.SUPER_ADMIN,
    });
    const univ = await prisma.university.create({ data: { name: "Periyar Univ", code: "PU" } });
    const activeDept = await prisma.department.create({
      data: { university_id: univ.id, name: "Computer Science", code: "CS", is_active: true },
    });
    const inactiveDept = await prisma.department.create({
      data: { university_id: univ.id, name: "Archived Dept", code: "OLD", is_active: false },
    });

    // Missing / invalid department rejected
    const missingDeptRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Prof. Test",
        username: "prof.test",
        email: "prof.test@pu.edu",
        password: "StrongPassword!123",
        department: "",
        employee_code: "EMP100",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(missingDeptRes.statusCode).toBe(400);
    expect(missingDeptRes.json().error.details.department).toBeTruthy();

    // Inactive department rejected
    const inactiveDeptRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Prof. Test",
        username: "prof.test",
        email: "prof.test@pu.edu",
        password: "StrongPassword!123",
        department: inactiveDept.id,
        employee_code: "EMP100",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(inactiveDeptRes.statusCode).toBe(400);
    expect(inactiveDeptRes.json().error.details.department[0]).toMatch(/inactive/i);

    // Weak password returns field error under "password"
    const weakPwRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Prof. Test",
        username: "prof.test",
        email: "prof.test@pu.edu",
        password: "password123",
        department: activeDept.id,
        employee_code: "EMP100",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(weakPwRes.statusCode).toBe(400);
    expect(weakPwRes.json().error.details.password[0]).toMatch(/common/i);

    // Successful creation
    const createRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Prof. Anitha Kumar",
        username: "anitha.cs",
        email: "Anitha@PU.edu",
        password: "TeachingStaff#2026!",
        department: activeDept.id,
        employee_code: "pu-cs-101",
        designation: "Assistant Professor",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.username).toBe("anitha.cs");
    expect(created.email).toBe("anitha@pu.edu");
    expect(created.employee_code).toBe("PU-CS-101");
    expect(created.department).toBe(activeDept.id);
    expect(created.roles).toEqual(["TEACHING_STAFF"]);

    // Verify User, StaffProfile, and RoleAssignment all exist in DB
    const dbUser = await prisma.user.findUniqueOrThrow({
      where: { id: created.user },
      include: { role_assignments: true, staff_profile: true },
    });
    expect(dbUser.is_active).toBe(true);
    expect(dbUser.role_assignments).toHaveLength(1);
    expect(dbUser.role_assignments[0]?.role).toBe("TEACHING_STAFF");
    expect(dbUser.role_assignments[0]?.university_id).toBe(univ.id);
    expect(dbUser.role_assignments[0]?.department_id).toBe(activeDept.id);
    expect(dbUser.staff_profile?.id).toBe(created.id);

    // Duplicate username (case-insensitive)
    const dupUsernameRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Other Name",
        username: "ANITHA.CS",
        email: "other@pu.edu",
        password: "TeachingStaff#2026!",
        department: activeDept.id,
        employee_code: "PU-CS-102",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(dupUsernameRes.statusCode).toBe(400);
    expect(dupUsernameRes.json().error.details.username[0]).toMatch(/username already exists/i);

    // Duplicate email (case-insensitive)
    const dupEmailRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Other Name",
        username: "other.cs",
        email: "anitha@pu.edu",
        password: "TeachingStaff#2026!",
        department: activeDept.id,
        employee_code: "PU-CS-103",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(dupEmailRes.statusCode).toBe(400);
    expect(dupEmailRes.json().error.details.email[0]).toMatch(/email address already exists/i);

    // Duplicate employee code (case-insensitive within university)
    const dupEmpCodeRes = await app.inject({
      method: "POST",
      url: "/api/v1/staff/",
      payload: {
        full_name: "Other Name",
        username: "other.cs",
        email: "other@pu.edu",
        password: "TeachingStaff#2026!",
        department: activeDept.id,
        employee_code: "pu-cs-101",
        role: "TEACHING_STAFF",
      },
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(dupEmpCodeRes.statusCode).toBe(400);
    expect(dupEmpCodeRes.json().error.details.employee_code[0]).toMatch(/employee code already exists/i);

    // Staff Directory lists newly created staff
    const listRes = await app.inject({
      method: "GET",
      url: "/api/v1/staff/",
      headers: authHeaderForUser(superAdmin.id),
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().results.some((s: { username: string }) => s.username === "anitha.cs")).toBe(true);

    // Newly created Teaching Staff can log in with username and password (session cookie + /auth/me + /reports/dashboard)
    const client = new CookieClient(app);
    await client.inject({ method: "GET", url: "/api/v1/auth/csrf/" });
    const loginRes = await client.inject({
      method: "POST",
      url: "/api/v1/auth/login/",
      payload: { identifier: "anitha.cs", password: "TeachingStaff#2026!" },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().username).toBe("anitha.cs");
    expect(loginRes.json().roles).toEqual(["TEACHING_STAFF"]);

    const meRes = await client.inject({ method: "GET", url: "/api/v1/auth/me/" });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().username).toBe("anitha.cs");

    const dashRes = await client.inject({ method: "GET", url: "/api/v1/reports/dashboard/" });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().role_view).toBe("STAFF");
  });
});
