# Periyar University Smart Attendance — Admin User Guide

## 1. Initial Login & Dashboard Overview

1. Navigate to `/login` and enter your authorized administrator username or email and password.
2. The **University Administration Dashboard** displays live database-backed metrics:
   - Total Students, Total Teaching Staff, Total Departments, Total Courses, Total Subjects, Active Classes
   - Today's Scheduled Sessions, Completed vs Pending Sessions, Present/Absent counts (with both student-period records and unique student breakdown), and Overall Attendance %
   - Pending Leave, Substitution, Correction, and Enrollment Request counters
   - Interactive Daily / Weekly / Monthly Attendance Trend charts, Class-wise & Subject-wise bar charts, Shortage distribution (`<65%`, `65-75%`, `75%+`), Today's Timetable, Low Attendance Alerts (`<75%`), Upcoming Holidays, and Quick Actions.

## 2. Initial Master Setup (First-Run Prerequisite Chain)

If the database contains no Universities or Departments, **Academics Setup** (`/academics`) and **Staff Directory** (`/staff`) guide you with clear setup notices and disabled-button explanations rather than silently disabling buttons:

1. **Create University**: Name, Code, Timezone (`Asia/Kolkata`), Address, Contact Email.
2. **Create Department**: Linked to active University. (Single active universities are auto-selected.)
3. **Create Course**: Linked to active Department.
4. **Create Academic Year**: Mark `is_current` if active term.
5. **Create Semester**: Linked to Academic Year with valid date boundaries.
6. **Create Class Section**: Linked to Course + Semester + optional Room Code.

You can search, edit, and activate/deactivate Universities, Departments, Courses, Academic Years, Semesters, and Class Sections from `/academics`. Deletion is blocked with `409 Conflict` if child records exist.

## 3. Staff Management (`/staff`)

- **Add Staff Account**: Choose Department (auto-selected if one active department exists; Super Admin can inline-create a department if none exist), enter Full Name, Username, Employee Code, Email, Contact Number, Designation, Role (`TEACHING_STAFF` or `DEPARTMENT_ADMIN`), Initial Password (min 10 characters), and Confirm Password.
- Creation is **atomic** (`User` + `StaffProfile` + `RoleAssignment` inside one Prisma transaction).
- Filter directory by search query (debounced), department, or role; view profile details (including assigned subjects & classes), edit staff details, activate/deactivate accounts, or reset passwords (revoking active tokens).

## 4. Students & Bulk Import (`/students`, `/students/import`)

- **Manual Enrollment**: Select Class Section, enter Register Number, Full Name, optional Roll Number / Email / Contact / Guardian Name / Dynamic Custom Fields. QR payloads are automatically generated.
- **Excel Import Wizard**: Download sample template, upload `.xlsx`/`.xls`/`.csv`, map columns, validate duplicates & missing fields in preview, and commit valid rows transactionally.
- **Promotion**: Select active enrollments and promote cleanly to target semester/class while preserving master student QR identity.

## 5. Subjects, Allocations & Timetable (`/subjects`, `/timetable`)

- Create Subjects (`THEORY` / `PRACTICAL` / `CONFIGURABLE`) with `max_internal_marks` and assign Teaching Staff to Class Section + Subject.
- Configure **Period Templates** (default 6 daily periods with break flags & timings).
- Build a `DRAFT` Timetable Version inside the Mon–Fri/Sat grid (duplicate staff/class/timing conflicts are rejected by backend validation), then **Publish**.

## 6. Monitoring Attendance, Corrections, Leaves & Reports

- **Attendance Corrections Queue** (`/attendance`): Review `PENDING` correction requests submitted by Teaching Staff, inspect previous vs requested statuses and reason, and click **Approve** or **Reject**. Approvals atomically update student attendance records, record `AttendanceCorrectionLog`, write `AuditLog`, and notify the requesting staff member.
- **Leaves & Holidays** (`/leaves`): Approve or reject staff leave requests and substitute coverage assignments; declare University/Department/Class Full-Day, Half-Day, or Special Working Day overrides.
- **Reports & Exports** (`/reports`) & **Audit Logs** (`/audit-logs`): Generate Daily, Weekly, Monthly, Semester, Student, Subject, Class, Staff, Shortage, Correction, Leave, and Internal Assessment reports with **Print Preview**, **CSV**, **Excel (XLSX)**, and **PDF** exports.
