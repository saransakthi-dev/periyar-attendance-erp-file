# Periyar University — Smart Attendance & Academic Management System

A full-stack University Attendance & Internal Assessment ERP built with **React + TypeScript + Vite + Tailwind CSS + TanStack Query** and **Node.js + Fastify 5 + TypeScript + Prisma ORM (SQLite / PostgreSQL)**.

## Repository Structure

```text
attendance-main/
├── backend-node/            # Fastify 5 + TypeScript + Prisma API, RBAC, session/JWT auth & exports
│   ├── prisma/              # SQLite schema (schema.prisma) & synced PostgreSQL schema
│   ├── scripts/             # Postgres sync & isolated Vitest client setup
│   ├── src/
│   │   ├── common/          # Pagination, error handler, IST timezone, request context
│   │   ├── config/          # Environment & CORS/CSRF/Cookie config
│   │   ├── db/              # Prisma client & partial unique index bootstrap
│   │   ├── modules/         # Domain modules (accounts, university, departments, academics, staff, students, imports, subjects, timetable, holidays, substitutions, attendance, rules, assessments, reports, audit, notifications)
│   │   └── cli/             # createsuperuser, seed_e2e & seed_demo CLI tools
│   └── tests/               # Vitest backend unit & integration suites
├── frontend/
│   ├── e2e/                 # Playwright end-to-end & multi-viewport visual/responsive specs
│   └── src/                 # React 18 UI, role-based dashboards, Checkbox+QR Attendance, Reports
├── scripts/                 # PostgreSQL backup/restore scripts (.ps1 / .sh)
├── docker-compose.yml       # PostgreSQL 16 + Fastify API + Nginx Frontend
├── INSTALLATION_GUIDE.md    # Step-by-step PowerShell setup & build commands
├── DATABASE_SETUP.md        # SQLite/PostgreSQL schema sync, backups & dependency chain
├── ADMIN_USER_GUIDE.md      # Administrator handbook
├── STAFF_USER_GUIDE.md      # Teaching Staff & Checkbox Attendance handbook
├── PROJECT_FEATURES.md      # Full feature catalog
├── API_DOCUMENTATION.md     # REST endpoint summary
├── BUG_FIX_REPORT.md        # Root cause analysis & fixes implemented
├── TEST_REPORT.md           # Automated & browser verification summary
└── MANUAL_TEST_CHECKLIST.md # QA verification checklist
```

## Quick Start (Windows PowerShell)

```powershell
# 1. Copy environment templates
Copy-Item .env.example .env
Copy-Item backend-node\.env.example backend-node\.env
Copy-Item frontend\.env.example frontend\.env

# 2. Initialize Backend & Database
cd backend-node
npm.cmd install
npm.cmd run prisma:sqlite:generate
npm.cmd run prisma:sqlite:push
npm.cmd run seed:superuser
npm.cmd run dev

# 3. Start Frontend (separate PowerShell terminal)
cd frontend
npm.cmd install
npm.cmd run dev
```

## Verification Commands (Windows PowerShell)

```powershell
# Backend TypeScript check, build & isolated test.db Vitest suite
cd backend-node
npm.cmd run typecheck
npm.cmd run build
npm.cmd test

# Frontend TypeScript + Vite production build & Vitest suite
cd ..\frontend
npm.cmd run build
npm.cmd test
```

See [INSTALLATION_GUIDE.md](INSTALLATION_GUIDE.md) and [TEST_REPORT.md](TEST_REPORT.md) for detailed instructions and test results.
