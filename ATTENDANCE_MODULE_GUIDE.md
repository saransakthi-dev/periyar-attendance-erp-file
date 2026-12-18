# Periyar University Academic & Attendance ERP — Attendance Module Guide

## 1. Root Cause Analysis (Why "Today's Periods" Showed Zero & Attendance Flows Were Incomplete)

1. **Unpublished Draft Timetable & Day Mismatch**: In `dev.db`, the existing `TimetableVersion` remained in `"DRAFT"` status (never published), and only contained slots on Monday Period 1 and Tuesday Period 2 (none on Thursday `2026-12-17` or for the second staff account), while `TimetableConfiguration` and `PeriodTemplate` rows were not configured.
2. **Semester Date Window**: `Semester 1` in `dev.db` had `start_date = 2026-12-21` and `end_date = 2026-12-30`, meaning `2026-12-17` fell outside the active semester window. `reports.service.ts` (`getDashboardSummary`) previously omitted semester boundary diagnostics, making valid omissions look like zero periods without explanation.
3. **Frontend Workspace & Timetable Gaps**: `TimetablePage.tsx` hardcoded 6 periods instead of reading dynamic `PeriodTemplate` and `TimetableConfiguration` working days cleanly, and `AttendancePage.tsx` lacked debounced draft autosave with optimistic version (`version`) reconciliation, `marking_method` preservation, Admin prerequisite diagnostics, a dynamic period matrix, and Admin monitoring.

## 2. Period-Wise Independent Attendance Lifecycle

Every scheduled period occurrence `(class_section_id, academic_date, period_number)` creates and manages its own independent `AttendanceSession` and `StudentAttendance` rows:

| Session State | UI Badge | Staff Action | Editing / Correction Rules |
| :--- | :--- | :--- | :--- |
| Not Opened | `Available` / `Upcoming` | `Open & Scan QR` / `Start Attendance` | Opens or resumes period session with active eligible students. |
| `PENDING` | `In Progress / Draft` | `Continue Attendance` | Draft editable; supports debounced autosave and manual `Save Draft`. Unchecked ordinary students remain `PENDING` until submission. |
| `SUBMITTED` | `Submitted` | `View Attendance` / `Request Correction` | Submitted counts update dashboards, history matrix, and reports. |
| `LOCKED` | `Locked` | `LOCKED` / `View / Correct` | Read-only for Teaching Staff. Staff submit `AttendanceCorrectionRequest`; Admins review/approve/reject with full `AttendanceCorrectionLog` audit trail. |
| `CANCELLED` | `Cancelled` | View Only | Excluded from conducted class denominators and attendance percentage calculations. |

## 3. Navigation Entry Points

All 6 entry points route into the unified Attendance Workspace ([AttendancePage.tsx](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/frontend/src/pages/AttendancePage.tsx)):
- Staff Sidebar → **Mark Attendance** (`/attendance`) & **Attendance History** (`/attendance?view=history`)
- Staff Dashboard → **Open Attendance Workspace** & **Mark Attendance** (`/attendance?timetable_session=...&date=...`)
- Today's Class Schedule → **Mark Attendance** / **Continue Attendance** / **View Attendance**
- My Timetable → **Mark Attendance**
- My Classes → **Take Attendance**

Deep links automatically preselect Course, Subject, Class Section, and Period when opened.

## 4. Synchronized Manual Checkbox + QR Attendance

- **Single Session Source of Truth**: Both **Manual Checkbox Attendance** (default tab) and **QR Scanner Attendance** operate on the same `AttendanceSession`, `version`, and `StudentAttendance` rows.
- **No Lost Updates**:
  - Manual checkbox toggles maintain `dirtyEnrollmentsRef` and trigger serialized 1500ms debounced autosaves with `expected_version`.
  - QR scans update `statusMap` and `methodMap` (`"QR"`) for the scanned enrollment without overwriting unsaved manual edits in memory.
  - Concurrent updates returning `409 Conflict` automatically fetch and merge the latest server state while keeping unsaved local checkbox edits.
- **Protected Statuses**: `OD` and `EXEMPTED` rows cannot be overwritten by bulk checkbox buttons (`Select All Present`, `Select Visible Students`, `Clear Selection`) or QR scans.

## 5. History, Daily Period Matrix & Admin Monitoring

- **Attendance History & Saved Drafts** ([AttendanceHistoryPanel.tsx](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/frontend/src/features/attendance/AttendanceHistoryPanel.tsx)): Filters by date range, class, subject, period number, status, and student registration number; exports PDF and Excel; displays a dynamic **Period-wise Daily Attendance Matrix** (`P`, `A`, `OD`, `EX`, `-`) built from configured periods.
- **Admin Monitoring** ([AdminMonitoringPanel.tsx](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/frontend/src/features/attendance/AdminMonitoringPanel.tsx)): Tracks Scheduled, Conducted, Submitted, Pending, Cancelled, Present/Absent records, Low-Attendance Alerts (`<75%`), scheduled vs. substitute staff, marking method breakdown (`QR` / `MANUAL` / `AUTHORIZED_CORRECTION`), and session inspection.
- **Reports** ([reports.service.ts](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/backend-node/src/modules/reports/reports.service.ts)): Includes `daily_attendance`, `weekly_attendance`, `monthly_attendance`, `period_wise_attendance`, `absentees`, `defaulters`, and Internal Assessment integration.
