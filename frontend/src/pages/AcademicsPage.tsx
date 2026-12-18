import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DisabledReasonsHint, FieldError, QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  createAcademicYear,
  createClassSection,
  createCourse,
  createDepartment,
  createSemester,
  createUniversity,
  listAcademicYears,
  listClassSections,
  listCourses,
  listDepartments,
  listSemesters,
  listUniversities,
} from "@/features/academics/academicsApi";
import { useAuth } from "@/features/auth/AuthContext";
import { extractApiErrorMessage, extractApiFieldErrors } from "@/services/api";

type TabKey = "universities" | "departments" | "courses" | "years" | "classes";

export function AcademicsPage() {
  const qc = useQueryClient();
  const { hasAnyRole } = useAuth();
  const isSuperAdmin = hasAnyRole(["SUPER_ADMIN"]);
  const isUnivAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN"]);

  const [tab, setTab] = useState<TabKey>("courses");
  const [didAutoSelectInitialTab, setDidAutoSelectInitialTab] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const universities = useQuery({ queryKey: ["universities"], queryFn: listUniversities });
  const departments = useQuery({ queryKey: ["departments"], queryFn: listDepartments });
  const courses = useQuery({ queryKey: ["courses"], queryFn: listCourses });
  const years = useQuery({ queryKey: ["academic-years"], queryFn: listAcademicYears });
  const semesters = useQuery({ queryKey: ["semesters"], queryFn: listSemesters });
  const classes = useQuery({ queryKey: ["classes"], queryFn: listClassSections });

  const activeUniversities = useMemo(
    () => (universities.data || []).filter((u) => u.is_active),
    [universities.data]
  );
  const activeDepartments = useMemo(
    () => (departments.data || []).filter((d) => d.is_active),
    [departments.data]
  );
  const activeCourses = useMemo(
    () => (courses.data || []).filter((c) => c.is_active),
    [courses.data]
  );
  const activeYears = useMemo(
    () => (years.data || []).filter((y) => y.is_active),
    [years.data]
  );
  const activeSemesters = useMemo(
    () => (semesters.data || []).filter((s) => s.is_active),
    [semesters.data]
  );

  // If DB has no universities or departments yet, open the missing master tab first for Super Admin
  useEffect(() => {
    if (didAutoSelectInitialTab || universities.isLoading || departments.isLoading) return;
    if (isUnivAdmin && activeUniversities.length === 0) {
      setTab("universities");
    } else if (isUnivAdmin && activeDepartments.length === 0) {
      setTab("departments");
    }
    setDidAutoSelectInitialTab(true);
  }, [
    didAutoSelectInitialTab,
    isUnivAdmin,
    universities.isLoading,
    departments.isLoading,
    activeUniversities.length,
    activeDepartments.length,
  ]);

  // Form states
  const [univForm, setUnivForm] = useState({
    name: "",
    code: "",
    timezone: "Asia/Kolkata",
    contact_email: "",
    address: "",
  });
  const [deptForm, setDeptForm] = useState({ university: "", name: "", code: "" });
  const [courseForm, setCourseForm] = useState({
    department: "",
    name: "",
    code: "",
    duration_years: 3,
  });
  const [ayForm, setAyForm] = useState({
    university: "",
    name: "2026-2027",
    start_date: "",
    end_date: "",
    is_current: true,
  });
  const [semForm, setSemForm] = useState({
    academic_year: "",
    name: "Semester 1",
    number: 1,
    start_date: "",
    end_date: "",
    is_current: true,
  });
  const [classForm, setClassForm] = useState({
    course: "",
    semester: "",
    name: "A",
    room_code: "",
  });

  // Auto-select single available parent options
  useEffect(() => {
    if (activeUniversities.length === 1) {
      const onlyUniv = activeUniversities[0].id;
      setDeptForm((p) => (p.university === onlyUniv ? p : { ...p, university: onlyUniv }));
      setAyForm((p) => (p.university === onlyUniv ? p : { ...p, university: onlyUniv }));
    } else if (activeUniversities.length === 0) {
      setDeptForm((p) => (p.university === "" ? p : { ...p, university: "" }));
      setAyForm((p) => (p.university === "" ? p : { ...p, university: "" }));
    }
  }, [activeUniversities]);

  useEffect(() => {
    if (activeDepartments.length === 1) {
      const onlyDept = activeDepartments[0].id;
      setCourseForm((p) => (p.department === onlyDept ? p : { ...p, department: onlyDept }));
    } else if (activeDepartments.length === 0) {
      setCourseForm((p) => (p.department === "" ? p : { ...p, department: "" }));
    }
  }, [activeDepartments]);

  useEffect(() => {
    if (activeYears.length === 1) {
      const onlyAy = activeYears[0].id;
      setSemForm((p) => (p.academic_year === onlyAy ? p : { ...p, academic_year: onlyAy }));
    } else if (activeYears.length === 0) {
      setSemForm((p) => (p.academic_year === "" ? p : { ...p, academic_year: "" }));
    }
  }, [activeYears]);

  useEffect(() => {
    if (activeCourses.length === 1) {
      const onlyCourse = activeCourses[0].id;
      setClassForm((p) => (p.course === onlyCourse ? p : { ...p, course: onlyCourse }));
    } else if (activeCourses.length === 0) {
      setClassForm((p) => (p.course === "" ? p : { ...p, course: "" }));
    }
  }, [activeCourses]);

  useEffect(() => {
    if (activeSemesters.length === 1) {
      const onlySem = activeSemesters[0].id;
      setClassForm((p) => (p.semester === onlySem ? p : { ...p, semester: onlySem }));
    } else if (activeSemesters.length === 0) {
      setClassForm((p) => (p.semester === "" ? p : { ...p, semester: "" }));
    }
  }, [activeSemesters]);

  const onSuccess = (key: string, msg: string) => {
    setFieldErrors({});
    qc.invalidateQueries({ queryKey: [key] });
    qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    setFeedback({ type: "ok", msg });
  };
  const onError = (err: unknown) => {
    setFeedback({ type: "err", msg: extractApiErrorMessage(err) });
    setFieldErrors(extractApiFieldErrors(err));
  };

  const univMut = useMutation({
    mutationFn: () =>
      createUniversity({
        name: univForm.name.trim(),
        code: univForm.code.trim(),
        timezone: univForm.timezone.trim() || "Asia/Kolkata",
        contact_email: univForm.contact_email.trim(),
        address: univForm.address.trim(),
      }),
    onSuccess: (created) => {
      setUnivForm({ name: "", code: "", timezone: "Asia/Kolkata", contact_email: "", address: "" });
      setDeptForm((p) => ({ ...p, university: created.id }));
      setAyForm((p) => ({ ...p, university: created.id }));
      onSuccess("universities", `University "${created.name}" (${created.code}) created.`);
    },
    onError,
  });

  const deptMut = useMutation({
    mutationFn: () =>
      createDepartment({
        university: deptForm.university,
        name: deptForm.name.trim(),
        code: deptForm.code.trim(),
      }),
    onSuccess: (created) => {
      setDeptForm((p) => ({ ...p, name: "", code: "" }));
      setCourseForm((p) => ({ ...p, department: created.id }));
      onSuccess("departments", `Department "${created.name}" (${created.code}) created.`);
    },
    onError,
  });

  const courseMut = useMutation({
    mutationFn: () =>
      createCourse({
        department: courseForm.department,
        name: courseForm.name.trim(),
        code: courseForm.code.trim(),
        duration_years: Number(courseForm.duration_years) || 3,
      }),
    onSuccess: (created) => {
      setCourseForm((f) => ({ ...f, name: "", code: "" }));
      setClassForm((c) => ({ ...c, course: created.id }));
      onSuccess("courses", `Course "${created.name}" (${created.code}) created.`);
    },
    onError,
  });

  const ayMut = useMutation({
    mutationFn: () =>
      createAcademicYear({
        university: ayForm.university,
        name: ayForm.name.trim(),
        start_date: ayForm.start_date,
        end_date: ayForm.end_date,
        is_current: ayForm.is_current,
      }),
    onSuccess: (created) => {
      setAyForm((f) => ({ ...f, name: "", start_date: "", end_date: "" }));
      setSemForm((s) => ({ ...s, academic_year: created.id }));
      onSuccess("academic-years", `Academic Year "${created.name}" created.`);
    },
    onError,
  });

  const semMut = useMutation({
    mutationFn: () =>
      createSemester({
        academic_year: semForm.academic_year,
        name: semForm.name.trim(),
        number: Number(semForm.number),
        start_date: semForm.start_date,
        end_date: semForm.end_date,
        is_current: semForm.is_current,
      }),
    onSuccess: (created) => {
      setSemForm((f) => ({ ...f, name: "", start_date: "", end_date: "" }));
      setClassForm((c) => ({ ...c, semester: created.id }));
      onSuccess("semesters", `Semester "${created.name}" created.`);
    },
    onError,
  });

  const classMut = useMutation({
    mutationFn: () =>
      createClassSection({
        course: classForm.course,
        semester: classForm.semester,
        name: classForm.name.trim(),
        room_code: classForm.room_code.trim(),
      }),
    onSuccess: (created) => {
      setClassForm((f) => ({ ...f, name: "", room_code: "" }));
      onSuccess("classes", `Class Section "${created.course_code} ${created.name}" created.`);
    },
    onError,
  });

  // Disabled reasons per form
  const univDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (!univForm.name.trim()) reasons.push("Enter university name.");
    if (!univForm.code.trim()) reasons.push("Enter university code.");
    if (!univForm.timezone.trim()) reasons.push("Enter timezone.");
    return reasons;
  }, [univForm]);

  const deptDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (universities.isLoading) reasons.push("Loading universities...");
    else if (universities.isError) reasons.push("Universities failed to load.");
    else if (activeUniversities.length === 0) reasons.push("Create a university first.");
    else if (!deptForm.university) reasons.push("Select a university.");
    if (!deptForm.name.trim()) reasons.push("Enter department name.");
    if (!deptForm.code.trim()) reasons.push("Enter department code.");
    return reasons;
  }, [universities.isLoading, universities.isError, activeUniversities.length, deptForm]);

  const courseDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (departments.isLoading) reasons.push("Loading departments...");
    else if (departments.isError) reasons.push("Departments failed to load.");
    else if (activeDepartments.length === 0) reasons.push("Create a department first.");
    else if (!courseForm.department) reasons.push("Select a department.");
    if (!courseForm.name.trim()) reasons.push("Enter course name.");
    if (!courseForm.code.trim()) reasons.push("Enter course code.");
    return reasons;
  }, [departments.isLoading, departments.isError, activeDepartments.length, courseForm]);

  const ayDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (universities.isLoading) reasons.push("Loading universities...");
    else if (universities.isError) reasons.push("Universities failed to load.");
    else if (activeUniversities.length === 0) reasons.push("Create a university first.");
    else if (!ayForm.university) reasons.push("Select a university.");
    if (!ayForm.name.trim()) reasons.push("Enter academic year name.");
    if (!ayForm.start_date) reasons.push("Select start date.");
    if (!ayForm.end_date) reasons.push("Select end date.");
    else if (ayForm.start_date && ayForm.end_date <= ayForm.start_date) {
      reasons.push("End date must be after start date.");
    }
    return reasons;
  }, [universities.isLoading, universities.isError, activeUniversities.length, ayForm]);

  const semDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (years.isLoading) reasons.push("Loading academic years...");
    else if (years.isError) reasons.push("Academic years failed to load.");
    else if (activeYears.length === 0) reasons.push("Create an academic year first.");
    else if (!semForm.academic_year) reasons.push("Select an academic year.");
    if (!semForm.name.trim()) reasons.push("Enter semester name.");
    if (!semForm.start_date) reasons.push("Select start date.");
    if (!semForm.end_date) reasons.push("Select end date.");
    else if (semForm.start_date && semForm.end_date <= semForm.start_date) {
      reasons.push("End date must be after start date.");
    }
    return reasons;
  }, [years.isLoading, years.isError, activeYears.length, semForm]);

  const classDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (courses.isLoading) reasons.push("Loading courses...");
    else if (courses.isError) reasons.push("Courses failed to load.");
    else if (activeCourses.length === 0) reasons.push("Create a course first.");
    else if (!classForm.course) reasons.push("Select a course.");
    if (semesters.isLoading) reasons.push("Loading semesters...");
    else if (semesters.isError) reasons.push("Semesters failed to load.");
    else if (activeSemesters.length === 0) reasons.push("Create a semester first.");
    else if (!classForm.semester) reasons.push("Select a semester.");
    if (!classForm.name.trim()) reasons.push("Enter section name.");
    return reasons;
  }, [
    courses.isLoading,
    courses.isError,
    activeCourses.length,
    semesters.isLoading,
    semesters.isError,
    activeSemesters.length,
    classForm,
  ]);

  const tabs: { key: TabKey; label: string }[] = [
    ...(isUnivAdmin ? [{ key: "universities" as const, label: "Universities" }] : []),
    ...(isUnivAdmin ? [{ key: "departments" as const, label: "Departments" }] : []),
    { key: "courses", label: "Courses" },
    { key: "years", label: "Years & Semesters" },
    { key: "classes", label: "Classes / Sections" },
  ];

  const singleUniv = activeUniversities.length === 1 ? activeUniversities[0] : undefined;
  const singleDept = activeDepartments.length === 1 ? activeDepartments[0] : undefined;
  const singleYear = activeYears.length === 1 ? activeYears[0] : undefined;
  const singleCourse = activeCourses.length === 1 ? activeCourses[0] : undefined;
  const singleSemester = activeSemesters.length === 1 ? activeSemesters[0] : undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Academic Setup</h1>
        <p className="text-sm text-muted-foreground">
          Manage Universities, Departments, Courses, Academic Years, Semesters, and Class Sections.
        </p>
      </div>

      {!universities.isLoading && !universities.isError && activeUniversities.length === 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200"
        >
          <span>
            No active universities exist yet. {isSuperAdmin ? "Create a University first to unlock Departments, Academic Years, and Staff." : "Ask a Super Admin to create a University."}
          </span>
          {isSuperAdmin && tab !== "universities" && (
            <Button size="sm" variant="outline" onClick={() => setTab("universities")}>
              Go to Universities
            </Button>
          )}
        </div>
      )}

      {!universities.isLoading &&
        activeUniversities.length > 0 &&
        !departments.isLoading &&
        !departments.isError &&
        activeDepartments.length === 0 && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200"
          >
            <span>
              No active departments exist yet. Create a Department before adding Courses or Staff.
            </span>
            {isUnivAdmin && tab !== "departments" && (
              <Button size="sm" variant="outline" onClick={() => setTab("departments")}>
                Go to Departments
              </Button>
            )}
          </div>
        )}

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

      <div className="flex flex-wrap gap-2 border-b pb-2">
        {tabs.map((t) => (
          <Button
            key={t.key}
            variant={tab === t.key ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setTab(t.key);
              setFieldErrors({});
            }}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "universities" && isUnivAdmin && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add University</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {!isSuperAdmin ? (
                <p className="text-sm text-muted-foreground">
                  Only an authorized Super Admin can create new universities.
                </p>
              ) : (
                <>
                  <div>
                    <Label htmlFor="univ-name">University Name</Label>
                    <Input
                      id="univ-name"
                      value={univForm.name}
                      onChange={(e) => setUnivForm({ ...univForm, name: e.target.value })}
                      placeholder="e.g. Periyar University"
                    />
                    <FieldError message={fieldErrors.name} />
                  </div>
                  <div>
                    <Label htmlFor="univ-code">University Code</Label>
                    <Input
                      id="univ-code"
                      value={univForm.code}
                      onChange={(e) => setUnivForm({ ...univForm, code: e.target.value })}
                      placeholder="e.g. PU"
                    />
                    <FieldError message={fieldErrors.code} />
                  </div>
                  <div>
                    <Label htmlFor="univ-tz">Timezone (IANA)</Label>
                    <Input
                      id="univ-tz"
                      value={univForm.timezone}
                      onChange={(e) => setUnivForm({ ...univForm, timezone: e.target.value })}
                      placeholder="Asia/Kolkata"
                    />
                    <FieldError message={fieldErrors.timezone} />
                  </div>
                  <div>
                    <Label htmlFor="univ-email">Contact Email (Optional)</Label>
                    <Input
                      id="univ-email"
                      type="email"
                      value={univForm.contact_email}
                      onChange={(e) => setUnivForm({ ...univForm, contact_email: e.target.value })}
                      placeholder="registrar@university.edu"
                    />
                    <FieldError message={fieldErrors.contact_email} />
                  </div>
                  <div>
                    <Label htmlFor="univ-address">Address (Optional)</Label>
                    <Input
                      id="univ-address"
                      value={univForm.address}
                      onChange={(e) => setUnivForm({ ...univForm, address: e.target.value })}
                      placeholder="Campus address"
                    />
                  </div>
                  <Button
                    disabled={univDisabledReasons.length > 0 || univMut.isPending}
                    onClick={() => univMut.mutate()}
                  >
                    {univMut.isPending ? "Creating..." : "Create University"}
                  </Button>
                  <DisabledReasonsHint
                    reasons={univDisabledReasons}
                    isPending={univMut.isPending}
                  />
                </>
              )}
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Universities</CardTitle>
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
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Code</th>
                    <th>Name</th>
                    <th>Timezone</th>
                    <th>Contact Email</th>
                  </tr>
                </thead>
                <tbody>
                  {(universities.data || []).map((u) => (
                    <tr key={u.id} className="border-b">
                      <td className="py-2 font-medium">{u.code}</td>
                      <td>{u.name}</td>
                      <td>{u.timezone}</td>
                      <td>{u.contact_email || "—"}</td>
                    </tr>
                  ))}
                  {!universities.isLoading &&
                    !universities.isError &&
                    (universities.data || []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          No universities found.
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "departments" && isUnivAdmin && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Department</CardTitle>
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
              <div>
                <Label htmlFor="dept-univ-select">University</Label>
                <Select
                  id="dept-univ-select"
                  className="mt-1"
                  value={deptForm.university}
                  disabled={activeUniversities.length === 0}
                  onChange={(e) => setDeptForm({ ...deptForm, university: e.target.value })}
                >
                  {activeUniversities.length === 0 && (
                    <option value="">No active universities available</option>
                  )}
                  {activeUniversities.length > 1 && (
                    <option value="">Select university...</option>
                  )}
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
                <FieldError message={fieldErrors.university} />
              </div>
              <div>
                <Label htmlFor="acad-dept-name">Department Name</Label>
                <Input
                  id="acad-dept-name"
                  value={deptForm.name}
                  onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                  placeholder="e.g. Computer Science"
                />
                <FieldError message={fieldErrors.name} />
              </div>
              <div>
                <Label htmlFor="acad-dept-code">Department Code</Label>
                <Input
                  id="acad-dept-code"
                  value={deptForm.code}
                  onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                  placeholder="e.g. CS"
                />
                <FieldError message={fieldErrors.code} />
              </div>
              <Button
                disabled={deptDisabledReasons.length > 0 || deptMut.isPending}
                onClick={() => deptMut.mutate()}
              >
                {deptMut.isPending ? "Creating..." : "Create Department"}
              </Button>
              <DisabledReasonsHint
                reasons={deptDisabledReasons}
                isPending={deptMut.isPending}
              />
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Departments</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {departments.isError && (
                <QueryErrorAlert
                  label="departments"
                  error={departments.error}
                  onRetry={() => departments.refetch()}
                  isFetching={departments.isFetching}
                />
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Code</th>
                    <th>Name</th>
                    <th>University</th>
                  </tr>
                </thead>
                <tbody>
                  {(departments.data || []).map((d) => (
                    <tr key={d.id} className="border-b">
                      <td className="py-2 font-medium">{d.code}</td>
                      <td>{d.name}</td>
                      <td>{d.university_name}</td>
                    </tr>
                  ))}
                  {!departments.isLoading &&
                    !departments.isError &&
                    (departments.data || []).length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-muted-foreground">
                          No departments found.
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "courses" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Programme / Course</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {departments.isError && (
                <QueryErrorAlert
                  label="departments"
                  error={departments.error}
                  onRetry={() => departments.refetch()}
                  isFetching={departments.isFetching}
                />
              )}
              <div>
                <Label htmlFor="course-dept">Department</Label>
                <Select
                  id="course-dept"
                  className="mt-1"
                  value={courseForm.department}
                  disabled={activeDepartments.length === 0}
                  onChange={(e) => setCourseForm({ ...courseForm, department: e.target.value })}
                >
                  {activeDepartments.length === 0 && (
                    <option value="">No active departments available</option>
                  )}
                  {activeDepartments.length > 1 && (
                    <option value="">Select department...</option>
                  )}
                  {activeDepartments.map((d) => (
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
                <FieldError message={fieldErrors.department} />
              </div>
              <div>
                <Label htmlFor="course-name">Course Name</Label>
                <Input
                  id="course-name"
                  value={courseForm.name}
                  onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
                  placeholder="e.g. B.Sc. Computer Science"
                />
                <FieldError message={fieldErrors.name} />
              </div>
              <div>
                <Label htmlFor="course-code">Code</Label>
                <Input
                  id="course-code"
                  value={courseForm.code}
                  onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
                  placeholder="BSCCS"
                />
                <FieldError message={fieldErrors.code} />
              </div>
              <div>
                <Label htmlFor="course-duration">Duration (Years)</Label>
                <Input
                  id="course-duration"
                  type="number"
                  min={1}
                  value={courseForm.duration_years}
                  onChange={(e) =>
                    setCourseForm({ ...courseForm, duration_years: Number(e.target.value) })
                  }
                />
              </div>
              <Button
                disabled={courseDisabledReasons.length > 0 || courseMut.isPending}
                onClick={() => courseMut.mutate()}
              >
                {courseMut.isPending ? "Creating..." : "Create Course"}
              </Button>
              <DisabledReasonsHint
                reasons={courseDisabledReasons}
                isPending={courseMut.isPending}
              />
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Courses</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {courses.isError && (
                <QueryErrorAlert
                  label="courses"
                  error={courses.error}
                  onRetry={() => courses.refetch()}
                  isFetching={courses.isFetching}
                />
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Code</th>
                    <th>Name</th>
                    <th>Department</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {(courses.data || []).map((c) => (
                    <tr key={c.id} className="border-b">
                      <td className="py-2 font-medium">{c.code}</td>
                      <td>{c.name}</td>
                      <td>{c.department_name}</td>
                      <td>{c.duration_years} yrs</td>
                    </tr>
                  ))}
                  {!courses.isLoading &&
                    !courses.isError &&
                    (courses.data || []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          No courses found.
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "years" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Academic Years</CardTitle>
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
              {years.isError && (
                <QueryErrorAlert
                  label="academic years"
                  error={years.error}
                  onRetry={() => years.refetch()}
                  isFetching={years.isFetching}
                />
              )}
              <div>
                <Label htmlFor="ay-university">University</Label>
                <Select
                  id="ay-university"
                  className="mt-1"
                  value={ayForm.university}
                  disabled={activeUniversities.length === 0}
                  onChange={(e) => setAyForm({ ...ayForm, university: e.target.value })}
                >
                  {activeUniversities.length === 0 && (
                    <option value="">No active universities available</option>
                  )}
                  {activeUniversities.length > 1 && (
                    <option value="">Select university...</option>
                  )}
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
              </div>
              <div>
                <Label htmlFor="ay-name">Name</Label>
                <Input
                  id="ay-name"
                  value={ayForm.name}
                  onChange={(e) => setAyForm({ ...ayForm, name: e.target.value })}
                />
                <FieldError message={fieldErrors.name} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="ay-start">Start Date</Label>
                  <Input
                    id="ay-start"
                    type="date"
                    value={ayForm.start_date}
                    onChange={(e) => setAyForm({ ...ayForm, start_date: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="ay-end">End Date</Label>
                  <Input
                    id="ay-end"
                    type="date"
                    value={ayForm.end_date}
                    onChange={(e) => setAyForm({ ...ayForm, end_date: e.target.value })}
                  />
                  <FieldError message={fieldErrors.end_date} />
                </div>
              </div>
              <Button
                disabled={ayDisabledReasons.length > 0 || ayMut.isPending}
                onClick={() => ayMut.mutate()}
              >
                {ayMut.isPending ? "Creating..." : "Create Academic Year"}
              </Button>
              <DisabledReasonsHint reasons={ayDisabledReasons} isPending={ayMut.isPending} />
              <ul className="divide-y pt-2 text-sm">
                {(years.data || []).map((y) => (
                  <li key={y.id} className="flex justify-between py-1.5">
                    <span>{y.name}</span>
                    <span className="text-muted-foreground">
                      {y.start_date} to {y.end_date}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Semesters</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {semesters.isError && (
                <QueryErrorAlert
                  label="semesters"
                  error={semesters.error}
                  onRetry={() => semesters.refetch()}
                  isFetching={semesters.isFetching}
                />
              )}
              <div>
                <Label htmlFor="sem-ay">Academic Year</Label>
                <Select
                  id="sem-ay"
                  className="mt-1"
                  value={semForm.academic_year}
                  disabled={activeYears.length === 0}
                  onChange={(e) => setSemForm({ ...semForm, academic_year: e.target.value })}
                >
                  {activeYears.length === 0 && (
                    <option value="">No active academic years available</option>
                  )}
                  {activeYears.length > 1 && (
                    <option value="">Select academic year...</option>
                  )}
                  {activeYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </Select>
                {singleYear && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected academic year: <span className="font-medium text-foreground">{singleYear.name}</span>
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="sem-name">Name</Label>
                  <Input
                    id="sem-name"
                    value={semForm.name}
                    onChange={(e) => setSemForm({ ...semForm, name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sem-number">Number</Label>
                  <Input
                    id="sem-number"
                    type="number"
                    min={1}
                    value={semForm.number}
                    onChange={(e) => setSemForm({ ...semForm, number: Number(e.target.value) })}
                  />
                  <FieldError message={fieldErrors.number} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="sem-start">Start Date</Label>
                  <Input
                    id="sem-start"
                    type="date"
                    value={semForm.start_date}
                    onChange={(e) => setSemForm({ ...semForm, start_date: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sem-end">End Date</Label>
                  <Input
                    id="sem-end"
                    type="date"
                    value={semForm.end_date}
                    onChange={(e) => setSemForm({ ...semForm, end_date: e.target.value })}
                  />
                  <FieldError message={fieldErrors.end_date} />
                </div>
              </div>
              <Button
                disabled={semDisabledReasons.length > 0 || semMut.isPending}
                onClick={() => semMut.mutate()}
              >
                {semMut.isPending ? "Creating..." : "Create Semester"}
              </Button>
              <DisabledReasonsHint reasons={semDisabledReasons} isPending={semMut.isPending} />
              <ul className="divide-y pt-2 text-sm">
                {(semesters.data || []).map((s) => (
                  <li key={s.id} className="flex justify-between py-1.5">
                    <span>
                      {s.academic_year_name} — {s.name}
                    </span>
                    <span className="text-muted-foreground">{s.start_date}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "classes" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Class / Section</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {courses.isError && (
                <QueryErrorAlert
                  label="courses"
                  error={courses.error}
                  onRetry={() => courses.refetch()}
                  isFetching={courses.isFetching}
                />
              )}
              {semesters.isError && (
                <QueryErrorAlert
                  label="semesters"
                  error={semesters.error}
                  onRetry={() => semesters.refetch()}
                  isFetching={semesters.isFetching}
                />
              )}
              <div>
                <Label htmlFor="class-course">Course</Label>
                <Select
                  id="class-course"
                  className="mt-1"
                  value={classForm.course}
                  disabled={activeCourses.length === 0}
                  onChange={(e) => setClassForm({ ...classForm, course: e.target.value })}
                >
                  {activeCourses.length === 0 && (
                    <option value="">No active courses available</option>
                  )}
                  {activeCourses.length > 1 && <option value="">Select course...</option>}
                  {activeCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </Select>
                {singleCourse && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected course: <span className="font-medium text-foreground">{singleCourse.code} - {singleCourse.name}</span>
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="class-semester">Semester</Label>
                <Select
                  id="class-semester"
                  className="mt-1"
                  value={classForm.semester}
                  disabled={activeSemesters.length === 0}
                  onChange={(e) => setClassForm({ ...classForm, semester: e.target.value })}
                >
                  {activeSemesters.length === 0 && (
                    <option value="">No active semesters available</option>
                  )}
                  {activeSemesters.length > 1 && <option value="">Select semester...</option>}
                  {activeSemesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.academic_year_name} - {s.name}
                    </option>
                  ))}
                </Select>
                {singleSemester && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected semester: <span className="font-medium text-foreground">{singleSemester.academic_year_name} - {singleSemester.name}</span>
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="class-name">Section Name</Label>
                <Input
                  id="class-name"
                  value={classForm.name}
                  onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                  placeholder="A"
                />
                <FieldError message={fieldErrors.name} />
              </div>
              <div>
                <Label htmlFor="class-room">Room Code</Label>
                <Input
                  id="class-room"
                  value={classForm.room_code}
                  onChange={(e) => setClassForm({ ...classForm, room_code: e.target.value })}
                  placeholder="CS-101"
                />
              </div>
              <Button
                disabled={classDisabledReasons.length > 0 || classMut.isPending}
                onClick={() => classMut.mutate()}
              >
                {classMut.isPending ? "Creating..." : "Create Class Section"}
              </Button>
              <DisabledReasonsHint
                reasons={classDisabledReasons}
                isPending={classMut.isPending}
              />
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Class Sections</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {classes.isError && (
                <QueryErrorAlert
                  label="class sections"
                  error={classes.error}
                  onRetry={() => classes.refetch()}
                  isFetching={classes.isFetching}
                />
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2">Course</th>
                    <th>Semester</th>
                    <th>Section</th>
                    <th>Room</th>
                  </tr>
                </thead>
                <tbody>
                  {(classes.data || []).map((cls) => (
                    <tr key={cls.id} className="border-b">
                      <td className="py-2 font-medium">{cls.course_code}</td>
                      <td>{cls.semester_name}</td>
                      <td>{cls.name}</td>
                      <td>{cls.room_code || "—"}</td>
                    </tr>
                  ))}
                  {!classes.isLoading &&
                    !classes.isError &&
                    (classes.data || []).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          No class sections found.
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
