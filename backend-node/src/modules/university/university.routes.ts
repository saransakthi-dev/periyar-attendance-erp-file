import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { isValidIanaTimezone } from "../../common/timezone.js";
import { ConflictError, NotFoundError, PermissionDeniedError, ValidationError } from "../../common/errors.js";
import { buildPaginatedResponse, parsePagination } from "../../common/pagination.js";
import { prisma } from "../../db/prisma.js";
import { AuditAction, recordAuditLog } from "../audit/audit.service.js";
import {
  getScopedUniversityIds,
  requireTeachingStaffOrAbove,
  requireUniversityAdmin,
} from "../accounts/permissions.js";

const createSchema = z.object({
  name: z.string().trim().min(1).max(200),
  code: z.string().trim().min(1).max(32),
  timezone: z.string().trim().min(1).max(64).default("Asia/Kolkata"),
  address: z.string().optional().default(""),
  contact_email: z.string().email().or(z.literal("")).optional().default(""),
  is_active: z.boolean().optional().default(true),
});

const updateSchema = createSchema.partial();

export async function universityRoutes(app: FastifyInstance) {
  app.get("/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { page, pageSize, skip, take } = parsePagination(request);
    const q = request.query as { is_active?: string; search?: string };
    const univIds = getScopedUniversityIds(request.user!);
    const search = q.search?.trim();
    const where: import("@prisma/client").Prisma.UniversityWhereInput = {
      is_deleted: false,
      ...(q.is_active === "true" ? { is_active: true } : {}),
      ...(q.is_active === "false" ? { is_active: false } : {}),
      ...(univIds !== null ? { id: { in: Array.from(univIds) } } : {}),
      ...(search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }] } : {}),
    };
    const [count, rows] = await Promise.all([
      prisma.university.count({ where }),
      prisma.university.findMany({ where, orderBy: { name: "asc" }, skip, take }),
    ]);
    return buildPaginatedResponse({ count, results: rows, page, pageSize, request });
  });

  app.post("/", { preHandler: [requireUniversityAdmin] }, async (request, reply) => {
    const body = createSchema.parse(request.body);
    if (!isValidIanaTimezone(body.timezone)) {
      throw new ValidationError({ timezone: ["Invalid IANA timezone name."] });
    }
    const univIds = getScopedUniversityIds(request.user!);
    if (univIds !== null) {
      throw new PermissionDeniedError("Scoped university admins cannot create new universities.");
    }
    const normalizedCode = body.code.trim().toUpperCase();
    const existingUniv = await prisma.university.findFirst({
      where: { code: normalizedCode, is_deleted: false },
      select: { id: true },
    });
    if (existingUniv) {
      throw new ValidationError({
        code: [`A university with code '${normalizedCode}' already exists.`],
      });
    }
    const obj = await prisma.university.create({
      data: { ...body, name: body.name.trim(), code: normalizedCode },
    });
    await recordAuditLog({
      actorId: request.user!.id,
      action: AuditAction.CREATE,
      entityType: "University",
      entityId: obj.id,
      afterState: { name: obj.name, code: obj.code },
      request,
    });
    return reply.status(201).send(obj);
  });

  app.get("/:pk/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { pk } = request.params as { pk: string };
    const univIds = getScopedUniversityIds(request.user!);
    const obj = await prisma.university.findFirst({
      where: {
        id: pk,
        is_deleted: false,
        ...(univIds !== null ? { id: { in: Array.from(univIds) } } : {}),
      },
    });
    if (!obj) throw new NotFoundError("University not found.");
    return obj;
  });

  app.patch("/:pk/", { preHandler: [requireUniversityAdmin] }, async (request) => {
    const { pk } = request.params as { pk: string };
    const univIds = getScopedUniversityIds(request.user!);
    const existing = await prisma.university.findFirst({
      where: {
        id: pk,
        is_deleted: false,
        ...(univIds !== null ? { id: { in: Array.from(univIds) } } : {}),
      },
    });
    if (!existing) throw new NotFoundError("University not found.");
    const body = updateSchema.parse(request.body);
    if (body.timezone !== undefined && !isValidIanaTimezone(body.timezone)) {
      throw new ValidationError({ timezone: ["Invalid IANA timezone name."] });
    }
    const updated = await prisma.university.update({
      where: { id: existing.id },
      data: {
        ...body,
        ...(body.code !== undefined ? { code: body.code.trim().toUpperCase() } : {}),
      },
    });
    await recordAuditLog({
      actorId: request.user!.id,
      universityId: existing.id,
      action: AuditAction.UPDATE,
      entityType: "University",
      entityId: existing.id,
      beforeState: { name: existing.name, code: existing.code, timezone: existing.timezone },
      afterState: { name: updated.name, code: updated.code, timezone: updated.timezone },
      request,
    });
    return updated;
  });

  app.delete("/:pk/", { preHandler: [requireUniversityAdmin] }, async (request, reply) => {
    const { pk } = request.params as { pk: string };
    const univIds = getScopedUniversityIds(request.user!);
    const existing = await prisma.university.findFirst({
      where: {
        id: pk,
        is_deleted: false,
        ...(univIds !== null ? { id: { in: Array.from(univIds) } } : {}),
      },
    });
    if (!existing) throw new NotFoundError("University not found.");
    const [deptCount, ayCount, staffCount, studentCount] = await Promise.all([
      prisma.department.count({ where: { university_id: existing.id, is_deleted: false } }),
      prisma.academicYear.count({ where: { university_id: existing.id, is_deleted: false } }),
      prisma.staffProfile.count({ where: { university_id: existing.id, is_deleted: false } }),
      prisma.student.count({ where: { university_id: existing.id, is_deleted: false } }),
    ]);
    if (deptCount + ayCount + staffCount + studentCount > 0) {
      throw new ConflictError(
        "Cannot delete university while active departments, academic years, staff, or students reference it. Deactivate it instead."
      );
    }
    await prisma.university.update({
      where: { id: existing.id },
      data: { is_deleted: true, deleted_at: new Date(), deleted_by_id: request.user!.id },
    });
    await recordAuditLog({
      actorId: request.user!.id,
      action: AuditAction.DELETE,
      entityType: "University",
      entityId: existing.id,
      request,
    });
    return reply.status(204).send();
  });
}
