# Project Features — Periyar University Smart Attendance & Academic Management System

## 1. Architecture & UI/UX Design
- Modular Monolith Backend: Node.js + Fastify 5 + TypeScript + Prisma ORM (SQLite dev / PostgreSQL production).
- Modern Academic Frontend: React 18 + TypeScript + Vite + Tailwind CSS + TanStack React Query + React Hook Form + Zod + Recharts + Lucide Icons.
- Cohesive University ERP Palette (`#0F172A` Primary Navy, `#2563EB` Royal Blue, `#F8FAFC` Background, semantic status tokens `#16A34A` Success, `#DC2626` Danger, `#D97706` Warning, `#7C3AED` OD Purple).
- Collapsible sidebar, role-tailored navigation (`SUPER_ADMIN` / `UNIVERSITY_ADMIN` / `DEPARTMENT_ADMIN` vs 13-item `TEACHING_STAFF` portal), breadcrumb header, profile & unread notification menus, mobile hamburger drawer, and zero horizontal page overflow across desktop (`1920x1080`, `1366x768`), tablet (`768x1024`), and mobile (`390x844`, `360x800`).

## 2. Authentication, RBAC & Security
- Argon2id password hashing with malformed-hash fallback error safety (`try/catch` preventing HTTP 500 on auth checks).
- Dual Cookie + CSRF session auth + JWT Bearer tokens with rotation & token blacklisting.
- Case-insensitive username or email sign-in, password visibility toggles, unauthorized access page (`/unauthorized`), query cache clear on account switch/logout, and account lockout protection.
- Strict backend multi-tenant university/department/staff scoping and audit logging on sensitive actions.

## 3. Master Setup & Prerequisite Handling
- Complete CRUD & activation toggles for Universities, Departments, Academic Years, Courses, Semesters, Class Sections, Period Templates, Holidays, and Rules.
- Inline Super Admin department setup workflow directly from `/staff` and `/academics`, single-option auto-selection, contextual disabled-button reasons (`DisabledReasonsHint`), and retryable API error banners (`QueryErrorAlert`).
- Referential delete guards (`409 Conflict`) preventing orphaned master records.

## 4. Staff, Student & Subject Management
- **Staff Directory**: Atomic `User` + `StaffProfile` + `RoleAssignment` creation, confirm password, contact number, debounced search, department & role filters, detailed view modal, edit, activate/deactivate, password reset.
- **Student Management**: Scoped student roster with debounced search, profile detail modal, custom dynamic student fields, QR badge & batch printable QR sheets, Excel 12-step bulk import wizard, enrollment requests & class promotions.
- **Subjects & Timetable**: Subject creation (`THEORY`/`PRACTICAL`/`CONFIGURABLE`), staff-class-subject mapping, 6-period weekly interactive grid builder, conflict prevention (staff double-booking, class overlap), Saturday overrides, and personal weekly schedule view.

## 5. Checkbox-Based Attendance + QR Integration
- Dual-mode attendance workspace (Manual Checkbox default + Camera/USB QR Attendance) backed by the same `AttendanceSession` and real-time `statusMap`.
- Select All Present, Clear Selection, search & status filters (`All`, `Present`, `Absent`, `Unmarked`, `OD / Exempted`) with zero selection loss.
- Non-double-counted live KPIs, sticky submission bar, `Save Draft` endpoint, confirmation modal displaying exact absent student list & all-absent safeguard, transactional submission & locking, and full Staff-to-Admin Correction Request workflow with `AttendanceCorrectionLog` audit trail.

## 6. Leaves, Substitutions, Internal Assessment & Reports
- Leave application & approval workflow, substitute allocation & authorization enforcement for substitute attendance sessions.
- Configurable Academic Rules Engine (`RulesEnginePage`), Best-of-Two / Best-of-One / Model Exam internal assessment calculations (`AssessmentsPage`), and Reports Explorer (`ReportsPage`) with Print Preview letterhead and CSV/XLSX/PDF exports.
