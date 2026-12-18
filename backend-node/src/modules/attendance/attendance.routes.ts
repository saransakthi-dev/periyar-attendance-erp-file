import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { NotFoundError, PermissionDeniedError, ValidationError } from "../../common/errors.js";
import { buildPaginatedResponse, parsePagination } from "../../common/pagination.js";
import { getUniversityToday, isValidCalendarDate } from "../../common/timezone.js";
import { prisma } from "../../db/prisma.js";
import {
  getScopedDepartmentIds,
  getScopedUniversityIds,
  getUserRoles,
  requireDepartmentAdminOrAbove,
  requireTeachingStaffOrAbove,
  RoleChoices,
} from "../accounts/permissions.js";
import { AuditAction, recordAuditLog } from "../audit/audit.service.js";
import { NotificationCategory, notifyUser } from "../notifications/notifications.service.js";
import {
  cancelAttendanceSession,
  correctAttendanceRecords,
  openAttendanceSession,
  openExtraAttendanceSession,
  saveAttendanceDraft,
  scanStudentQrAttendance,
  submitAttendanceSession,
} from "./attendance.service.js";

const submitStatusEnum = z.enum(["PRESENT", "ABSENT", "OD", "EXEMPTED"]);
const draftStatusEnum = z.enum(["PENDING", "PRESENT", "ABSENT", "OD", "EXEMPTED"]);

const openSchema = z.object({
  timetable_session: z.string().uuid(),
  academic_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const openExtraSchema = z.object({
  class_section: z.string().uuid(),
  subject: z.string().uuid(),
  period_number: z.number().int().min(1).max(20),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  academic_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const recordInputSchema = z.object({
  student_enrollment: z.string().uuid(),
  status: submitStatusEnum,
  remarks: z.string().optional().default(""),
  marking_method: z.enum(["MANUAL", "QR", "AUTHORIZED_CORRECTION"]).optional(),
});

const submitSchema = z.object({
  records: z.array(recordInputSchema).min(1),
  lock_immediately: z.boolean().optional().default(true),
  expected_version: z.number().int().min(1).optional(),
});

const correctSchema = z.object({
  reason: z.string().trim().min(3),
  corrections: z.array(recordInputSchema).min(1),
});

const cancelSchema = z.object({
  cancellation_reason: z.string().trim().min(3),
});

const scanQrSchema = z.object({
  qr_code: z.string().trim().min(1),
  status: z.enum(["PRESENT", "OD"]).optional().default("PRESENT"),
});

const draftSchema = z.object({
  expected_version: z.number().int().min(1).optional(),
  records: z
    .array(
      z.object({
        student_enrollment: z.string().uuid(),
        status: draftStatusEnum,
        remarks: z.string().optional(),
        marking_method: z.enum(["MANUAL", "QR", "AUTHORIZED_CORRECTION"]).optional(),
      })
    )
    .min(1),
});

const correctionRequestCreateSchema = z.object({
  attendance_session: z.string().uuid(),
  reason: z.string().trim().min(3, "Reason must be at least 3 characters."),
  changes: z
    .array(
      z.object({
        student_enrollment: z.string().uuid(),
        requested_status: submitStatusEnum,
        remarks: z.string().optional(),
      })
    )
    .min(1, "Select at least one student change."),
});

const correctionReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  review_remarks: z.string().max(500).optional().default(""),
});

const attendanceInclude = {
  class_section: {
    include: {
      course: { include: { department: true } },
      semester: { include: { academic_year: { select: { id: true, name: true } } } },
    },
  },
  subject: { select: { code: true, name: true } },
  scheduled_staff: { include: { user: { select: { full_name: true } } } },
  marked_by_staff: { include: { user: { select: { full_name: true } } } },
  records: {
    include: {
      student_enrollment: { include: { student: true } },
      correction_logs: {
        include: { corrected_by: { select: { full_name: true } } },
        orderBy: { corrected_at: "desc" },
      },
    },
    orderBy: [
      { student_enrollment: { roll_number: "asc" } },
      { student_enrollment: { student: { registration_number: "asc" } } },
    ],
  },
} satisfies Prisma.AttendanceSessionInclude;

type AttendanceWithIncludes = Prisma.AttendanceSessionGetPayload<{
  include: typeof attendanceInclude;
}>;

function compareNaturalRoll(
  a: { student_enrollment: { roll_number: string; student: { registration_number: string } } },
  b: { student_enrollment: { roll_number: string; student: { registration_number: string } } }
): number {
  const ra = a.student_enrollment.roll_number.trim();
  const rb = b.student_enrollment.roll_number.trim();
  if (ra && rb) {
    const cmp = ra.localeCompare(rb, undefined, { numeric: true, sensitivity: "base" });
    if (cmp !== 0) return cmp;
  } else if (ra && !rb) {
    return -1;
  } else if (!ra && rb) {
    return 1;
  }
  return a.student_enrollment.student.registration_number.localeCompare(
    b.student_enrollment.student.registration_number,
    undefined,
    { numeric: true, sensitivity: "base" }
  );
}

function serializeAttendanceSession(s: AttendanceWithIncludes) {
  const sortedRecords = [...s.records].sort(compareNaturalRoll);
  const semNum = s.class_section.semester.number || 1;
  return {
    id: s.id,
    timetable_session: s.timetable_session_id,
    timetable_version: s.timetable_version_id,
    is_extra_session: s.timetable_session_id === null,
    class_section: s.class_section_id,
    class_section_label: `${s.class_section.course.code} ${s.class_section.name}`,
    section_name: s.class_section.name,
    department_id: s.class_section.course.department_id,
    department_name: s.class_section.course.department.name,
    course_id: s.class_section.course_id,
    course_code: s.class_section.course.code,
    course_name: s.class_section.course.name,
    academic_year_id: s.class_section.semester.academic_year.id,
    academic_year_name: s.class_section.semester.academic_year.name,
    semester_id: s.class_section.semester_id,
    semester_name: s.class_section.semester.name,
    semester_number: semNum,
    year_of_study: Math.max(1, Math.ceil(semNum / 2)),
    subject: s.subject_id,
    subject_code: s.subject.code,
    subject_name: s.subject.name,
    scheduled_staff: s.scheduled_staff_id,
    scheduled_staff_name: s.scheduled_staff.user.full_name,
    scheduled_staff_employee_code: s.scheduled_staff.employee_code,
    marked_by_staff: s.marked_by_staff_id,
    marked_by_name: s.marked_by_staff?.user.full_name ?? null,
    marked_by_employee_code: s.marked_by_staff?.employee_code ?? null,
    academic_date: s.academic_date,
    period_number: s.period_number,
    start_time: s.start_time,
    end_time: s.end_time,
    status: s.status,
    version: s.version,
    is_draft_saved: s.is_draft_saved,
    last_draft_saved_at: s.last_draft_saved_at?.toISOString() ?? null,
    cancellation_reason: s.cancellation_reason,
    submitted_at: s.submitted_at?.toISOString() ?? null,
    locked_at: s.locked_at?.toISOString() ?? null,
    records: sortedRecords.map((r) => ({
      id: r.id,
      student_enrollment: r.student_enrollment_id,
      registration_number: r.student_enrollment.student.registration_number,
      full_name: r.student_enrollment.student.full_name,
      roll_number: r.student_enrollment.roll_number,
      status: r.status,
      marking_method: r.marking_method || "MANUAL",
      remarks: r.remarks,
      marked_at: r.marked_at?.toISOString() ?? null,
      correction_logs: r.correction_logs.map((cl) => ({
        id: cl.id,
        previous_status: cl.previous_status,
        new_status: cl.new_status,
        reason: cl.reason,
        corrected_by_name: cl.corrected_by.full_name,
        corrected_at: cl.corrected_at.toISOString(),
      })),
    })),
  };
}

function buildAttendanceScopeWhere(
  user: NonNullable<import("fastify").FastifyRequest["user"]>
): Prisma.AttendanceSessionWhereInput {
  const roles = getUserRoles(user);
  if (roles.size === 1 && roles.has(RoleChoices.TEACHING_STAFF)) {
    return {
      OR: [
        { scheduled_staff: { user_id: user.id, is_active: true, is_deleted: false } },
        { marked_by_staff: { user_id: user.id, is_active: true, is_deleted: false } },
        {
          timetable_session: {
            substitute_approval: {
              some: { approved_substitute: { user_id: user.id, is_active: true, is_deleted: false } },
            },
          },
        },
      ],
    };
  }
  const univIds = getScopedUniversityIds(user);
  const deptIds = getScopedDepartmentIds(user);
  if (univIds === null && deptIds === null) return {};
  return {
    class_section: {
      course: {
        ...(deptIds !== null ? { department_id: { in: Array.from(deptIds) } } : {}),
        ...(univIds !== null ? { department: { university_id: { in: Array.from(univIds) } } } : {}),
      },
    },
  };
}

export async function attendanceRoutes(app: FastifyInstance) {
  app.get("/sessions/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { page, pageSize, skip, take } = parsePagination(request);
    const q = request.query as {
      class_section?: string;
      course?: string;
      semester?: string;
      subject?: string;
      status?: string;
      date?: string;
      academic_date?: string;
      start_date?: string;
      end_date?: string;
      period_number?: string;
      staff?: string;
      registration_number?: string;
      drafts_only?: string;
    };
    const scopeWhere = buildAttendanceScopeWhere(request.user!);
    const parsedPeriod = q.period_number ? Number(q.period_number) : NaN;
    const regFilter = q.registration_number?.trim();
    const filterWhere: Prisma.AttendanceSessionWhereInput = {
      ...(q.class_section ? { class_section_id: q.class_section } : {}),
      ...(q.course || q.semester
        ? {
            class_section: {
              ...(q.course ? { course_id: q.course } : {}),
              ...(q.semester ? { semester_id: q.semester } : {}),
            },
          }
        : {}),
      ...(q.subject ? { subject_id: q.subject } : {}),
      ...(q.drafts_only === "true"
        ? { status: "PENDING", is_draft_saved: true }
        : q.status
          ? { status: q.status }
          : {}),
      ...(q.staff ? { scheduled_staff_id: q.staff } : {}),
      ...(Number.isFinite(parsedPeriod) && parsedPeriod > 0 ? { period_number: parsedPeriod } : {}),
      ...(q.academic_date || q.date ? { academic_date: q.academic_date || q.date } : {}),
      ...(q.start_date || q.end_date
        ? {
            academic_date: {
              ...(q.start_date ? { gte: q.start_date } : {}),
              ...(q.end_date ? { lte: q.end_date } : {}),
            },
          }
        : {}),
      ...(regFilter
        ? {
            records: {
              some: {
                student_enrollment: {
                  student: {
                    OR: [
                      { registration_number: { contains: regFilter } },
                      { full_name: { contains: regFilter } },
                    ],
                  },
                },
              },
            },
          }
        : {}),
    };
    const where: Prisma.AttendanceSessionWhereInput = { AND: [scopeWhere, filterWhere] };
    const [count, rows] = await Promise.all([
      prisma.attendanceSession.count({ where }),
      prisma.attendanceSession.findMany({
        where,
        include: attendanceInclude,
        orderBy: [{ academic_date: "desc" }, { period_number: "asc" }],
        skip,
        take,
      }),
    ]);
    return buildPaginatedResponse({
      count,
      results: rows.map(serializeAttendanceSession),
      page,
      pageSize,
      request,
    });
  });

  app.get("/sessions/:pk/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { pk } = request.params as { pk: string };
    const where = buildAttendanceScopeWhere(request.user!);
    const row = await prisma.attendanceSession.findFirst({
      where: { ...where, id: pk },
      include: attendanceInclude,
    });
    if (!row) throw new NotFoundError("Attendance session not found.");
    return serializeAttendanceSession(row);
  });

  app.post("/sessions/open/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const body = openSchema.parse(request.body);
    const sessionId = await openAttendanceSession({
      timetableSessionId: body.timetable_session,
      user: request.user!,
      academicDate: body.academic_date,
    });
    const full = await prisma.attendanceSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: attendanceInclude,
    });
    return serializeAttendanceSession(full);
  });

  app.post(
    "/sessions/open-extra/",
    { preHandler: [requireTeachingStaffOrAbove] },
    async (request) => {
      const body = openExtraSchema.parse(request.body);
      const sessionId = await openExtraAttendanceSession({
        classSectionId: body.class_section,
        subjectId: body.subject,
        periodNumber: body.period_number,
        startTime: body.start_time,
        endTime: body.end_time,
        user: request.user!,
        academicDate: body.academic_date,
      });
      const full = await prisma.attendanceSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: attendanceInclude,
      });
      return serializeAttendanceSession(full);
    }
  );

  app.post(
    "/sessions/:pk/scan-qr/",
    { preHandler: [requireTeachingStaffOrAbove] },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const where = buildAttendanceScopeWhere(request.user!);
      const existing = await prisma.attendanceSession.findFirst({ where: { ...where, id: pk } });
      if (!existing) throw new NotFoundError("Attendance session not found.");

      const body = scanQrSchema.parse(request.body);
      const scanRes = await scanStudentQrAttendance({
        sessionId: existing.id,
        qrCode: body.qr_code,
        status: body.status,
        user: request.user!,
      });
      const full = await prisma.attendanceSession.findUniqueOrThrow({
        where: { id: scanRes.sessionId },
        include: attendanceInclude,
      });
      return {
        ...scanRes,
        session: serializeAttendanceSession(full),
      };
    }
  );

  app.post(
    "/sessions/:pk/save-draft/",
    { preHandler: [requireTeachingStaffOrAbove] },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const where = buildAttendanceScopeWhere(request.user!);
      const existing = await prisma.attendanceSession.findFirst({ where: { ...where, id: pk } });
      if (!existing) throw new NotFoundError("Attendance session not found.");

      const body = draftSchema.parse(request.body);
      const updatedId = await saveAttendanceDraft({
        sessionId: existing.id,
        records: body.records,
        user: request.user!,
        expectedVersion: body.expected_version,
      });
      const full = await prisma.attendanceSession.findUniqueOrThrow({
        where: { id: updatedId },
        include: attendanceInclude,
      });
      return serializeAttendanceSession(full);
    }
  );

  app.post(
    "/sessions/:pk/submit/",
    { preHandler: [requireTeachingStaffOrAbove] },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const where = buildAttendanceScopeWhere(request.user!);
      const existing = await prisma.attendanceSession.findFirst({ where: { ...where, id: pk } });
      if (!existing) throw new NotFoundError("Attendance session not found.");

      const body = submitSchema.parse(request.body);
      const updatedId = await submitAttendanceSession({
        sessionId: existing.id,
        records: body.records,
        user: request.user!,
        lockImmediately: body.lock_immediately,
        expectedVersion: body.expected_version,
        request,
      });
      const full = await prisma.attendanceSession.findUniqueOrThrow({
        where: { id: updatedId },
        include: attendanceInclude,
      });
      return serializeAttendanceSession(full);
    }
  );

  app.post(
    "/sessions/:pk/correct/",
    { preHandler: [requireDepartmentAdminOrAbove] },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const where = buildAttendanceScopeWhere(request.user!);
      const existing = await prisma.attendanceSession.findFirst({
        where: { ...where, id: pk },
        include: { class_section: { include: { course: true } } },
      });
      if (!existing) throw new NotFoundError("Attendance session not found.");

      const deptIds = getScopedDepartmentIds(request.user!);
      if (deptIds !== null && !deptIds.has(existing.class_section.course.department_id)) {
        throw new PermissionDeniedError("Cannot correct attendance for another department.");
      }
      const body = correctSchema.parse(request.body);
      const updatedId = await correctAttendanceRecords({
        sessionId: existing.id,
        corrections: body.corrections,
        reason: body.reason,
        actor: request.user!,
        request,
      });
      const full = await prisma.attendanceSession.findUniqueOrThrow({
        where: { id: updatedId },
        include: attendanceInclude,
      });
      return serializeAttendanceSession(full);
    }
  );

  app.post(
    "/sessions/:pk/cancel/",
    { preHandler: [requireDepartmentAdminOrAbove] },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const where = buildAttendanceScopeWhere(request.user!);
      const existing = await prisma.attendanceSession.findFirst({
        where: { ...where, id: pk },
        include: { class_section: { include: { course: true } } },
      });
      if (!existing) throw new NotFoundError("Attendance session not found.");

      const deptIds = getScopedDepartmentIds(request.user!);
      if (deptIds !== null && !deptIds.has(existing.class_section.course.department_id)) {
        throw new PermissionDeniedError("Cannot cancel sessions for another department.");
      }
      const body = cancelSchema.parse(request.body);
      const updatedId = await cancelAttendanceSession({
        sessionId: existing.id,
        reason: body.cancellation_reason,
        actor: request.user!,
        request,
      });
      const full = await prisma.attendanceSession.findUniqueOrThrow({
        where: { id: updatedId },
        include: attendanceInclude,
      });
      return serializeAttendanceSession(full);
    }
  );

  // ---- Staff Attendance Correction Requests & Admin Approval ----
  app.get("/correction-requests/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const { page, pageSize, skip, take } = parsePagination(request);
    const q = request.query as { status?: string };
    const roles = getUserRoles(request.user!);
    const scopeWhere = buildAttendanceScopeWhere(request.user!);
    const where: Prisma.AttendanceCorrectionRequestWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(roles.size === 1 && roles.has(RoleChoices.TEACHING_STAFF)
        ? { requested_by_user_id: request.user!.id }
        : { attendance_session: scopeWhere }),
    };

    const [count, rows] = await Promise.all([
      prisma.attendanceCorrectionRequest.count({ where }),
      prisma.attendanceCorrectionRequest.findMany({
        where,
        include: {
          attendance_session: {
            include: {
              class_section: { include: { course: { select: { code: true } } } },
              subject: { select: { code: true, name: true } },
            },
          },
        },
        orderBy: { created_at: "desc" },
        skip,
        take,
      }),
    ]);

    const userIds = Array.from(
      new Set(
        rows.flatMap((r) => [r.requested_by_user_id, r.reviewed_by_id].filter((id): id is string => Boolean(id)))
      )
    );
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, full_name: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u.full_name]));

    return buildPaginatedResponse({
      count,
      results: rows.map((r) => ({
        id: r.id,
        attendance_session: r.attendance_session_id,
        academic_date: r.attendance_session.academic_date,
        period_number: r.attendance_session.period_number,
        class_section_label: `${r.attendance_session.class_section.course.code} ${r.attendance_session.class_section.name}`,
        subject_code: r.attendance_session.subject.code,
        subject_name: r.attendance_session.subject.name,
        requested_by_name: userMap.get(r.requested_by_user_id) ?? "Staff",
        reason: r.reason,
        requested_changes: r.requested_changes,
        status: r.status,
        reviewed_by_name: r.reviewed_by_id ? userMap.get(r.reviewed_by_id) ?? "Admin" : null,
        reviewed_at: r.reviewed_at?.toISOString() ?? null,
        review_remarks: r.review_remarks,
        created_at: r.created_at.toISOString(),
      })),
      page,
      pageSize,
      request,
    });
  });

  app.post("/correction-requests/", { preHandler: [requireTeachingStaffOrAbove] }, async (request, reply) => {
    const body = correctionRequestCreateSchema.parse(request.body);
    const scopeWhere = buildAttendanceScopeWhere(request.user!);
    const session = await prisma.attendanceSession.findFirst({
      where: { ...scopeWhere, id: body.attendance_session },
      include: {
        class_section: { include: { course: { include: { department: true } } } },
        subject: { select: { code: true } },
        records: { include: { student_enrollment: { include: { student: true } } } },
      },
    });
    if (!session) throw new NotFoundError("Attendance session not found.");
    if (session.status !== "SUBMITTED" && session.status !== "LOCKED") {
      throw new ValidationError("Correction requests can only be submitted for SUBMITTED or LOCKED sessions.");
    }
    const finalized = await prisma.internalAssessmentCycle.findFirst({
      where: { class_section_id: session.class_section_id, subject_id: session.subject_id, status: "FINALIZED" },
      select: { id: true },
    });
    if (finalized) {
      throw new ValidationError("Cannot request attendance correction because the Internal Assessment cycle is FINALIZED.");
    }

    const recMap = new Map(session.records.map((r) => [r.student_enrollment_id, r]));
    const normalizedChanges = body.changes.map((c) => {
      const rec = recMap.get(c.student_enrollment);
      if (!rec) {
        throw new ValidationError(`Student enrollment ${c.student_enrollment} not found in this session.`);
      }
      return {
        student_enrollment: c.student_enrollment,
        registration_number: rec.student_enrollment.student.registration_number,
        full_name: rec.student_enrollment.student.full_name,
        previous_status: rec.status,
        requested_status: c.requested_status,
        remarks: c.remarks ?? "",
      };
    });

    const staff = await prisma.staffProfile.findFirst({
      where: { user_id: request.user!.id, is_deleted: false },
      select: { id: true },
    });

    const created = await prisma.attendanceCorrectionRequest.create({
      data: {
        attendance_session_id: session.id,
        requested_by_user_id: request.user!.id,
        requested_by_staff_id: staff?.id ?? null,
        reason: body.reason.trim(),
        requested_changes: normalizedChanges,
        status: "PENDING",
      },
    });

    await recordAuditLog({
      actorId: request.user!.id,
      universityId: session.class_section.course.department.university_id,
      action: AuditAction.CREATE,
      entityType: "AttendanceCorrectionRequest",
      entityId: created.id,
      afterState: { session_id: session.id, changes_count: normalizedChanges.length },
      reason: body.reason.trim(),
      request,
    });

    // Notify department / university admins
    const admins = await prisma.roleAssignment.findMany({
      where: {
        is_active: true,
        OR: [
          { role: RoleChoices.SUPER_ADMIN },
          { role: RoleChoices.UNIVERSITY_ADMIN, university_id: session.class_section.course.department.university_id },
          { role: RoleChoices.DEPARTMENT_ADMIN, department_id: session.class_section.course.department_id },
        ],
      },
      select: { user_id: true },
    });
    const uniqueAdminIds = Array.from(new Set(admins.map((a) => a.user_id))).filter(
      (id) => id !== request.user!.id
    );
    await Promise.all(
      uniqueAdminIds.map((adminId) =>
        notifyUser({
          recipientId: adminId,
          title: "Attendance Correction Request",
          message: `${request.user!.full_name} requested an attendance correction for ${session.class_section.course.code} ${session.class_section.name} (${session.subject.code}, ${session.academic_date}).`,
          category: NotificationCategory.ATTENDANCE,
          link: "/attendance",
        })
      )
    );

    return reply.status(201).send(created);
  });

  app.post(
    "/correction-requests/:pk/review/",
    { preHandler: [requireDepartmentAdminOrAbove] },
    async (request) => {
      const { pk } = request.params as { pk: string };
      const body = correctionReviewSchema.parse(request.body);
      const scopeWhere = buildAttendanceScopeWhere(request.user!);
      const reqRow = await prisma.attendanceCorrectionRequest.findFirst({
        where: { id: pk, attendance_session: scopeWhere },
        include: {
          attendance_session: {
            include: { class_section: { include: { course: { include: { department: true } } } } },
          },
        },
      });
      if (!reqRow) throw new NotFoundError("Attendance correction request not found.");
      if (reqRow.status !== "PENDING") {
        throw new ValidationError(`Correction request has already been ${reqRow.status}.`);
      }

      const deptIds = getScopedDepartmentIds(request.user!);
      if (deptIds !== null && !deptIds.has(reqRow.attendance_session.class_section.course.department_id)) {
        throw new PermissionDeniedError("Cannot review correction request for another department.");
      }

      if (body.decision === "APPROVED") {
        const rawChanges = Array.isArray(reqRow.requested_changes)
          ? (reqRow.requested_changes as Array<{
              student_enrollment: string;
              requested_status: "PRESENT" | "ABSENT" | "OD" | "EXEMPTED";
              remarks?: string;
            }>)
          : [];
        await correctAttendanceRecords({
          sessionId: reqRow.attendance_session_id,
          corrections: rawChanges.map((c) => ({
            student_enrollment: c.student_enrollment,
            status: c.requested_status,
            remarks: c.remarks,
          })),
          reason: body.review_remarks
            ? `${reqRow.reason} [Approved: ${body.review_remarks}]`
            : reqRow.reason,
          actor: request.user!,
          request,
        });
      }

      const updated = await prisma.attendanceCorrectionRequest.update({
        where: { id: reqRow.id },
        data: {
          status: body.decision,
          reviewed_by_id: request.user!.id,
          reviewed_at: new Date(),
          review_remarks: body.review_remarks.trim(),
        },
      });

      await recordAuditLog({
        actorId: request.user!.id,
        universityId: reqRow.attendance_session.class_section.course.department.university_id,
        action: body.decision === "APPROVED" ? AuditAction.APPROVE : AuditAction.REJECT,
        entityType: "AttendanceCorrectionRequest",
        entityId: reqRow.id,
        afterState: { status: body.decision, session_id: reqRow.attendance_session_id },
        reason: body.review_remarks.trim() || reqRow.reason,
        request,
      });

      await notifyUser({
        recipientId: reqRow.requested_by_user_id,
        title: `Correction Request ${body.decision}`,
        message: `Your attendance correction request for ${reqRow.attendance_session.academic_date} (Period ${reqRow.attendance_session.period_number}) was ${body.decision.toLowerCase()}.`,
        category: NotificationCategory.ATTENDANCE,
        link: "/attendance",
      });

      return updated;
    }
  );

  // ---- Period-wise Daily Attendance Matrix (Section 18) ----
  app.get("/period-matrix/", { preHandler: [requireTeachingStaffOrAbove] }, async (request) => {
    const q = request.query as { date?: string; class_section?: string };
    const targetDate = q.date && isValidCalendarDate(q.date) ? q.date : getUniversityToday();
    if (!q.class_section) {
      return { date: targetDate, class_section: null, periods: [], rows: [] };
    }

    const scopeWhere = buildAttendanceScopeWhere(request.user!);
    const cls = await prisma.classSection.findFirst({
      where: { id: q.class_section, is_deleted: false },
      include: { course: { include: { department: true } } },
    });
    if (!cls) throw new NotFoundError("Class section not found.");

    const roles = getUserRoles(request.user!);
    if (roles.size === 1 && roles.has(RoleChoices.TEACHING_STAFF)) {
      const assigned = await prisma.staffSubjectAssignment.findFirst({
        where: {
          staff: { user_id: request.user!.id, is_deleted: false, is_active: true },
          class_section_id: cls.id,
          is_active: true,
          is_deleted: false,
        },
        select: { id: true },
      });
      if (!assigned) throw new PermissionDeniedError("You are not assigned to this class section.");
    } else {
      const univIds = getScopedUniversityIds(request.user!);
      const deptIds = getScopedDepartmentIds(request.user!);
      if (univIds !== null && !univIds.has(cls.course.department.university_id)) {
        throw new PermissionDeniedError("Cannot view class outside your university.");
      }
      if (deptIds !== null && !deptIds.has(cls.course.department_id)) {
        throw new PermissionDeniedError("Cannot view class outside your department.");
      }
    }

    const [periodTemplates, sessions, enrollments] = await Promise.all([
      prisma.periodTemplate.findMany({
        where: {
          university_id: cls.course.department.university_id,
          is_deleted: false,
          is_active: true,
          is_break: false,
        },
        orderBy: { period_number: "asc" },
      }),
      prisma.attendanceSession.findMany({
        where: {
          AND: [scopeWhere, { class_section_id: cls.id, academic_date: targetDate }],
        },
        include: {
          subject: { select: { code: true } },
          records: { select: { student_enrollment_id: true, status: true } },
        },
        orderBy: { period_number: "asc" },
      }),
      prisma.studentEnrollment.findMany({
        where: {
          class_section_id: cls.id,
          status: "ACTIVE",
          is_deleted: false,
          student: { is_deleted: false, is_active: true },
        },
        include: { student: { select: { registration_number: true, full_name: true } } },
      }),
    ]);

    const periodMap = new Map<number, { period_number: number; label: string; subject_code: string | null; status: string }>();
    for (const pt of periodTemplates) {
      periodMap.set(pt.period_number, {
        period_number: pt.period_number,
        label: `P${pt.period_number}`,
        subject_code: null,
        status: "NOT_CONDUCTED",
      });
    }
    for (const s of sessions) {
      periodMap.set(s.period_number, {
        period_number: s.period_number,
        label: `P${s.period_number}`,
        subject_code: s.subject.code,
        status: s.status,
      });
    }
    const periods = Array.from(periodMap.values()).sort((a, b) => a.period_number - b.period_number);

    // Map enrollmentId -> periodNumber -> cell code (P, A, OD, EX, -)
    const cellLookup = new Map<string, Map<number, string>>();
    for (const s of sessions) {
      if (s.status !== "SUBMITTED" && s.status !== "LOCKED") continue;
      for (const r of s.records) {
        const inner = cellLookup.get(r.student_enrollment_id) ?? new Map<number, string>();
        const code =
          r.status === "PRESENT"
            ? "P"
            : r.status === "ABSENT"
              ? "A"
              : r.status === "OD"
                ? "OD"
                : r.status === "EXEMPTED"
                  ? "EX"
                  : "-";
        inner.set(s.period_number, code);
        cellLookup.set(r.student_enrollment_id, inner);
      }
    }

    const sortedEnrollments = [...enrollments].sort((a, b) =>
      compareNaturalRoll(
        { student_enrollment: { roll_number: a.roll_number, student: a.student } },
        { student_enrollment: { roll_number: b.roll_number, student: b.student } }
      )
    );

    return {
      date: targetDate,
      class_section: cls.id,
      class_section_label: `${cls.course.code} ${cls.name}`,
      periods,
      rows: sortedEnrollments.map((e) => {
        const inner = cellLookup.get(e.id);
        const cells: Record<number, string> = {};
        for (const p of periods) {
          cells[p.period_number] = inner?.get(p.period_number) ?? "-";
        }
        return {
          student_enrollment: e.id,
          roll_number: e.roll_number,
          registration_number: e.student.registration_number,
          full_name: e.student.full_name,
          cells,
        };
      }),
    };
  });

  // ---- Admin Attendance Monitoring (Section 21) ----
  app.get("/admin-monitoring/", { preHandler: [requireDepartmentAdminOrAbove] }, async (request) => {
    const q = request.query as {
      date?: string;
      start_date?: string;
      end_date?: string;
      department?: string;
      course?: string;
      semester?: string;
      class_section?: string;
      subject?: string;
      staff?: string;
      period_number?: string;
      registration_number?: string;
    };
    const targetDate = q.date && isValidCalendarDate(q.date) ? q.date : getUniversityToday();
    const univIds = getScopedUniversityIds(request.user!);
    const deptIds = getScopedDepartmentIds(request.user!);

    if (q.department && deptIds !== null && !deptIds.has(q.department)) {
      throw new PermissionDeniedError("Cannot view monitoring data for another department.");
    }

    const parsedPeriod = q.period_number ? Number(q.period_number) : NaN;
    const regFilter = q.registration_number?.trim();
    const dateFilter =
      q.start_date || q.end_date
        ? {
            ...(q.start_date ? { gte: q.start_date } : {}),
            ...(q.end_date ? { lte: q.end_date } : {}),
          }
        : targetDate;

    const classFilter: Prisma.ClassSectionWhereInput = {
      is_deleted: false,
      ...(q.semester ? { semester_id: q.semester } : {}),
      course: {
        is_deleted: false,
        ...(q.course ? { id: q.course } : {}),
        ...(q.department ? { department_id: q.department } : {}),
        ...(deptIds !== null ? { department_id: { in: Array.from(deptIds) } } : {}),
        ...(univIds !== null ? { department: { university_id: { in: Array.from(univIds) } } } : {}),
      },
    };

    const sessions = await prisma.attendanceSession.findMany({
      where: {
        academic_date: dateFilter,
        ...(q.class_section ? { class_section_id: q.class_section } : {}),
        ...(q.subject ? { subject_id: q.subject } : {}),
        ...(q.staff ? { scheduled_staff_id: q.staff } : {}),
        ...(Number.isFinite(parsedPeriod) && parsedPeriod > 0 ? { period_number: parsedPeriod } : {}),
        class_section: classFilter,
        ...(regFilter
          ? {
              records: {
                some: {
                  student_enrollment: {
                    student: {
                      OR: [
                        { registration_number: { contains: regFilter } },
                        { full_name: { contains: regFilter } },
                      ],
                    },
                  },
                },
              },
            }
          : {}),
      },
      include: attendanceInclude,
      orderBy: [{ academic_date: "desc" }, { period_number: "asc" }],
      take: 200,
    });

    // Count scheduled timetable slots on targetDate (when viewing single date)
    let scheduledPeriodsCount = sessions.length;
    if (!q.start_date && !q.end_date) {
      const published = await prisma.timetableVersion.findMany({
        where: {
          status: "PUBLISHED",
          AND: [
            { OR: [{ effective_from: null }, { effective_from: { lte: targetDate } }] },
            { OR: [{ effective_to: null }, { effective_to: { gt: targetDate } }] },
          ],
          ...(q.class_section ? { class_section_id: q.class_section } : {}),
          class_section: classFilter,
        },
        include: {
          class_section: { include: { semester: true, course: { include: { department: true } } } },
          sessions: {
            where: {
              is_break: false,
              ...(q.subject ? { subject_id: q.subject } : {}),
              ...(q.staff ? { staff_id: q.staff } : {}),
              ...(Number.isFinite(parsedPeriod) && parsedPeriod > 0 ? { period_number: parsedPeriod } : {}),
            },
            select: { day_of_week: true },
          },
        },
      });
      let slotCount = 0;
      const wd = new Date(`${targetDate}T00:00:00Z`).getUTCDay();
      const mon0 = wd === 0 ? 6 : wd - 1;
      for (const tv of published) {
        if (targetDate < tv.class_section.semester.start_date || targetDate > tv.class_section.semester.end_date) {
          continue;
        }
        slotCount += tv.sessions.filter((s) => s.day_of_week === mon0).length;
      }
      scheduledPeriodsCount = Math.max(slotCount, sessions.filter((s) => s.status !== "CANCELLED").length);
    }

    let submittedCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;
    let presentRecords = 0;
    let absentRecords = 0;
    let odRecords = 0;
    let exemptedRecords = 0;
    const studentMap = new Map<string, { regNo: string; name: string; present: number; conducted: number }>();

    const serializedSessions = sessions.map((s) => {
      if (s.status === "SUBMITTED" || s.status === "LOCKED") submittedCount += 1;
      else if (s.status === "PENDING") pendingCount += 1;
      else if (s.status === "CANCELLED") cancelledCount += 1;

      let sPresent = 0;
      let sAbsent = 0;
      let sOd = 0;
      let sExempted = 0;
      let qrCount = 0;
      let manualCount = 0;
      let correctionCount = 0;

      for (const r of s.records) {
        if (s.status === "SUBMITTED" || s.status === "LOCKED") {
          if (r.status === "PRESENT") {
            presentRecords += 1;
            sPresent += 1;
          } else if (r.status === "ABSENT") {
            absentRecords += 1;
            sAbsent += 1;
          } else if (r.status === "OD") {
            odRecords += 1;
            sOd += 1;
          } else if (r.status === "EXEMPTED") {
            exemptedRecords += 1;
            sExempted += 1;
          }
          if (r.status !== "EXEMPTED" && r.status !== "PENDING") {
            const stKey = r.student_enrollment.student_id;
            const entry = studentMap.get(stKey) ?? {
              regNo: r.student_enrollment.student.registration_number,
              name: r.student_enrollment.student.full_name,
              present: 0,
              conducted: 0,
            };
            entry.conducted += 1;
            if (r.status === "PRESENT" || r.status === "OD") entry.present += 1;
            studentMap.set(stKey, entry);
          }
        }
        if (r.marking_method === "QR") qrCount += 1;
        else if (r.marking_method === "AUTHORIZED_CORRECTION") correctionCount += 1;
        else if (r.status !== "PENDING") manualCount += 1;
      }

      return {
        ...serializeAttendanceSession(s),
        summary: {
          total: s.records.length,
          present: sPresent,
          absent: sAbsent,
          od: sOd,
          exempted: sExempted,
          qr_count: qrCount,
          manual_count: manualCount,
          correction_count: correctionCount,
          is_substituted: Boolean(s.marked_by_staff_id && s.marked_by_staff_id !== s.scheduled_staff_id),
        },
      };
    });

    const lowAttendanceAlerts = Array.from(studentMap.values())
      .map((st) => ({
        registration_number: st.regNo,
        full_name: st.name,
        present: st.present,
        conducted: st.conducted,
        percentage: st.conducted > 0 ? Math.round((st.present / st.conducted) * 1000) / 10 : 100,
      }))
      .filter((st) => st.conducted > 0 && st.percentage < 75)
      .sort((a, b) => a.percentage - b.percentage)
      .slice(0, 20);

    return {
      date: targetDate,
      kpis: {
        scheduled_periods: scheduledPeriodsCount,
        conducted_periods: submittedCount,
        submitted_attendance: submittedCount,
        pending_attendance: pendingCount,
        cancelled_periods: cancelledCount,
        present_records: presentRecords,
        absent_records: absentRecords,
        od_records: odRecords,
        exempted_records: exemptedRecords,
        low_attendance_count: lowAttendanceAlerts.length,
      },
      low_attendance_alerts: lowAttendanceAlerts,
      sessions: serializedSessions,
    };
  });
}
