# Test Report — Periyar University Smart Attendance & Academic Management System

All automated backend and frontend suites ran against isolated disposable SQLite test databases (`backend-node/prisma/test.db` for Vitest, and `e2e_isolated.db` in scratch for Playwright against dedicated ports `:8011` and `:5174`). The local development database (`backend-node/prisma/dev.db`) was preserved unmodified.

## 1. TypeScript & Production Build Checks

| Target | Command (`backend-node` / `frontend`) | Result | Duration |
| :--- | :--- | :--- | :--- |
| Backend Typecheck | `npm run typecheck` (`tsc --noEmit`) | Passed (exit 0) | < 10s |
| Backend Build | `npm run build` (`tsc`) | Passed (exit 0) | < 10s |
| Frontend Build | `npm run build` (`tsc -b && vite build`) | Passed (exit 0, 2407 modules transformed) | 5.89s |

## 2. Backend Vitest Integration & API Suite (`backend-node/prisma/test.db`)

Command: `cd backend-node; npm test` (`node scripts/setup-test-client.mjs && vitest run`)

| Test File | Tests | Passed | Failed | Duration | Coverage Highlights |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `tests/phase1_auth_security.test.ts` | 6 | 6 | 0 | 4.12s | Argon2id hashing, health probes, session cookies, CSRF, lockout, password change/reset, JWT rotation & blacklist, enrollment filters |
| `tests/phase2_3_academics_timetable.test.ts` | 3 | 3 | 0 | 1.90s | Student creation, promotion, 12-step Excel import & malicious file rejection, timetable lifecycle, conflicts & Saturday overrides |
| `tests/phase4_5_6_attendance_assessment_reports.test.ts` | 2 | 2 | 0 | 2.35s | Attendance open/submit/duplicate-block/correction audit, substitutes, holidays, Best-of-Two rules, CSV/XLSX/PDF reports |
| `tests/phase4_checkbox_corrections_reports.test.ts` | 1 | 1 | 0 | 1.80s | Master PATCH + `409` delete guards, staff details/edit/deactivate, 60-student checkbox submit+lock, wrong-class QR rejection, Staff correction request -> Admin approve, enriched Admin & Staff dashboards, AuditLog |
| `tests/phase7_logic_and_domain_fixes.test.ts` | 5 | 5 | 0 | 5.35s | Model exam Best-of-One sync, unexpected Saturday overrides, enrollment requests, JWT revocation, QR tokens |
| `tests/staff_creation.test.ts` | 2 | 2 | 0 | 1.64s | Active dept filter, inline dept link, atomic User+StaffProfile+RoleAssignment transaction, duplicate checks, Teaching Staff login |
| `tests/master_setup.test.ts` | 1 | 1 | 0 | 0.93s | Full 11-module `SUPER_ADMIN` workflow without pre-scoped university/department roles |
| **Total Backend** | **20** | **20** | **0** | **27.26s** | **7 test files passed (7)** |

## 3. Frontend Vitest & React Testing Library Suite

Command: `cd frontend; npm test` (`vitest run`)

| Test File | Tests | Passed | Failed | Duration | Coverage Highlights |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `src/features/auth/__tests__/LoginPage.test.tsx` | 3 | 3 | 0 | 0.90s | Validation errors, session login submit, server error alert |
| `src/features/imports/__tests__/StudentImportPage.test.tsx` | 1 | 1 | 0 | — | Workbook upload, custom column mapping, preview & commit |
| `src/pages/__tests__/AcademicsPage.test.tsx` | 2 | 2 | 0 | 1.84s | Empty DB Super Admin master setup guidance, API error retry banner |
| `src/pages/__tests__/StaffPage.test.tsx` | 3 | 3 | 0 | 4.02s | Single-dept auto-selection, inline Super Admin dept creation, API error retry & field-level duplicate handling |
| `src/pages/__tests__/StudentsPage.test.tsx` | 1 | 1 | 0 | 0.66s | Dynamic custom fields inside manual student entry |
| `src/pages/__tests__/TimetablePage.test.tsx` | 1 | 1 | 0 | — | 6-period weekly grid rendering & inline slot assignment |
| `src/pages/__tests__/AttendancePage.test.tsx` | 1 | 1 | 0 | 1.28s | Course-Subject-Hour scheduled filter & QR present marking |
| `src/pages/__tests__/AttendancePage.checkbox.test.tsx` | 2 | 2 | 0 | 3.66s | 60-student manual checkbox flow (Select All -> uncheck 4 -> search retains checkboxes -> modal -> submit), all-absent safeguard warning |
| `src/pages/__tests__/DashboardPage.test.tsx` | 2 | 2 | 0 | 0.58s | Teaching Staff personalized greeting, emp code/dept, Today's Class Schedule, empty-assignment message |
| **Total Frontend** | **16** | **16** | **0** | **10.52s** | **9 test files passed (9)** |

## 4. Playwright Browser E2E & Responsive Verification

Ran against an isolated seeded SQLite database (`e2e_isolated.db`, 60 synthetic students) on temporary ports `8011` (backend) and `5174` (Vite):

- **Passed**: 6 tests (`22.1s`, exit 0); 2 duplicate cross-project runs skipped by design (`test.skip(isMobile)` so stateful multi-user mutation & responsive viewport matrix run sequentially once).
- **Verified Flows**:
  - `e2e/app.spec.ts` (Desktop `1280x800` & Mobile Chrome `390x844`): Admin login, live dashboard, Students & Excel Import Wizard navigation, Sign Out, Teaching Staff workspace & hidden admin links.
  - `e2e/scenarios_and_responsive.spec.ts`: Negative wrong-password alert, Super Admin login & Admin dashboard (`60` students), Staff creation with auto-selected department (`Prof. Playwright Created`), Teaching Staff login, unauthorized `/users` access blocked (`/unauthorized` view), 60-student Checkbox Attendance (`Select All Present`, uncheck 4, search filter persistence, Review Modal showing 4 absent students, Confirm & Submit -> `LOCKED`, browser reload verified), Correction Request, Admin navigation to Reports & Exports, Leaves & Holidays, Internal Assessment, and Audit Logs.
- **Responsive Viewports Verified (`scrollWidth <= clientWidth`, screenshots inspected)**:
  - Desktop: `1920x1080`, `1366x768`
  - Tablet: `768x1024`
  - Mobile: `390x844`, `360x800`
