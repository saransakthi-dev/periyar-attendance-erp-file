import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ConflictError, NotFoundError, PermissionDeniedError, ValidationError } from "../../common/errors.js";
import { buildPaginatedResponse, parsePagination } from "../../common/pagination.js";
import { prisma } from "../../db/prisma.js";
import { AuditAction, recordAuditLog } from "../audit/audit.service.js";
import {
  getScopedDepartmentIds,
  getScopedUniversityIds,
  requireTeachingStaffOrAbove,
  requireUniversityAdmin,
} from "../accounts/permissions.js";

const createSchema = z.object({
  university: z.string().uuid("Please select a valid university."),
  name: z.string().trim().min(1, "Department name is required.").max(150),
  code: z.string().trim().min(1, "Department code is required.").max(32),
  is_active: z.boolean().optional().default(true),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, "Department name is required.").max(150).optional(),
  code: z.string().trim().min(1, "Department code is required.").max(32).optional(),
  is_active: z.boolean().optional(),
});

function serializeDepartment(d: {
  id: string;
  university_id: string;
  university: { name: string };
  name: string;
  code: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}) {
  return {
    id: d.id,
    university: d.university_id,
    university_name: d.university.name,
    name: d.name,
    code: d.code,
    is_active: d.is_active,
    created_at: d.created_at.toISOString(),
    updated_at: d.updated_at.toISOString(),
  };
}

export async function departmentsRoutes(app: FastifyInstance) {
  app.get("/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { page, pageSize, skip, take } = parsePagination(request);
    const q = request.query as { university?: string; is_active?: string; search?: string };
    const univIds = getScopedUniversityIds(request.user!);
    const deptIds = getScopedDepartmentIds(request.user!);

    if (q.university && univIds !== null && !univIds.has(q.university)) {
      throw new PermissionDeniedError("Cannot view departments outside your assigned university.");
    }
    const filterActiveOnly = q.is_active === "true";
    const filterInactiveOnly = q.is_active === "false";
    const search = q.search?.trim();
    const where: import("@prisma/client").Prisma.DepartmentWhereInput = {
      is_deleted: false,
      university: {
        is_deleted: false,
        ...(filterActiveOnly ? { is_active: true } : {}),
      },
      ...(filterActiveOnly ? { is_active: true } : {}),
      ...(filterInactiveOnly ? { is_active: false } : {}),
      ...(q.university
        ? { university_id: q.university }
        : univIds !== null
          ? { university_id: { in: Array.from(univIds) } }
          : {}),
      ...(deptIds !== null ? { id: { in: Array.from(deptIds) } } : {}),
      ...(search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }] } : {}),
    };

    const [count, rows] = await Promise.all([
      prisma.department.count({ where }),
      prisma.department.findMany({
        where,
        include: { university: { select: { name: true } } },
        orderBy: { name: "asc" },
        skip,
        take,
      }),
    ]);

    return buildPaginatedResponse({
      count,
      results: rows.map(serializeDepartment),
      page,
      pageSize,
      request,
    });
  });

  app.post("/", { preHandler: [requireUniversityAdmin] }, async (request, reply) => {
    const body = createSchema.parse(request.body);
    const univIds = getScopedUniversityIds(request.user!);
    if (univIds !== null && !univIds.has(body.university)) {
      throw new PermissionDeniedError("Cannot create department in another university.");
    }
    const univ = await prisma.university.findFirst({
      where: { id: body.university, is_deleted: false },
    });
    if (!univ) throw new NotFoundError("University not found.");

    const normalizedCode = body.code.trim().toUpperCase();
    const existingDept = await prisma.department.findFirst({
      where: { university_id: univ.id, code: normalizedCode, is_deleted: false },
      select: { id: true },
    });
    if (existingDept) {
      throw new ValidationError({
        code: [`A department with code '${normalizedCode}' already exists in ${univ.name}.`],
      });
    }

    const obj = await prisma.department.create({
      data: {
        university_id: univ.id,
        name: body.name.trim(),
        code: normalizedCode,
        is_active: body.is_active,
      },
      include: { university: { select: { name: true } } },
    });
    await recordAuditLog({
      actorId: request.user!.id,
      universityId: univ.id,
      action: AuditAction.CREATE,
      entityType: "Department",
      entityId: obj.id,
      afterState: { name: obj.name, code: obj.code },
      request,
    });
    return reply.status(201).send(serializeDepartment(obj));
  });

  app.patch("/:pk/", { preHandler: [requireUniversityAdmin] }, async (request) => {
    const { pk } = request.params as { pk: string };
    const univIds = getScopedUniversityIds(request.user!);
    const existing = await prisma.department.findFirst({
      where: {
        id: pk,
        is_deleted: false,
        ...(univIds !== null ? { university_id: { in: Array.from(univIds) } } : {}),
      },
    });
    if (!existing) throw new NotFoundError("Department not found.");
    const body = updateSchema.parse(request.body);
    const nextCode = body.code !== undefined ? body.code.trim().toUpperCase() : existing.code;
    if (nextCode !== existing.code) {
      const dup = await prisma.department.findFirst({
        where: {
          university_id: existing.university_id,
          code: nextCode,
          is_deleted: false,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (dup) {
        throw new ValidationError({
          code: [`A department with code '${nextCode}' already exists in this university.`],
        });
      }
    }
    const updated = await prisma.department.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.code !== undefined ? { code: nextCode } : {}),
        ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
      },
      include: { university: { select: { name: true } } },
    });
    await recordAuditLog({
      actorId: request.user!.id,
      universityId: existing.university_id,
      action: AuditAction.UPDATE,
      entityType: "Department",
      entityId: existing.id,
      beforeState: { name: existing.name, code: existing.code, is_active: existing.is_active },
      afterState: { name: updated.name, code: updated.code, is_active: updated.is_active },
      request,
    });
    return serializeDepartment(updated);
  });

  app.delete("/:pk/", { preHandler: [requireUniversityAdmin] }, async (request, reply) => {
    const { pk } = request.params as { pk: string };
    const univIds = getScopedUniversityIds(request.user!);
    const existing = await prisma.department.findFirst({
      where: {
        id: pk,
        is_deleted: false,
        ...(univIds !== null ? { university_id: { in: Array.from(univIds) } } : {}),
      },
    });
    if (!existing) throw new NotFoundError("Department not found.");
    const [courseCount, staffCount, studentCount] = await Promise.all([
      prisma.course.count({ where: { department_id: existing.id, is_deleted: false } }),
      prisma.staffProfile.count({ where: { department_id: existing.id, is_deleted: false } }),
      prisma.student.count({ where: { department_id: existing.id, is_deleted: false } }),
    ]);
    if (courseCount + staffCount + studentCount > 0) {
      throw new ConflictError(
        "Cannot delete department while courses, staff, or students reference it. Deactivate it instead."
      );
    }
    await prisma.department.update({
      where: { id: existing.id },
      data: { is_deleted: true, deleted_at: new Date(), deleted_by_id: request.user!.id },
    });
    await recordAuditLog({
      actorId: request.user!.id,
      action: AuditAction.DELETE,
      entityType: "Department",
      entityId: existing.id,
      request,
    });
    return reply.status(204).send();
  });
}
