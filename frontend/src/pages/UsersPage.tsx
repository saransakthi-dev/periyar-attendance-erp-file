import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { Link } from "react-router-dom";
import { DisabledReasonsHint, FieldError, QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { listActiveDepartments, listActiveUniversities } from "@/features/academics/academicsApi";
import { apiClient, extractApiErrorMessage, extractApiFieldErrors } from "@/services/api";
import type { PaginatedResponse } from "@/types/academics";
import type { AuthUser, UserRole } from "@/types/auth";

export function UsersPage() {
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      const { data } = await apiClient.get<PaginatedResponse<AuthUser>>("/auth/users/", {
        params: { page_size: 200 },
      });
      return data.results;
    },
  });
  const universities = useQuery({
    queryKey: ["universities", "active"],
    queryFn: listActiveUniversities,
  });
  const departments = useQuery({
    queryKey: ["departments", "active"],
    queryFn: listActiveDepartments,
  });

  const activeUniversities = useMemo(
    () => (universities.data || []).filter((u) => u.is_active),
    [universities.data]
  );
  const activeDepartments = useMemo(
    () => (departments.data || []).filter((d) => d.is_active),
    [departments.data]
  );

  const [form, setForm] = useState({
    university_id: "",
    department_id: "",
    full_name: "",
    username: "",
    email: "",
    password: "",
    role: "UNIVERSITY_ADMIN" as UserRole,
  });

  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null);
  const [resetPassword, setResetPassword] = useState("");

  const needsDepartment = form.role === "DEPARTMENT_ADMIN" || form.role === "TEACHING_STAFF";

  const scopedDepartments = useMemo(
    () =>
      activeDepartments.filter(
        (d) => !form.university_id || d.university === form.university_id
      ),
    [activeDepartments, form.university_id]
  );

  useEffect(() => {
    if (activeUniversities.length === 1) {
      const onlyUniv = activeUniversities[0].id;
      setForm((p) => (p.university_id === onlyUniv ? p : { ...p, university_id: onlyUniv }));
    } else if (activeUniversities.length === 0) {
      setForm((p) => (p.university_id === "" ? p : { ...p, university_id: "" }));
    } else if (form.university_id && !activeUniversities.some((u) => u.id === form.university_id)) {
      setForm((p) => ({ ...p, university_id: "" }));
    }
  }, [activeUniversities, form.university_id]);

  useEffect(() => {
    if (!needsDepartment) return;
    if (scopedDepartments.length === 1) {
      const onlyDept = scopedDepartments[0].id;
      setForm((p) => (p.department_id === onlyDept ? p : { ...p, department_id: onlyDept }));
    } else if (scopedDepartments.length === 0) {
      setForm((p) => (p.department_id === "" ? p : { ...p, department_id: "" }));
    } else if (form.department_id && !scopedDepartments.some((d) => d.id === form.department_id)) {
      setForm((p) => ({ ...p, department_id: "" }));
    }
  }, [needsDepartment, scopedDepartments, form.department_id]);

  const disabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (universities.isLoading) reasons.push("Loading universities...");
    else if (universities.isError) reasons.push("Universities failed to load.");
    else if (activeUniversities.length === 0) reasons.push("Create a university in Academic Setup first.");
    else if (!form.university_id) reasons.push("Select a university.");

    if (needsDepartment) {
      if (departments.isLoading) reasons.push("Loading departments...");
      else if (departments.isError) reasons.push("Departments failed to load.");
      else if (scopedDepartments.length === 0) reasons.push("Create a department for the selected university first.");
      else if (!form.department_id) reasons.push("Select a department.");
    }
    if (!form.full_name.trim()) reasons.push("Enter full name.");
    if (!form.username.trim()) reasons.push("Enter username.");
    if (!form.email.trim()) reasons.push("Enter email.");
    if (form.password.length < 10) reasons.push("Password must be at least 10 characters.");
    return reasons;
  }, [
    universities.isLoading,
    universities.isError,
    activeUniversities.length,
    departments.isLoading,
    departments.isError,
    scopedDepartments.length,
    needsDepartment,
    form,
  ]);

  const mut = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post("/auth/users/", {
        full_name: form.full_name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        university_id: form.university_id || null,
        department_id: needsDepartment ? form.department_id || null : null,
      });
      return data;
    },
    onSuccess: () => {
      setFieldErrors({});
      qc.invalidateQueries({ queryKey: ["users"] });
      setFeedback({ type: "ok", msg: "User account created." });
      setForm((f) => ({ ...f, full_name: "", username: "", email: "", password: "" }));
    },
    onError: (err) => {
      setFeedback({ type: "err", msg: extractApiErrorMessage(err) });
      setFieldErrors(extractApiFieldErrors(err));
    },
  });

  const resetMut = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post<{ detail: string }>(
        `/auth/users/${resetTarget!.id}/reset-password/`,
        { new_password: resetPassword }
      );
      return data;
    },
    onSuccess: (res) => {
      setFeedback({ type: "ok", msg: res.detail });
      setResetTarget(null);
      setResetPassword("");
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const singleUniv = activeUniversities.length === 1 ? activeUniversities[0] : undefined;
  const singleDept = scopedDepartments.length === 1 ? scopedDepartments[0] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Users & Role Assignments</h1>
        <p className="text-sm text-muted-foreground">
          Manage university administrators, department admins, and user accounts.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-md border px-4 py-2 text-sm ${
            feedback.type === "err"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create User Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {universities.isError && (
              <QueryErrorAlert
                label="universities"
                error={universities.error}
                onRetry={() => universities.refetch()}
                isFetching={universities.isFetching}
              />
            )}
            {departments.isError && (
              <QueryErrorAlert
                label="departments"
                error={departments.error}
                onRetry={() => departments.refetch()}
                isFetching={departments.isFetching}
              />
            )}

            {!universities.isLoading &&
              !universities.isError &&
              activeUniversities.length === 0 && (
                <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                  No active universities exist yet.{" "}
                  <Link to="/academics" className="font-medium underline">
                    Create a University in Academic Setup
                  </Link>{" "}
                  first.
                </p>
              )}

            <div>
              <Label htmlFor="user-university">University</Label>
              <Select
                id="user-university"
                className="mt-1"
                value={form.university_id}
                disabled={activeUniversities.length === 0}
                onChange={(e) =>
                  setForm({ ...form, university_id: e.target.value, department_id: "" })
                }
              >
                {activeUniversities.length === 0 && (
                  <option value="">No active universities available</option>
                )}
                {activeUniversities.length > 1 && <option value="">Select university...</option>}
                {activeUniversities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.code})
                  </option>
                ))}
              </Select>
              {singleUniv && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Selected university: <span className="font-medium text-foreground">{singleUniv.name}</span> ({singleUniv.code})
                </p>
              )}
              <FieldError message={fieldErrors.university_id} />
            </div>

            <div>
              <Label htmlFor="user-role">Role</Label>
              <Select
                id="user-role"
                className="mt-1"
                value={form.role}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setForm({ ...form, role: nextRole });
                }}
              >
                <option value="UNIVERSITY_ADMIN">University Admin</option>
                <option value="DEPARTMENT_ADMIN">Department Admin</option>
                <option value="TEACHING_STAFF">Teaching Staff</option>
              </Select>
            </div>

            {needsDepartment && (
              <div>
                <Label htmlFor="user-department">Department</Label>
                <Select
                  id="user-department"
                  className="mt-1"
                  value={form.department_id}
                  disabled={scopedDepartments.length === 0}
                  onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                >
                  {scopedDepartments.length === 0 && (
                    <option value="">No active departments available</option>
                  )}
                  {scopedDepartments.length > 1 && <option value="">Select department...</option>}
                  {scopedDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </Select>
                {singleDept && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected department: <span className="font-medium text-foreground">{singleDept.name}</span> ({singleDept.code})
                  </p>
                )}
                <FieldError message={fieldErrors.department_id} />
              </div>
            )}

            <div>
              <Label htmlFor="user-full-name">Full Name</Label>
              <Input
                id="user-full-name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
              <FieldError message={fieldErrors.full_name} />
            </div>
            <div>
              <Label htmlFor="user-username">Username</Label>
              <Input
                id="user-username"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
              <FieldError message={fieldErrors.username} />
            </div>
            <div>
              <Label htmlFor="user-email">Email</Label>
              <Input
                id="user-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <FieldError message={fieldErrors.email} />
            </div>
            <div>
              <Label htmlFor="user-password">Password (min 10 chars)</Label>
              <Input
                id="user-password"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              <FieldError message={fieldErrors.password} />
            </div>

            <Button
              className="w-full"
              disabled={mut.isPending || disabledReasons.length > 0}
              onClick={() => mut.mutate()}
            >
              {mut.isPending ? "Creating..." : "Create User"}
            </Button>
            <DisabledReasonsHint reasons={disabledReasons} isPending={mut.isPending} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Active Accounts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 overflow-x-auto">
            {usersQuery.isError && (
              <QueryErrorAlert
                label="users"
                error={usersQuery.error}
                onRetry={() => usersQuery.refetch()}
                isFetching={usersQuery.isFetching}
              />
            )}
            {resetTarget && (
              <div className="space-y-3 rounded-md border bg-muted/40 p-4">
                <p className="text-sm font-semibold">Reset Password for {resetTarget.username}</p>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[200px] flex-1">
                    <Label>New Password (min 10 chars)</Label>
                    <Input
                      type="password"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="Enter new strong password"
                    />
                  </div>
                  <Button
                    size="sm"
                    disabled={resetMut.isPending || resetPassword.length < 10}
                    onClick={() => resetMut.mutate()}
                  >
                    {resetMut.isPending ? "Resetting..." : "Confirm Reset"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setResetTarget(null);
                      setResetPassword("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2">Username</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Roles</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {(usersQuery.data || []).map((u) => (
                  <tr key={u.id} className="border-b">
                    <td className="py-2 font-medium">{u.username}</td>
                    <td>{u.full_name}</td>
                    <td>{u.email}</td>
                    <td>{u.role_assignments.map((r) => r.role).join(", ")}</td>
                    <td>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setResetTarget({ id: u.id, username: u.username });
                          setResetPassword("");
                        }}
                      >
                        <KeyRound className="mr-1 h-3.5 w-3.5" /> Reset Password
                      </Button>
                    </td>
                  </tr>
                ))}
                {!usersQuery.isLoading &&
                  !usersQuery.isError &&
                  (usersQuery.data || []).length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-muted-foreground">
                        No user accounts found.
                      </td>
                    </tr>
                  )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
