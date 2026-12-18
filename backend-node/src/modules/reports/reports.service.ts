import type { Prisma } from "@prisma/client";
import { Decimal } from "decimal.js";
import { PermissionDeniedError, ValidationError } from "../../common/errors.js";
import { getUniversityNow } from "../../common/timezone.js";
import { prisma } from "../../db/prisma.js";
import {
  getScopedDepartmentIds,
  getScopedUniversityIds,
  getUserRoles,
  RoleChoices,
  type AuthenticatedUser,
} from "../accounts/permissions.js";
import { preloadHolidaysByDate, selectBlockingHoliday } from "../holidays/holidays.service.js";
import { computeBestOfTwoPreview } from "../internal_assessment/assessment.service.js";
import { calculateBulkAttendanceMetrics, resolveRuleVersion } from "../rules_engine/rules.service.js";
import { resolveEffectiveDaySchedule } from "../timetable/timetable.service.js";

export interface GeneratedReport {
  report_type: string;
  title: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
}

const REPORT_TYPES = new Set([
  "student_attendance",
  "class_attendance",
  "subject_attendance",
  "staff_attendance",
  "daily_attendance",
  "weekly_attendance",
  "monthly_attendance",
  "semester_attendance",
  "period_wise_attendance",
  "absentees",
  "attendance_eligibility",
  "attendance_internal_marks",
  "defaulters",
  "test_wise_marks",
  "best_of_two",
  "final_internal_assessment",
  "leaves_substitutes",
  "import_history",
]);

export async function getDashboardSummary(user: AuthenticatedUser) {
  let { dateStr: today, timeStr: currentTime } = getUniversityNow();
  const roles = getUserRoles(user);

  if (roles.size === 1 && roles.has(RoleChoices.TEACHING_STAFF)) {
    const staff = await prisma.staffProfile.findFirst({
      where: { user_id: user.id, is_active: true, is_deleted: false },
      include: {
        department: { select: { id: true, name: true, code: true } },
        university: { select: { id: true, name: true, code: true, timezone: true } },
      },
    });
    if (staff?.university?.timezone) {
      try {
        const univNow = getUniversityNow(staff.university.timezone);
        today = univNow.dateStr;
        currentTime = univNow.timeStr;
      } catch {
        // Fallback to configured default timezone
      }
    }

    if (!staff) {
      return {
        role_view: "STAFF",
        date: today,
        current_time: currentTime.slice(0, 5),
        staff_profile: null,
        assigned_classes_count: 0,
        assigned_subjects_count: 0,
        todays_periods_count: 0,
        completed_attendance_count: 0,
        pending_attendance_count: 0,
        todays_timetable: [],
        upcoming_classes: [],
        attendance_tasks: [],
        recent_attendance_activity: [],
        my_leaves: [],
        my_substitutions: [],
        upcoming_holidays: [],
        unread_notifications_count: 0,
        recent_notifications: [],
      };
    }

    const [
      assignments,
      myLeaves,
      mySubs,
      approvedLeaveToday,
      currentAy,
      recentAttSessions,
      upcomingHolidays,
      recentNotifications,
      unreadCount,
      approvedSubsToday,
    ] = await Promise.all([
      prisma.staffSubjectAssignment.findMany({
        where: {
          staff_id: staff.id,
          is_active: true,
          is_deleted: false,
          class_section: { is_deleted: false, is_active: true },
        },
        include: {
          class_section: {
            include: { course: { include: { department: true } } },
          },
        },
      }),
      prisma.leaveRequest.findMany({
        where: { staff_id: staff.id },
        select: { id: true, start_date: true, end_date: true, status: true, reason: true },
        orderBy: { created_at: "desc" },
        take: 5,
      }),
      prisma.substituteRequest.findMany({
        where: { OR: [{ requesting_staff_id: staff.id }, { proposed_substitute_id: staff.id }] },
        select: { id: true, academic_date: true, status: true, reason: true },
        orderBy: [{ academic_date: "desc" }, { created_at: "desc" }],
        take: 5,
      }),
      prisma.leaveRequest.findFirst({
        where: {
          staff_id: staff.id,
          status: "APPROVED",
          start_date: { lte: today },
          end_date: { gte: today },
        },
        select: { id: true },
      }),
      prisma.academicYear.findFirst({
        where: { university_id: staff.university_id, is_deleted: false, is_current: true },
        select: { name: true },
      }),
      prisma.attendanceSession.findMany({
        where: {
          OR: [{ scheduled_staff_id: staff.id }, { marked_by_staff_id: staff.id }],
        },
        include: {
          class_section: { include: { course: { select: { code: true } } } },
          subject: { select: { code: true, name: true } },
          records: { select: { status: true } },
        },
        orderBy: [{ academic_date: "desc" }, { period_number: "desc" }],
        take: 5,
      }),
      prisma.holiday.findMany({
        where: {
          university_id: staff.university_id,
          is_deleted: false,
          date: { gte: today },
          holiday_type: { not: "SPECIAL_WORKING_DAY" },
          OR: [{ department_id: null }, { department_id: staff.department_id }],
        },
        orderBy: { date: "asc" },
        take: 5,
      }),
      prisma.notification.findMany({
        where: { recipient_id: user.id },
        orderBy: { created_at: "desc" },
        take: 5,
      }),
      prisma.notification.count({
        where: { recipient_id: user.id, is_read: false },
      }),
      prisma.substituteApproval.findMany({
        where: { approved_substitute_id: staff.id, valid_date: today },
        include: {
          timetable_session: {
            include: {
              subject: { select: { id: true, code: true, name: true } },
              timetable_version: {
                include: {
                  class_section: {
                    include: {
                      course: { include: { department: true } },
                      semester: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const assignedClasses = new Set(assignments.map((a) => a.class_section_id)).size;
    const assignedSubjects = new Set(assignments.map((a) => a.subject_id)).size;

    const publishedVersions = approvedLeaveToday
      ? []
      : await prisma.timetableVersion.findMany({
          where: {
            status: "PUBLISHED",
            AND: [
              { OR: [{ effective_from: null }, { effective_from: { lte: today } }] },
              { OR: [{ effective_to: null }, { effective_to: { gt: today } }] },
            ],
            class_section: { is_deleted: false, is_active: true },
            sessions: { some: { staff_id: staff.id, is_break: false } },
          },
          include: {
            class_section: {
              include: {
                course: { include: { department: true } },
                semester: { select: { name: true, start_date: true, end_date: true } },
              },
            },
            sessions: {
              where: { staff_id: staff.id, is_break: false },
              include: { subject: { select: { id: true, code: true, name: true } } },
              orderBy: { period_number: "asc" },
            },
          },
        });

    const classScheduleCache = new Map<
      string,
      {
        resolution: Awaited<ReturnType<typeof resolveEffectiveDaySchedule>>;
        dayHolidays: Awaited<ReturnType<typeof preloadHolidaysByDate>> extends Map<string, infer H>
          ? H
          : never;
      }
    >();

    const activeSessions: Array<{
      id: string;
      classSectionId: string;
      period_number: number;
      start_time: string;
      end_time: string;
      subject: { id: string; code: string; name: string } | null;
      classSectionLabel: string;
      courseName: string;
      semesterName: string;
      roomCode: string;
      isSubstitute: boolean;
    }> = [];
    const seenSessionIds = new Set<string>();

    const outsideSemesterClasses: string[] = [];
    for (const tv of publishedVersions) {
      const cls = tv.class_section;
      if (today < cls.semester.start_date || today > cls.semester.end_date) {
        outsideSemesterClasses.push(`${cls.course.code} ${cls.name} (${cls.semester.start_date} to ${cls.semester.end_date})`);
        continue;
      }
      let cached = classScheduleCache.get(cls.id);
      if (!cached) {
        const [resolution, holidaysMap] = await Promise.all([
          resolveEffectiveDaySchedule({
            targetDate: today,
            classSectionId: cls.id,
            universityId: cls.course.department.university_id,
            departmentId: cls.course.department_id,
          }),
          preloadHolidaysByDate({
            universityId: cls.course.department.university_id,
            departmentId: cls.course.department_id,
            classSectionId: cls.id,
            dates: [today],
          }),
        ]);
        cached = { resolution, dayHolidays: holidaysMap.get(today) ?? [] };
        classScheduleCache.set(cls.id, cached);
      }

      const { resolution, dayHolidays } = cached;
      if (!resolution.allowed) continue;
      if (resolution.customVersionId) {
        if (tv.id !== resolution.customVersionId) continue;
      } else if (tv.is_saturday_custom) {
        continue;
      }

      for (const s of tv.sessions) {
        if (!resolution.customVersionId && s.day_of_week !== resolution.effectiveWeekday) continue;
        if (selectBlockingHoliday(dayHolidays, s.start_time)) continue;
        seenSessionIds.add(s.id);
        activeSessions.push({
          id: s.id,
          classSectionId: cls.id,
          period_number: s.period_number,
          start_time: s.start_time,
          end_time: s.end_time,
          subject: s.subject,
          classSectionLabel: `${cls.course.code} ${cls.name}`,
          courseName: cls.course.name,
          semesterName: cls.semester.name,
          roomCode: s.room_code || cls.room_code,
          isSubstitute: false,
        });
      }
    }

    if (!approvedLeaveToday) {
      for (const sub of approvedSubsToday) {
        const s = sub.timetable_session;
        if (seenSessionIds.has(s.id)) continue;
        const cls = s.timetable_version.class_section;
        activeSessions.push({
          id: s.id,
          classSectionId: cls.id,
          period_number: s.period_number,
          start_time: s.start_time,
          end_time: s.end_time,
          subject: s.subject,
          classSectionLabel: `${cls.course.code} ${cls.name}`,
          courseName: cls.course.name,
          semesterName: cls.semester.name,
          roomCode: s.room_code || cls.room_code,
          isSubstitute: true,
        });
      }
    }

    activeSessions.sort((a, b) => a.period_number - b.period_number);

    const activeClassIds = Array.from(new Set(activeSessions.map((t) => t.classSectionId)));
    const opened = activeClassIds.length
      ? await prisma.attendanceSession.findMany({
          where: {
            academic_date: today,
            class_section_id: { in: activeClassIds },
            status: { not: "CANCELLED" },
          },
          select: { id: true, class_section_id: true, period_number: true, status: true },
        })
      : [];
    const openedMap = new Map(
      opened.map((o) => [`${o.class_section_id}:${o.period_number}`, { id: o.id, status: o.status }])
    );

    const todaysTimetable = activeSessions.map((t) => {
      const att = openedMap.get(`${t.classSectionId}:${t.period_number}`);
      return {
        timetable_session_id: t.id,
        class_section_id: t.classSectionId,
        subject_id: t.subject?.id ?? "",
        period_number: t.period_number,
        start_time: t.start_time.slice(0, 5),
        end_time: t.end_time.slice(0, 5),
        course_name: t.courseName,
        semester_name: t.semesterName,
        room_code: t.roomCode,
        subject_code: t.subject?.code ?? "",
        subject_name: t.subject?.name ?? "",
        class_section: t.classSectionLabel,
        is_substitute: t.isSubstitute,
        attendance_session_id: att?.id ?? null,
        attendance_status: att?.status ?? "NOT_OPENED",
      };
    });

    const completedCount = todaysTimetable.filter(
      (t) => t.attendance_status === "SUBMITTED" || t.attendance_status === "LOCKED"
    ).length;
    const pendingTasks = todaysTimetable.filter(
      (t) => t.attendance_status === "NOT_OPENED" || t.attendance_status === "PENDING"
    );

    // Upcoming weekly classes (excluding today's already listed slots)
    const todayDow = new Date(`${today}T00:00:00Z`).getUTCDay();
    const todayMon0 = todayDow === 0 ? 6 : todayDow - 1;
    const upcomingClasses = publishedVersions
      .flatMap((tv) =>
        tv.sessions
          .filter((s) => s.day_of_week !== todayMon0)
          .map((s) => ({
            day_of_week: s.day_of_week,
            period_number: s.period_number,
            start_time: s.start_time.slice(0, 5),
            end_time: s.end_time.slice(0, 5),
            subject_code: s.subject?.code ?? "",
            subject_name: s.subject?.name ?? "",
            class_section: `${tv.class_section.course.code} ${tv.class_section.name}`,
          }))
      )
      .sort((a, b) => a.day_of_week - b.day_of_week || a.period_number - b.period_number)
      .slice(0, 6);

    // Diagnostic explanation when today's scheduled periods is 0
    let scheduleDiagnostics: { status_code: string; message: string } | null = null;
    if (todaysTimetable.length === 0 && assignedClasses > 0) {
      if (approvedLeaveToday) {
        scheduleDiagnostics = {
          status_code: "STAFF_ON_LEAVE",
          message: `You have an approved leave active on ${today}.`,
        };
      } else if (outsideSemesterClasses.length > 0 && activeSessions.length === 0) {
        scheduleDiagnostics = {
          status_code: "OUTSIDE_SEMESTER",
          message: `Today (${today}) is outside the semester date range for ${outsideSemesterClasses.join(", ")}.`,
        };
      } else if (publishedVersions.length === 0) {
        const assignedClsIds = Array.from(new Set(assignments.map((a) => a.class_section_id)));
        const draftCount = assignedClsIds.length
          ? await prisma.timetableVersion.count({
              where: { class_section_id: { in: assignedClsIds }, status: "DRAFT" },
            })
          : 0;
        scheduleDiagnostics = {
          status_code: draftCount > 0 ? "DRAFT_ONLY" : "NO_TIMETABLE",
          message:
            draftCount > 0
              ? "A draft timetable exists for your assigned class, but it has not been published yet by an administrator."
              : "No timetable has been configured for this class. Please contact the administrator.",
        };
      } else {
        scheduleDiagnostics = {
          status_code: "NO_SESSIONS_ON_DAY",
          message: "No classes scheduled for the selected date.",
        };
      }
    }

    return {
      role_view: "STAFF",
      date: today,
      current_time: currentTime.slice(0, 5),
      staff_profile: {
        id: staff.id,
        employee_code: staff.employee_code,
        designation: staff.designation,
        department_id: staff.department_id,
        department_name: staff.department.name,
        university_id: staff.university_id,
        university_name: staff.university.name,
        current_academic_year: currentAy?.name ?? null,
      },
      assigned_classes_count: assignedClasses,
      assigned_subjects_count: assignedSubjects,
      todays_periods_count: todaysTimetable.length,
      completed_attendance_count: completedCount,
      pending_attendance_count: pendingTasks.length,
      todays_timetable: todaysTimetable,
      schedule_diagnostics: scheduleDiagnostics,
      upcoming_classes: upcomingClasses,
      attendance_tasks: pendingTasks,
      recent_attendance_activity: recentAttSessions.map((rs) => ({
        id: rs.id,
        academic_date: rs.academic_date,
        period_number: rs.period_number,
        class_section: `${rs.class_section.course.code} ${rs.class_section.name}`,
        subject_code: rs.subject.code,
        status: rs.status,
        present_count: rs.records.filter((r) => r.status === "PRESENT" || r.status === "OD").length,
        total_count: rs.records.length,
      })),
      my_leaves: myLeaves,
      my_substitutions: mySubs,
      upcoming_holidays: upcomingHolidays.map((h) => ({
        id: h.id,
        date: h.date,
        title: h.title,
        holiday_type: h.holiday_type,
      })),
      unread_notifications_count: unreadCount,
      recent_notifications: recentNotifications.map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        is_read: n.is_read,
        created_at: n.created_at.toISOString(),
      })),
    };
  }

  // Admin Dashboard (Super, University, or Department Admin scoped)
  const univIds = getScopedUniversityIds(user);
  const deptIds = getScopedDepartmentIds(user);
  const univArr = univIds !== null ? Array.from(univIds) : null;
  const deptArr = deptIds !== null ? Array.from(deptIds) : null;

  const studentWhere: Prisma.StudentWhereInput = {
    is_deleted: false,
    ...(univArr ? { university_id: { in: univArr } } : {}),
    ...(deptArr ? { department_id: { in: deptArr } } : {}),
  };
  const staffWhere: Prisma.StaffProfileWhereInput = {
    is_deleted: false,
    is_active: true,
    ...(univArr ? { university_id: { in: univArr } } : {}),
    ...(deptArr ? { department_id: { in: deptArr } } : {}),
  };
  const deptWhere: Prisma.DepartmentWhereInput = {
    is_deleted: false,
    ...(univArr ? { university_id: { in: univArr } } : {}),
    ...(deptArr ? { id: { in: deptArr } } : {}),
  };
  const classWhere: Prisma.ClassSectionWhereInput = {
    is_deleted: false,
    is_active: true,
    course: {
      ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
      ...(deptArr ? { department_id: { in: deptArr } } : {}),
    },
  };
  const attSessionWhere: Prisma.AttendanceSessionWhereInput = {
    academic_date: today,
    status: { not: "CANCELLED" },
    class_section: {
      course: {
        ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
        ...(deptArr ? { department_id: { in: deptArr } } : {}),
      },
    },
  };
  const attRecordWhere: Prisma.StudentAttendanceWhereInput = {
    student_enrollment: { is_deleted: false, student: { is_deleted: false } },
    attendance_session: {
      status: { in: ["SUBMITTED", "LOCKED"] },
      ...(univArr || deptArr
        ? {
            class_section: {
              course: {
                ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
                ...(deptArr ? { department_id: { in: deptArr } } : {}),
              },
            },
          }
        : {}),
    },
  };
  const leaveWhere: Prisma.LeaveRequestWhereInput = {
    status: "PENDING",
    ...(univArr || deptArr
      ? {
          staff: {
            is_deleted: false,
            ...(univArr ? { university_id: { in: univArr } } : {}),
            ...(deptArr ? { department_id: { in: deptArr } } : {}),
          },
        }
      : {}),
  };
  const subWhere: Prisma.SubstituteRequestWhereInput = {
    status: "PENDING",
    ...(univArr ? { requesting_staff: { university_id: { in: univArr } } } : {}),
    ...(deptArr
      ? {
          timetable_session: {
            timetable_version: { class_section: { course: { department_id: { in: deptArr } } } },
          },
        }
      : {}),
  };
  const enrReqWhere: Prisma.StudentEnrollmentRequestWhereInput = {
    status: "PENDING",
    ...(univArr ? { university_id: { in: univArr } } : {}),
    ...(deptArr ? { department_id: { in: deptArr } } : {}),
  };
  const importWhere: Prisma.ExcelImportJobWhereInput = {
    ...(univArr ? { university_id: { in: univArr } } : {}),
    ...(deptArr ? { department_id: { in: deptArr } } : {}),
  };

  const canSeeAudit = roles.has(RoleChoices.SUPER_ADMIN) || roles.has(RoleChoices.UNIVERSITY_ADMIN);
  const auditWhere: Prisma.AuditLogWhereInput = univArr
    ? {
        OR: [
          { university_id: { in: univArr } },
          {
            university_id: null,
            actor: { role_assignments: { some: { is_active: true, university_id: { in: univArr } } } },
          },
        ],
      }
    : {};

  const holidayWhere: Prisma.HolidayWhereInput = {
    is_deleted: false,
    date: today,
    holiday_type: { not: "SPECIAL_WORKING_DAY" },
    ...(univArr ? { university_id: { in: univArr } } : {}),
  };

  const fetchCountsPromise: Promise<{
    totalStudents: number;
    totalStaff: number;
    totalDepartments: number;
    activeClasses: number;
    pendingLeaves: number;
    pendingSubs: number;
    pendingEnrollmentRequests: number;
  }> =
    !univArr && !deptArr
      ? prisma.$queryRaw<
          Array<{
            total_students: bigint | number;
            total_staff: bigint | number;
            total_departments: bigint | number;
            active_classes: bigint | number;
            pending_leaves: bigint | number;
            pending_subs: bigint | number;
            pending_enr_reqs: bigint | number;
          }>
        >`
          SELECT
            (SELECT COUNT(*) FROM students_student WHERE is_deleted = ${false}) AS total_students,
            (SELECT COUNT(*) FROM staff_profile WHERE is_deleted = ${false} AND is_active = ${true}) AS total_staff,
            (SELECT COUNT(*) FROM departments_department WHERE is_deleted = ${false}) AS total_departments,
            (SELECT COUNT(*) FROM academics_class_section WHERE is_deleted = ${false} AND is_active = ${true}) AS active_classes,
            (SELECT COUNT(*) FROM holidays_leave_request WHERE status = 'PENDING') AS pending_leaves,
            (SELECT COUNT(*) FROM substitutions_request WHERE status = 'PENDING') AS pending_subs,
            (SELECT COUNT(*) FROM students_enrollment_request WHERE status = 'PENDING') AS pending_enr_reqs
        `.then((rows) => {
          const r = rows[0]!;
          return {
            totalStudents: Number(r.total_students),
            totalStaff: Number(r.total_staff),
            totalDepartments: Number(r.total_departments),
            activeClasses: Number(r.active_classes),
            pendingLeaves: Number(r.pending_leaves),
            pendingSubs: Number(r.pending_subs),
            pendingEnrollmentRequests: Number(r.pending_enr_reqs),
          };
        })
      : Promise.all([
          prisma.student.count({ where: studentWhere }),
          prisma.staffProfile.count({ where: staffWhere }),
          prisma.department.count({ where: deptWhere }),
          prisma.classSection.count({ where: classWhere }),
          prisma.leaveRequest.count({ where: leaveWhere }),
          prisma.substituteRequest.count({ where: subWhere }),
          prisma.studentEnrollmentRequest.count({ where: enrReqWhere }),
        ]).then(
          ([
            totalStudents,
            totalStaff,
            totalDepartments,
            activeClasses,
            pendingLeaves,
            pendingSubs,
            pendingEnrollmentRequests,
          ]) => ({
            totalStudents,
            totalStaff,
            totalDepartments,
            activeClasses,
            pendingLeaves,
            pendingSubs,
            pendingEnrollmentRequests,
          })
        );

  const [
    countsSummary,
    todaysSessionsRaw,
    todaysHolidays,
    attGroups,
    recentImports,
    recentAudit,
  ] = await Promise.all([
    fetchCountsPromise,
    prisma.attendanceSession.findMany({
      where: attSessionWhere,
      select: {
        id: true,
        class_section_id: true,
        start_time: true,
        class_section: { select: { course: { select: { department_id: true } } } },
      },
    }),
    prisma.holiday.findMany({
      where: holidayWhere,
    }),
    prisma.studentAttendance.groupBy({
      by: ["status"],
      where: attRecordWhere,
      _count: { id: true },
    }),
    prisma.excelImportJob.findMany({
      where: importWhere,
      select: {
        id: true,
        original_filename: true,
        status: true,
        inserted_rows: true,
        created_at: true,
      },
      orderBy: { created_at: "desc" },
      take: 5,
    }),
    canSeeAudit
      ? prisma.auditLog.findMany({
          where: auditWhere,
          select: {
            id: true,
            action: true,
            entity_type: true,
            created_at: true,
            actor: { select: { username: true } },
          },
          orderBy: { created_at: "desc" },
          take: 8,
        })
      : Promise.resolve([]),
  ]);

  const {
    totalStudents,
    totalStaff,
    totalDepartments,
    activeClasses,
    pendingLeaves,
    pendingSubs,
    pendingEnrollmentRequests,
  } = countsSummary;

  const todaysSessions =
    todaysSessionsRaw.length === 0
      ? 0
      : todaysSessionsRaw.filter((s) => {
          const matching = todaysHolidays.filter(
            (h) =>
              (h.class_section_id === null || h.class_section_id === s.class_section_id) &&
              (h.department_id === null || h.department_id === s.class_section.course.department_id)
          );
          return !selectBlockingHoliday(matching, s.start_time);
        }).length;

  const attCounts = new Map(attGroups.map((g) => [g.status, g._count.id]));

  // Enriched real-time admin analytics (scoped to univArr / deptArr)
  const scopeCourseFilter =
    univArr || deptArr
      ? {
          ...(deptArr ? { department_id: { in: deptArr } } : {}),
          ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
        }
      : undefined;

  const [
    totalCourses,
    totalSubjects,
    pendingCorrectionReqs,
    upcomingHolidays,
    submittedSessions,
    todaysOpenedSessions,
  ] = await Promise.all([
    prisma.course.count({
      where: { is_deleted: false, ...(scopeCourseFilter ? scopeCourseFilter : {}) },
    }),
    prisma.subject.count({
      where: {
        is_deleted: false,
        ...(deptArr ? { department_id: { in: deptArr } } : {}),
        ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
      },
    }),
    prisma.attendanceCorrectionRequest.count({
      where: {
        status: "PENDING",
        ...(scopeCourseFilter ? { attendance_session: { class_section: { course: scopeCourseFilter } } } : {}),
      },
    }),
    prisma.holiday.findMany({
      where: {
        is_deleted: false,
        date: { gte: today },
        holiday_type: { not: "SPECIAL_WORKING_DAY" },
        ...(univArr ? { university_id: { in: univArr } } : {}),
      },
      orderBy: { date: "asc" },
      take: 5,
    }),
    prisma.attendanceSession.findMany({
      where: {
        status: { in: ["SUBMITTED", "LOCKED"] },
        ...(scopeCourseFilter ? { class_section: { course: scopeCourseFilter } } : {}),
      },
      select: {
        academic_date: true,
        class_section: { select: { id: true, name: true, course: { select: { code: true } } } },
        subject: { select: { code: true, name: true } },
        records: {
          where: { student_enrollment: { is_deleted: false, student: { is_deleted: false } } },
          select: {
            status: true,
            student_enrollment: {
              select: {
                student_id: true,
                student: { select: { registration_number: true, full_name: true } },
              },
            },
          },
        },
      },
      orderBy: { academic_date: "desc" },
      take: 200,
    }),
    prisma.attendanceSession.findMany({
      where: attSessionWhere,
      include: {
        class_section: { include: { course: { select: { code: true } } } },
        subject: { select: { code: true, name: true } },
        scheduled_staff: { include: { user: { select: { full_name: true } } } },
      },
      orderBy: { period_number: "asc" },
      take: 15,
    }),
  ]);

  const completedToday = todaysOpenedSessions.filter(
    (s) => s.status === "SUBMITTED" || s.status === "LOCKED"
  ).length;
  const pendingToday = todaysOpenedSessions.filter((s) => s.status === "PENDING").length;

  // Today's student-period records & unique student counts
  const todayAttSessions = submittedSessions.filter((s) => s.academic_date === today);
  let todaysPresentRecs = 0;
  let todaysAbsentRecs = 0;
  const uniquePresentStudents = new Set<string>();
  const uniqueAbsentStudents = new Set<string>();
  for (const s of todayAttSessions) {
    for (const r of s.records) {
      if (r.status === "PRESENT" || r.status === "OD") {
        todaysPresentRecs += 1;
        uniquePresentStudents.add(r.student_enrollment.student_id);
      } else if (r.status === "ABSENT") {
        todaysAbsentRecs += 1;
        uniqueAbsentStudents.add(r.student_enrollment.student_id);
      }
    }
  }

  // Aggregations: Daily, Weekly, Monthly, Class-wise, Subject-wise, Student shortage
  const byDate = new Map<string, { present: number; absent: number; total: number }>();
  const byMonth = new Map<string, { present: number; total: number }>();
  const byClass = new Map<string, { present: number; total: number }>();
  const bySubject = new Map<string, { present: number; total: number }>();
  const byStudent = new Map<string, { regNo: string; name: string; present: number; total: number }>();

  for (const s of submittedSessions) {
    const classLabel = `${s.class_section.course.code} ${s.class_section.name}`;
    const subjectLabel = `${s.subject.code} - ${s.subject.name}`;
    const monthKey = s.academic_date.slice(0, 7);

    for (const r of s.records) {
      if (r.status === "EXEMPTED" || r.status === "PENDING") continue;
      const isPres = r.status === "PRESENT" || r.status === "OD";

      const dEntry = byDate.get(s.academic_date) ?? { present: 0, absent: 0, total: 0 };
      dEntry.total += 1;
      if (isPres) dEntry.present += 1;
      else dEntry.absent += 1;
      byDate.set(s.academic_date, dEntry);

      const mEntry = byMonth.get(monthKey) ?? { present: 0, total: 0 };
      mEntry.total += 1;
      if (isPres) mEntry.present += 1;
      byMonth.set(monthKey, mEntry);

      const cEntry = byClass.get(classLabel) ?? { present: 0, total: 0 };
      cEntry.total += 1;
      if (isPres) cEntry.present += 1;
      byClass.set(classLabel, cEntry);

      const sbEntry = bySubject.get(subjectLabel) ?? { present: 0, total: 0 };
      sbEntry.total += 1;
      if (isPres) sbEntry.present += 1;
      bySubject.set(subjectLabel, sbEntry);

      const stuId = r.student_enrollment.student_id;
      const stuEntry = byStudent.get(stuId) ?? {
        regNo: r.student_enrollment.student.registration_number,
        name: r.student_enrollment.student.full_name,
        present: 0,
        total: 0,
      };
      stuEntry.total += 1;
      if (isPres) stuEntry.present += 1;
      byStudent.set(stuId, stuEntry);
    }
  }

  const pct = (p: number, t: number) => (t > 0 ? Math.round((p / t) * 1000) / 10 : 0);
  const dailyTrend = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-7)
    .map(([date, v]) => ({
      date,
      present: v.present,
      absent: v.absent,
      percentage: pct(v.present, v.total),
    }));

  const byWeek = new Map<string, { present: number; total: number }>();
  for (const [date, v] of byDate.entries()) {
    const dt = new Date(`${date}T00:00:00Z`);
    const weekStart = new Date(dt.getTime() - ((dt.getUTCDay() + 6) % 7) * 86400_000)
      .toISOString()
      .slice(0, 10);
    const wEntry = byWeek.get(weekStart) ?? { present: 0, total: 0 };
    wEntry.present += v.present;
    wEntry.total += v.total;
    byWeek.set(weekStart, wEntry);
  }
  const weeklyTrend = Array.from(byWeek.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-4)
    .map(([week, v]) => ({ week, percentage: pct(v.present, v.total), total_records: v.total }));

  const monthlyTrend = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, v]) => ({ month, percentage: pct(v.present, v.total), total_records: v.total }));

  const classWiseAttendance = Array.from(byClass.entries())
    .map(([class_section, v]) => ({
      class_section,
      present: v.present,
      total: v.total,
      percentage: pct(v.present, v.total),
    }))
    .slice(0, 8);

  const subjectWiseAttendance = Array.from(bySubject.entries())
    .map(([subject, v]) => ({
      subject,
      present: v.present,
      total: v.total,
      percentage: pct(v.present, v.total),
    }))
    .slice(0, 8);

  let below65 = 0;
  let between65And75 = 0;
  let above75 = 0;
  const lowAttendanceAlerts: Array<{
    registration_number: string;
    full_name: string;
    percentage: number;
    present: number;
    total: number;
  }> = [];
  for (const stu of byStudent.values()) {
    const p = pct(stu.present, stu.total);
    if (p < 65) below65 += 1;
    else if (p < 75) between65And75 += 1;
    else above75 += 1;
    if (p < 75) {
      lowAttendanceAlerts.push({
        registration_number: stu.regNo,
        full_name: stu.name,
        percentage: p,
        present: stu.present,
        total: stu.total,
      });
    }
  }
  lowAttendanceAlerts.sort((a, b) => a.percentage - b.percentage);

  const overallPresent = (attCounts.get("PRESENT") ?? 0) + (attCounts.get("OD") ?? 0);
  const overallDenom = overallPresent + (attCounts.get("ABSENT") ?? 0);

  return {
    role_view: "ADMIN",
    date: today,
    total_students: totalStudents,
    total_staff: totalStaff,
    total_departments: totalDepartments,
    total_courses: totalCourses,
    total_subjects: totalSubjects,
    active_classes: activeClasses,
    todays_scheduled_sessions: todaysSessions,
    completed_attendance_sessions: completedToday,
    pending_attendance_sessions: pendingToday,
    todays_present_records: todaysPresentRecs,
    todays_absent_records: todaysAbsentRecs,
    todays_unique_present_students: uniquePresentStudents.size,
    todays_unique_absent_students: uniqueAbsentStudents.size,
    attendance_percentage: pct(overallPresent, overallDenom),
    attendance_summary: {
      PRESENT: attCounts.get("PRESENT") ?? 0,
      ABSENT: attCounts.get("ABSENT") ?? 0,
      OD: attCounts.get("OD") ?? 0,
      EXEMPTED: attCounts.get("EXEMPTED") ?? 0,
      PENDING: attCounts.get("PENDING") ?? 0,
    },
    pending_leave_requests: pendingLeaves,
    pending_substitute_requests: pendingSubs,
    pending_enrollment_requests: pendingEnrollmentRequests,
    pending_correction_requests: pendingCorrectionReqs,
    daily_trend: dailyTrend,
    weekly_trend: weeklyTrend,
    monthly_trend: monthlyTrend,
    class_wise_attendance: classWiseAttendance,
    subject_wise_attendance: subjectWiseAttendance,
    shortage_distribution: [
      { bucket: "< 65%", count: below65 },
      { bucket: "65% - 75%", count: between65And75 },
      { bucket: ">= 75%", count: above75 },
    ],
    todays_timetable: todaysOpenedSessions.map((s) => ({
      id: s.id,
      period_number: s.period_number,
      start_time: s.start_time.slice(0, 5),
      end_time: s.end_time.slice(0, 5),
      class_section: `${s.class_section.course.code} ${s.class_section.name}`,
      subject_code: s.subject.code,
      staff_name: s.scheduled_staff.user.full_name,
      status: s.status,
    })),
    upcoming_holidays: upcomingHolidays.map((h) => ({
      id: h.id,
      date: h.date,
      title: h.title,
      holiday_type: h.holiday_type,
    })),
    low_attendance_alerts: lowAttendanceAlerts.slice(0, 8),
    recent_imports: recentImports.map((j) => ({
      id: j.id,
      filename: j.original_filename,
      status: j.status,
      inserted_rows: j.inserted_rows,
      created_at: j.created_at.toISOString(),
    })),
    recent_audit_activity: recentAudit.map((a) => ({
      id: a.id,
      action: a.action,
      entity_type: a.entity_type,
      actor: a.actor?.username ?? "system",
      created_at: a.created_at.toISOString(),
    })),
  };
}

async function validateScopeFilters(user: AuthenticatedUser, filters: Record<string, string>) {
  const roles = getUserRoles(user);
  const univIds = getScopedUniversityIds(user);
  const deptIds = getScopedDepartmentIds(user);
  const isStaffOnly = roles.size === 1 && roles.has(RoleChoices.TEACHING_STAFF);

  if (filters.department) {
    const dept = await prisma.department.findFirst({
      where: { id: filters.department, is_deleted: false },
    });
    if (!dept) throw new ValidationError({ department: "Department not found." });
    if (univIds !== null && !univIds.has(dept.university_id)) {
      throw new PermissionDeniedError("Cannot view reports for another university.");
    }
    if (isStaffOnly) {
      const staff = await prisma.staffProfile.findFirst({
        where: { user_id: user.id, is_active: true, is_deleted: false },
      });
      if (!staff || staff.department_id !== filters.department) {
        throw new PermissionDeniedError("Cannot view reports for another department.");
      }
    } else if (deptIds !== null && !deptIds.has(filters.department)) {
      throw new PermissionDeniedError("Cannot view reports for another department.");
    }
  }

  if (filters.academic_year) {
    const ay = await prisma.academicYear.findUnique({ where: { id: filters.academic_year } });
    if (!ay) throw new ValidationError({ academic_year: "Academic year not found." });
    if (univIds !== null && !univIds.has(ay.university_id)) {
      throw new PermissionDeniedError("Cannot view reports for another university.");
    }
  }

  if (filters.semester) {
    const sem = await prisma.semester.findUnique({
      where: { id: filters.semester },
      include: { academic_year: true },
    });
    if (!sem) throw new ValidationError({ semester: "Semester not found." });
    if (univIds !== null && !univIds.has(sem.academic_year.university_id)) {
      throw new PermissionDeniedError("Cannot view reports for another university.");
    }
  }

  if (filters.class_section) {
    const cls = await prisma.classSection.findFirst({
      where: { id: filters.class_section, is_deleted: false },
      include: { course: { include: { department: true } } },
    });
    if (cls) {
      if (univIds !== null && !univIds.has(cls.course.department.university_id)) {
        throw new PermissionDeniedError("Cannot view reports outside your university.");
      }
      if (deptIds !== null && !deptIds.has(cls.course.department_id)) {
        throw new PermissionDeniedError("Cannot view reports for another department's class.");
      }
      if (isStaffOnly) {
        const assigned = await prisma.staffSubjectAssignment.findFirst({
          where: {
            staff: { user_id: user.id, is_active: true, is_deleted: false },
            class_section_id: cls.id,
            ...(filters.subject ? { subject_id: filters.subject } : {}),
            is_active: true,
            is_deleted: false,
          },
        });
        if (!assigned) {
          throw new PermissionDeniedError("You are not assigned to this class section.");
        }
      }
    }
  }

  if (filters.subject) {
    const subj = await prisma.subject.findFirst({
      where: { id: filters.subject, is_deleted: false },
      include: { department: true },
    });
    if (subj) {
      if (univIds !== null && !univIds.has(subj.department.university_id)) {
        throw new PermissionDeniedError("Cannot view reports outside your university.");
      }
      if (deptIds !== null && !deptIds.has(subj.department_id)) {
        throw new PermissionDeniedError("Cannot view reports for another department's subject.");
      }
      if (isStaffOnly) {
        const assigned = await prisma.staffSubjectAssignment.findFirst({
          where: {
            staff: { user_id: user.id, is_active: true, is_deleted: false },
            subject_id: subj.id,
            ...(filters.class_section ? { class_section_id: filters.class_section } : {}),
            is_active: true,
            is_deleted: false,
          },
        });
        if (!assigned) {
          throw new PermissionDeniedError("You are not assigned to this subject.");
        }
      }
    }
  }

  return { univIds, deptIds, isStaffOnly };
}

export async function generateReport(opts: {
  reportType: string;
  user: AuthenticatedUser;
  filters: Record<string, string>;
}): Promise<GeneratedReport> {
  const { reportType, user, filters } = opts;
  if (!REPORT_TYPES.has(reportType)) {
    throw new ValidationError({ report_type: `Unsupported report type '${reportType}'.` });
  }

  const { univIds, deptIds, isStaffOnly } = await validateScopeFilters(user, filters);
  const univArr = univIds !== null ? Array.from(univIds) : null;
  const deptArr = deptIds !== null ? Array.from(deptIds) : null;

  if (reportType === "import_history") {
    if (isStaffOnly) {
      throw new PermissionDeniedError("Teaching staff cannot access Excel import history reports.");
    }
    const jobs = await prisma.excelImportJob.findMany({
      where: {
        ...(univArr ? { university_id: { in: univArr } } : {}),
        ...(deptArr ? { department_id: { in: deptArr } } : {}),
        ...(filters.department ? { department_id: filters.department } : {}),
      },
      include: {
        uploaded_by: { select: { full_name: true } },
        department: { select: { code: true } },
        class_section: { select: { name: true } },
      },
      orderBy: { created_at: "desc" },
      take: 200,
    });
    return {
      report_type: reportType,
      title: "Excel Import History Report",
      columns: [
        "filename",
        "department",
        "class",
        "status",
        "total",
        "inserted",
        "skipped",
        "duplicates",
        "failed",
        "uploader",
        "created_at",
      ],
      rows: jobs.map((j) => ({
        filename: j.original_filename,
        department: j.department.code,
        class: j.class_section.name,
        status: j.status,
        total: j.total_rows,
        inserted: j.inserted_rows,
        skipped: j.skipped_rows,
        duplicates: j.duplicate_rows,
        failed: j.failed_rows,
        uploader: j.uploaded_by.full_name,
        created_at: j.created_at.toISOString().slice(0, 16).replace("T", " "),
      })),
    };
  }

  if (reportType === "leaves_substitutes") {
    const leaveWhere: Prisma.LeaveRequestWhereInput = {
      ...(isStaffOnly
        ? { staff: { user_id: user.id, is_deleted: false } }
        : {
            staff: {
              is_deleted: false,
              ...(univArr ? { university_id: { in: univArr } } : {}),
              ...(deptArr ? { department_id: { in: deptArr } } : {}),
              ...(filters.department ? { department_id: filters.department } : {}),
              ...(filters.staff ? { id: filters.staff } : {}),
            },
          }),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.start_date ? { end_date: { gte: filters.start_date } } : {}),
      ...(filters.end_date ? { start_date: { lte: filters.end_date } } : {}),
    };
    const subWhere: Prisma.SubstituteRequestWhereInput = {
      ...(isStaffOnly
        ? {
            OR: [
              { requesting_staff: { user_id: user.id } },
              { proposed_substitute: { user_id: user.id } },
            ],
          }
        : {
            timetable_session: {
              timetable_version: {
                class_section: {
                  ...(filters.class_section ? { id: filters.class_section } : {}),
                  course: {
                    ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
                    ...(deptArr ? { department_id: { in: deptArr } } : {}),
                    ...(filters.department ? { department_id: filters.department } : {}),
                  },
                },
              },
            },
            ...(filters.staff
              ? {
                  OR: [
                    { requesting_staff_id: filters.staff },
                    { proposed_substitute_id: filters.staff },
                  ],
                }
              : {}),
          }),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.start_date || filters.end_date
        ? {
            academic_date: {
              ...(filters.start_date ? { gte: filters.start_date } : {}),
              ...(filters.end_date ? { lte: filters.end_date } : {}),
            },
          }
        : {}),
    };

    const [leaves, subs] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: leaveWhere,
        include: { staff: { include: { user: { select: { full_name: true } } } } },
        orderBy: { created_at: "desc" },
        take: 500,
      }),
      prisma.substituteRequest.findMany({
        where: subWhere,
        include: {
          requesting_staff: { include: { user: { select: { full_name: true } } } },
          proposed_substitute: { include: { user: { select: { full_name: true } } } },
          timetable_session: { include: { subject: { select: { code: true } } } },
        },
        orderBy: [{ academic_date: "desc" }, { created_at: "desc" }],
        take: 500,
      }),
    ]);

    return {
      report_type: reportType,
      title: "Leave & Substitute Report",
      columns: ["kind", "staff", "date_range", "detail", "status", "reason"],
      rows: [
        ...leaves.map((l) => ({
          kind: "LEAVE",
          staff: l.staff.user.full_name,
          date_range: `${l.start_date} to ${l.end_date}`,
          detail: l.leave_type,
          status: l.status,
          reason: l.reason,
        })),
        ...subs.map((s) => ({
          kind: "SUBSTITUTE",
          staff: `${s.requesting_staff.user.full_name} -> ${s.proposed_substitute.user.full_name}`,
          date_range: s.academic_date,
          detail: `P${s.timetable_session.period_number} ${s.timetable_session.subject?.code ?? ""}`,
          status: s.status,
          reason: s.reason,
        })),
      ],
    };
  }

  if (
    reportType === "test_wise_marks" ||
    reportType === "best_of_two" ||
    reportType === "final_internal_assessment"
  ) {
    let staffCycleOr: Prisma.InternalAssessmentCycleWhereInput | undefined;
    if (isStaffOnly) {
      const pairs = await prisma.staffSubjectAssignment.findMany({
        where: {
          staff: { user_id: user.id, is_active: true, is_deleted: false },
          is_active: true,
          is_deleted: false,
        },
        select: { class_section_id: true, subject_id: true },
      });
      staffCycleOr = pairs.length
        ? { OR: pairs.map((p) => ({ class_section_id: p.class_section_id, subject_id: p.subject_id })) }
        : { id: "__none__" };
    }

    const cycleScopeWhere: Prisma.InternalAssessmentCycleWhereInput = {
      ...(staffCycleOr ?? {}),
      ...(univArr || deptArr || filters.department
        ? {
            class_section: {
              course: {
                ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
                ...(deptArr ? { department_id: { in: deptArr } } : {}),
                ...(filters.department ? { department_id: filters.department } : {}),
              },
            },
          }
        : {}),
      ...(filters.academic_year ? { academic_year_id: filters.academic_year } : {}),
      ...(filters.semester ? { semester_id: filters.semester } : {}),
      ...(filters.class_section ? { class_section_id: filters.class_section } : {}),
      ...(filters.subject ? { subject_id: filters.subject } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    };

    if (reportType === "final_internal_assessment") {
      const finalizedRows = await prisma.finalizedResult.findMany({
        where: {
          cycle: {
            ...cycleScopeWhere,
            ...(filters.status ? {} : { status: "FINALIZED" }),
          },
          student_enrollment: { student: { is_deleted: false } },
        },
        include: {
          cycle: {
            include: {
              class_section: { include: { course: { select: { code: true } } } },
              subject: { select: { code: true } },
            },
          },
          student_enrollment: { include: { student: true } },
        },
        orderBy: [
          { cycle: { created_at: "desc" } },
          { student_enrollment: { roll_number: "asc" } },
          { student_enrollment: { student: { registration_number: "asc" } } },
        ],
        take: 1000,
      });

      return {
        report_type: reportType,
        title: "Final Internal Assessment Snapshot Report",
        columns: [
          "class",
          "subject",
          "cycle_status",
          "registration_number",
          "student_name",
          "test1_pct",
          "test2_pct",
          "best_of_two_pct",
          "assessment_internal",
          "model_exam_pct",
          "model_internal",
          "attendance_pct",
          "attendance_internal",
          "total_internal",
        ],
        rows: finalizedRows.map((r) => ({
          class: `${r.cycle.class_section.course.code} ${r.cycle.class_section.name}`,
          subject: r.cycle.subject.code,
          cycle_status: r.cycle.status,
          registration_number: r.student_enrollment.student.registration_number,
          student_name: r.student_enrollment.student.full_name,
          test1_pct: r.test1_percentage ? new Decimal(r.test1_percentage.toString()).toFixed(2) : "N/A",
          test2_pct: r.test2_percentage ? new Decimal(r.test2_percentage.toString()).toFixed(2) : "N/A",
          best_of_two_pct: r.best_of_two_percentage
            ? new Decimal(r.best_of_two_percentage.toString()).toFixed(2)
            : "N/A",
          assessment_internal: new Decimal(r.assessment_internal_marks.toString()).toFixed(2),
          model_exam_pct: r.model_exam_percentage
            ? new Decimal(r.model_exam_percentage.toString()).toFixed(2)
            : "N/A",
          model_internal: new Decimal(r.model_internal_marks.toString()).toFixed(2),
          attendance_pct: r.attendance_percentage
            ? new Decimal(r.attendance_percentage.toString()).toFixed(2)
            : "N/A",
          attendance_internal: new Decimal(r.attendance_internal_marks.toString()).toFixed(2),
          total_internal: new Decimal(r.total_internal_marks.toString()).toFixed(2),
        })),
      };
    }

    const cycles = await prisma.internalAssessmentCycle.findMany({
      where: cycleScopeWhere,
      include: {
        class_section: { include: { course: { select: { code: true } } } },
        subject: { select: { code: true } },
      },
      orderBy: { created_at: "desc" },
      take: 50,
    });

    const cyclePreviews = await Promise.all(
      cycles.map(async (c) => ({
        cycle: c,
        preview: await computeBestOfTwoPreview({ cycleId: c.id }),
      }))
    );

    const rows: Array<Record<string, unknown>> = [];
    for (const { cycle: c, preview } of cyclePreviews) {
      for (const r of preview.rows) {
        rows.push({
          class: `${c.class_section.course.code} ${c.class_section.name}`,
          subject: c.subject.code,
          cycle_status: c.status,
          registration_number: r.registration_number,
          student_name: r.full_name,
          test1: r.test1_obtained
            ? `${r.test1_obtained}/${r.test1_max} (${r.test1_percentage}%)`
            : r.test1_status,
          test2: r.test2_obtained
            ? `${r.test2_obtained}/${r.test2_max} (${r.test2_percentage}%)`
            : r.test2_status,
          best_of_two_pct: r.best_of_two_percentage || "N/A",
          assessment_internal: r.assessment_internal_marks,
          model_exam: r.has_model_exam
            ? r.model_exam_obtained
              ? `${r.model_exam_obtained}/${r.model_exam_max} (${r.model_exam_percentage}%)`
              : r.model_exam_status
            : "N/A",
          model_internal: r.model_internal_marks ?? "0.00",
          attendance_internal: r.attendance_internal_marks,
          total_internal: r.total_internal_marks,
        });
      }
    }
    return {
      report_type: reportType,
      title: "Internal Assessment & Model Exam Report",
      columns: [
        "class",
        "subject",
        "cycle_status",
        "registration_number",
        "student_name",
        "test1",
        "test2",
        "best_of_two_pct",
        "assessment_internal",
        "model_exam",
        "model_internal",
        "attendance_internal",
        "total_internal",
      ],
      rows,
    };
  }

  if (
    reportType === "daily_attendance" ||
    reportType === "weekly_attendance" ||
    reportType === "monthly_attendance" ||
    reportType === "staff_attendance" ||
    reportType === "period_wise_attendance" ||
    reportType === "absentees"
  ) {
    let staffSessionWhere: Prisma.AttendanceSessionWhereInput | undefined;
    if (isStaffOnly) {
      const pairs = await prisma.staffSubjectAssignment.findMany({
        where: {
          staff: { user_id: user.id, is_active: true, is_deleted: false },
          is_active: true,
          is_deleted: false,
        },
        select: { class_section_id: true, subject_id: true },
      });
      staffSessionWhere = {
        OR: [
          { scheduled_staff: { user_id: user.id } },
          ...pairs.map((p) => ({
            class_section_id: p.class_section_id,
            subject_id: p.subject_id,
          })),
        ],
      };
    }

    const sessions = await prisma.attendanceSession.findMany({
      where: {
        status: { in: ["SUBMITTED", "LOCKED"] },
        ...(staffSessionWhere ?? {}),
        class_section: {
          is_deleted: false,
          ...(univArr || deptArr || filters.department
            ? {
                course: {
                  ...(univArr ? { department: { university_id: { in: univArr } } } : {}),
                  ...(deptArr ? { department_id: { in: deptArr } } : {}),
                  ...(filters.department ? { department_id: filters.department } : {}),
                },
              }
            : {}),
          ...(filters.academic_year
            ? { semester: { academic_year_id: filters.academic_year } }
            : {}),
          ...(filters.semester ? { semester_id: filters.semester } : {}),
        },
        ...(filters.class_section ? { class_section_id: filters.class_section } : {}),
        ...(filters.subject ? { subject_id: filters.subject } : {}),
        ...(filters.staff ? { scheduled_staff_id: filters.staff } : {}),
        ...(filters.start_date || filters.end_date
          ? {
              academic_date: {
                ...(filters.start_date ? { gte: filters.start_date } : {}),
                ...(filters.end_date ? { lte: filters.end_date } : {}),
              },
            }
          : {}),
      },
      include: {
        class_section: { include: { course: { include: { department: true } } } },
        subject: { select: { code: true, name: true } },
        scheduled_staff: { include: { user: { select: { full_name: true } } } },
        marked_by_staff: { include: { user: { select: { full_name: true } } } },
        records: {
          include: {
            student_enrollment: {
              include: { student: { select: { registration_number: true, full_name: true } } },
            },
          },
        },
      },
      orderBy: [{ academic_date: "desc" }, { period_number: "asc" }],
    });

    const uniqueDates = Array.from(new Set(sessions.map((s) => s.academic_date)));
    const holidays = uniqueDates.length
      ? await prisma.holiday.findMany({
          where: {
            is_deleted: false,
            date: { in: uniqueDates },
            holiday_type: { not: "SPECIAL_WORKING_DAY" },
            ...(univArr ? { university_id: { in: univArr } } : {}),
          },
        })
      : [];

    const validSessions = sessions.filter((sess) => {
      const sessUnivId = sess.class_section.course.department.university_id;
      const sessDeptId = sess.class_section.course.department_id;
      const matchingHolidays = holidays.filter(
        (h) =>
          h.date === sess.academic_date &&
          h.university_id === sessUnivId &&
          (h.class_section_id === null || h.class_section_id === sess.class_section_id) &&
          (h.department_id === null || h.department_id === sessDeptId)
      );
      return !selectBlockingHoliday(matchingHolidays, sess.start_time);
    });

    if (reportType === "period_wise_attendance") {
      return {
        report_type: reportType,
        title: "Period-wise Attendance Report",
        columns: [
          "academic_date",
          "period",
          "class",
          "subject",
          "staff",
          "status",
          "total",
          "present",
          "absent",
          "od",
          "exempted",
          "attendance_pct",
        ],
        rows: validSessions.map((sess) => {
          const present = sess.records.filter((r) => r.status === "PRESENT").length;
          const absent = sess.records.filter((r) => r.status === "ABSENT").length;
          const od = sess.records.filter((r) => r.status === "OD").length;
          const exempted = sess.records.filter((r) => r.status === "EXEMPTED").length;
          const denom = present + od + absent;
          const pct = denom > 0 ? `${Math.round(((present + od) / denom) * 1000) / 10}%` : "N/A";
          return {
            academic_date: sess.academic_date,
            period: `P${sess.period_number} (${sess.start_time.slice(0, 5)}-${sess.end_time.slice(0, 5)})`,
            class: `${sess.class_section.course.code} ${sess.class_section.name}`,
            subject: `${sess.subject.code} - ${sess.subject.name}`,
            staff: sess.marked_by_staff?.user.full_name || sess.scheduled_staff.user.full_name,
            status: sess.status,
            total: sess.records.length,
            present,
            absent,
            od,
            exempted,
            attendance_pct: pct,
          };
        }),
      };
    }

    if (reportType === "absentees") {
      const rows: Array<Record<string, unknown>> = [];
      for (const sess of validSessions) {
        for (const r of sess.records) {
          if (r.status !== "ABSENT") continue;
          rows.push({
            academic_date: sess.academic_date,
            period: `P${sess.period_number}`,
            class: `${sess.class_section.course.code} ${sess.class_section.name}`,
            subject: `${sess.subject.code} - ${sess.subject.name}`,
            registration_number: r.student_enrollment.student.registration_number,
            student_name: r.student_enrollment.student.full_name,
            roll_number: r.student_enrollment.roll_number || "—",
            remarks: r.remarks || "—",
          });
        }
      }
      return {
        report_type: reportType,
        title: "Absentees Report",
        columns: [
          "academic_date",
          "period",
          "class",
          "subject",
          "registration_number",
          "student_name",
          "roll_number",
          "remarks",
        ],
        rows,
      };
    }

    const grouped = new Map<
      string,
      { sessions: number; present: number; absent: number; od: number; exempted: number }
    >();

    for (const sess of validSessions) {
      let key: string;
      if (reportType === "daily_attendance") {
        key = sess.academic_date;
      } else if (reportType === "weekly_attendance") {
        const dt = new Date(`${sess.academic_date}T00:00:00Z`);
        const dow = dt.getUTCDay();
        const mondayOffset = dow === 0 ? -6 : 1 - dow;
        dt.setUTCDate(dt.getUTCDate() + mondayOffset);
        key = `Week of ${dt.toISOString().slice(0, 10)}`;
      } else if (reportType === "monthly_attendance") {
        key = sess.academic_date.slice(0, 7);
      } else {
        key = `${sess.scheduled_staff.employee_code} - ${sess.scheduled_staff.user.full_name}`;
      }
      const bucket = grouped.get(key) ?? {
        sessions: 0,
        present: 0,
        absent: 0,
        od: 0,
        exempted: 0,
      };
      bucket.sessions += 1;
      for (const rec of sess.records) {
        if (rec.status === "PRESENT") bucket.present += 1;
        else if (rec.status === "ABSENT") bucket.absent += 1;
        else if (rec.status === "OD") bucket.od += 1;
        else if (rec.status === "EXEMPTED") bucket.exempted += 1;
      }
      grouped.set(key, bucket);
    }

    const rows = Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([group, counts]) => ({ group, ...counts }));

    return {
      report_type: reportType,
      title: `${reportType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} Report`,
      columns: ["group", "sessions", "present", "absent", "od", "exempted"],
      rows,
    };
  }

  // Student / Class / Subject / Semester / Eligibility / Defaulters / Attendance Internal Marks reports
  let assignedClassIds: string[] | null = null;
  if (isStaffOnly) {
    const assigns = await prisma.staffSubjectAssignment.findMany({
      where: {
        staff: { user_id: user.id, is_active: true, is_deleted: false },
        ...(filters.subject ? { subject_id: filters.subject } : {}),
        is_active: true,
        is_deleted: false,
      },
      select: { class_section_id: true },
    });
    assignedClassIds = Array.from(new Set(assigns.map((a) => a.class_section_id)));
  }

  const limit = Math.min(2000, Math.max(1, Number(filters.limit) || 1000));
  const enrollments = await prisma.studentEnrollment.findMany({
    where: {
      status: { in: ["ACTIVE", "PROMOTED"] },
      is_deleted: false,
      ...(assignedClassIds ? { class_section_id: { in: assignedClassIds } } : {}),
      student: {
        is_deleted: false,
        ...(univArr ? { university_id: { in: univArr } } : {}),
        ...(deptArr ? { department_id: { in: deptArr } } : {}),
        ...(filters.department ? { department_id: filters.department } : {}),
      },
      ...(filters.academic_year ? { academic_year_id: filters.academic_year } : {}),
      ...(filters.semester ? { semester_id: filters.semester } : {}),
      ...(filters.class_section ? { class_section_id: filters.class_section } : {}),
      ...(filters.student ? { student_id: filters.student } : {}),
    },
    include: {
      student: true,
      course: { include: { department: true } },
      class_section: { include: { semester: true } },
    },
    orderBy: [{ roll_number: "asc" }, { student: { registration_number: "asc" } }],
    take: limit,
  });

  const byClass = new Map<string, typeof enrollments>();
  for (const enr of enrollments) {
    const arr = byClass.get(enr.class_section_id) ?? [];
    arr.push(enr);
    byClass.set(enr.class_section_id, arr);
  }

  const metricsByEnr: Record<string, Awaited<ReturnType<typeof calculateBulkAttendanceMetrics>>[string]> =
    {};

  for (const clsEnrs of byClass.values()) {
    const sample = clsEnrs[0]!;
    const rv = await resolveRuleVersion({
      classSectionId: sample.class_section_id,
      courseId: sample.course_id,
      semesterId: sample.semester_id,
      academicYearId: sample.academic_year_id,
      subjectId: filters.subject || null,
      universityId: sample.course.department.university_id,
    });
    const batch = await calculateBulkAttendanceMetrics({
      enrollmentIds: clsEnrs.map((e) => e.id),
      classSectionId: sample.class_section_id,
      universityId: sample.course.department.university_id,
      departmentId: sample.course.department_id,
      subjectId: filters.subject || null,
      ruleVersion: rv,
      startDate: filters.start_date || null,
      endDate: filters.end_date || null,
    });
    Object.assign(metricsByEnr, batch);
  }

  const defaultersOnly = reportType === "defaulters" || filters.defaulters_only === "true";
  const rows = enrollments
    .map((enr) => {
      const m = metricsByEnr[enr.id]!;
      return {
        enrollment_status: enr.status,
        registration_number: enr.student.registration_number,
        student_name: enr.student.full_name,
        class: `${enr.course.code} ${enr.class_section.name}`,
        attended: m.eligible_attended,
        conducted: m.eligible_conducted,
        pending: m.counts.pending,
        cancelled_excluded: m.counts.cancelled_excluded,
        holiday_excluded: m.counts.holiday_excluded,
        attendance_percentage: m.attendance_percentage ?? "N/A",
        eligible:
          m.is_eligible === true ? "Eligible" : m.is_eligible === false ? "Shortage" : "N/A",
        is_eligible: m.is_eligible,
        attendance_internal_marks: m.attendance_internal_marks,
      };
    })
    .filter((r) => !defaultersOnly || r.is_eligible === false)
    .map(({ is_eligible: _ignored, ...rest }) => rest);

  return {
    report_type: reportType,
    title: `${reportType.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} Report`,
    columns: [
      "registration_number",
      "student_name",
      "class",
      "attended",
      "conducted",
      "pending",
      "cancelled_excluded",
      "holiday_excluded",
      "attendance_percentage",
      "eligible",
      "attendance_internal_marks",
    ],
    rows,
  };
}
