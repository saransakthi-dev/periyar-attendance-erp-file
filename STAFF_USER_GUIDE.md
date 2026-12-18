# Periyar University Smart Attendance — Teaching Staff User Guide

## 1. Signing In & Staff Workspace

1. Log in at `/login` with the username or email and password created by your administrator.
2. You are taken to the **Teaching Staff Workspace** (`/dashboard`), displaying:
   - Personalized greeting, Employee Code, Designation, Department, current date, and live IST clock
   - Compact statistics cards (`My Classes`, `My Subjects`, `Today's Periods`, `Completed Attendance`, `Pending Attendance`)
   - **TODAY'S CLASS SCHEDULE**: Shows every assigned (or approved substitute) period with status badges (`Available`, `In Progress`, `Completed`, `Pending Correction / Draft`, `Cancelled`) and contextual actions (`Mark Attendance`, `Continue Attendance`, `View Students`).
   - If no subjects/classes have been assigned yet, a clear message directs you to contact your department administrator.

## 2. Role-Specific Navigation Sidebar

- **Dashboard** (`/dashboard`): Daily schedule, stats, recent activity, holidays, notifications.
- **My Classes** (`/timetable?view=classes`): Assigned classes/subjects with quick links to students and attendance.
- **My Students** (`/students`): Read/request view strictly scoped to students enrolled in your assigned classes, including Student Profile modal and QR codes.
- **My Subjects** (`/subjects`): Your allocated subjects and classes.
- **My Timetable** (`/timetable`): Your weekly teaching timetable grid (plus approved substitute duties).
- **Mark Attendance** (`/attendance`): Manual Checkbox Attendance (default) & optional QR scanning.
- **Attendance History** (`/attendance?view=history`): Filter past sessions by date range, class, subject, or status and submit correction requests.
- **Leave and Substitution** (`/leaves`): Apply for leave and propose/track substitute coverage.
- **Internal Assessment** (`/assessments`): Enter and manage test marks within permitted cycles.
- **My Reports** (`/reports`): Generate and print/export scoped attendance and assessment reports.
- **Notifications** (`/notifications`) & **My Profile** (`/profile`): View system notifications and update your password.

## 3. Taking Attendance (Manual Checkbox — Default + Optional QR)

1. From **Dashboard** (`Mark Attendance`) or `/attendance`, pick your scheduled hour (`Open & Scan QR` / `Continue Attendance`).
2. **Enrolled Roster**: All active enrolled students load automatically. Fresh sessions start students unchecked (`Unmarked`).
3. **Mark Present**:
   - Check individual student checkboxes (or click anywhere on an ordinary student row).
   - Use **Select All Present** / **Clear Selection** for bulk actions (OD and Exempted statuses are automatically preserved and protected).
   - Search by name, register number, or roll number, and filter (`Show All`, `Filter Present`, `Filter Absent`, `Filter Unmarked`, `OD / Exempted`) — **all selections remain preserved** across search/filter changes and mode switches.
   - Optionally switch to **QR Code Attendance** to use the camera scanner or USB barcode/QR input; valid scans mark the student `PRESENT` and update the checkbox live.
4. **Live Sticky Bar & Submission**:
   - Review real-time counts (`Total`, `Present`, `Absent on Submit`, `Unmarked`, `OD`, `Exempted`, `Attendance %`).
   - Click **Save Draft** to persist work without locking, or **Review & Submit Attendance** to open the Confirmation Modal showing the exact absent roster.
   - If all ordinary students will be marked `ABSENT`, an explicit safety confirmation checkbox is required.
   - Click **Confirm and Submit** to save all records transactionally and lock the session.

## 4. Requesting Attendance Corrections

Locked/submitted sessions cannot be overwritten directly by Teaching Staff:
1. Open the submitted session from **Attendance History**.
2. Change the status selector on affected student rows, enter a **Correction Reason** (minimum 3 characters), and click **Submit Correction Request**.
3. An authorized administrator reviews and approves/rejects the request; approved changes update records and preserve full correction audit history.
