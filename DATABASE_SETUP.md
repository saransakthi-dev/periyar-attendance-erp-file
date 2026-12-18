# Database Setup & Migration Guide

The backend supports both **SQLite** (local development via `backend-node/prisma/schema.prisma`) and **PostgreSQL** (`backend-node/prisma/schema.postgresql.prisma` auto-generated via `npm.cmd run prisma:sync-pg`).

## 1. Schema Source of Truth

- **Primary schema**: `backend-node/prisma/schema.prisma` (SQLite datasource `env("DATABASE_URL")`)
- **PostgreSQL sync**: Running `npm.cmd run prisma:sync-pg` inside `backend-node` rewrites the datasource block to `postgresql` in `backend-node/prisma/schema.postgresql.prisma`.

## 2. Backup Before Schema Changes

Always create a recoverable copy before applying schema changes:

```powershell
Copy-Item backend-node\prisma\dev.db ("backend-node\prisma\dev.db.backup_" + (Get-Date -Format "yyyyMMdd_HHmmss"))
```

For PostgreSQL backups, use scripts in `scripts/`:

- `scripts\backup_postgres.ps1`
- `scripts\restore_postgres.ps1`

## 3. Pushing Schema Changes

### SQLite (Local Development)

```powershell
cd backend-node
npm.cmd run prisma:sqlite:generate
npm.cmd run prisma:sqlite:push
```

### PostgreSQL / Production

```powershell
cd backend-node
npm.cmd run prisma:generate
npm.cmd run prisma:push
```

## 4. Core Academic Master Dependency Order

1. `University` (timezone e.g. `Asia/Kolkata`)
2. `Department` → linked to `University`
3. `AcademicYear` → linked to `University`
4. `Course` → linked to `Department`
5. `Semester` → linked to `AcademicYear`
6. `ClassSection` → linked to `Course` + `Semester`
7. `StaffProfile` + `User` + `RoleAssignment` → linked to `University` + `Department`
8. `Student` + `StudentEnrollment` → linked to `ClassSection`, `Course`, `AcademicYear`, `Semester`
9. `Subject` & `StaffSubjectAssignment` → maps `StaffProfile` + `ClassSection` + `Subject`
10. `PeriodTemplate`, `TimetableVersion` (`DRAFT` → `PUBLISHED`), `TimetableSession`
11. `AttendanceSession`, `StudentAttendance`, `AttendanceCorrectionRequest`, `AttendanceCorrectionLog`

All delete endpoints enforce dependency reference checks and return `409 Conflict` rather than orphaning child records.

## 5. Isolated Test Databases

- **Backend Vitest suite** (`vitest.config.ts`) runs against `backend-node/prisma/test.db` generated via `node scripts/setup-test-client.mjs`. It never touches `dev.db`.
- **Do NOT** run `seed_demo` or `seed_e2e` against `dev.db` containing live user/university data.
