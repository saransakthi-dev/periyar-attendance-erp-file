# QR Code Attendance & Student ID Management Guide

## 1. Student QR Identity Design

- Every student has an opaque, non-guessable persistent `qr_token` stored in `Student.qr_token` ([schema.prisma](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/backend-node/prisma/schema.prisma)).
- Newly created and imported students automatically receive unique QR tokens. No passwords, PII, or attendance session tokens are embedded inside QR payloads.
- Existing students missing tokens can be backfilled safely via Admin **Students & Enrollments** → **Ensure All Student QRs** (`POST /api/v1/students/backfill-qr/`).

## 2. Admin QR Management & Printable ID Cards

From [StudentsPage.tsx](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/frontend/src/pages/StudentsPage.tsx):
- **View & Download PNG**: Preview student QR modal and download high-contrast PNG for printing.
- **Printable Student ID Card / Bulk QR Print**: Prints University Name, Student Name, Register Number, Course, Class Section, and scannable QR code (`qrcode`).
- **Regenerate & Revoke**: Authorized administrators can regenerate a student's QR code after confirmation (`POST /api/v1/students/:pk/regenerate-qr/`). The previous token is recorded in `RevokedQrToken` and rejected immediately if presented for attendance scanning.

## 3. Camera & Scanner Workflow

Implemented in [QrScannerPanel.tsx](file:///c:/Users/saran/Downloads/attendance-main%2017.12/attendance-main/frontend/src/features/attendance/QrScannerPanel.tsx) using `jsQR`:
1. Staff opens an authorized period and selects the **QR Scanner Attendance** tab.
2. Browser requests camera access (`navigator.mediaDevices.getUserMedia` with front/rear `facingMode` or explicit `deviceId` camera selector and optional Torch toggle).
3. Frames are scanned locally and debounced against rapid duplicate reads (2.5s client cooldown + backend duplicate check).
4. Valid scans mark the student `PRESENT` (`marking_method = "QR"`), show the last-scanned student card, play an optional muted/unmuted tone, and sync the **Manual Checkbox Attendance** table automatically.
5. Leaving the QR tab or closing the page immediately stops all `MediaStreamTrack` camera tracks.
6. USB / hardware barcode scanners and manual token entry remain available as a built-in fallback.

## 4. Security & Validation Matrix

- **Duplicate Scan**: Returns `already_marked: true` with message `"Attendance already marked."` without duplicating rows.
- **Wrong Class / Unenrolled**: Rejected with HTTP `400`: `"This student is not enrolled in the selected class..."`.
- **Revoked QR Token**: Rejected with HTTP `400` citing revocation timestamp/reason.
- **Inactive Student**: Rejected with HTTP `400`.
- **Protected `OD` / `EXEMPTED`**: Protected status is never overwritten by QR scanning (HTTP `400`).
- **Locked Session / Unauthorized Staff**: Rejected on backend with HTTP `400` / `403`.

## 5. Browser HTTPS Requirement for Mobile Devices

- Browsers allow `navigator.mediaDevices.getUserMedia` on **http://localhost** / **http://127.0.0.1** for local development.
- Accessing from phones, tablets, or external LAN hosts requires **HTTPS** (secure browser context). When accessed over plain HTTP on a non-localhost origin, the scanner displays a clear message guiding users to open via HTTPS or use USB/Manual Attendance.
