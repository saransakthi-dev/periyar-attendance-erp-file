# Manual Test Checklist — Periyar University Smart Attendance System

Run these steps locally using your browser (`http://localhost:5173`) against a clean/isolated database or authorized staging setup.

## A. Authentication & Role Security
- [ ] Visit `/login`: Periyar University logo, Royal Blue theme, username/email label, password visibility toggle render cleanly.
- [ ] Enter wrong password -> clear error alert shown (no HTTP 500 or stack trace).
- [ ] Sign in as `SUPER_ADMIN` -> lands on `/dashboard` (`University Administration Dashboard`).
- [ ] Reload browser (`F5`) -> authenticated session persists.
- [ ] Sign out -> returns to `/login`, session & query cache cleared.

## B. Academic Setup & Dependency Guidance
- [ ] On an empty database, navigate to `/academics` -> clear guidance prompts Super Admin to create University & Department first.
- [ ] Navigate to `/staff` when 0 departments exist -> clear message + **Create Department (Super Admin)** form available; `Create Staff Account` explains why it is disabled until required fields are met.
- [ ] Create University -> Department auto-selects it (single option) -> Course -> Academic Year -> Semester -> Class Section.
- [ ] Edit and toggle `Active/Inactive` on master records; verify deleting a University with child Departments is blocked (`409 Conflict`).

## C. Staff Creation & Login
- [ ] Create two Teaching Staff accounts via `/staff` (with valid Full Name, Employee Code, Username, Email, Contact Number, Department, Password >= 10 chars, Confirm Password).
- [ ] Attempt duplicate username/email/employee code -> field-level validation alert shown.
- [ ] View Staff Details modal -> verify assigned department, subjects, classes; test Edit & Activate/Deactivate toggle; test search + department/role filter.
- [ ] Log out Admin and log in as the newly created Teaching Staff -> login succeeds cleanly.

## D. Staff Workspace & Unauthorized Route Protection
- [ ] Verify Teaching Staff dashboard shows personalized greeting, employee code, designation, department, IST time, and 5 KPI cards.
- [ ] Verify sidebar displays the 13 Teaching Staff links (Dashboard, My Classes, My Students, My Subjects, My Timetable, Mark Attendance, Attendance History, Leave and Substitution, Internal Assessment, My Reports, Notifications, My Profile, Sign Out).
- [ ] Attempt direct URL navigation to `/users` or `/academics` -> `/unauthorized` view blocks access.

## E. Checkbox Attendance & QR Integration
- [ ] Open an assigned scheduled period (`Mark Attendance` / `Open & Scan QR`).
- [ ] Verify 60 enrolled synthetic students load cleanly unchecked (`Unmarked`).
- [ ] Click **Select All Present** -> counts update immediately to `Present: 60`, `Absent on Submit: 0`.
- [ ] Uncheck 4 students -> `Present: 56`, `Absent on Submit: 4`, percentage updates live without page refresh.
- [ ] Filter by `Filter Unmarked` and search by register number -> clear search -> verify all 56 selections remain intact.
- [ ] Click **Save Draft**, reload page, click **Continue Attendance** -> draft counts persist.
- [ ] Switch to **QR Code Attendance** -> scan valid QR / wrong-class QR -> valid student checks automatically; wrong-class QR rejects safely.
- [ ] Click **Review & Submit Attendance** -> verify Confirmation Modal shows total, present, absent (`4`), and the 4 student names; test **Clear Selection** confirmation safeguards all-absent submission with extra checkbox.
- [ ] Confirm submission -> session locks (`LOCKED`), browser refresh retains submitted counts, duplicate submission is blocked.

## F. Corrections, Leaves, Assessments, Reports & Responsiveness
- [ ] Teaching Staff submits Attendance Correction Request on locked session -> Admin approves -> verify status updates, `AttendanceCorrectionLog` records previous/new values, and Audit Log shows approval.
- [ ] Submit Leave Request -> Admin approves -> assign Substitute Staff -> verify substitute permission.
- [ ] Enter Internal Assessment marks within max limit -> test invalid marks `> max` rejection -> finalize cycle.
- [ ] Generate Report (`/reports`) -> verify Print Preview, CSV, Excel, and PDF exports.
- [ ] Resize viewport across `1920x1080`, `1366x768`, `768x1024`, `390x844`, `360x800` -> confirm hamburger drawer works cleanly and zero horizontal page scrollbar appears.
