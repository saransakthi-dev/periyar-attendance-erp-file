# Attendance Module Verification & Test Report

**Verification Date**: 2026-12-17  
**Target Databases**: Isolated SQLite test databases (`backend-node/prisma/test.db` for Vitest integration suite, temporary `e2e_playwright.db` removed after Playwright run). Existing `dev.db` academic data was preserved without destructive resets (`dev.db.backup-20261217` created prior to non-destructive schema sync).

## Summary Table

| Module | Total | Passed | Failed | Blocked | Not Run |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Backend TypeScript Check (`tsc --noEmit`) & Build (`tsc`) | 2 | 2 | 0 | 0 | 0 |
| Backend Vitest Integration Suite (All 8 Test Files) | 22 | 22 | 0 | 0 | 0 |
| └─ Period-wise Manual & QR End-to-End Suite (Test Cases 1–9) | 2 | 2 | 0 | 0 | 0 |
| └─ Existing Regression Suites (Auth, Academics, Timetable, Checkbox, Phase 7, Staff, Setup) | 20 | 20 | 0 | 0 | 0 |
| Frontend TypeScript + Vite Production Build (`tsc -b && vite build`) | 1 | 1 | 0 | 0 | 0 |
| Frontend Vitest Unit Suite (9 Test Files) | 17 | 17 | 0 | 0 | 0 |
| Playwright Browser E2E — Desktop Chrome (`app.spec.ts` + `attendance_complete.spec.ts`) | 3 | 3 | 0 | 0 | 0 |
| Playwright Browser E2E — Mobile Chrome (`app.spec.ts`) | 2 | 2 | 0 | 0 | 0 |
| Playwright Legacy Spec (`scenarios_and_responsive.spec.ts`) | 1 | 0 | 0 | 0 | 1 |
| Physical Hardware Webcam / Mobile Camera Scan Test (HTTPS) | 1 | 0 | 0 | 1 | 0 |

## Detailed Observed Test Execution Results

1. **Backend (`backend-node`: `npm run typecheck && npm run build && npm test`)**:
   - **Result**: Exit code `0` — **8/8 files passed, 22/22 tests passed** against `test.db`.
   - Covered in [attendance_e2e_module.test.ts](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/backend-node/tests/attendance_e2e_module.test.ts):
     - **Test Cases 1–3**: Admin setup (2 classes, 2 staff, 60 synthetic students, missing-QR backfill, 5 dynamic period templates, working days config, prerequisites check), natural numeric roll sort, draft save/reload, Period 1 submission (`56 PRESENT`, `4 ABSENT`, session `LOCKED`).
     - **Test Cases 4–6**: Period 2 independence, wrong-class QR rejection, invalid QR rejection, QR regeneration + `RevokedQrToken` enforcement, duplicate scan `"Attendance already marked."`, combined `40 QR + 16 MANUAL` (`56 PRESENT / 4 ABSENT`), Period 3 `60 PRESENT`, Period Matrix (`172 P`, `8 A`, `180` conducted cells across 5 configured period columns).
     - **Test Cases 7–8**: Admin monitoring KPIs/method breakdown, `absentees`, `period_wise_attendance` XLSX export, `weekly_attendance` PDF (`%PDF`) export, unauthorized staff locked correction `403`, correction request + Admin approval retaining `AttendanceCorrectionLog` history (`AUTHORIZED_CORRECTION`, updated monitoring counts `173 P / 7 A`).
     - **Test Case 9 (Negative & Policy)**: Missing timetable diagnostics, empty roster submit blocked (`400`), unassigned staff open blocked (`403`), optimistic version conflict (`409 Conflict`), protected `OD` QR overwrite blocked (`400`), double-submit blocked (`400`), cancelled period excluded from conducted totals, approved leave blocking scheduled staff while approved substitute accesses session, and `FULL_DAY` holiday blocking effective sessions.

2. **Frontend (`frontend`: `npm run build && npm test`)**:
   - **Result**: Exit code `0` — TypeScript + Vite build clean; **9/9 files passed, 17/17 unit tests passed**.
   - Verified 60-student checkbox workflow, header indeterminate checkbox, OD/EXEMPTED protection during bulk actions, Clear Selection confirmation, all-absent safety acknowledgment, manual Save Draft, Course/Subject/Hour filtering, and QR-to-Manual state synchronization.

3. **Playwright Browser & Responsive Suite**:
   - `desktop-chrome` (`app.spec.ts` + `attendance_complete.spec.ts`): **3/3 passed** (0 uncaught page errors) covering login/logout, Staff Dashboard to Period 1 draft + page reload recovery + submission, Period 2 mocked camera permission denial + mocked `MediaStream` canvas QR feed + duplicate/wrong-class rejection + combined manual checkbox sync + submission, History Period Matrix, Admin Monitoring, and responsive overflow checks across **1920x1080**, **1366x768**, **768x1024**, **390x844**, and **360x800**.
   - `mobile-chrome` (`app.spec.ts`): **2/2 passed**.

4. **Blocked / Not Run Limitations**:
   - **Physical Camera Hardware Test**: Blocked in headless/automated CI environment. Camera acquisition and `jsQR` frame decoding were verified using a mocked `navigator.mediaDevices.getUserMedia` `MediaStream` backed by an `<canvas>` rendering a real QR code PNG (`qrcode`), plus `NotAllowedError` permission-denied simulation. Physical rear/front mobile camera and torch controls require manual acceptance testing on real device hardware over HTTPS.
   - `scenarios_and_responsive.spec.ts`: Not run directly (its responsive and QR/manual workflows were superseded and expanded by `attendance_complete.spec.ts`).
