import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";
import * as academicsApi from "@/features/academics/academicsApi";
import * as authApi from "@/features/auth/authApi";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as staffApi from "@/features/staff/staffApi";
import { StaffPage } from "@/pages/StaffPage";
import type { UserRole } from "@/types/auth";

function renderStaffPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <StaffPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function mockAuthUser(role: UserRole = "SUPER_ADMIN") {
  vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValue({
    id: "admin-1",
    username: "admin",
    email: "admin@unipulse.edu",
    full_name: "Admin User",
    is_active: true,
    roles: [role],
    role_assignments: [],
  });
}

describe("StaffPage account creation and department selection workflow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    mockAuthUser("SUPER_ADMIN");
  });

  it("auto-selects a single active department, displays its name, creates staff, and refreshes directory", async () => {
    const user = userEvent.setup();
    const listDeptsSpy = vi.spyOn(academicsApi, "listActiveDepartments").mockResolvedValue([
      {
        id: "dept-cs",
        university: "univ-1",
        university_name: "Periyar University",
        name: "Computer Science",
        code: "CS",
        is_active: true,
      },
    ]);

    const listStaffSpy = vi
      .spyOn(staffApi, "listStaff")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "staff-1",
          user: "user-1",
          username: "karthik.cs",
          email: "karthik@pu.edu",
          full_name: "Prof. Karthik",
          university: "univ-1",
          department: "dept-cs",
          department_name: "Computer Science",
          employee_code: "EMP001",
          designation: "Assistant Professor",
          phone: "",
          is_active: true,
          roles: ["TEACHING_STAFF"],
        },
      ]);

    const createStaffSpy = vi.spyOn(staffApi, "createStaff").mockResolvedValue({
      id: "staff-1",
      user: "user-1",
      username: "karthik.cs",
      email: "karthik@pu.edu",
      full_name: "Prof. Karthik",
      university: "univ-1",
      department: "dept-cs",
      department_name: "Computer Science",
      employee_code: "EMP001",
      designation: "Assistant Professor",
      phone: "",
      is_active: true,
      roles: ["TEACHING_STAFF"],
    });

    renderStaffPage();

    await waitFor(() => {
      expect(listDeptsSpy).toHaveBeenCalledTimes(1);
    });

    const deptSelect = (await screen.findByLabelText(/department/i)) as HTMLSelectElement;
    expect(deptSelect.value).toBe("dept-cs");
    expect(screen.getByText(/selected department:/i)).toHaveTextContent("Computer Science");

    const submitBtn = screen.getByRole("button", { name: /create staff account/i });
    expect(submitBtn).toBeDisabled();
    expect(screen.getByText(/button disabled:/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), "Prof. Karthik");
    await user.type(screen.getByLabelText(/username/i), "karthik.cs");
    await user.type(screen.getByLabelText(/employee code/i), "EMP001");
    await user.type(screen.getByLabelText(/email/i), "karthik@pu.edu");
    await user.type(screen.getByLabelText(/initial password/i), "StrongPass#2026");
    await user.type(screen.getByLabelText(/confirm password/i), "StrongPass#2026");

    expect(submitBtn).toBeEnabled();
    await user.click(submitBtn);

    await waitFor(() => {
      expect(createStaffSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          department: "dept-cs",
          full_name: "Prof. Karthik",
          username: "karthik.cs",
          employee_code: "EMP001",
          email: "karthik@pu.edu",
          role: "TEACHING_STAFF",
        })
      );
    });

    await waitFor(() => {
      expect(listStaffSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText("Prof. Karthik")).toBeInTheDocument();
  });

  it("allows Super Admin to create a department when none exist, then enables staff creation", async () => {
    const user = userEvent.setup();
    vi.spyOn(staffApi, "listStaff").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listActiveDepartments")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "dept-new",
          university: "univ-1",
          university_name: "Periyar University",
          name: "Computer Science",
          code: "CS",
          is_active: true,
        },
      ]);
    vi.spyOn(academicsApi, "listActiveUniversities").mockResolvedValue([
      {
        id: "univ-1",
        name: "Periyar University",
        code: "PU",
        timezone: "Asia/Kolkata",
        address: "",
        contact_email: "",
        is_active: true,
      },
    ]);
    const createDeptSpy = vi.spyOn(academicsApi, "createDepartment").mockResolvedValue({
      id: "dept-new",
      university: "univ-1",
      university_name: "Periyar University",
      name: "Computer Science",
      code: "CS",
      is_active: true,
    });

    renderStaffPage();

    expect(await screen.findByText(/no active departments exist yet/i)).toBeInTheDocument();
    expect(screen.getByText(/create department \(super admin\)/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/department name/i), "Computer Science");
    await user.type(screen.getByLabelText(/department code/i), "CS");
    await user.click(screen.getByRole("button", { name: /^create department$/i }));

    await waitFor(() => {
      expect(createDeptSpy).toHaveBeenCalledWith({
        university: "univ-1",
        name: "Computer Science",
        code: "CS",
      });
    });

    await waitFor(() => {
      expect((screen.getByLabelText(/^department$/i) as HTMLSelectElement).value).toBe("dept-new");
    });
  });

  it("displays departments API error with retry and handles server field-level duplicate errors", async () => {
    const user = userEvent.setup();
    vi.spyOn(staffApi, "listStaff").mockResolvedValue([]);
    const listDeptsSpy = vi
      .spyOn(academicsApi, "listActiveDepartments")
      .mockRejectedValueOnce(new Error("Database connection timed out"))
      .mockResolvedValueOnce([
        {
          id: "dept-cs",
          university: "univ-1",
          university_name: "Periyar University",
          name: "Computer Science",
          code: "CS",
          is_active: true,
        },
        {
          id: "dept-math",
          university: "univ-1",
          university_name: "Periyar University",
          name: "Mathematics",
          code: "MATH",
          is_active: true,
        },
      ]);

    const dupErr = new AxiosError("Request failed", "400", undefined, undefined, {
      status: 400,
      statusText: "Bad Request",
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {
        error: {
          code: "VALIDATION_ERROR",
          message: "A user with this username already exists.",
          details: {
            username: ["A user with this username already exists."],
            employee_code: ["A staff member with this employee code already exists in this university."],
          },
        },
      },
    });
    vi.spyOn(staffApi, "createStaff").mockRejectedValueOnce(dupErr);

    renderStaffPage();

    expect(
      await screen.findByText(/failed to load departments: database connection timed out/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(listDeptsSpy).toHaveBeenCalledTimes(2));

    const deptSelect = (await screen.findByLabelText(/^department$/i)) as HTMLSelectElement;
    await user.selectOptions(deptSelect, "dept-math");

    await user.type(screen.getByLabelText(/full name/i), "Prof. Duplicate");
    await user.type(screen.getByLabelText(/username/i), "dup.user");
    await user.type(screen.getByLabelText(/employee code/i), "EMP001");
    await user.type(screen.getByLabelText(/email/i), "dup@pu.edu");
    await user.type(screen.getByLabelText(/initial password/i), "StrongPass#2026");
    await user.type(screen.getByLabelText(/confirm password/i), "StrongPass#2026");

    await user.click(screen.getByRole("button", { name: /create staff account/i }));

    expect(
      (await screen.findAllByText(/a user with this username already exists/i)).length
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByText(/a staff member with this employee code already exists in this university/i)
    ).toBeInTheDocument();
  });
});
