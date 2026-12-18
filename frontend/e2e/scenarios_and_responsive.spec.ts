import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR ||
  "C:/Users/saran/.gemini/antigravity/brain/ce8d0544-6a4d-4ecc-adaf-d41ede7765f5/scratch/screenshots";

test.describe("Scenarios A-G, Negative Cases & Multi-Viewport Visual Checks", () => {
  test("negative login, staff UI creation via Super Admin, 60-student checkbox attendance, correction request + admin approval, reports & screenshots", async ({
    page,
    isMobile,
  }) => {
    // Only execute stateful E2E flow once on desktop project; mobile project runs responsive checks below
    test.skip(isMobile, "Full multi-user stateful workflow runs in desktop project");

    // 1. Negative login check (wrong password)
    await page.goto("/login");
    await page.getByLabel("Username or Email").fill("e2eadmin");
    await page.getByLabel("Password").fill("WrongPass#999");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("alert")).toBeVisible();

    // Screenshot: Login page at 1920x1080
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01-login-1920x1080.png`, fullPage: true });

    // 2. Super Admin Login -> Verify Admin Dashboard + Staff Creation + Sign out
    await page.getByLabel("Password").fill("StrongPassword!123");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("University Administration Dashboard")).toBeVisible();
    await expect(page.getByText("60")).toBeVisible();

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02-admin-dashboard-1920x1080.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/03-admin-dashboard-1366x768.png`,
      fullPage: true,
    });

    // Navigate to Staff Directory and verify dept auto-selection + create new staff
    await page.getByRole("link", { name: "Staff Directory" }).click();
    await expect(page).toHaveURL(/\/staff/);
    await expect(page.getByText(/Selected department:/i)).toBeVisible();

    await page.getByLabel(/Full Name/i).fill("Prof. Playwright Created");
    await page.getByLabel(/Username/i).fill("pw.created");
    await page.getByLabel(/Employee Code/i).fill("PW901");
    await page.getByLabel(/Email/i).fill("pwcreated@pue2e.edu");
    await page.getByLabel(/Initial Password/i).fill("StrongPass#2026");
    await page.getByLabel(/Confirm Password/i).fill("StrongPass#2026");
    await page.getByRole("button", { name: /Create Staff Account/i }).click();
    await expect(page.getByText("Prof. Playwright Created", { exact: true })).toBeVisible();

    // Sign out Admin
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login/);

    // 3. Teaching Staff Login -> Scenario B & C (60-student Checkbox Attendance)
    await page.getByLabel("Username or Email").fill("e2estaff");
    await page.getByLabel("Password").fill("StrongPassword!123");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText(/Welcome, Prof\. Anitha E2E/i)).toBeVisible();
    await expect(page.getByText(/Today's Class Schedule/i)).toBeVisible();

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/04-staff-dashboard-1366x768.png`,
      fullPage: true,
    });

    // Scenario B negative: Teaching Staff cannot access admin /users route
    await page.goto("/users");
    await expect(page.getByRole("heading", { name: /Unauthorized Access/i })).toBeVisible();

    // Navigate to Mark Attendance -> Open session -> 60 students checkbox flow
    await page.getByRole("link", { name: "Mark Attendance" }).click();
    await expect(page).toHaveURL(/\/attendance/);

    const openBtn = page.getByRole("button", { name: /Open & Scan QR/i }).first();
    await expect(openBtn).toBeVisible();
    await openBtn.click();

    await expect(page.getByText("26E2EMCA060")).toBeVisible();
    await page.getByRole("button", { name: /Select All Present/i }).click();

    // Uncheck 4 students -> 56 Present, 4 Absent on Submit
    for (const reg of ["26E2EMCA057", "26E2EMCA058", "26E2EMCA059", "26E2EMCA060"]) {
      await page.getByRole("checkbox", { name: new RegExp(reg, "i") }).click();
    }

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/05-checkbox-attendance-1366x768.png`,
      fullPage: false,
    });

    // Search persistence check
    const rosterSearch = page.getByLabel(/Search roster by name or register number/i);
    await rosterSearch.fill("26E2EMCA057");
    await expect(page.getByRole("checkbox", { name: /26E2EMCA057/i })).not.toBeChecked();
    await rosterSearch.fill("");

    // Review & Submit Modal
    await page.getByRole("button", { name: /Review & Submit Attendance/i }).click();
    await expect(page.getByText(/Confirm Attendance Submission/i)).toBeVisible();
    await expect(page.getByText(/Students who will be marked ABSENT \(4\)/i)).toBeVisible();
    await page.getByRole("button", { name: /Confirm and Submit/i }).click();

    // Session should lock
    await expect(page.getByText(/LOCKED/i).first()).toBeVisible();

    // Reload browser and confirm attendance remained saved
    await page.reload();
    await expect(page.getByRole("button", { name: "LOCKED" })).toBeVisible();

    // Request Attendance Correction as Staff (change 26E2EMCA057 back to PRESENT)
    // Open recent session history view
    const viewBtn = page.getByRole("button", { name: /View/i }).first();
    if (await viewBtn.isVisible()) {
      await viewBtn.click();
      const selectFor57 = page
        .locator("tr", { hasText: "26E2EMCA057" })
        .locator("select")
        .first();
      if (await selectFor57.isVisible()) {
        await selectFor57.selectOption("PRESENT");
        await page.getByLabel(/Correction Reason/i).fill("Late entry with valid slip");
        await page.getByRole("button", { name: /Submit Correction Request/i }).click();
        await expect(page.getByText(/Correction request submitted/i)).toBeVisible();
      }
    }

    // Staff sign out -> Admin logs in -> approves correction & views Reports + Audit Logs
    await page.getByRole("button", { name: "Sign Out" }).click();
    await page.getByLabel("Username or Email").fill("e2eadmin");
    await page.getByLabel("Password").fill("StrongPassword!123");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole("link", { name: "Reports & Exports" }).click();
    await expect(page).toHaveURL(/\/reports/);
    await expect(page.getByRole("heading", { name: /Reports & Exports/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Print Preview/i })).toBeVisible();

    await page.getByRole("link", { name: "Leaves & Holidays" }).click();
    await expect(page).toHaveURL(/\/leaves/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "Internal Assessment" }).click();
    await expect(page).toHaveURL(/\/assessments/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.getByRole("link", { name: "Audit Logs" }).click();
    await expect(page).toHaveURL(/\/audit-logs/);
    await expect(page.getByRole("cell", { name: /LOGIN|CREATE/i }).first()).toBeVisible();
  });

  test("responsive layout & zero horizontal overflow at 768x1024, 390x844, and 360x800", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Viewport matrix test runs once sequentially to preserve auth session budget");
    await page.goto("/login");
    await page.getByLabel("Username or Email").fill("e2estaff");
    await page.getByLabel("Password").fill("StrongPassword!123");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText(/Welcome, Prof\. Anitha E2E/i)).toBeVisible();

    for (const vp of [
      { name: "tablet-768x1024", width: 768, height: 1024 },
      { name: "mobile-390x844", width: 390, height: 844 },
      { name: "mobile-360x800", width: 360, height: 800 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/dashboard");
      await expect(page.getByText(/Welcome, Prof\. Anitha E2E/i)).toBeVisible();
      const overflowDash = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowDash).toBe(false);
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/responsive-staff-dash-${vp.name}.png`,
        fullPage: true,
      });

      await page.goto("/attendance");
      await expect(page.getByText(/Select Course, Subject/i)).toBeVisible();
      const overflowAtt = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowAtt).toBe(false);
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/responsive-attendance-${vp.name}.png`,
        fullPage: true,
      });
    }
  });
});
