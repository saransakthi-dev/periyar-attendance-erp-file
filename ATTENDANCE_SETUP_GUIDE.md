# Periyar University Attendance Module — Setup & Operations Guide

## 1. Windows PowerShell Startup Commands

### Backend (Fastify + Prisma, port `8000`)
```powershell
Set-Location "c:\Users\saran\Downloads\attendance-main 17.12\attendance-main\backend-node"
npm run prisma:sqlite:generate
npm run dev
```

### Frontend (Vite Dev Server, port `5173`)
```powershell
Set-Location "c:\Users\saran\Downloads\attendance-main 17.12\attendance-main\frontend"
npm run dev
```

Open `http://localhost:5173` in Chrome/Edge (`localhost` enables secure browser camera APIs for testing QR scanning).

> For mobile or tablet camera access over a network, serve the frontend behind an **HTTPS** reverse proxy (e.g., Caddy, Nginx, or Vite TLS) because browsers restrict `navigator.mediaDevices.getUserMedia` to HTTPS on non-localhost origins.

## 2. Administrator Prerequisite Checklist (Why Zero Periods Can Occur)

To ensure **Today's Periods** and **Mark Attendance** display scheduled classes accurately for Teaching Staff:
1. **University & Working Days**: Configure university timezone and regular working weekdays in **Timetable → Periods & Working Days** (`/timetable`).
2. **Period Templates**: Create active non-break period templates (e.g., Periods 1–5 or 1–6 with exact start/end times).
3. **Academic Year & Semester Dates**: Ensure an active **Current Semester** exists whose `start_date..end_date` covers today's date (`Academics Setup`).
4. **Course, Class Section & Active Student Enrollments**: Create classes and verify students have `ACTIVE` enrollments matching effective dates (`Students & Enrollments`).
5. **Subjects & Staff Subject Assignments**: Assign each Teaching Staff member to their class and subject (`Subjects & Assignments`).
6. **Timetable Version Published**: Create slots in a `DRAFT` timetable version and click **Publish Version** (`Timetable Grid Builder`). Note that unpublished `DRAFT` versions never generate daily classes.
7. **Calendar Exceptions**: Check **Leaves & Holidays** (`/leaves`) for active holidays, approved staff leaves, or Saturday overrides affecting the target date.

The **Admin Prerequisite Checklist** panel on `/timetable` highlights any missing step directly with one-click navigation.

## 3. Manual Acceptance Testing Checklist (Hardware Camera & Production)

- [ ] Admin logs in, opens `/timetable`, verifies green prerequisite checklist and active period templates.
- [ ] Admin opens `/students`, prints/downloads a Student ID Card QR, verifies regenerating QR revokes old QR.
- [ ] Teaching Staff logs in, confirms accurate **My Classes**, **My Subjects**, **Today's Periods**, and **Today's Class Schedule** cards.
- [ ] Staff opens Period 1 via Dashboard **Mark Attendance** -> verifies preselected context and 60 sorted students -> saves draft -> refreshes browser -> submits -> confirms session locks and updates Dashboard counts.
- [ ] On a physical laptop webcam or HTTPS-served mobile rear camera, staff scans student QRs in Period 2 -> verifies instant green confirmation banner, automatic checkbox sync in Manual tab, duplicate rejection (`"Attendance already marked."`), and combined manual+QR submission.
- [ ] Staff opens **Attendance History**, verifies Period 1 and Period 2 display independently in the Period Matrix, downloads PDF and Excel exports.
- [ ] Admin opens **Attendance → Admin Monitoring**, inspects submitted counts and QR/Manual breakdown, approves a staff attendance correction request, and confirms logs & monitoring metrics update immediately.
