# Periyar University Smart Attendance & Academic Management System — Installation Guide

Complete setup instructions for Windows PowerShell (`Windows 10/11`, `PowerShell 5.1+`).

## 1. Prerequisites

- **Node.js**: v20+ (`node -v`, `npm.cmd -v`)
- **Database**: SQLite (built-in for local development) or PostgreSQL 16+ / Neon
- **Browsers for E2E**: Google Chrome / Chromium (via Playwright)

## 2. Environment Configuration

Copy the environment templates without modifying tracked `.env.example` files:

```powershell
Copy-Item .env.example .env
Copy-Item backend-node\.env.example backend-node\.env
Copy-Item frontend\.env.example frontend\.env
```

Edit `backend-node\.env` with your local values (never commit `.env` files or real secrets):

- `PORT=8000`
- `DATABASE_URL="file:./dev.db"` (for SQLite) or `POSTGRES_URL="postgresql://..."` (for PostgreSQL)
- `SECRET_KEY="<generate a strong random 64-char secret>"`
- `CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`
- `CSRF_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`
- `UNIVERSITY_TIMEZONE=Asia/Kolkata`

Edit `frontend\.env`:

- `VITE_API_BASE_URL=/api/v1`
- `VITE_API_PROXY_TARGET=http://localhost:8000`

## 3. Install Dependencies

```powershell
cd backend-node
npm.cmd install

cd ..\frontend
npm.cmd install
```

## 4. Database Initialization & Admin Account Creation

From `backend-node`:

```powershell
cd backend-node

# For SQLite local development:
npm.cmd run prisma:sqlite:generate
npm.cmd run prisma:sqlite:push

# Or for PostgreSQL / Neon:
# npm.cmd run prisma:generate
# npm.cmd run prisma:push

# Create an authorized Super Admin interactively (never commit passwords):
npm.cmd run seed:superuser
```

Inspect database tables safely with Prisma Studio:

```powershell
cd backend-node
npx.cmd prisma studio --schema=prisma\schema.prisma
```

## 5. Run Development Servers

Start the backend API (`http://127.0.0.1:8000`) in terminal 1:

```powershell
cd backend-node
npm.cmd run dev
```

Start the frontend Vite dev server (`http://localhost:5173`) in terminal 2:

```powershell
cd frontend
npm.cmd run dev
```

## 6. Production Build & Verification

```powershell
# Backend typecheck & production compile
cd backend-node
npm.cmd run typecheck
npm.cmd run build

# Frontend TypeScript check & production Vite bundle
cd ..\frontend
npm.cmd run build
```

## 7. Running Automated Tests (Isolated Test Databases)

Backend tests use `prisma/test.db` (separate from `dev.db`):

```powershell
cd backend-node
npm.cmd test
```

Frontend unit & component tests:

```powershell
cd frontend
npm.cmd test
```

Playwright browser tests should always run against an isolated disposable database (`e2e_isolated.db`) rather than your production/development `dev.db`.
