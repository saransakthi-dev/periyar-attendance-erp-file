import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Eye, KeyRound, Pencil, Power, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  createDepartment,
  listActiveDepartments,
  listActiveUniversities,
} from "@/features/academics/academicsApi";
import { useAuth } from "@/features/auth/AuthContext";
import {
  createStaff,
  getStaffDetail,
  listStaff,
  resetStaffPassword,
  updateStaff,
} from "@/features/staff/staffApi";
import { extractApiErrorMessage, extractApiFieldErrors } from "@/services/api";
import type { StaffProfile } from "@/types/academics";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type StaffFormField =
  | "department"
  | "full_name"
  | "username"
  | "employee_code"
  | "email"
  | "phone"
  | "password"
  | "confirm_password"
  | "designation"
  | "role";

export function StaffPage() {
  const qc = useQueryClient();
  const { hasAnyRole } = useAuth();
  const isSuperAdmin = hasAnyRole(["SUPER_ADMIN"]);

  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Partial<Record<StaffFormField, boolean>>>({});

  // Directory filters
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const departments = useQuery({
    queryKey: ["departments", "active"],
    queryFn: listActiveDepartments,
  });

  const activeDepartments = useMemo(
    () => (departments.data || []).filter((d) => d.is_active),
    [departments.data]
  );

  const shouldLoadUniversities =
    isSuperAdmin &&
    !departments.isLoading &&
    !departments.isError &&
    activeDepartments.length === 0;

  const universities = useQuery({
    queryKey: ["universities", "active"],
    queryFn: listActiveUniversities,
    enabled: shouldLoadUniversities,
  });

  const activeUniversities = useMemo(
    () => (universities.data || []).filter((u) => u.is_active),
    [universities.data]
  );

  const staffList = useQuery({
    queryKey: ["staff", debouncedSearch, deptFilter, roleFilter],
    queryFn: () =>
      listStaff({
        search: debouncedSearch || undefined,
        department: deptFilter || undefined,
        role: roleFilter || undefined,
      }),
  });

  const [form, setForm] = useState({
    department: "",
    full_name: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    confirm_password: "",
    employee_code: "",
    designation: "Assistant Professor",
    role: "TEACHING_STAFF" as "TEACHING_STAFF" | "DEPARTMENT_ADMIN",
  });

  const [deptForm, setDeptForm] = useState({
    university: "",
    name: "",
    code: "",
  });
  const [deptError, setDeptError] = useState<string | null>(null);
  const [deptFieldErrors, setDeptFieldErrors] = useState<Record<string, string>>({});

  const [resetTarget, setResetTarget] = useState<{ id: string; name: string } | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetReason, setResetReason] = useState("");

  const [detailTargetId, setDetailTargetId] = useState<string | null>(null);
  const staffDetailQuery = useQuery({
    queryKey: ["staff-detail", detailTargetId],
    queryFn: () => getStaffDetail(detailTargetId!),
    enabled: Boolean(detailTargetId),
  });

  const [editTarget, setEditTarget] = useState<{
    id: string;
    full_name: string;
    email: string;
    department: string;
    designation: string;
    phone: string;
    role: "TEACHING_STAFF" | "DEPARTMENT_ADMIN";
  } | null>(null);

  useEffect(() => {
    if (activeDepartments.length === 1) {
      const onlyDeptId = activeDepartments[0].id;
      setForm((prev) => (prev.department === onlyDeptId ? prev : { ...prev, department: onlyDeptId }));
    } else if (activeDepartments.length === 0) {
      setForm((prev) => (prev.department === "" ? prev : { ...prev, department: "" }));
    } else {
      setForm((prev) => {
        if (prev.department && activeDepartments.some((d) => d.id === prev.department)) {
          return prev;
        }
        return { ...prev, department: "" };
      });
    }
  }, [activeDepartments]);

  useEffect(() => {
    if (activeUniversities.length === 1) {
      const onlyUnivId = activeUniversities[0].id;
      setDeptForm((prev) =>
        prev.university === onlyUnivId ? prev : { ...prev, university: onlyUnivId }
      );
    } else if (activeUniversities.length === 0) {
      setDeptForm((prev) => (prev.university === "" ? prev : { ...prev, university: "" }));
    } else {
      setDeptForm((prev) => {
        if (prev.university && activeUniversities.some((u) => u.id === prev.university)) {
          return prev;
        }
        return { ...prev, university: "" };
      });
    }
  }, [activeUniversities]);

  const singleSelectedDept =
    activeDepartments.length === 1 ? activeDepartments[0] : undefined;

  const clientFieldErrors = useMemo(() => {
    const errors: Partial<Record<StaffFormField, string>> = {};
    if (departments.isError) {
      errors.department = "Departments could not be loaded. Click Retry above.";
    } else if (!departments.isLoading && activeDepartments.length === 0) {
      errors.department = "No active departments are available.";
    } else if (!form.department) {
      errors.department = "Department is required.";
    }
    if (!form.full_name.trim()) {
      errors.full_name = "Full name is required.";
    }
    if (!form.username.trim()) {
      errors.username = "Username is required.";
    }
    if (!form.employee_code.trim()) {
      errors.employee_code = "Employee code is required.";
    }
    if (!form.email.trim()) {
      errors.email = "Email is required.";
    } else if (!EMAIL_PATTERN.test(form.email.trim())) {
      errors.email = "Please enter a valid email address.";
    }
    if (!form.password) {
      errors.password = "Initial password is required.";
    } else if (form.password.length < 10) {
      errors.password = "Password must be at least 10 characters long.";
    } else if (/^\d+$/.test(form.password)) {
      errors.password = "Password cannot be entirely numeric.";
    }
    if (form.confirm_password && form.confirm_password !== form.password) {
      errors.confirm_password = "Passwords do not match.";
    }
    return errors;
  }, [
    departments.isError,
    departments.isLoading,
    activeDepartments.length,
    form,
  ]);

  const disabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (departments.isLoading) {
      reasons.push("Loading authorized departments...");
    } else if (departments.isError) {
      reasons.push("Departments failed to load (use Retry).");
    } else if (activeDepartments.length === 0) {
      reasons.push("No active departments exist.");
    } else if (!form.department) {
      reasons.push("Select a department.");
    }
    if (!form.full_name.trim()) reasons.push("Enter full name.");
    if (!form.username.trim()) reasons.push("Enter username.");
    if (!form.employee_code.trim()) reasons.push("Enter employee code.");
    if (!form.email.trim()) {
      reasons.push("Enter email address.");
    } else if (!EMAIL_PATTERN.test(form.email.trim())) {
      reasons.push("Enter a valid email address.");
    }
    if (form.password.length < 10) {
      reasons.push("Initial password must be at least 10 characters.");
    } else if (/^\d+$/.test(form.password)) {
      reasons.push("Password cannot be entirely numeric.");
    }
    if (form.confirm_password !== form.password) {
      reasons.push("Confirm Password must match Initial Password.");
    }
    return reasons;
  }, [
    departments.isLoading,
    departments.isError,
    activeDepartments.length,
    form,
  ]);

  const getFieldError = (field: StaffFormField): string | undefined => {
    if (serverFieldErrors[field]) return serverFieldErrors[field];
    if (touched[field] && clientFieldErrors[field]) return clientFieldErrors[field];
    return undefined;
  };

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setServerFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const createDeptMut = useMutation({
    mutationFn: () =>
      createDepartment({
        university: deptForm.university,
        name: deptForm.name.trim(),
        code: deptForm.code.trim(),
      }),
    onSuccess: async (created) => {
      setDeptError(null);
      setDeptFieldErrors({});
      setDeptForm((prev) => ({ ...prev, name: "", code: "" }));
      await qc.invalidateQueries({ queryKey: ["departments"] });
      setForm((prev) => ({ ...prev, department: created.id }));
      setFeedback({
        type: "ok",
        msg: `Department "${created.name}" (${created.code}) created and selected.`,
      });
    },
    onError: (err) => {
      setDeptError(extractApiErrorMessage(err));
      setDeptFieldErrors(extractApiFieldErrors(err));
    },
  });

  const mut = useMutation({
    mutationFn: () =>
      createStaff({
        full_name: form.full_name.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        department: form.department,
        employee_code: form.employee_code.trim(),
        designation: form.designation.trim() || "Assistant Professor",
        phone: form.phone.trim(),
        role: form.role,
      }),
    onSuccess: async (created) => {
      setServerFieldErrors({});
      setTouched({});
      await qc.invalidateQueries({ queryKey: ["staff"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setFeedback({
        type: "ok",
        msg: `Staff account created for ${created.full_name} (${created.username}) in ${created.department_name}.`,
      });
      setForm((f) => ({
        ...f,
        full_name: "",
        username: "",
        email: "",
        password: "",
        confirm_password: "",
        employee_code: "",
        phone: "",
      }));
    },
    onError: (err) => {
      setFeedback({ type: "err", msg: extractApiErrorMessage(err) });
      setServerFieldErrors(extractApiFieldErrors(err));
    },
  });

  const editMut = useMutation({
    mutationFn: () =>
      updateStaff(editTarget!.id, {
        full_name: editTarget!.full_name.trim(),
        email: editTarget!.email.trim(),
        department: editTarget!.department,
        designation: editTarget!.designation.trim(),
        phone: editTarget!.phone.trim(),
        role: editTarget!.role,
      }),
    onSuccess: async (updated) => {
      await qc.invalidateQueries({ queryKey: ["staff"] });
      qc.invalidateQueries({ queryKey: ["staff-detail", updated.id] });
      setEditTarget(null);
      setFeedback({ type: "ok", msg: `Updated staff profile for ${updated.full_name}.` });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const toggleActiveMut = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      updateStaff(id, { is_active }),
    onSuccess: async (updated) => {
      await qc.invalidateQueries({ queryKey: ["staff"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setFeedback({
        type: "ok",
        msg: `${updated.full_name} is now ${updated.is_active ? "active" : "deactivated"}.`,
      });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const resetMut = useMutation({
    mutationFn: () =>
      resetStaffPassword(resetTarget!.id, {
        new_password: resetPassword,
        reason: resetReason || undefined,
      }),
    onSuccess: (res) => {
      setFeedback({ type: "ok", msg: res.detail });
      setResetTarget(null);
      setResetPassword("");
      setResetReason("");
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const openEdit = (s: StaffProfile) => {
    const primaryRole =
      s.roles?.includes("DEPARTMENT_ADMIN") ? "DEPARTMENT_ADMIN" : "TEACHING_STAFF";
    setEditTarget({
      id: s.id,
      full_name: s.full_name,
      email: s.email,
      department: s.department,
      designation: s.designation,
      phone: s.phone || "",
      role: primaryRole,
    });
  };

  const isCreateDisabled = disabledReasons.length > 0 || mut.isPending;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Staff Management</h1>
        <p className="text-sm text-muted-foreground">
          Create and manage Teaching Staff and Department Admin accounts, assignments, and access status.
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
            <CardTitle className="text-base">Add Staff Member</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label htmlFor="staff-department">Department</Label>
              {departments.isLoading && (
                <p className="mt-1 text-xs text-muted-foreground">Loading departments...</p>
              )}

              {departments.isError && (
                <div
                  role="alert"
                  className="mt-1 space-y-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
                >
                  <p>
                    Failed to load departments: {extractApiErrorMessage(departments.error)}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={departments.isFetching}
                    onClick={() => departments.refetch()}
                  >
                    <RefreshCw className="mr-1 h-3.5 w-3.5" />
                    {departments.isFetching ? "Retrying..." : "Retry"}
                  </Button>
                </div>
              )}

              {!departments.isLoading && !departments.isError && (
                <>
                  <Select
                    id="staff-department"
                    className="mt-1"
                    value={form.department}
                    disabled={activeDepartments.length === 0}
                    onBlur={() => setTouched((t) => ({ ...t, department: true }))}
                    onChange={(e) => updateField("department", e.target.value)}
                  >
                    {activeDepartments.length === 0 && (
                      <option value="">No active departments available</option>
                    )}
                    {activeDepartments.length > 1 && (
                      <option value="">Select department...</option>
                    )}
                    {activeDepartments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name} ({dept.code})
                      </option>
                    ))}
                  </Select>
                  {singleSelectedDept && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Selected department: <span className="font-medium text-foreground">{singleSelectedDept.name}</span> ({singleSelectedDept.code})
                    </p>
                  )}
                </>
              )}
              {getFieldError("department") && (
                <p role="alert" className="mt-1 text-xs text-destructive">
                  {getFieldError("department")}
                </p>
              )}
            </div>

            {!departments.isLoading &&
              !departments.isError &&
              activeDepartments.length === 0 && (
                <div className="space-y-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  <p className="font-medium text-amber-900 dark:text-amber-200">
                    No active departments exist yet. A staff member must belong to an active
                    department.
                  </p>
                  {isSuperAdmin ? (
                    <div className="space-y-2 border-t border-amber-500/30 pt-2">
                      <p className="font-semibold text-foreground">
                        Create Department (Super Admin)
                      </p>
                      {universities.isLoading && (
                        <p className="text-muted-foreground">Loading universities...</p>
                      )}
                      {universities.isError && (
                        <div role="alert" className="space-y-1.5 text-destructive">
                          <p>
                            Failed to load universities:{" "}
                            {extractApiErrorMessage(universities.error)}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => universities.refetch()}
                          >
                            Retry Universities
                          </Button>
                        </div>
                      )}
                      {!universities.isLoading &&
                        !universities.isError &&
                        activeUniversities.length === 0 && (
                          <div className="space-y-1.5 text-muted-foreground">
                            <p>
                              No active universities exist in the database. Create a university first
                              before linking a department.
                            </p>
                            <Link
                              to="/academics"
                              className="inline-block font-medium text-primary underline"
                            >
                              Go to Academic Setup to create a University
                            </Link>
                          </div>
                        )}
                      {!universities.isLoading &&
                        !universities.isError &&
                        activeUniversities.length > 0 && (
                          <div className="space-y-2">
                            {deptError && (
                              <p role="alert" className="text-destructive">
                                {deptError}
                              </p>
                            )}
                            <div>
                              <Label htmlFor="dept-university">University</Label>
                              <Select
                                id="dept-university"
                                className="mt-1"
                                value={deptForm.university}
                                onChange={(e) =>
                                  setDeptForm((prev) => ({
                                    ...prev,
                                    university: e.target.value,
                                  }))
                                }
                              >
                                {activeUniversities.length > 1 && (
                                  <option value="">Select university...</option>
                                )}
                                {activeUniversities.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.name} ({u.code})
                                  </option>
                                ))}
                              </Select>
                              {deptFieldErrors.university && (
                                <p className="mt-1 text-destructive">
                                  {deptFieldErrors.university}
                                </p>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <Label htmlFor="dept-name">Department Name</Label>
                                <Input
                                  id="dept-name"
                                  value={deptForm.name}
                                  placeholder="e.g. Computer Science"
                                  onChange={(e) =>
                                    setDeptForm((prev) => ({ ...prev, name: e.target.value }))
                                  }
                                />
                                {deptFieldErrors.name && (
                                  <p className="mt-1 text-destructive">
                                    {deptFieldErrors.name}
                                  </p>
                                )}
                              </div>
                              <div>
                                <Label htmlFor="dept-code">Department Code</Label>
                                <Input
                                  id="dept-code"
                                  value={deptForm.code}
                                  placeholder="e.g. CS"
                                  onChange={(e) =>
                                    setDeptForm((prev) => ({ ...prev, code: e.target.value }))
                                  }
                                />
                                {deptFieldErrors.code && (
                                  <p className="mt-1 text-destructive">
                                    {deptFieldErrors.code}
                                  </p>
                                )}
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              disabled={
                                !deptForm.university ||
                                !deptForm.name.trim() ||
                                !deptForm.code.trim() ||
                                createDeptMut.isPending
                              }
                              onClick={() => createDeptMut.mutate()}
                            >
                              {createDeptMut.isPending
                                ? "Creating Department..."
                                : "Create Department"}
                            </Button>
                          </div>
                        )}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">
                      Please contact a Super Admin or University Admin to create an active
                      department.
                    </p>
                  )}
                </div>
              )}

            <div>
              <Label htmlFor="staff-full-name">Full Name</Label>
              <Input
                id="staff-full-name"
                value={form.full_name}
                onBlur={() => setTouched((t) => ({ ...t, full_name: true }))}
                onChange={(e) => updateField("full_name", e.target.value)}
              />
              {getFieldError("full_name") && (
                <p role="alert" className="mt-1 text-xs text-destructive">
                  {getFieldError("full_name")}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="staff-username">Username</Label>
                <Input
                  id="staff-username"
                  value={form.username}
                  onBlur={() => setTouched((t) => ({ ...t, username: true }))}
                  onChange={(e) => updateField("username", e.target.value)}
                />
                {getFieldError("username") && (
                  <p role="alert" className="mt-1 text-xs text-destructive">
                    {getFieldError("username")}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="staff-employee-code">Employee Code</Label>
                <Input
                  id="staff-employee-code"
                  value={form.employee_code}
                  onBlur={() => setTouched((t) => ({ ...t, employee_code: true }))}
                  onChange={(e) => updateField("employee_code", e.target.value)}
                />
                {getFieldError("employee_code") && (
                  <p role="alert" className="mt-1 text-xs text-destructive">
                    {getFieldError("employee_code")}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="staff-email">Email</Label>
                <Input
                  id="staff-email"
                  type="email"
                  value={form.email}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                  onChange={(e) => updateField("email", e.target.value)}
                />
                {getFieldError("email") && (
                  <p role="alert" className="mt-1 text-xs text-destructive">
                    {getFieldError("email")}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="staff-phone">Contact Number</Label>
                <Input
                  id="staff-phone"
                  type="tel"
                  placeholder="+91-98..."
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="staff-password">Initial Password (min 10 chars)</Label>
                <Input
                  id="staff-password"
                  type="password"
                  value={form.password}
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                  onChange={(e) => updateField("password", e.target.value)}
                />
                {getFieldError("password") && (
                  <p role="alert" className="mt-1 text-xs text-destructive">
                    {getFieldError("password")}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="staff-confirm-password">Confirm Password</Label>
                <Input
                  id="staff-confirm-password"
                  type="password"
                  value={form.confirm_password}
                  onBlur={() => setTouched((t) => ({ ...t, confirm_password: true }))}
                  onChange={(e) => updateField("confirm_password", e.target.value)}
                />
                {getFieldError("confirm_password") && (
                  <p role="alert" className="mt-1 text-xs text-destructive">
                    {getFieldError("confirm_password")}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="staff-role">Role</Label>
                <Select
                  id="staff-role"
                  className="mt-1"
                  value={form.role}
                  onChange={(e) =>
                    updateField("role", e.target.value as "TEACHING_STAFF" | "DEPARTMENT_ADMIN")
                  }
                >
                  <option value="TEACHING_STAFF">Teaching Staff</option>
                  <option value="DEPARTMENT_ADMIN">Department Admin</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="staff-designation">Designation</Label>
                <Input
                  id="staff-designation"
                  value={form.designation}
                  onChange={(e) => updateField("designation", e.target.value)}
                />
              </div>
            </div>

            <Button
              type="button"
              disabled={isCreateDisabled}
              onClick={() => mut.mutate()}
              className="w-full"
            >
              {mut.isPending ? "Creating..." : "Create Staff Account"}
            </Button>

            {!mut.isPending && disabledReasons.length > 0 && (
              <p
                role="note"
                aria-live="polite"
                className="text-xs text-muted-foreground"
              >
                Button disabled: {disabledReasons.join(" ")}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">Staff Directory ({(staffList.data || []).length})</CardTitle>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="w-44 pl-8"
                  placeholder="Search staff..."
                  aria-label="Search staff"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
              <Select
                aria-label="Directory dept filter"
                title="Filter by department"
                className="h-10 w-40"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
              >
                <option value="">All Departments</option>
                {activeDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Directory access filter"
                title="Filter by role"
                className="h-10 w-36"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="">All Roles</option>
                <option value="TEACHING_STAFF">Teaching Staff</option>
                <option value="DEPARTMENT_ADMIN">Department Admin</option>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {staffList.isError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                <span>Failed to load staff directory: {extractApiErrorMessage(staffList.error)}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => staffList.refetch()}
                >
                  Retry
                </Button>
              </div>
            )}

            {detailTargetId && (
              <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">
                    Staff Profile Details {staffDetailQuery.data ? `— ${staffDetailQuery.data.full_name}` : ""}
                  </p>
                  <Button size="icon" variant="ghost" onClick={() => setDetailTargetId(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                {staffDetailQuery.isLoading && <p>Loading staff assignments &amp; timetable...</p>}
                {staffDetailQuery.data && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="font-semibold uppercase text-muted-foreground">Assigned Subjects &amp; Classes</p>
                      <ul className="mt-1 space-y-1">
                        {staffDetailQuery.data.subject_assignments.map((a) => (
                          <li key={a.id} className="rounded border bg-background px-2 py-1">
                            <strong>{a.subject_code}</strong> ({a.subject_name}) — {a.class_section_label}
                          </li>
                        ))}
                        {staffDetailQuery.data.subject_assignments.length === 0 && (
                          <li className="text-muted-foreground">No subject assignments yet.</li>
                        )}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold uppercase text-muted-foreground">Weekly Timetable Slots</p>
                      <ul className="mt-1 space-y-1">
                        {staffDetailQuery.data.timetable_sessions.map((ts) => (
                          <li key={ts.id} className="rounded border bg-background px-2 py-1">
                            {WEEKDAYS[ts.day_of_week]} P{ts.period_number} ({ts.start_time}–{ts.end_time}) • {ts.class_section_label} — {ts.subject_code}
                          </li>
                        ))}
                        {staffDetailQuery.data.timetable_sessions.length === 0 && (
                          <li className="text-muted-foreground">No published timetable slots.</li>
                        )}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}

            {editTarget && (
              <div className="space-y-3 rounded-md border bg-muted/40 p-4">
                <p className="text-sm font-semibold">Edit Staff Member</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div>
                    <Label>Full Name</Label>
                    <Input
                      value={editTarget.full_name}
                      onChange={(e) => setEditTarget({ ...editTarget, full_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Email</Label>
                    <Input
                      type="email"
                      value={editTarget.email}
                      onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Phone</Label>
                    <Input
                      value={editTarget.phone}
                      onChange={(e) => setEditTarget({ ...editTarget, phone: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Department</Label>
                    <Select
                      className="mt-1"
                      value={editTarget.department}
                      onChange={(e) => setEditTarget({ ...editTarget, department: e.target.value })}
                    >
                      {activeDepartments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Designation</Label>
                    <Input
                      value={editTarget.designation}
                      onChange={(e) => setEditTarget({ ...editTarget, designation: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Role</Label>
                    <Select
                      className="mt-1"
                      value={editTarget.role}
                      onChange={(e) =>
                        setEditTarget({
                          ...editTarget,
                          role: e.target.value as "TEACHING_STAFF" | "DEPARTMENT_ADMIN",
                        })
                      }
                    >
                      <option value="TEACHING_STAFF">Teaching Staff</option>
                      <option value="DEPARTMENT_ADMIN">Department Admin</option>
                    </Select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={editMut.isPending} onClick={() => editMut.mutate()}>
                    {editMut.isPending ? "Saving..." : "Save Changes"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditTarget(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {resetTarget && (
              <div className="space-y-3 rounded-md border bg-muted/40 p-4">
                <p className="text-sm font-semibold">Reset Password for {resetTarget.name}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label>New Password (min 10 chars)</Label>
                    <Input
                      type="password"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="Enter new strong password"
                    />
                  </div>
                  <div>
                    <Label>Reason (optional)</Label>
                    <Input
                      value={resetReason}
                      onChange={(e) => setResetReason(e.target.value)}
                      placeholder="e.g. Staff forgot password"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={resetMut.isPending || resetPassword.length < 10}
                    onClick={() => resetMut.mutate()}
                  >
                    {resetMut.isPending ? "Resetting..." : "Confirm Password Reset"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setResetTarget(null);
                      setResetPassword("");
                      setResetReason("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Code</th>
                    <th>Name</th>
                    <th>Department</th>
                    <th>Designation</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(staffList.data || []).map((s) => (
                    <tr key={s.id} className="border-b">
                      <td className="py-2 font-medium">{s.employee_code}</td>
                      <td>
                        <div>{s.full_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.username} • {s.email}
                        </div>
                      </td>
                      <td>{s.department_name}</td>
                      <td>
                        <div>{s.designation}</div>
                        <div className="text-xs text-muted-foreground">
                          {(s.roles || []).join(", ")}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            s.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {s.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            title="View Details"
                            aria-label={`View ${s.full_name}`}
                            onClick={() => setDetailTargetId(s.id)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Edit Staff"
                            aria-label={`Edit ${s.full_name}`}
                            onClick={() => openEdit(s)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title={s.is_active ? "Deactivate" : "Activate"}
                            aria-label={`${s.is_active ? "Deactivate" : "Activate"} ${s.full_name}`}
                            disabled={toggleActiveMut.isPending}
                            onClick={() =>
                              toggleActiveMut.mutate({ id: s.id, is_active: !s.is_active })
                            }
                          >
                            <Power
                              className={`h-3.5 w-3.5 ${
                                s.is_active ? "text-amber-600" : "text-emerald-600"
                              }`}
                            />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResetTarget({ id: s.id, name: s.full_name });
                              setResetPassword("");
                              setResetReason("");
                            }}
                          >
                            <KeyRound className="mr-1 h-3.5 w-3.5" /> Reset
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {staffList.isLoading && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-muted-foreground">
                        Loading staff directory...
                      </td>
                    </tr>
                  )}
                  {!staffList.isLoading &&
                    !staffList.isError &&
                    (staffList.data || []).length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-muted-foreground">
                          No staff records found.
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
