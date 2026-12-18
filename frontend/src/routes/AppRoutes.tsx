import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import { DashboardPage } from "@/pages/DashboardPage";
import { LoginPage } from "@/pages/LoginPage";
import { UnauthorizedPage } from "@/pages/UnauthorizedPage";
import type { UserRole } from "@/types/auth";

const AcademicsPage = lazy(() => import("@/pages/AcademicsPage").then((m) => ({ default: m.AcademicsPage })));
const AssessmentsPage = lazy(() => import("@/pages/AssessmentsPage").then((m) => ({ default: m.AssessmentsPage })));
const AttendancePage = lazy(() => import("@/pages/AttendancePage").then((m) => ({ default: m.AttendancePage })));
const AuditLogsPage = lazy(() => import("@/pages/AuditLogsPage").then((m) => ({ default: m.AuditLogsPage })));
const LeavesAndHolidaysPage = lazy(() =>
  import("@/pages/LeavesAndHolidaysPage").then((m) => ({ default: m.LeavesAndHolidaysPage }))
);
const NotificationsPage = lazy(() =>
  import("@/pages/NotificationsPage").then((m) => ({ default: m.NotificationsPage }))
);
const ProfilePage = lazy(() => import("@/pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const ReportsPage = lazy(() => import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage })));
const RulesEnginePage = lazy(() => import("@/pages/RulesEnginePage").then((m) => ({ default: m.RulesEnginePage })));
const StaffPage = lazy(() => import("@/pages/StaffPage").then((m) => ({ default: m.StaffPage })));
const StudentImportPage = lazy(() =>
  import("@/pages/StudentImportPage").then((m) => ({ default: m.StudentImportPage }))
);
const StudentsPage = lazy(() => import("@/pages/StudentsPage").then((m) => ({ default: m.StudentsPage })));
const SubjectsPage = lazy(() => import("@/pages/SubjectsPage").then((m) => ({ default: m.SubjectsPage })));
const TimetablePage = lazy(() => import("@/pages/TimetablePage").then((m) => ({ default: m.TimetablePage })));
const UsersPage = lazy(() => import("@/pages/UsersPage").then((m) => ({ default: m.UsersPage })));

function PageLoader() {
  return (
    <div className="space-y-4 py-6">
      <div className="h-8 w-56 animate-pulse rounded bg-muted" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-muted" />
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading session...
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function RoleGuard({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { hasAnyRole } = useAuth();
  if (!hasAnyRole(roles)) {
    return <UnauthorizedPage />;
  }
  return <>{children}</>;
}

const ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"];
const UNIV_ADMIN_ROLES: UserRole[] = ["SUPER_ADMIN", "UNIVERSITY_ADMIN"];

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Suspense fallback={<PageLoader />}>
              <DashboardLayout />
            </Suspense>
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route
          path="academics"
          element={
            <RoleGuard roles={ADMIN_ROLES}>
              <AcademicsPage />
            </RoleGuard>
          }
        />
        <Route
          path="staff"
          element={
            <RoleGuard roles={ADMIN_ROLES}>
              <StaffPage />
            </RoleGuard>
          }
        />
        <Route path="students" element={<StudentsPage />} />
        <Route
          path="students/import"
          element={
            <RoleGuard roles={ADMIN_ROLES}>
              <StudentImportPage />
            </RoleGuard>
          }
        />
        <Route path="subjects" element={<SubjectsPage />} />
        <Route path="timetable" element={<TimetablePage />} />
        <Route path="attendance" element={<AttendancePage />} />
        <Route path="leaves" element={<LeavesAndHolidaysPage />} />
        <Route
          path="rules"
          element={
            <RoleGuard roles={UNIV_ADMIN_ROLES}>
              <RulesEnginePage />
            </RoleGuard>
          }
        />
        <Route path="assessments" element={<AssessmentsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route
          path="audit-logs"
          element={
            <RoleGuard roles={UNIV_ADMIN_ROLES}>
              <AuditLogsPage />
            </RoleGuard>
          }
        />
        <Route
          path="users"
          element={
            <RoleGuard roles={UNIV_ADMIN_ROLES}>
              <UsersPage />
            </RoleGuard>
          }
        />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="unauthorized" element={<UnauthorizedPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
