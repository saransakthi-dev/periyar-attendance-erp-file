# API Documentation

Base URL prefix: `/api/v1`  
Authentication: HTTP-only `session_id` + `csrftoken` cookies (double-submit `X-CSRFToken` header on mutations) OR `Authorization: Bearer <access_token>`.

## 1. Health Probes
- `GET /api/v1/health/live/` — Liveness check (`{ status: "ok" }`)
- `GET /api/v1/health/ready/` — Readiness check with DB `SELECT 1` probe

## 2. Authentication & Accounts (`/api/v1/auth`)
- `POST /api/v1/auth/login/` — Sign in by username or email + password (case-insensitive)
- `POST /api/v1/auth/logout/` — Revoke active session & clear cookies
- `GET /api/v1/auth/me/` — Current authenticated user & role assignments
- `POST /api/v1/auth/change-password/` — Update own password
- `POST /api/v1/auth/token/` / `/refresh/` / `/blacklist/` — JWT token lifecycle
- `GET /api/v1/auth/users/` — Admin list of users (`SUPER_ADMIN`, `UNIVERSITY_ADMIN`)
- `POST /api/v1/auth/users/:pk/reset-password/` — Admin password reset + unlock + token revocation

## 3. Master Setup (`/api/v1/universities`, `/departments`, `/academic-years`, `/courses`, `/semesters`, `/classes`)
- **Universities**: `GET /`, `POST /`, `PATCH /:pk/`, `DELETE /:pk/` (`?is_active`, `?search`, `409 Conflict` delete reference guard)
- **Departments**: `GET /`, `POST /`, `PATCH /:pk/`, `DELETE /:pk/` (`?university`, `?is_active`, `?search`, `409 Conflict` guard)
- **Academic Years**: `GET /academic-years/`, `POST /academic-years/`, `PATCH /academic-years/:pk/`
- **Courses**: `GET /courses/`, `POST /courses/`, `PATCH /courses/:pk/`, `DELETE /courses/:pk/` (`409` guard)
- **Semesters**: `GET /semesters/`, `POST /semesters/`, `PATCH /semesters/:pk/`
- **Class Sections**: `GET /classes/`, `POST /classes/`, `PATCH /classes/:pk/`, `DELETE /classes/:pk/` (`409` guard)

## 4. Staff Management (`/api/v1/staff`)
- `GET /api/v1/staff/` — Paginated directory (`?department`, `?role`, `?is_active`, `?search`)
- `GET /api/v1/staff/:pk/` — Staff details with assigned subjects and timetable sessions
- `POST /api/v1/staff/` — Atomic creation (`User` + `StaffProfile` + `RoleAssignment`) with active department/university validation and field-level duplicate checks (`username`, `email`, `employee_code`)
- `PATCH /api/v1/staff/:pk/` — Update staff profile fields and `is_active` status
- `GET /api/v1/staff/colleagues/` — Active department colleague list for substitution proposals

## 5. Students & Excel Import (`/api/v1/students`, `/api/v1/imports`)
- `GET /api/v1/students/` — Role-scoped student roster (`?department`, `?class_section`, `?search`)
- `POST /api/v1/students/` — Enroll student + auto-generate QR token
- `GET /POST/DELETE /api/v1/students/custom-fields/` — Dynamic student metadata fields
- `GET /POST/review /api/v1/students/enrollment-requests/` — Staff-submitted enrollment requests
- `POST /api/v1/students/promote/` — Bulk promotion across semesters
- `POST /api/v1/imports/preview/`, `/commit/` — Validated Excel bulk student import

## 6. Subjects & Timetable (`/api/v1/subjects`, `/staff-assignments`, `/timetable`)
- `GET /POST/PATCH /api/v1/subjects/` & `/api/v1/staff-assignments/` (`DELETE /:pk/`)
- `GET /POST /api/v1/timetable/period-templates/`
- `GET /POST /api/v1/timetable/versions/`, `/versions/:pk/publish/`, `/versions/:pk/clone/`
- `POST /PATCH /DELETE /api/v1/timetable/sessions/` — Validates teacher/class/time conflicts
- `GET /api/v1/timetable/my-schedule/`, `/todays-effective-sessions/`
- `GET /POST/DELETE /api/v1/timetable/saturday-overrides/`

## 7. Attendance & Corrections (`/api/v1/attendance`)
- `GET /api/v1/attendance/sessions/` (`?course`, `?semester`, `?class_section`, `?subject`, `?status`, `?start_date`, `?end_date`, `?period_number`, `?staff`)
- `GET /api/v1/attendance/sessions/:pk/`
- `POST /api/v1/attendance/sessions/open/` & `/open-extra/`
- `POST /api/v1/attendance/sessions/:pk/scan-qr/` — Verifies enrollment & marks PRESENT/OD
- `POST /api/v1/attendance/sessions/:pk/save-draft/` — Saves partial checkbox/OD draft (`PENDING`)
- `POST /api/v1/attendance/sessions/:pk/submit/` — Transactional submit + optional immediate `LOCKED`
- `POST /api/v1/attendance/sessions/:pk/correct/` & `/cancel/` — Admin audited operations
- `GET /POST /api/v1/attendance/correction-requests/` & `POST /correction-requests/:pk/review/` — Staff request -> Admin Approve/Reject workflow logging `AttendanceCorrectionLog` + `AuditLog` + user notifications

## 8. Leaves, Holidays, Substitutions, Rules, Assessments, Reports & Notifications
- `GET /POST /api/v1/holidays/`, `/leaves/`, `/leaves/:pk/review/`
- `GET /POST /api/v1/substitutions/`, `/substitutions/:pk/review/`
- `GET /POST /api/v1/rules/`, `/versions/`, `/assignments/`
- `GET /POST /api/v1/assessments/cycles/`, `/marks/`, `/correct/`, `/finalize/`, `/recalculate/`
- `GET /api/v1/reports/dashboard/` (role-scoped Admin/Staff KPIs & charts), `/generate/`, `/export/?export_format=csv|xlsx|pdf`
- `GET /api/v1/audit-logs/` (`?action`, `?entity_type`, `?page`)
- `GET /PATCH /api/v1/notifications/`, `/unread-count/`, `/:pk/read/`, `/mark-all-read/`
