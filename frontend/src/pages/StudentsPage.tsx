import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { DisabledReasonsHint, QueryErrorAlert } from "@/components/FormHelpers";
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaginationBar } from "@/components/ui/pagination";
import { listClassSections, listDepartments } from "@/features/academics/academicsApi";
import { useAuth } from "@/features/auth/AuthContext";
import {
  backfillStudentQrs,
  createEnrollmentRequest,
  createStudent,
  createStudentCustomField,
  deleteStudentCustomField,
  listEnrollmentRequests,
  listStudentCustomFields,
  listStudents,
  promoteStudents,
  regenerateStudentQr,
  reviewEnrollmentRequest,
} from "@/features/students/studentsApi";
import { extractApiErrorMessage } from "@/services/api";
import type { CustomFieldType, Student, StudentCustomField } from "@/types/academics";

function StudentQrBadge({ payload, size = 140 }: { payload: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [payload, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded border bg-muted text-[11px] text-muted-foreground"
      >
        Generating QR...
      </div>
    );
  }
  return <img src={dataUrl} alt={`QR Code ${payload}`} width={size} height={size} className="rounded border bg-white p-1" />;
}

export function StudentsPage() {
  const qc = useQueryClient();
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(["SUPER_ADMIN", "UNIVERSITY_ADMIN", "DEPARTMENT_ADMIN"]);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedEnrollmentIds, setSelectedEnrollmentIds] = useState<string[]>([]);
  const [targetClassId, setTargetClassId] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [showFieldBuilder, setShowFieldBuilder] = useState(false);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
  const [qrStudent, setQrStudent] = useState<Student | null>(null);
  const [showBatchQr, setShowBatchQr] = useState(false);
  const [confirmRegenQr, setConfirmRegenQr] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
      setSelectedEnrollmentIds([]);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const departments = useQuery({ queryKey: ["departments"], queryFn: listDepartments, enabled: isAdmin });
  const activeDepartments = useMemo(
    () => (departments.data || []).filter((d) => d.is_active),
    [departments.data]
  );
  const classes = useQuery({ queryKey: ["classes"], queryFn: listClassSections });
  const activeClasses = useMemo(
    () => (classes.data || []).filter((c) => c.is_active),
    [classes.data]
  );
  const customFieldsQuery = useQuery({
    queryKey: ["student-custom-fields"],
    queryFn: listStudentCustomFields,
  });
  const studentsQuery = useQuery({
    queryKey: ["students", search, classFilter, page],
    queryFn: () =>
      listStudents({
        search: search || undefined,
        class_section: classFilter || undefined,
        page,
        page_size: 25,
      }),
  });
  const requestsQuery = useQuery({
    queryKey: ["enrollment-requests"],
    queryFn: () => listEnrollmentRequests(),
  });

  const [form, setForm] = useState({
    registration_number: "",
    full_name: "",
    class_section: "",
    roll_number: "",
    email: "",
    phone: "",
    date_of_birth: "",
    guardian_name: "",
  });
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});

  const [fieldForm, setFieldForm] = useState({
    department: "",
    label: "",
    field_type: "TEXT" as CustomFieldType,
    optionsText: "",
    placeholder: "",
    is_required: false,
  });

  const [reqForm, setReqForm] = useState({
    class_section: "",
    registration_number: "",
    full_name: "",
    roll_number: "",
    email: "",
    phone: "",
    reason: "",
  });

  useEffect(() => {
    if (activeDepartments.length === 1) {
      const onlyDept = activeDepartments[0].id;
      setFieldForm((p) => (p.department === onlyDept ? p : { ...p, department: onlyDept }));
    } else if (activeDepartments.length === 0) {
      setFieldForm((p) => (p.department === "" ? p : { ...p, department: "" }));
    }
  }, [activeDepartments]);

  useEffect(() => {
    if (activeClasses.length === 1) {
      const onlyCls = activeClasses[0].id;
      setForm((p) => (p.class_section ? p : { ...p, class_section: onlyCls }));
      setReqForm((p) => (p.class_section ? p : { ...p, class_section: onlyCls }));
    }
  }, [activeClasses]);

  const manualDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (classes.isLoading) reasons.push("Loading classes...");
    else if (classes.isError) reasons.push("Classes failed to load.");
    else if (activeClasses.length === 0) reasons.push("Create a class section first.");
    else if (!form.class_section) reasons.push("Select a class section.");
    if (!form.registration_number.trim()) reasons.push("Enter registration number.");
    if (!form.full_name.trim()) reasons.push("Enter full name.");
    return reasons;
  }, [classes.isLoading, classes.isError, activeClasses.length, form]);

  const reqDisabledReasons = useMemo(() => {
    const reasons: string[] = [];
    if (!reqForm.class_section) reasons.push("Select a class section.");
    if (!reqForm.registration_number.trim()) reasons.push("Enter registration number.");
    if (!reqForm.full_name.trim()) reasons.push("Enter student full name.");
    if (reqForm.reason.trim().length < 3) reasons.push("Enter a reason (min 3 chars).");
    return reasons;
  }, [reqForm]);

  const createFieldMut = useMutation({
    mutationFn: () =>
      createStudentCustomField({
        department: fieldForm.department || undefined,
        label: fieldForm.label,
        field_type: fieldForm.field_type,
        options:
          fieldForm.field_type === "SELECT"
            ? fieldForm.optionsText
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
        placeholder: fieldForm.placeholder,
        is_required: fieldForm.is_required,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["student-custom-fields"] });
      setFieldForm((prev) => ({
        ...prev,
        label: "",
        field_type: "TEXT",
        optionsText: "",
        placeholder: "",
        is_required: false,
      }));
      setFeedback({ type: "ok", msg: `Added custom student field '${created.label}' (${created.field_type}).` });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const deleteFieldMut = useMutation({
    mutationFn: (id: string) => deleteStudentCustomField(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["student-custom-fields"] });
      setFeedback({ type: "ok", msg: "Custom field removed from enrollment form." });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const createMut = useMutation({
    mutationFn: () => {
      const clsObj = (classes.data || []).find((c) => c.id === form.class_section);
      return createStudent({
        department: clsObj?.department_id || fieldForm.department || undefined,
        class_section: form.class_section,
        registration_number: form.registration_number,
        full_name: form.full_name,
        roll_number: form.roll_number,
        email: form.email,
        phone: form.phone,
        date_of_birth: form.date_of_birth || null,
        guardian_name: form.guardian_name,
        metadata: customValues,
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["students"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setFeedback({
        type: "ok",
        msg: `Student ${created.registration_number} enrolled with QR generated.`,
      });
      setForm({
        registration_number: "",
        full_name: "",
        class_section: "",
        roll_number: "",
        email: "",
        phone: "",
        date_of_birth: "",
        guardian_name: "",
      });
      setCustomValues({});
      setShowManual(false);
      setQrStudent(created);
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const reqMut = useMutation({
    mutationFn: createEnrollmentRequest,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["enrollment-requests"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setFeedback({ type: "ok", msg: "Enrollment request submitted to Department Admin for approval." });
      setReqForm({ class_section: "", registration_number: "", full_name: "", roll_number: "", email: "", phone: "", reason: "" });
      setShowRequestForm(false);
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const reviewReqMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVED" | "REJECTED" }) =>
      reviewEnrollmentRequest(id, { decision }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["enrollment-requests"] });
      qc.invalidateQueries({ queryKey: ["students"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
      setFeedback({
        type: "ok",
        msg:
          res.status === "APPROVED"
            ? `Approved enrollment for ${res.registration_number} (${res.full_name}).`
            : `Rejected enrollment request for ${res.registration_number}.`,
      });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const promoteMut = useMutation({
    mutationFn: promoteStudents,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["students"] });
      setSelectedEnrollmentIds([]);
      setTargetClassId("");
      setFeedback({ type: "ok", msg: `Promoted ${res.promoted_count} student(s) while preserving master identities and QR tokens.` });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const regenQrMut = useMutation({
    mutationFn: (studentId: string) =>
      regenerateStudentQr(studentId, "Regenerated by administrator"),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ["students"] });
      setQrStudent(updated);
      setConfirmRegenQr(false);
      setFeedback({
        type: "ok",
        msg: `Generated a new QR identity for ${updated.registration_number}. Previous QR token has been revoked.`,
      });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const backfillQrMut = useMutation({
    mutationFn: backfillStudentQrs,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["students"] });
      setFeedback({
        type: "ok",
        msg:
          res.updated_count > 0
            ? `Generated persistent QR identities for ${res.updated_count} student(s).`
            : "All students already have unique QR identities.",
      });
    },
    onError: (err) => setFeedback({ type: "err", msg: extractApiErrorMessage(err) }),
  });

  const toggleEnrollment = (id: string) => {
    setSelectedEnrollmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const downloadQrPng = async (st: Student) => {
    try {
      const payload = st.qr_payload || `PUCS:STU:${st.qr_token || st.id}`;
      const url = await QRCode.toDataURL(payload, { width: 400, margin: 2 });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${st.registration_number}_qr.png`;
      a.click();
    } catch (err) {
      setFeedback({ type: "err", msg: extractApiErrorMessage(err) });
    }
  };

  const customFields = customFieldsQuery.data || [];

  const renderCustomFieldInput = (cf: StudentCustomField) => {
    const val = customValues[cf.field_key];
    if (cf.field_type === "BOOLEAN") {
      return (
        <div key={cf.id} className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={Boolean(val)}
              onChange={(e) =>
                setCustomValues((prev) => ({ ...prev, [cf.field_key]: e.target.checked }))
              }
            />
            {cf.label} {cf.is_required ? "*" : ""}
          </label>
        </div>
      );
    }
    if (cf.field_type === "SELECT") {
      return (
        <div key={cf.id}>
          <Label>
            {cf.label} {cf.is_required ? "*" : ""}
          </Label>
          <select
            className="mt-1 h-10 w-full rounded-md border px-3 text-sm"
            value={String(val ?? "")}
            onChange={(e) =>
              setCustomValues((prev) => ({ ...prev, [cf.field_key]: e.target.value }))
            }
          >
            <option value="">Select {cf.label}...</option>
            {cf.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      );
    }
    if (cf.field_type === "TEXTAREA") {
      return (
        <div key={cf.id}>
          <Label>
            {cf.label} {cf.is_required ? "*" : ""}
          </Label>
          <textarea
            className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
            rows={2}
            placeholder={cf.placeholder}
            value={String(val ?? "")}
            onChange={(e) =>
              setCustomValues((prev) => ({ ...prev, [cf.field_key]: e.target.value }))
            }
          />
        </div>
      );
    }

    const htmlType =
      cf.field_type === "NUMBER"
        ? "number"
        : cf.field_type === "DATE"
          ? "date"
          : cf.field_type === "EMAIL"
            ? "email"
            : cf.field_type === "PHONE"
              ? "tel"
              : "text";

    return (
      <div key={cf.id}>
        <Label>
          {cf.label} {cf.is_required ? "*" : ""}
        </Label>
        <Input
          type={htmlType}
          placeholder={cf.placeholder}
          value={String(val ?? "")}
          onChange={(e) =>
            setCustomValues((prev) => ({ ...prev, [cf.field_key]: e.target.value }))
          }
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Students, Custom Fields &amp; QR IDs</h1>
          <p className="text-sm text-muted-foreground">
            Periyar University — Computer Science Department student roster, dynamic custom fields, and attendance QR cards.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowRequestForm((s) => !s)}>
            <UserPlus className="mr-1.5 h-4 w-4" /> Request Student Enrollment
          </Button>
          {isAdmin && (
            <>
              <Button variant="outline" onClick={() => setShowFieldBuilder((s) => !s)}>
                <Settings2 className="mr-1.5 h-4 w-4" /> Custom Fields ({customFields.length})
              </Button>
              <Button variant="outline" onClick={() => setShowManual((s) => !s)}>
                <Plus className="mr-1.5 h-4 w-4" /> Manual Entry
              </Button>
              <Link to="/students/import">
                <Button>
                  <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Excel Import Wizard
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div role={feedback.type === "err" ? "alert" : "status"} className={`rounded-md border px-4 py-2 text-sm ${feedback.type === "err" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"}`}>
          {feedback.msg}
        </div>
      )}

      {classes.isError && (
        <QueryErrorAlert
          label="class sections"
          error={classes.error}
          onRetry={() => classes.refetch()}
          isFetching={classes.isFetching}
        />
      )}
      {studentsQuery.isError && (
        <QueryErrorAlert
          label="students"
          error={studentsQuery.error}
          onRetry={() => studentsQuery.refetch()}
          isFetching={studentsQuery.isFetching}
        />
      )}

      {qrStudent && (
        <Card className="border-primary/40 bg-primary/5 print:border-black print:bg-white">
          <CardHeader className="flex flex-row items-center justify-between print:hidden">
            <CardTitle className="flex items-center gap-2 text-base">
              <QrCode className="h-4 w-4 text-primary" /> Student Attendance ID Card &amp; QR
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close QR card"
              onClick={() => {
                setQrStudent(null);
                setConfirmRegenQr(false);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {(() => {
              const activeEnr =
                qrStudent.enrollments.find((e) => e.status === "ACTIVE") ||
                qrStudent.enrollments[0];
              return (
                <div className="flex flex-wrap items-center gap-6 rounded-lg border bg-white p-4 shadow-sm print:shadow-none">
                  <StudentQrBadge
                    payload={qrStudent.qr_payload || `PUCS:STU:${qrStudent.qr_token || qrStudent.id}`}
                    size={160}
                  />
                  <div className="min-w-[220px] flex-1 space-y-1.5 text-sm">
                    <div className="flex items-center gap-2 border-b pb-2">
                      <img
                        src="/periyar-logo.jpg"
                        alt="University Logo"
                        className="h-8 w-8 rounded-full bg-white object-contain ring-1 ring-border"
                      />
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">
                          {qrStudent.university_name || "Periyar University"}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {qrStudent.department_name} Department • Student ID Card
                        </p>
                      </div>
                    </div>
                    <p className="pt-1 text-lg font-bold text-[#0F172A]">{qrStudent.full_name}</p>
                    <p className="font-mono text-sm font-semibold text-[#2563EB]">
                      Reg No: {qrStudent.registration_number}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      <strong>Course:</strong>{" "}
                      {activeEnr ? activeEnr.course_name || activeEnr.course_code : "—"}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      <strong>Class:</strong>{" "}
                      {activeEnr
                        ? `${activeEnr.course_code} ${activeEnr.class_section_name} (${activeEnr.semester_name}) • Roll ${activeEnr.roll_number || "—"}`
                        : "Unenrolled"}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-2 print:hidden">
                      <Button size="sm" onClick={() => downloadQrPng(qrStudent)}>
                        <Download className="mr-1.5 h-3.5 w-3.5" /> Download QR PNG
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => window.print()}>
                        <Printer className="mr-1.5 h-3.5 w-3.5" /> Print ID Card
                      </Button>
                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmRegenQr((v) => !v)}
                        >
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Regenerate QR
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
            {isAdmin && confirmRegenQr && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 print:hidden">
                <span>
                  Regenerating this QR code will immediately <strong>revoke</strong> the student&apos;s previous QR card. Continue?
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmRegenQr(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={regenQrMut.isPending}
                    onClick={() => regenQrMut.mutate(qrStudent.id)}
                  >
                    {regenQrMut.isPending ? "Regenerating..." : "Confirm Regenerate & Revoke Old QR"}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {showBatchQr && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between print:hidden">
            <CardTitle className="text-base">
              Printable Class ID &amp; QR Cards ({(studentsQuery.data?.results || []).length} students on page)
            </CardTitle>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Print All Cards
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowBatchQr(false)}>
                Close
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(studentsQuery.data?.results || []).map((st) => {
              const enr = st.enrollments.find((e) => e.status === "ACTIVE") || st.enrollments[0];
              return (
                <div key={st.id} className="flex items-center gap-3 rounded-lg border bg-background p-3 break-inside-avoid">
                  <StudentQrBadge payload={st.qr_payload || `PUCS:STU:${st.qr_token || st.id}`} size={96} />
                  <div className="min-w-0 text-xs space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <img src="/periyar-logo.jpg" alt="" className="h-4 w-4 rounded-full object-contain" />
                      <p className="text-[10px] font-bold uppercase text-muted-foreground truncate">
                        {st.university_name || "Periyar University"}
                      </p>
                    </div>
                    <p className="font-bold truncate text-sm">{st.full_name}</p>
                    <p className="font-mono font-semibold text-primary">{st.registration_number}</p>
                    <p className="text-muted-foreground truncate">
                      {enr ? `${enr.course_name || enr.course_code} • ${enr.course_code} ${enr.class_section_name}` : "Unenrolled"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Roll: {enr?.roll_number || "—"}
                    </p>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {isAdmin && showFieldBuilder && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Manage Custom Student Enrollment Fields</CardTitle>
            <p className="text-xs text-muted-foreground">
              Add any extra fields you need (e.g., Blood Group, Bus Route, ABC ID, Aadhaar/Scholarship). Newly added fields automatically appear in Manual Student Enrollment.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
              <div>
                <Label htmlFor="cf-label">Field Label</Label>
                <Input
                  id="cf-label"
                  value={fieldForm.label}
                  onChange={(e) => setFieldForm({ ...fieldForm, label: e.target.value })}
                  placeholder="e.g. Blood Group"
                />
              </div>
              <div>
                <Label htmlFor="cf-type">Input Type</Label>
                <select
                  id="cf-type"
                  className="mt-1 h-10 w-full rounded-md border px-2 text-sm"
                  value={fieldForm.field_type}
                  onChange={(e) =>
                    setFieldForm({ ...fieldForm, field_type: e.target.value as CustomFieldType })
                  }
                >
                  <option value="TEXT">Text (Single Line)</option>
                  <option value="NUMBER">Number</option>
                  <option value="DATE">Date Picker</option>
                  <option value="EMAIL">Email</option>
                  <option value="PHONE">Phone Number</option>
                  <option value="TEXTAREA">Long Text / Address</option>
                  <option value="SELECT">Dropdown (Select Options)</option>
                  <option value="BOOLEAN">Checkbox (Yes / No)</option>
                </select>
              </div>
              {fieldForm.field_type === "SELECT" ? (
                <div>
                  <Label htmlFor="cf-options">Options (comma-separated)</Label>
                  <Input
                    id="cf-options"
                    value={fieldForm.optionsText}
                    onChange={(e) => setFieldForm({ ...fieldForm, optionsText: e.target.value })}
                    placeholder="O+, A+, B+, AB+"
                  />
                </div>
              ) : (
                <div>
                  <Label htmlFor="cf-placeholder">Placeholder (Optional)</Label>
                  <Input
                    id="cf-placeholder"
                    value={fieldForm.placeholder}
                    onChange={(e) => setFieldForm({ ...fieldForm, placeholder: e.target.value })}
                    placeholder="Hint shown in input"
                  />
                </div>
              )}
              <div className="flex items-center pb-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={fieldForm.is_required}
                    onChange={(e) => setFieldForm({ ...fieldForm, is_required: e.target.checked })}
                  />
                  Required Field
                </label>
              </div>
              <Button
                disabled={
                  !fieldForm.label.trim() ||
                  (fieldForm.field_type === "SELECT" &&
                    !fieldForm.optionsText.split(",").some((s) => s.trim())) ||
                  createFieldMut.isPending
                }
                onClick={() => createFieldMut.mutate()}
              >
                {createFieldMut.isPending ? "Creating..." : "Create Field"}
              </Button>
            </div>

            {customFields.length > 0 && (
              <div className="border-t pt-3">
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                  Active Custom Fields
                </p>
                <div className="flex flex-wrap gap-2">
                  {customFields.map((cf) => (
                    <div key={cf.id} className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1 text-xs">
                      <span className="font-semibold">{cf.label}</span>
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        {cf.field_type}
                      </span>
                      {cf.is_required && <span className="text-rose-700 font-semibold">*Required</span>}
                      <button
                        type="button"
                        aria-label={`Remove ${cf.label}`}
                        className="ml-1 rounded p-0.5 text-destructive hover:bg-destructive/10"
                        onClick={() => deleteFieldMut.mutate(cf.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {showRequestForm && (
        <Card>
          <CardHeader><CardTitle className="text-base">Request Student Addition / Late Enrollment</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label>Target Class Section</Label>
              <select className="mt-1 h-10 w-full rounded-md border px-3 text-sm" value={reqForm.class_section} onChange={(e) => setReqForm({ ...reqForm, class_section: e.target.value })}>
                <option value="">Select class...</option>
                {(classes.data || []).map((c) => <option key={c.id} value={c.id}>{c.course_code} {c.name} ({c.semester_name})</option>)}
              </select>
            </div>
            <div><Label>Registration Number</Label><Input value={reqForm.registration_number} onChange={(e) => setReqForm({ ...reqForm, registration_number: e.target.value })} placeholder="PU2026CS099" /></div>
            <div><Label>Student Full Name</Label><Input value={reqForm.full_name} onChange={(e) => setReqForm({ ...reqForm, full_name: e.target.value })} /></div>
            <div><Label>Roll Number (Optional)</Label><Input value={reqForm.roll_number} onChange={(e) => setReqForm({ ...reqForm, roll_number: e.target.value })} /></div>
            <div><Label>Email (Optional)</Label><Input type="email" value={reqForm.email} onChange={(e) => setReqForm({ ...reqForm, email: e.target.value })} /></div>
            <div><Label>Reason for Addition</Label><Input value={reqForm.reason} onChange={(e) => setReqForm({ ...reqForm, reason: e.target.value })} placeholder="e.g. Late transfer / admission list" /></div>
            <div className="sm:col-span-2 lg:col-span-3 space-y-2">
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowRequestForm(false)}>Cancel</Button>
                <Button disabled={reqMut.isPending || reqDisabledReasons.length > 0} onClick={() => reqMut.mutate(reqForm)}>
                  {reqMut.isPending ? "Submitting..." : "Submit Request"}
                </Button>
              </div>
              <DisabledReasonsHint reasons={reqDisabledReasons} isPending={reqMut.isPending} />
            </div>
          </CardContent>
        </Card>
      )}

      {isAdmin && showManual && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Manual Student &amp; Initial Enrollment</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setShowFieldBuilder(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Custom Field
            </Button>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label>Class Section</Label>
              <select className="mt-1 h-10 w-full rounded-md border px-3 text-sm" value={form.class_section} onChange={(e) => setForm({ ...form, class_section: e.target.value })}>
                <option value="">Select class...</option>
                {(classes.data || []).map((c) => <option key={c.id} value={c.id}>{c.course_code} {c.name} ({c.semester_name})</option>)}
              </select>
            </div>
            <div><Label>Registration Number</Label><Input value={form.registration_number} onChange={(e) => setForm({ ...form, registration_number: e.target.value })} placeholder="PU2026CS001" /></div>
            <div><Label>Full Name</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div><Label>Roll Number</Label><Input value={form.roll_number} onChange={(e) => setForm({ ...form, roll_number: e.target.value })} /></div>
            <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label>Phone</Label><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91-98..." /></div>
            <div><Label>Date of Birth</Label><Input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} /></div>
            <div><Label>Guardian Name</Label><Input value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} /></div>

            {customFields.map(renderCustomFieldInput)}

            <div className="sm:col-span-2 lg:col-span-3 space-y-2 pt-2">
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowManual(false)}>Cancel</Button>
                <Button disabled={createMut.isPending || manualDisabledReasons.length > 0} onClick={() => createMut.mutate()}>
                  {createMut.isPending ? "Saving..." : "Save Student & Generate QR"}
                </Button>
              </div>
              <DisabledReasonsHint reasons={manualDisabledReasons} isPending={createMut.isPending} />
            </div>
          </CardContent>
        </Card>
      )}

      {(requestsQuery.data?.results || []).length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Staff Student Enrollment Requests ({requestsQuery.data?.count ?? 0})</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2">Reg No</th>
                  <th>Name</th>
                  <th>Class</th>
                  <th>Requested By</th>
                  <th>Reason</th>
                  <th>Status</th>
                  {isAdmin && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {(requestsQuery.data?.results || []).map((req) => (
                  <tr key={req.id} className="border-b">
                    <td className="py-2 font-medium">{req.registration_number}</td>
                    <td>{req.full_name}</td>
                    <td>{req.class_section_label}</td>
                    <td>{req.requested_by_name}</td>
                    <td className="text-xs text-muted-foreground">{req.reason}</td>
                    <td>
                      <span className={`font-semibold text-xs ${req.status === "APPROVED" ? "text-emerald-700" : req.status === "REJECTED" ? "text-destructive" : "text-amber-700"}`}>
                        {req.status}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="flex gap-1 py-1.5">
                        {req.status === "PENDING" && (
                          <>
                            <Button size="sm" disabled={reviewReqMut.isPending} onClick={() => reviewReqMut.mutate({ id: req.id, decision: "APPROVED" })}>
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                            </Button>
                            <Button size="sm" variant="outline" disabled={reviewReqMut.isPending} onClick={() => reviewReqMut.mutate({ id: req.id, decision: "REJECTED" })}>
                              <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                            </Button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Student Roster ({studentsQuery.data?.count ?? 0})</CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8 w-56"
                placeholder="Search reg no or name..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <select
              className="h-10 rounded-md border px-3 text-sm"
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setPage(1);
                setSelectedEnrollmentIds([]);
              }}
            >
              <option value="">All Classes</option>
              {(classes.data || []).map((c) => (
                <option key={c.id} value={c.id}>{c.course_code} {c.name} ({c.semester_name})</option>
              ))}
            </select>
            <Button variant="outline" size="sm" onClick={() => setShowBatchQr((b) => !b)}>
              <QrCode className="mr-1.5 h-4 w-4" /> Class QR Sheet
            </Button>
            {isAdmin && (
              <Button
                variant="outline"
                size="sm"
                disabled={backfillQrMut.isPending}
                onClick={() => backfillQrMut.mutate()}
              >
                <RefreshCw className="mr-1.5 h-4 w-4" />
                {backfillQrMut.isPending ? "Checking QRs..." : "Ensure All Student QRs"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {studentsQuery.isError && (
            <QueryErrorAlert
              label="students"
              error={studentsQuery.error}
              onRetry={() => studentsQuery.refetch()}
              isFetching={studentsQuery.isFetching}
            />
          )}
          {profileStudent && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">
                  Student Profile — {profileStudent.full_name} ({profileStudent.registration_number})
                </p>
                <Button size="sm" variant="ghost" onClick={() => setProfileStudent(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <div><span className="text-muted-foreground">Department:</span> <strong>{profileStudent.department_name || "—"}</strong></div>
                <div><span className="text-muted-foreground">Email:</span> <strong>{profileStudent.email || "—"}</strong></div>
                <div><span className="text-muted-foreground">Phone:</span> <strong>{profileStudent.phone || "—"}</strong></div>
                <div><span className="text-muted-foreground">Guardian:</span> <strong>{profileStudent.guardian_name || "—"}</strong></div>
                <div><span className="text-muted-foreground">DOB:</span> <strong>{profileStudent.date_of_birth || "—"}</strong></div>
                <div><span className="text-muted-foreground">QR Payload:</span> <strong className="font-mono">{profileStudent.qr_payload || profileStudent.qr_token || "—"}</strong></div>
              </div>
              {profileStudent.enrollments.length > 0 && (
                <div className="pt-1">
                  <p className="font-medium text-muted-foreground mb-1">Enrollments:</p>
                  <ul className="space-y-0.5">
                    {profileStudent.enrollments.map((enr) => (
                      <li key={enr.id}>
                        {enr.academic_year_name} • {enr.semester_name} • {enr.course_code} {enr.class_section_name}
                        {enr.roll_number ? ` (Roll ${enr.roll_number})` : ""} — <strong>{enr.status}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {isAdmin && selectedEnrollmentIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 p-3">
              <span className="text-sm font-medium">{selectedEnrollmentIds.length} active enrollment(s) selected</span>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={targetClassId}
                onChange={(e) => setTargetClassId(e.target.value)}
              >
                <option value="">Select target semester class...</option>
                {(classes.data || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.course_code} {c.name} ({c.semester_name})</option>
                ))}
              </select>
              <Button
                size="sm"
                disabled={!targetClassId || promoteMut.isPending}
                onClick={() =>
                  promoteMut.mutate({
                    source_enrollment_ids: selectedEnrollmentIds,
                    target_class_section: targetClassId,
                  })
                }
              >
                <ArrowUpRight className="mr-1 h-4 w-4" /> Promote Selected
              </Button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  {isAdmin && <th className="py-2 w-8">Sel</th>}
                  <th>Reg No</th>
                  <th>Name</th>
                  <th>Latest Enrollment</th>
                  {customFields.slice(0, 2).map((cf) => (
                    <th key={cf.id}>{cf.label}</th>
                  ))}
                  <th>QR ID</th>
                </tr>
              </thead>
              <tbody>
                {(studentsQuery.data?.results || []).map((st) => {
                  const activeEnr = st.enrollments.find((e) => e.status === "ACTIVE") || st.enrollments[0];
                  return (
                    <tr key={st.id} className="border-b">
                      {isAdmin && (
                        <td className="py-2">
                          {activeEnr && activeEnr.status === "ACTIVE" && (
                            <input
                              type="checkbox"
                              aria-label={`Select ${st.registration_number}`}
                              checked={selectedEnrollmentIds.includes(activeEnr.id)}
                              onChange={() => toggleEnrollment(activeEnr.id)}
                            />
                          )}
                        </td>
                      )}
                      <td className="py-2 font-medium">{st.registration_number}</td>
                      <td>{st.full_name}</td>
                      <td>
                        {activeEnr ? `${activeEnr.course_code} ${activeEnr.class_section_name} (${activeEnr.semester_name}) — ${activeEnr.status}` : "—"}
                      </td>
                      {customFields.slice(0, 2).map((cf) => {
                        const rawVal = st.metadata?.[cf.field_key];
                        return (
                          <td key={cf.id} className="text-xs text-muted-foreground">
                            {rawVal === undefined || rawVal === null || rawVal === ""
                              ? "—"
                              : typeof rawVal === "boolean"
                                ? rawVal ? "Yes" : "No"
                                : String(rawVal)}
                          </td>
                        );
                      })}
                      <td className="py-1.5 flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setProfileStudent(st)}
                        >
                          Profile
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setQrStudent(st)}
                        >
                          <QrCode className="mr-1 h-3.5 w-3.5" /> QR Code
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {!studentsQuery.isLoading && (studentsQuery.data?.results || []).length === 0 && (
                  <tr>
                    <td colSpan={isAdmin ? 5 + Math.min(2, customFields.length) : 4 + Math.min(2, customFields.length)} className="py-8 text-center text-muted-foreground">
                      No students found. Add manually, request enrollment, or use Excel Import.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={25}
            totalCount={studentsQuery.data?.count ?? 0}
            onPageChange={(next) => {
              setPage(next);
              setSelectedEnrollmentIds([]);
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
