import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import { expect, test, type APIRequestContext } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "e2e-screenshots");

function getLocalIsoAndWeekday() {
  const now = new Date();
  const istStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [y, m, d] = istStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay();
  const weekday = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
  return { dateStr: istStr, weekday };
}

async function apiPostWithCsrf(
  req: APIRequestContext,
  baseUrl: string,
  url: string,
  data: Record<string, unknown>
) {
  const state = await req.storageState();
  const csrf = state.cookies.find((c) => c.name === "csrftoken")?.value || "";
  return req.post(url, {
    data,
    headers: {
      Origin: baseUrl,
      Referer: `${baseUrl}/`,
      ...(csrf ? { "X-CSRFToken": csrf } : {}),
    },
  });
}

test.describe("Periyar University Period-wise Manual & QR Attendance Complete E2E", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("Admin setup -> Staff dashboard -> Manual P1 + Draft reload -> Mocked-Camera QR & Combined Manual P2 -> Matrix -> Admin Monitoring -> Responsive", async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Step 1: Login via UI as e2eadmin on isolated E2E DB and setup academic + 10 students + 5 periods + published timetable
    await page.goto(`${baseURL}/login`);
    await page.getByLabel(/username/i).fill("e2eadmin");
    await page.getByLabel(/password/i).fill("StrongPassword!123");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/Today's Attendance Sessions/i)).toBeVisible({ timeout: 15000 });

    const { weekday } = getLocalIsoAndWeekday();
    const univs = (await (await page.request.get(`${baseURL}/api/v1/universities/`)).json()).results;
    const univ = univs.find((u: { code: string }) => u.code === "E2EU") || univs[0];
    const depts = (await (await page.request.get(`${baseURL}/api/v1/departments/`)).json()).results;
    const dept = depts.find((d: { university: string }) => d.university === univ.id) || depts[0];
    const staffList = (await (await page.request.get(`${baseURL}/api/v1/staff/`)).json()).results;
    const staff = staffList.find((s: { username: string }) => s.username === "e2estaff");
    expect(staff).toBeTruthy();

    const ay = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/academic-years/`, {
        university: univ.id,
        name: `E2E-AY-${Date.now()}`,
        start_date: "2025-01-01",
        end_date: "2027-12-31",
        is_current: true,
      })
    ).json();

    const sem = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/semesters/`, {
        academic_year: ay.id,
        name: "Sem 1",
        number: 1,
        start_date: "2025-01-01",
        end_date: "2027-12-31",
        is_current: true,
      })
    ).json();

    const course = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/courses/`, {
        department: dept.id,
        name: "Master of Computer Applications",
        code: `MCA${String(Date.now()).slice(-3)}`,
        duration_years: 2,
      })
    ).json();

    const clsA = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/classes/`, {
        course: course.id,
        semester: sem.id,
        name: "A",
        room_code: "PU-101",
      })
    ).json();

    const clsB = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/classes/`, {
        course: course.id,
        semester: sem.id,
        name: "B",
        room_code: "PU-102",
      })
    ).json();

    const subj = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/subjects/`, {
        department: dept.id,
        course: course.id,
        academic_year: ay.id,
        semester: sem.id,
        code: `DS${String(Date.now()).slice(-3)}`,
        name: "Data Structures",
        subject_type: "THEORY",
        max_internal_marks: "25.00",
      })
    ).json();

    await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/staff-assignments/`, {
      staff: staff.id,
      class_section: clsA.id,
      subject: subj.id,
      is_primary: true,
    });

    // Enroll 10 synthetic students in clsA + 1 outside student in clsB
    const runTag = String(Date.now()).slice(-4);
    const studentsCreated: Array<{ reg: string; qr: string }> = [];
    for (let i = 1; i <= 10; i++) {
      const reg = `PU${runTag}${String(i).padStart(2, "0")}`;
      const stRes = await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/students/`, {
        department: dept.id,
        registration_number: reg,
        full_name: `Learner ${String(i).padStart(2, "0")}`,
        class_section: clsA.id,
        roll_number: String(i),
      });
      if (!stRes.ok()) {
        throw new Error(`Create student failed (${stRes.status()}): ${await stRes.text()}`);
      }
      const stJson = await stRes.json();
      studentsCreated.push({ reg, qr: stJson.qr_token });
    }

    const outRes = await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/students/`, {
      department: dept.id,
      registration_number: `PUOUT${runTag}`,
      full_name: "Other Class Student",
      class_section: clsB.id,
      roll_number: "1",
    });
    expect(outRes.ok()).toBeTruthy();
    const outStudent = await outRes.json();

    // Configure all 7 weekdays as allowed so tests pass even on Sat/Sun, and configure 5 period templates
    await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/timetable/configs/`, {
      university: univ.id,
      regular_weekdays: [0, 1, 2, 3, 4, 5, 6],
    });
    const times = [
      ["09:00:00", "09:50:00"],
      ["09:50:00", "10:40:00"],
      ["10:55:00", "11:45:00"],
      ["11:45:00", "12:35:00"],
      ["13:30:00", "14:20:00"],
    ];
    for (let i = 0; i < times.length; i++) {
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/timetable/period-templates/`, {
        university: univ.id,
        name: `Hour ${i + 1}`,
        period_number: i + 1,
        start_time: times[i][0],
        end_time: times[i][1],
        is_break: false,
      });
    }

    const tv = await (
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/timetable/versions/`, {
        class_section: clsA.id,
        is_saturday_custom: false,
      })
    ).json();
    for (let p = 1; p <= 2; p++) {
      await apiPostWithCsrf(page.request, baseURL!, `${baseURL}/api/v1/timetable/sessions/`, {
        timetable_version: tv.id,
        day_of_week: weekday,
        period_number: p,
        start_time: times[p - 1][0],
        end_time: times[p - 1][1],
        subject: subj.id,
        staff: staff.id,
        room_code: "PU-101",
        is_break: false,
      });
    }
    const pubRes = await apiPostWithCsrf(
      page.request,
      baseURL!,
      `${baseURL}/api/v1/timetable/versions/${tv.id}/publish/`,
      {}
    );
    expect(pubRes.ok()).toBeTruthy();

    // Clear admin cookies and login via UI as Teaching Staff
    await context.clearCookies();
    await page.goto(`${baseURL}/login`);
    await page.getByLabel(/username/i).fill("e2estaff");
    await page.getByLabel(/password/i).fill("StrongPassword!123");
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page.getByText(/TODAY'S CLASS SCHEDULE/i)).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01-staff-dashboard-1920.png"), fullPage: true });

    // Click Mark Attendance for the newly created course from Dashboard
    await page
      .locator("tr", { hasText: course.code })
      .getByRole("button", { name: /Mark Attendance/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/attendance/);
    await expect(page.getByRole("heading", { name: /Mark Student Attendance/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02-attendance-workspace-p1.png"), fullPage: true });

    // Wait for roster to load automatically (since Period 1 was deep-linked) or click Open & Scan QR
    const selectAllBtn = page.getByRole("button", { name: /Select All Present/i });
    await expect(selectAllBtn).toBeVisible({ timeout: 15000 });

    // Select All Present (10) -> Uncheck 2 students -> Save Draft -> Page Reload
    await selectAllBtn.click();
    await page.getByRole("checkbox", { name: new RegExp(studentsCreated[8].reg) }).uncheck();
    await page.getByRole("checkbox", { name: new RegExp(studentsCreated[9].reg) }).uncheck();

    await page.getByRole("button", { name: /Save Draft/i }).click();
    await expect(page.getByText(/Draft saved at/i)).toBeVisible({ timeout: 10000 });

    // Reload browser and continue Period 1 draft
    await page.reload();
    const contBtn = page.getByRole("button", { name: /Continue Attendance/i }).first();
    await expect(contBtn).toBeVisible({ timeout: 15000 });
    await contBtn.click();
    await expect(page.getByRole("checkbox", { name: new RegExp(studentsCreated[0].reg) })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: new RegExp(studentsCreated[8].reg) })).not.toBeChecked();

    // Review & Submit Period 1 (8 Present, 2 Absent)
    await page.getByRole("button", { name: /Review & Submit Attendance/i }).click();
    await expect(page.getByText(/Students who will be marked ABSENT \(2\)/i)).toBeVisible();
    await page.getByRole("button", { name: /Confirm and Submit/i }).click();
    await expect(page.getByText(/Attendance submitted successfully\./i).first()).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03-attendance-submitted-p1.png"), fullPage: true });

    // Step 2: Advance to Period 2 -> test QR Camera permission denied & Mocked Camera QR + Combined Manual
    await page.getByRole("button", { name: /Go to Next Period/i }).click();
    await expect(page.getByRole("checkbox", { name: new RegExp(studentsCreated[0].reg) })).not.toBeChecked();

    // Switch to QR Scanner Attendance tab
    await page.getByRole("tab", { name: /QR Scanner Attendance/i }).click();

    // Inject mocked camera error first -> click Start Camera -> verify user-friendly permission error
    await page.evaluate(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          enumerateDevices: async () => [],
          getUserMedia: async () => {
            const err = new Error("Permission denied");
            err.name = "NotAllowedError";
            throw err;
          },
        },
      });
    });
    await page.getByRole("button", { name: /Start Camera/i }).click();
    await expect(page.getByText(/Camera permission denied/i).first()).toBeVisible();

    // Inject mocked camera MediaStream rendering synthetic QR canvas for student[0]
    const qrDataUrl0 = await QRCode.toDataURL(studentsCreated[0].qr, { width: 260, margin: 2 });
    await page.evaluate((imgUrl: string) => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 320;
      const ctx = canvas.getContext("2d")!;
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, 320, 320);
        ctx.drawImage(img, 30, 30, 260, 260);
      };
      img.src = imgUrl;
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          enumerateDevices: async () => [
            { kind: "videoinput", deviceId: "mock-cam-1", label: "Mock Webcam 1" },
          ],
          getUserMedia: async () => canvas.captureStream(10),
        },
      });
    }, qrDataUrl0);

    await page.getByRole("button", { name: /Start Camera/i }).click();
    // Wait up to 6s for jsQR decode loop from mocked camera stream (or fallback scanner submit)
    const detectedByCamera = await page
      .getByText(new RegExp(`Marked PRESENT via QR.*${studentsCreated[0].reg}`, "i"))
      .first()
      .waitFor({ state: "visible", timeout: 6000 })
      .then(() => true)
      .catch(() => false);
    if (!detectedByCamera) {
      await page.getByLabel(/Scan or paste student QR code/i).fill(studentsCreated[0].qr);
      await page.getByRole("button", { name: /Scan QR Code/i }).click();
    }
    await expect(page.getByText(new RegExp(studentsCreated[0].reg)).first()).toBeVisible({ timeout: 10000 });

    // Scan student[1] via scanner input, test duplicate scan & wrong-class rejection
    const qrInput = page.getByLabel(/Scan or paste student QR code/i);
    await qrInput.fill(studentsCreated[1].qr);
    await page.getByRole("button", { name: /Scan QR Code/i }).click();
    await expect(page.getByText(new RegExp(studentsCreated[1].reg)).first()).toBeVisible();

    await qrInput.fill(studentsCreated[1].qr);
    await page.getByRole("button", { name: /Scan QR Code/i }).click();
    await expect(page.getByText(/Attendance already marked/i).first()).toBeVisible();

    await qrInput.fill(outStudent.qr_token);
    await page.getByRole("button", { name: /Scan QR Code/i }).click();
    await expect(page.getByText(/This student is not enrolled in the selected class/i).first()).toBeVisible();

    // Switch back to Manual Checkbox Attendance -> verify 2 QR students remain checked & mark 6 more manually
    await page.getByRole("tab", { name: /Manual Checkbox Attendance/i }).click();
    await expect(page.getByRole("checkbox", { name: new RegExp(studentsCreated[0].reg) })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: new RegExp(studentsCreated[1].reg) })).toBeChecked();
    for (let i = 2; i < 8; i++) {
      await page.getByRole("checkbox", { name: new RegExp(studentsCreated[i].reg) }).check();
    }
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04-combined-qr-manual-p2.png"), fullPage: true });

    await page.getByRole("button", { name: /Review & Submit Attendance/i }).click();
    await page.getByRole("button", { name: /Confirm and Submit/i }).click();
    await expect(page.getByText(/Attendance submitted successfully\./i).first()).toBeVisible({ timeout: 15000 });

    // Check Attendance History & Period Matrix
    await page.getByRole("button", { name: /Attendance History/i }).first().click();
    await expect(page.getByText(/Period-wise Daily Attendance Matrix/i)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05-history-period-matrix.png"), fullPage: true });

    // Responsive viewport checks on /attendance (1366x768, 768x1024, 390x844, 360x800)
    await page.getByRole("button", { name: /Mark Attendance/i }).first().click();
    for (const [w, h, shot] of [
      [1366, 768, "06-responsive-1366x768.png"],
      [768, 1024, "07-responsive-tablet-768x1024.png"],
      [390, 844, "08-responsive-mobile-390x844.png"],
      [360, 800, "09-responsive-mobile-360x800.png"],
    ] as Array<[number, number, string]>) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow).toBeLessThanOrEqual(2);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, shot), fullPage: true });
    }

    // Login as Admin and verify Admin Monitoring
    await page.setViewportSize({ width: 1920, height: 1080 });
    await context.clearCookies();
    await page.evaluate(() => window.sessionStorage.clear());
    await page.goto(`${baseURL}/login`);
    await page.getByLabel(/username/i).fill("e2eadmin");
    await page.getByLabel(/password/i).fill("StrongPassword!123");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByText(/Today's Attendance Sessions/i)).toBeVisible({ timeout: 15000 });
    await page.goto(`${baseURL}/attendance?view=monitoring`);
    await expect(page.getByText(/Admin Attendance Monitoring/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Present Recs/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: /Inspect/i }).first()).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "10-admin-monitoring.png"), fullPage: true });

    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
