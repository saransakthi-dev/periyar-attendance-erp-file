import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { NotFoundError, PermissionDeniedError, ValidationError } from "../../common/errors.js";
import { buildPaginatedResponse, parsePagination } from "../../common/pagination.js";
import { prisma } from "../../db/prisma.js";
import {
  adminResetUserPassword,
  hashPassword,
  invalidateAuthCache,
  validatePasswordStrength,
} from "../accounts/auth.service.js";
import {
  getScopedDepartmentIds,
  getScopedUniversityIds,
  getUserRoles,
  requireDepartmentAdminOrAbove,
  requireTeachingStaffOrAbove,
  RoleChoices,
} from "../accounts/permissions.js";
import { AuditAction, recordAuditLog } from "../audit/audit.service.js";

const staffCreateSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  username: z.string().trim().min(1, "Username is required.").max(64),
  full_name: z.string().trim().min(1, "Full name is required.").max(150),
  password: z.string().min(10, "Password must be at least 10 characters long."),
  department: z.string().uuid("Please select a valid active department."),
  employee_code: z.string().trim().min(1, "Employee code is required.").max(64),
  designation: z.string().trim().max(100).optional().default("Assistant Professor"),
  phone: z.string().trim().max(32).optional().default(""),
  role: z
    .enum([RoleChoices.TEACHING_STAFF, RoleChoices.DEPARTMENT_ADMIN])
    .default(RoleChoices.TEACHING_STAFF),
});

const staffUpdateSchema = z.object({
  full_name: z.string().trim().min(1, "Full name is required.").max(150).optional(),
  email: z.string().trim().email("Please enter a valid email address.").optional(),
  department: z.string().uuid("Please select a valid active department.").optional(),
  designation: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(32).optional(),
  role: z.enum([RoleChoices.TEACHING_STAFF, RoleChoices.DEPARTMENT_ADMIN]).optional(),
  is_active: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  new_password: z.string().min(10),
  reason: z.string().max(255).optional().default(""),
});

function serializeStaff(sp: {
  id: string;
  user_id: string;
  university_id: string;
  department_id: string;
  employee_code: string;
  designation: string;
  phone: string;
  is_active: boolean;
  created_at: Date;
  user: {
    username: string;
    email: string;
    full_name: string;
    role_assignments?: Array<{ role: string; is_active: boolean }>;
  };
  department: { name: string };
}) {
  const roles = (sp.user.role_assignments || [])
    .filter((r) => r.is_active)
    .map((r) => r.role);
  return {
    id: sp.id,
    user: sp.user_id,
    username: sp.user.username,
    email: sp.user.email,
    full_name: sp.user.full_name,
    university: sp.university_id,
    department: sp.department_id,
    department_name: sp.department.name,
    employee_code: sp.employee_code,
    designation: sp.designation,
    phone: sp.phone,
    is_active: sp.is_active,
    roles,
    created_at: sp.created_at.toISOString(),
  };
}

function buildStaffScopeWhere(user: NonNullable<import("fastify").FastifyRequest["user"]>, deptParam?: string) {
  const roles = getUserRoles(user);
  if (roles.size === 1 && roles.has(RoleChoices.TEACHING_STAFF)) {
    return { is_deleted: false, user_id: user.id };
  }
  const univIds = getScopedUniversityIds(user);
  const deptIds = getScopedDepartmentIds(user);
  if (deptParam && deptIds !== null && !deptIds.has(deptParam)) {
    throw new PermissionDeniedError("Cannot view staff from another department.");
  }
  return {
    is_deleted: false,
    ...(univIds !== null ? { university_id: { in: Array.from(univIds) } } : {}),
    ...(deptIds !== null ? { department_id: { in: Array.from(deptIds) } } : {}),
    ...(deptParam ? { department_id: deptParam } : {}),
  };
}

export async function staffRoutes(app: FastifyInstance) {
  app.get("/colleagues/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const univIds = getScopedUniversityIds(request.user!);
    const rows = await prisma.staffProfile.findMany({
      where: {
        is_deleted: false,
        is_active: true,
        ...(univIds !== null ? { university_id: { in: Array.from(univIds) } } : {}),
      },
      include: {
        user: { select: { full_name: true } },
        department: { select: { name: true } },
      },
      orderBy: { user: { full_name: "asc" } },
    });
    return rows.map((sp) => ({
      id: sp.id,
      full_name: sp.user.full_name,
      employee_code: sp.employee_code,
      designation: sp.designation,
      department_name: sp.department.name,
    }));
  });

  app.get("/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { page, pageSize, skip, take } = parsePagination(request);
    const q = request.query as { department?: string; search?: string; role?: string; is_active?: string };
    const baseWhere = buildStaffScopeWhere(request.user!, q.department);
    const search = q.search?.trim();
    const where: import("@prisma/client").Prisma.StaffProfileWhereInput = {
      ...baseWhere,
      ...(q.is_active === "true" ? { is_active: true } : q.is_active === "false" ? { is_active: false } : {}),
      ...(q.role
        ? { user: { role_assignments: { some: { role: q.role, is_active: true } } } }
        : {}),
      ...(search
        ? {
            OR: [
              { employee_code: { contains: search } },
              { designation: { contains: search } },
              { user: { full_name: { contains: search } } },
              { user: { username: { contains: search } } },
              { user: { email: { contains: search } } },
            ],
          }
        : {}),
    };
    const [count, rows] = await Promise.all([
      prisma.staffProfile.count({ where }),
      prisma.staffProfile.findMany({
        where,
        include: {
          user: {
            select: {
              username: true,
              email: true,
              full_name: true,
              role_assignments: { select: { role: true, is_active: true } },
            },
          },
          department: { select: { name: true } },
        },
        orderBy: { user: { full_name: "asc" } },
        skip,
        take,
      }),
    ]);
    return buildPaginatedResponse({
      count,
      results: rows.map(serializeStaff),
      page,
      pageSize,
      request,
    });
  });

  app.get("/:pk/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { pk } = request.params as { pk: string };
    const where = buildStaffScopeWhere(request.user!);
    const sp = await prisma.staffProfile.findFirst({
      where: { ...where, id: pk },
      include: {
        user: {
          select: {
            username: true,
            email: true,
            full_name: true,
            is_active: true,
            role_assignments: { select: { role: true, is_active: true } },
          },
        },
        department: { select: { name: true, code: true } },
        subject_assignments: {
          where: { is_deleted: false, is_active: true },
          include: {
            class_section: { include: { course: { select: { code: true, name: true } }, semester: { select: { name: true } } } },
            subject: { select: { code: true, name: true } },
          },
        },
        timetable_sessions: {
          where: { timetable_version: { status: "PUBLISHED" }, is_break: false },
          include: {
            subject: { select: { code: true, name: true } },
            timetable_version: { include: { class_section: { include: { course: { select: { code: true } } } } } },
          },
          orderBy: [{ day_of_week: "asc" }, { period_number: "asc" }],
        },
      },
    });
    if (!sp) throw new NotFoundError("Staff profile not found.");
    return {
      ...serializeStaff(sp),
      department_code: sp.department.code,
      subject_assignments: sp.subject_assignments.map((a) => ({
        id: a.id,
        class_section_label: `${a.class_section.course.code} ${a.class_section.name} (${a.class_section.semester.name})`,
        subject_code: a.subject.code,
        subject_name: a.subject.name,
        is_primary: a.is_primary,
      })),
      timetable_sessions: sp.timetable_sessions.map((ts) => ({
        id: ts.id,
        day_of_week: ts.day_of_week,
        period_number: ts.period_number,
        start_time: ts.start_time.slice(0, 5),
        end_time: ts.end_time.slice(0, 5),
        subject_code: ts.subject?.code ?? "",
        subject_name: ts.subject?.name ?? "",
        class_section_label: `${ts.timetable_version.class_section.course.code} ${ts.timetable_version.class_section.name}`,
      })),
    };
  });

  app.patch("/:pk/", { preHandler: [requireDepartmentAdminOrAbove] }, async (request) => {
    const { pk } = request.params as { pk: string };
    const where = buildStaffScopeWhere(request.user!);
    const existing = await prisma.staffProfile.findFirst({
      where: { ...where, id: pk },
      include: { user: { include: { role_assignments: true } } },
    });
    if (!existing) throw new NotFoundError("Staff profile not found.");

    const body = staffUpdateSchema.parse(request.body);
    const targetRoles = getUserRoles(existing.user);
    const actorRoles = getUserRoles(request.user!);
    if (targetRoles.has(RoleChoices.SUPER_ADMIN) && !actorRoles.has(RoleChoices.SUPER_ADMIN)) {
      throw new PermissionDeniedError("Only a Super Admin can modify a Super Admin staff profile.");
    }
    const actorDeptIds = getScopedDepartmentIds(request.user!);
    if (actorDeptIds !== null) {
      if (body.department && !actorDeptIds.has(body.department)) {
        throw new PermissionDeniedError("Cannot move staff to another department.");
      }
      if (body.role === RoleChoices.DEPARTMENT_ADMIN) {
        throw new PermissionDeniedError("Department Admin cannot promote to Department Admin.");
      }
    }

    let nextDept = { id: existing.department_id, university_id: existing.university_id };
    if (body.department && body.department !== existing.department_id) {
      const dept = await prisma.department.findFirst({
        where: { id: body.department, is_deleted: false, is_active: true },
      });
      if (!dept) throw new NotFoundError("Active target department not found.");
      const univIds = getScopedUniversityIds(request.user!);
      if (univIds !== null && !univIds.has(dept.university_id)) {
        throw new PermissionDeniedError("Cannot move staff to another university.");
      }
      nextDept = dept;
    }

    const nextEmail = body.email !== undefined ? body.email.trim().toLowerCase() : existing.user.email;
    if (nextEmail !== existing.user.email.toLowerCase()) {
      const dupEmail = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM accounts_user WHERE LOWER(email) = LOWER(${nextEmail}) AND id != ${existing.user_id} LIMIT 1
      `;
      if (dupEmail.length > 0) {
        throw new ValidationError({ email: ["A user with this email address already exists."] });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.user_id },
        data: {
          ...(body.full_name !== undefined ? { full_name: body.full_name.trim() } : {}),
          ...(body.email !== undefined ? { email: nextEmail } : {}),
          ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
          ...(body.role !== undefined ? { is_staff: body.role !== RoleChoices.TEACHING_STAFF } : {}),
        },
      });
      if (body.role !== undefined || body.department !== undefined || body.is_active !== undefined) {
        const currentRole =
          body.role ??
          existing.user.role_assignments.find((r) => r.is_active)?.role ??
          RoleChoices.TEACHING_STAFF;
        await tx.roleAssignment.updateMany({
          where: { user_id: existing.user_id },
          data: { is_active: false },
        });
        await tx.roleAssignment.create({
          data: {
            user_id: existing.user_id,
            role: currentRole,
            university_id: nextDept.university_id,
            department_id: nextDept.id,
            is_active: body.is_active ?? existing.is_active,
          },
        });
      }
      if (body.is_active === false) {
        await tx.userSession.deleteMany({ where: { user_id: existing.user_id } });
      }
      const sp = await tx.staffProfile.update({
        where: { id: existing.id },
        data: {
          university_id: nextDept.university_id,
          department_id: nextDept.id,
          ...(body.designation !== undefined ? { designation: body.designation.trim() || "Assistant Professor" } : {}),
          ...(body.phone !== undefined ? { phone: body.phone.trim() } : {}),
          ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
        },
        include: {
          user: {
            select: {
              username: true,
              email: true,
              full_name: true,
              role_assignments: { select: { role: true, is_active: true } },
            },
          },
          department: { select: { name: true } },
        },
      });
      await recordAuditLog({
        actorId: request.user!.id,
        universityId: nextDept.university_id,
        action: AuditAction.UPDATE,
        entityType: "StaffProfile",
        entityId: sp.id,
        beforeState: { is_active: existing.is_active, department_id: existing.department_id },
        afterState: { is_active: sp.is_active, department_id: sp.department_id, designation: sp.designation },
        request,
        tx,
      });
      return sp;
    });

    invalidateAuthCache({ userId: existing.user_id });
    return serializeStaff(updated);
  });

  app.post("/", { preHandler: [requireDepartmentAdminOrAbove] }, async (request, reply) => {
    const body = staffCreateSchema.parse(request.body);
    const department = await prisma.department.findFirst({
      where: { id: body.department, is_deleted: false },
      include: { university: { select: { id: true, is_active: true, is_deleted: true } } },
    });
    if (!department || department.university.is_deleted) {
      throw new NotFoundError("Department not found.");
    }
    if (!department.is_active || !department.university.is_active) {
      throw new ValidationError({
        department: ["Selected department is inactive. Please select an active department."],
      });
    }

    const univIds = getScopedUniversityIds(request.user!);
    if (univIds !== null && !univIds.has(department.university_id)) {
      throw new PermissionDeniedError("Cannot create staff in another university.");
    }
    const deptIds = getScopedDepartmentIds(request.user!);
    if (deptIds !== null) {
      if (!deptIds.has(department.id)) {
        throw new PermissionDeniedError("Cannot create staff in another department.");
      }
      if (body.role === RoleChoices.DEPARTMENT_ADMIN) {
        throw new PermissionDeniedError("Department Admin cannot create another Department Admin.");
      }
    }

    validatePasswordStrength(body.password, body, "password");
    const passwordHash = await hashPassword(body.password);

    const normalizedEmail = body.email.trim().toLowerCase();
    const normalizedUsername = body.username.trim();
    const normalizedEmployeeCode = body.employee_code.trim().toUpperCase();

    const [existingUsers, existingEmpCode] = await Promise.all([
      prisma.$queryRaw<Array<{ username: string; email: string }>>`
        SELECT username, email FROM accounts_user
        WHERE LOWER(username) = LOWER(${normalizedUsername}) OR LOWER(email) = LOWER(${normalizedEmail})
      `,
      prisma.staffProfile.findFirst({
        where: {
          university_id: department.university_id,
          employee_code: normalizedEmployeeCode,
          is_deleted: false,
        },
        select: { id: true },
      }),
    ]);

    const duplicateErrors: Record<string, string[]> = {};
    if (existingUsers.some((u) => u.username.toLowerCase() === normalizedUsername.toLowerCase())) {
      duplicateErrors.username = ["A user with this username already exists."];
    }
    if (existingUsers.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      duplicateErrors.email = ["A user with this email address already exists."];
    }
    if (existingEmpCode) {
      duplicateErrors.employee_code = [
        "A staff member with this employee code already exists in this university.",
      ];
    }
    if (Object.keys(duplicateErrors).length > 0) {
      throw new ValidationError({
        detail: Object.values(duplicateErrors)
          .map((msgs) => msgs[0])
          .join(" "),
        ...duplicateErrors,
      });
    }

    let profile;
    try {
      profile = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: normalizedEmail,
            username: normalizedUsername,
            full_name: body.full_name.trim(),
            password: passwordHash,
            is_active: true,
            is_staff: body.role !== RoleChoices.TEACHING_STAFF,
            role_assignments: {
              create: {
                role: body.role,
                university_id: department.university_id,
                department_id: department.id,
                is_active: true,
              },
            },
          },
        });
        const sp = await tx.staffProfile.create({
          data: {
            user_id: user.id,
            university_id: department.university_id,
            department_id: department.id,
            employee_code: normalizedEmployeeCode,
            designation: body.designation || "Assistant Professor",
            phone: body.phone || "",
            is_active: true,
          },
          include: {
            user: {
              select: {
                username: true,
                email: true,
                full_name: true,
                role_assignments: { select: { role: true, is_active: true } },
              },
            },
            department: { select: { name: true } },
          },
        });
        await recordAuditLog({
          actorId: request.user!.id,
          universityId: department.university_id,
          action: AuditAction.CREATE,
          entityType: "StaffProfile",
          entityId: sp.id,
          afterState: {
            employee_code: sp.employee_code,
            department_id: department.id,
            role: body.role,
          },
          request,
          tx,
        });
        return sp;
      });
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") {
        const target = String((err as { meta?: { target?: unknown } }).meta?.target || "");
        if (target.includes("username")) {
          throw new ValidationError({ username: ["A user with this username already exists."] });
        }
        if (target.includes("email")) {
          throw new ValidationError({ email: ["A user with this email address already exists."] });
        }
        if (target.includes("employee_code")) {
          throw new ValidationError({
            employee_code: [
              "A staff member with this employee code already exists in this university.",
            ],
          });
        }
        throw new ValidationError(
          "A staff member with this username, email, or employee code already exists."
        );
      }
      throw err;
    }

    return reply.status(201).send(serializeStaff(profile));
  });

  app.post(
    "/:pk/reset-password/",
    {
      preHandler: [requireDepartmentAdminOrAbove],
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const where = buildStaffScopeWhere(request.user!);
      const staffProfile = await prisma.staffProfile.findFirst({
        where: { ...where, id: pk },
        include: {
          user: { include: { role_assignments: true } },
        },
      });
      if (!staffProfile) throw new NotFoundError("Staff profile not found.");

      const univIds = getScopedUniversityIds(request.user!);
      if (univIds !== null && !univIds.has(staffProfile.university_id)) {
        throw new PermissionDeniedError("Cannot reset password for staff in another university.");
      }
      const targetRoles = getUserRoles(staffProfile.user);
      const actorRoles = getUserRoles(request.user!);
      if (targetRoles.has(RoleChoices.SUPER_ADMIN) && !actorRoles.has(RoleChoices.SUPER_ADMIN)) {
        throw new PermissionDeniedError("Only a Super Admin can reset a Super Admin's password.");
      }
      const deptIds = getScopedDepartmentIds(request.user!);
      if (deptIds !== null) {
        if (!deptIds.has(staffProfile.department_id)) {
          throw new PermissionDeniedError("Cannot reset password for staff in another department.");
        }
        if (
          targetRoles.has(RoleChoices.UNIVERSITY_ADMIN) ||
          targetRoles.has(RoleChoices.DEPARTMENT_ADMIN)
        ) {
          throw new PermissionDeniedError(
            "Department Admin can only reset passwords for Teaching Staff."
          );
        }
      }

      const body = resetPasswordSchema.parse(request.body);
      await adminResetUserPassword({
        targetUserId: staffProfile.user.id,
        newPassword: body.new_password,
        actor: request.user!,
        reason: body.reason,
        request,
      });
      return { detail: `Password reset successfully for ${staffProfile.user.username}.` };
    }
  );

  app.delete("/:pk/", { preHandler: [requireDepartmentAdminOrAbove] }, async (request, reply) => {
    const { pk } = request.params as { pk: string };
    const where = buildStaffScopeWhere(request.user!);
    const existing = await prisma.staffProfile.findFirst({
      where: { ...where, id: pk },
      include: { user: { include: { role_assignments: true } } },
    });
    if (!existing) throw new NotFoundError("Staff profile not found.");
    if (existing.user_id === request.user!.id) {
      throw new PermissionDeniedError("Cannot delete your own staff profile.");
    }
    const targetRoles = getUserRoles(existing.user);
    const actorRoles = getUserRoles(request.user!);
    if (targetRoles.has(RoleChoices.SUPER_ADMIN) && !actorRoles.has(RoleChoices.SUPER_ADMIN)) {
      throw new PermissionDeniedError("Only a Super Admin can deactivate a Super Admin staff profile.");
    }
    if (
      getScopedDepartmentIds(request.user!) !== null &&
      (targetRoles.has(RoleChoices.UNIVERSITY_ADMIN) || targetRoles.has(RoleChoices.DEPARTMENT_ADMIN))
    ) {
      throw new PermissionDeniedError("Department Admin can only deactivate Teaching Staff.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.staffProfile.update({
        where: { id: existing.id },
        data: { is_active: false, is_deleted: true, deleted_at: new Date(), deleted_by_id: request.user!.id },
      });
      await tx.staffSubjectAssignment.updateMany({
        where: { staff_id: existing.id, is_active: true },
        data: { is_active: false, is_deleted: true, deleted_at: new Date(), deleted_by_id: request.user!.id },
      });
      await tx.roleAssignment.updateMany({
        where: { user_id: existing.user_id, is_active: true },
        data: { is_active: false },
      });
      await tx.user.update({
        where: { id: existing.user_id },
        data: { is_active: false, password_changed_at: new Date() },
      });
      await tx.userSession.deleteMany({ where: { user_id: existing.user_id } });
      await recordAuditLog({
        actorId: request.user!.id,
        universityId: existing.university_id,
        action: AuditAction.DELETE,
        entityType: "StaffProfile",
        entityId: existing.id,
        request,
        tx,
      });
    });
    invalidateAuthCache({ userId: existing.user_id });
    return reply.status(204).send();
  });
}
