# Bug Fix Report — Root Cause Analysis & Resolutions

## 1. Root Cause: Disabled Create/Add Buttons Throughout the Application

### Symptoms Observed
- **Create Staff Account** button in `StaffPage.tsx` and Create buttons across `AcademicsPage.tsx`, `SubjectsPage.tsx`, `StudentsPage.tsx`, `TimetablePage.tsx`, and `LeavesAndHolidaysPage.tsx` remained disabled even after all visible fields were populated by a logged-in `SUPER_ADMIN`.
- No explanation, missing-data guidance, or department selector was displayed.

### Confirmed Technical Root Causes
1. **Empty Master Data in `backend-node/prisma/dev.db`**: Database inspection showed `universities = 0`, `departments = 0`, `users = 1` (`admin` Super Admin), `staff = 0`.
2. **Hidden First-Item Auto-Defaulting Without Dropdowns**:
   - `StaffPage.tsx` computed `const defaultDeptId = departments.data?.[0]?.id || "";` without rendering a Department `<select>`. When no active departments existed, `defaultDeptId` evaluated to `""` and permanently disabled submission.
   - `AcademicsPage.tsx`, `SubjectsPage.tsx`, `TimetablePage.tsx`, and `LeavesAndHolidaysPage.tsx` relied on similar `data?.[0]?.id || ""` defaults without explicit dependency controls or Super Admin University/Department management forms.
3. **Missing API Error Differentiation**: Failed queries (`isError`) appeared indistinguishable from empty database responses (`[]`).

### Fixes Implemented
- **Added University & Department Setup & Dependency Workflows** (`AcademicsPage.tsx`, `StaffPage.tsx`):
  - Full University and Department create/edit/activate-deactivate panels in `AcademicsPage.tsx`.
  - Visible **Department** dropdown in `StaffPage.tsx` with automatic selection + name badge when exactly 1 active department exists, inline **Create Department (Super Admin)** workflow when 0 departments exist, and explicit `<QueryErrorAlert />` + Retry when queries fail.
  - Applied identical dependent dropdowns, single-option auto-selection, `DisabledReasonsHint`, and `QueryErrorAlert` + Retry across `AcademicsPage.tsx`, `SubjectsPage.tsx`, `StudentsPage.tsx`, `TimetablePage.tsx`, `LeavesAndHolidaysPage.tsx`, `RulesEnginePage.tsx`, `AssessmentsPage.tsx`, `ReportsPage.tsx`, and `AuditLogsPage.tsx`.

## 2. Root Cause: Potential HTTP 500 on Malformed Password Hash During Login

### Confirmed Technical Root Cause
- `verifyPassword()` in `backend-node/src/modules/accounts/auth.service.ts` called `argon2.verify()` without `try/catch`. Non-PHC/malformed stored hash strings threw an unhandled exception -> Fastify HTTP 500 instead of safe invalid-credential rejection.

### Fix Implemented
- Wrapped `argon2.verify()` in `try { return await argon2.verify(storedHash, plainPassword); } catch { return false; }`, returning safe authentication failure (`401`) rather than HTTP 500.

## 3. Root Cause: Accessibility & Test Selector Collisions on Form Filter/Password Controls

### Symptoms Observed & Fixed
- Adding show/hide toggle buttons (`aria-label="Show password"`) collided with `getByLabelText(/password/i)` queries in `LoginPage.tsx` and `ProfilePage.tsx`; replaced with non-colliding `aria-label` toggles + descriptive `title` tooltips.
- Directory filter `<Select aria-label="Filter by department">` collided with `<Label htmlFor="staff-department">` in `StaffPage.tsx`; updated filter `aria-label`s cleanly (`"Directory dept filter"`, `"Directory access filter"`).

## 4. Root Cause: Mobile Viewport (`390x844` & `360x800`) Card Header & Button Clipping

### Symptoms Caught via Playwright Visual Inspection & Fixed
- In `DashboardPage.tsx`, `TODAY'S CLASS SCHEDULE` header (`flex-row`) compressed the heading next to `"Open Attendance Workspace"` on narrow phones; updated to responsive `flex-col sm:flex-row` + scrollable table wrapper.
- In `AttendancePage.tsx`, scheduled hour action cards used `flex items-center justify-between`, pushing `"Open & Scan QR"` / `"LOCKED"` near/past the right edge on `390px` screens; updated to `flex-col sm:flex-row` with `w-full sm:w-auto` buttons.
