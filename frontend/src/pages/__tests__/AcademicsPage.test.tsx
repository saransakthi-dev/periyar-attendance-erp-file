import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as academicsApi from "@/features/academics/academicsApi";
import * as authApi from "@/features/auth/authApi";
import { AuthProvider } from "@/features/auth/AuthContext";
import { AcademicsPage } from "@/pages/AcademicsPage";

function renderAcademicsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AuthProvider>
          <AcademicsPage />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("AcademicsPage master data management", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    vi.spyOn(authApi, "fetchCurrentUser").mockResolvedValue({
      id: "super-1",
      username: "admin",
      email: "admin@unipulse.edu",
      full_name: "Super Admin",
      is_active: true,
      roles: ["SUPER_ADMIN"],
      role_assignments: [],
    });
    vi.spyOn(academicsApi, "listCourses").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listAcademicYears").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listSemesters").mockResolvedValue([]);
    vi.spyOn(academicsApi, "listClassSections").mockResolvedValue([]);
  });

  it("guides Super Admin to create University and Department when database has no master records", async () => {
    const user = userEvent.setup();
    vi.spyOn(academicsApi, "listUniversities")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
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
    vi.spyOn(academicsApi, "listDepartments")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "dept-1",
          university: "univ-1",
          university_name: "Periyar University",
          name: "Computer Science",
          code: "CS",
          is_active: true,
        },
      ]);

    const createUnivSpy = vi.spyOn(academicsApi, "createUniversity").mockResolvedValue({
      id: "univ-1",
      name: "Periyar University",
      code: "PU",
      timezone: "Asia/Kolkata",
      address: "",
      contact_email: "",
      is_active: true,
    });
    const createDeptSpy = vi.spyOn(academicsApi, "createDepartment").mockResolvedValue({
      id: "dept-1",
      university: "univ-1",
      university_name: "Periyar University",
      name: "Computer Science",
      code: "CS",
      is_active: true,
    });

    renderAcademicsPage();

    expect(await screen.findByText(/no active universities exist yet/i)).toBeInTheDocument();
    const createUnivBtn = await screen.findByRole("button", { name: /create university/i });
    expect(createUnivBtn).toBeDisabled();
    expect(screen.getByText(/button disabled:/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/university name/i), "Periyar University");
    await user.type(screen.getByLabelText(/university code/i), "PU");
    expect(createUnivBtn).toBeEnabled();
    await user.click(createUnivBtn);

    await waitFor(() => {
      expect(createUnivSpy).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Periyar University", code: "PU" })
      );
    });

    await user.click(screen.getByRole("button", { name: /^departments$/i }));
    const univSelect = (await screen.findByLabelText(/^university$/i)) as HTMLSelectElement;
    expect(univSelect.value).toBe("univ-1");
    expect(screen.getByText(/selected university:/i)).toHaveTextContent("Periyar University");

    await user.type(screen.getByLabelText(/department name/i), "Computer Science");
    await user.type(screen.getByLabelText(/department code/i), "CS");
    await user.click(screen.getByRole("button", { name: /create department/i }));

    await waitFor(() => {
      expect(createDeptSpy).toHaveBeenCalledWith({
        university: "univ-1",
        name: "Computer Science",
        code: "CS",
      });
    });
  });

  it("displays API error with retry when universities fail to load", async () => {
    const user = userEvent.setup();
    const listUnivSpy = vi
      .spyOn(academicsApi, "listUniversities")
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockResolvedValueOnce([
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
    vi.spyOn(academicsApi, "listDepartments").mockResolvedValue([]);

    renderAcademicsPage();

    await user.click(await screen.findByRole("button", { name: /^universities$/i }));
    expect(await screen.findByText(/failed to load universities: network offline/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(listUnivSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Periyar University")).toBeInTheDocument();
  });
});
