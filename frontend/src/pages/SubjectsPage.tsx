import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DisabledReasonsHint, FieldError, QueryErrorAlert } from "@/components/FormHelpers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  listAcademicYears,
  listClassSections,
  listCourses,
  listDepartments,
  listSemesters,
} from "@/features/academics/academicsApi";
import { useAuth } from "@/features/auth/AuthContext";
import { listStaff } from "@/features/staff/staffApi";
import {
  createStaffAssignment,
  createSubject,
  listStaffAssignments,
  listSubjects,
} from "@/features/subjects/subjectsApi";
import { extractApiErrorMessage, extractApiFieldErrors } from "@/services/api";

export function SubjectsPage() {
  const qc = useQueryClient();
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"]);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const departments = useQuery({ queryKey: ["departments"], queryFn: listDepartments });
  const courses = useQuery({ queryKey: ["courses"], queryFn: listCourses });
  const years = useQuery({ queryKey: ["academic-years"], queryFn: listAcademicYears });
  const semesters = useQuery({ queryKey: ["semesters"], queryFn: listSemesters });
  const classes = useQuery({ queryKey: ["classes"], queryFn: listClassSections });
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => listStaff(), enabled: isAdmin });
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: listSubjects });
  const assignments = useQuery({
    queryKey: ["staff-assignments"],
    queryFn: () => listStaffAssignments(),
  });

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
  const activeClasses = useMemo(
    () => (classes.data || []).filter((c) => c.is_active),
    [classes.data]
  );
  const activeStaff = useMemo(
    () => (staff.data || []).filter((s) => s.is_active),
    [staff.data]
  );

  const [subForm, setSubForm] = useState({
    department: "",
    course: "",
    academic_year: "",
    semester: "",
    code: "",
    name: "",
    subject_type: "THEORY" as "THEORY" | "PRACTICAL" | "CONFIGURABLE",
    max_internal_marks: "25.00",
  });

  const [assignForm, setAssignForm] = useState({
    staff: "",
    class_section: "",
    subject: "",
    is_primary: true,
  });

  const deptCourses = useMemo(
    () => activeCourses.filter((c) => !subForm.department || c.department === subForm.department),
    [activeCourses, subForm.department]
  );
  const filteredSemesters = useMemo(
    () =>
      activeSemesters.filter(
        (s) => !subForm.academic_year || s.academic_year === subForm.academic_year
      ),
    [activeSemesters, subForm.academic_year]
  );

  const selectedClassObj = activeClasses.find((c) => c.id === assignForm.class_section);
  const filteredAssignSubjects = useMemo(
    () =>
      (subjects.data || []).filter(
        (sb) =>
          !selectedClassObj ||
          (sb.course === selectedClassObj.course && sb.semester === selectedClassObj.semester)
      ),
    [subjects.data, selectedClassObj]
  );

  // Auto-select single available options
  useEffect(() => {
    if (activeDepartments.length === 1) {
      const onlyDept = activeDepartments[0].id;
      setSubForm((p) => (p.department === onlyDept ? p : { ...p, department: onlyDept }));
    } else if (activeDepartments.length === 0) {
      setSubForm((p) => (p.department === "" ? p : { ...p, department: "" }));
    }
  }, [activeDepartments]);

  useEffect(() => {
    if (deptCourses.length === 1) {
      const onlyCourse = deptCourses[0].id;
      setSubForm((p) => (p.course === onlyCourse ? p : { ...p, course: onlyCourse }));
    } else if (subForm.course && !deptCourses.some((c) => c.id === subForm.course)) {
      setSubForm((p) => ({ ...p, course: "" }));
    }
  }, [deptCourses, subForm.course]);

  useEffect(() => {
    if (activeYears.length === 1) {
      const onlyAy = activeYears[0].id;
      setSubForm((p) => (p.academic_year === onlyAy ? p : { ...p, academic_year: onlyAy }));
    }
  }, [activeYears]);

  useEffect(() => {
    if (filteredSemesters.length === 1) {
      const onlySem = filteredSemesters[0].id;
      setSubForm((p) => (p.semester === onlySem ? p : { ...p, semester: onlySem }));
    } else if (subForm.semester && !filteredSemesters.some((s) => s.id === subForm.semester)) {
      setSubForm((p) => ({ ...p, semester: "" }));
    }
  }, [filteredSemesters, subForm.semester]);

  useEffect(() => {
    if (activeStaff.length === 1) {
      const onlyStaff = activeStaff[0].id;
      setAssignForm((p) => (p.staff === onlyStaff ? p : { ...p, staff: onlyStaff }));
    }
  }, [activeStaff]);

  useEffect(() => {
    if (activeClasses.length === 1) {
      const onlyClass = activeClasses[0].id;
      setAssignForm((p) => (p.class_section === onlyClass ? p : { ...p, class_section: onlyClass }));
    }
  }, [activeClasses]);

  useEffect(() => {
    if (filteredAssignSubjects.length === 1) {
      const onlySub = filteredAssignSubjects[0].id;
      setAssignForm((p) => (p.subject === onlySub ? p : { ...p, subject: onlySub }));
    } else if (
      assignForm.subject &&
      !filteredAssignSubjects.some((sb) => sb.id === assignForm.subject)
    ) {
      setAssignForm((p) => ({ ...p, subject: "" }));
    }
  }, [filteredAssignSubjects, assignForm.subject]);

  const subDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (departments.isLoading) reasons.push("Loading departments...");
    else if (departments.isError) reasons.push("Departments failed to load.");
    else if (activeDepartments.length === 0) reasons.push("Create a department first.");
    else if (!subForm.department) reasons.push("Select a department.");

    if (deptCourses.length === 0 && !courses.isLoading) reasons.push("Create a course first.");
    else if (!subForm.course) reasons.push("Select a course.");

    if (activeYears.length === 0 && !years.isLoading) reasons.push("Create an academic year first.");
    else if (!subForm.academic_year) reasons.push("Select an academic year.");

    if (filteredSemesters.length === 0 && !semesters.isLoading) reasons.push("Create a semester first.");
    else if (!subForm.semester) reasons.push("Select a semester.");

    if (!subForm.code.trim()) reasons.push("Enter subject code.");
    if (!subForm.name.trim()) reasons.push("Enter subject name.");
    return reasons;
  }, [
    departments.isLoading,
    departments.isError,
    activeDepartments.length,
    deptCourses.length,
    courses.isLoading,
    activeYears.length,
    years.isLoading,
    filteredSemesters.length,
    semesters.isLoading,
    subForm,
  ]);

  const assignDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (staff.isLoading) reasons.push("Loading staff...");
    else if (staff.isError) reasons.push("Staff failed to load.");
    else if (activeStaff.length === 0) reasons.push("Create a staff account first.");
    else if (!assignForm.staff) reasons.push("Select a staff member.");

    if (activeClasses.length === 0 && !classes.isLoading) reasons.push("Create a class section first.");
    else if (!assignForm.class_section) reasons.push("Select a class section.");

    if (filteredAssignSubjects.length === 0 && !subjects.isLoading) {
      reasons.push("Create a matching subject for the selected class.");
    } else if (!assignForm.subject) {
      reasons.push("Select a subject.");
    }
    return reasons;
  }, [
    staff.isLoading,
    staff.isError,
    activeStaff.length,
    activeClasses.length,
    classes.isLoading,
    filteredAssignSubjects.length,
    subjects.isLoading,
    assignForm,
  ]);

  const subMut = useMutation({
    mutationFn: () => {
      const courseObj = activeCourses.find((c) => c.id === subForm.course);
      return createSubject({
        course: subForm.course,
        academic_year: subForm.academic_year,
        semester: subForm.semester,
        code: subForm.code.trim(),
        name: subForm.name.trim(),
        subject_type: subForm.subject_type,
        max_internal_marks: subForm.max_internal_marks,
        department: courseObj?.department || subForm.department,
      });
    },
    onSuccess: (created) => {
      setFieldErrors({});
      qc.invalidateQueries({ queryKey: ["subjects"] });
      setFeedback({ type: "ok", msg: `Subject "${created.code} - ${created.name}" created.` });
      setSubForm((f) => ({ ...f, code: "", name: "" }));
    },
    onError: (err) => {
      setFeedback({ type: "err", msg: extractApiErrorMessage(err) });
      setFieldErrors(extractApiFieldErrors(err));
    },
  });

  const assignMut = useMutation({
    mutationFn: () => createStaffAssignment(assignForm),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff-assignments"] });
      setFeedback({ type: "ok", msg: "Staff assigned to subject & class." });
      setAssignForm((prev) => ({
        ...prev,
        subject: filteredAssignSubjects.length === 1 ? filteredAssignSubjects[0].id : "",
      }));
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Subjects & Staff Assignments</h1>
        <p className="text-sm text-muted-foreground">
          {isAdmin
            ? "Define subjects and authorize teaching staff for specific classes and subjects."
            : "View your assigned classes and subjects."}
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

      {isAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create Subject</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {departments.isError && (
                <div className="sm:col-span-2">
                  <QueryErrorAlert
                    label="departments"
                    error={departments.error}
                    onRetry={() => departments.refetch()}
                    isFetching={departments.isFetching}
                  />
                </div>
              )}
              {courses.isError && (
                <div className="sm:col-span-2">
                  <QueryErrorAlert
                    label="courses"
                    error={courses.error}
                    onRetry={() => courses.refetch()}
                    isFetching={courses.isFetching}
                  />
                </div>
              )}
              {years.isError && (
                <div className="sm:col-span-2">
                  <QueryErrorAlert
                    label="academic years"
                    error={years.error}
                    onRetry={() => years.refetch()}
                    isFetching={years.isFetching}
                  />
                </div>
              )}
              {semesters.isError && (
                <div className="sm:col-span-2">
                  <QueryErrorAlert
                    label="semesters"
                    error={semesters.error}
                    onRetry={() => semesters.refetch()}
                    isFetching={semesters.isFetching}
                  />
                </div>
              )}

              <div>
                <Label htmlFor="sub-dept">Department</Label>
                <Select
                  id="sub-dept"
                  className="mt-1"
                  value={subForm.department}
                  disabled={activeDepartments.length === 0}
                  onChange={(e) =>
                    setSubForm({ ...subForm, department: e.target.value, course: "" })
                  }
                >
                  {activeDepartments.length === 0 && (
                    <option value="">No active departments</option>
                  )}
                  {activeDepartments.length > 1 && <option value="">Select department...</option>}
                  {activeDepartments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="sub-course">Course</Label>
                <Select
                  id="sub-course"
                  className="mt-1"
                  value={subForm.course}
                  disabled={deptCourses.length === 0}
                  onChange={(e) => setSubForm({ ...subForm, course: e.target.value })}
                >
                  {deptCourses.length === 0 && <option value="">No courses available</option>}
                  {deptCourses.length > 1 && <option value="">Select course...</option>}
                  {deptCourses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="sub-ay">Academic Year</Label>
                <Select
                  id="sub-ay"
                  className="mt-1"
                  value={subForm.academic_year}
                  disabled={activeYears.length === 0}
                  onChange={(e) =>
                    setSubForm({ ...subForm, academic_year: e.target.value, semester: "" })
                  }
                >
                  {activeYears.length === 0 && <option value="">No academic years</option>}
                  {activeYears.length > 1 && <option value="">Select academic year...</option>}
                  {activeYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="sub-sem">Semester</Label>
                <Select
                  id="sub-sem"
                  className="mt-1"
                  value={subForm.semester}
                  disabled={filteredSemesters.length === 0}
                  onChange={(e) => setSubForm({ ...subForm, semester: e.target.value })}
                >
                  {filteredSemesters.length === 0 && <option value="">No semesters</option>}
                  {filteredSemesters.length > 1 && <option value="">Select semester...</option>}
                  {filteredSemesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.academic_year_name} - {s.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="sub-code">Subject Code</Label>
                <Input
                  id="sub-code"
                  value={subForm.code}
                  onChange={(e) => setSubForm({ ...subForm, code: e.target.value })}
                  placeholder="CS101"
                />
                <FieldError message={fieldErrors.code} />
              </div>
              <div>
                <Label htmlFor="sub-name">Subject Name</Label>
                <Input
                  id="sub-name"
                  value={subForm.name}
                  onChange={(e) => setSubForm({ ...subForm, name: e.target.value })}
                  placeholder="Data Structures"
                />
                <FieldError message={fieldErrors.name} />
              </div>
              <div>
                <Label htmlFor="sub-type">Type</Label>
                <Select
                  id="sub-type"
                  className="mt-1"
                  value={subForm.subject_type}
                  onChange={(e) =>
                    setSubForm({
                      ...subForm,
                      subject_type: e.target.value as "THEORY" | "PRACTICAL" | "CONFIGURABLE",
                    })
                  }
                >
                  <option value="THEORY">Theory</option>
                  <option value="PRACTICAL">Practical</option>
                  <option value="CONFIGURABLE">Configurable</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="sub-marks">Max Internal Marks</Label>
                <Input
                  id="sub-marks"
                  value={subForm.max_internal_marks}
                  onChange={(e) =>
                    setSubForm({ ...subForm, max_internal_marks: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Button
                  disabled={subDisabledReasons.length > 0 || subMut.isPending}
                  onClick={() => subMut.mutate()}
                >
                  {subMut.isPending ? "Creating..." : "Create Subject"}
                </Button>
                <DisabledReasonsHint
                  reasons={subDisabledReasons}
                  isPending={subMut.isPending}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Assign Staff to Class & Subject</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {staff.isError && (
                <QueryErrorAlert
                  label="staff"
                  error={staff.error}
                  onRetry={() => staff.refetch()}
                  isFetching={staff.isFetching}
                />
              )}
              {classes.isError && (
                <QueryErrorAlert
                  label="class sections"
                  error={classes.error}
                  onRetry={() => classes.refetch()}
                  isFetching={classes.isFetching}
                />
              )}
              <div>
                <Label htmlFor="assign-staff">Staff Member</Label>
                <Select
                  id="assign-staff"
                  className="mt-1"
                  value={assignForm.staff}
                  disabled={activeStaff.length === 0}
                  onChange={(e) => setAssignForm({ ...assignForm, staff: e.target.value })}
                >
                  {activeStaff.length === 0 && <option value="">No staff available</option>}
                  {activeStaff.length > 1 && <option value="">Select staff...</option>}
                  {activeStaff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.employee_code} - {st.full_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="assign-class">Class Section</Label>
                <Select
                  id="assign-class"
                  className="mt-1"
                  value={assignForm.class_section}
                  disabled={activeClasses.length === 0}
                  onChange={(e) =>
                    setAssignForm({
                      ...assignForm,
                      class_section: e.target.value,
                      subject: "",
                    })
                  }
                >
                  {activeClasses.length === 0 && <option value="">No classes available</option>}
                  {activeClasses.length > 1 && <option value="">Select class...</option>}
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.course_code} {c.name} ({c.semester_name})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="assign-subject">Subject</Label>
                <Select
                  id="assign-subject"
                  className="mt-1"
                  value={assignForm.subject}
                  disabled={filteredAssignSubjects.length === 0}
                  onChange={(e) => setAssignForm({ ...assignForm, subject: e.target.value })}
                >
                  {filteredAssignSubjects.length === 0 && (
                    <option value="">No matching subjects</option>
                  )}
                  {filteredAssignSubjects.length > 1 && <option value="">Select subject...</option>}
                  {filteredAssignSubjects.map((sb) => (
                    <option key={sb.id} value={sb.id}>
                      {sb.code} - {sb.name} ({sb.semester_name})
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                disabled={assignDisabledReasons.length > 0 || assignMut.isPending}
                onClick={() => assignMut.mutate()}
              >
                {assignMut.isPending ? "Assigning..." : "Assign Staff"}
              </Button>
              <DisabledReasonsHint
                reasons={assignDisabledReasons}
                isPending={assignMut.isPending}
              />
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active Staff-Subject Assignments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {assignments.isError && (
            <QueryErrorAlert
              label="staff assignments"
              error={assignments.error}
              onRetry={() => assignments.refetch()}
              isFetching={assignments.isFetching}
            />
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2">Staff</th>
                  <th>Class</th>
                  <th>Subject</th>
                  <th>Primary</th>
                </tr>
              </thead>
              <tbody>
                {(assignments.data || []).map((a) => (
                  <tr key={a.id} className="border-b">
                    <td className="py-2 font-medium">
                      {a.staff_employee_code} — {a.staff_name}
                    </td>
                    <td>{a.class_section_label}</td>
                    <td>
                      {a.subject_code} — {a.subject_name}
                    </td>
                    <td>{a.is_primary ? "Yes" : "Co-Instructor"}</td>
                  </tr>
                ))}
                {!assignments.isLoading &&
                  !assignments.isError &&
                  (assignments.data || []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-muted-foreground">
                        No assignments found.
                      </td>
                    </tr>
                  )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
