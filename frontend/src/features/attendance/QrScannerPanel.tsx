import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  CheckSquare,
  Flashlight,
  QrCode,
  RefreshCw,
  SwitchCamera,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface LastScannedInfo {
  registration_number: string;
  full_name: string;
  status: string;
  already_marked: boolean;
  timestamp: string;
}

interface QrScannerPanelProps {
  disabled?: boolean;
  isScanningApi?: boolean;
  isCameraTabActive: boolean;
  markedCount: number;
  remainingCount: number;
  manualQrInput: string;
  onManualQrInputChange: (val: string) => void;
  onSubmitQrCode: (code: string) => void;
  onSwitchToManual: () => void;
  scanLog: Array<{ text: string; ok: boolean; ts?: string }>;
  lastScanned: LastScannedInfo | null;
}

function playScanBeep(success: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = success ? 880 : 300;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.1 : 0.18));
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Audio feedback is optional
  }
}

export function QrScannerPanel({
  disabled,
  isScanningApi,
  isCameraTabActive,
  markedCount,
  remainingCount,
  manualQrInput,
  onManualQrInputChange,
  onSubmitQrCode,
  onSwitchToManual,
  scanLog,
  lastScanned,
}: QrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastScanRef = useRef<{ code: string; ts: number }>({ code: "", ts: 0 });
  const onSubmitRef = useRef(onSubmitQrCode);
  const disabledRef = useRef(disabled);
  const soundEnabledRef = useRef(true);
  onSubmitRef.current = onSubmitQrCode;
  disabledRef.current = disabled;

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  soundEnabledRef.current = soundEnabled;

  // Release camera automatically when leaving QR tab or unmounting
  useEffect(() => {
    if (!isCameraTabActive && cameraActive) {
      setCameraActive(false);
    }
  }, [isCameraTabActive, cameraActive]);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  useEffect(() => {
    if (!cameraActive || !isCameraTabActive) {
      stopTracks();
      return;
    }
    let rafId = 0;
    let cancelled = false;

    const start = async () => {
      setCameraError(null);
      if (typeof window !== "undefined" && !window.isSecureContext && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
        setCameraError(
          "Camera access requires HTTPS on non-localhost devices (for example mobile browsers). Open via HTTPS or use USB/Manual Attendance."
        );
        setCameraActive(false);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Camera API is unavailable in this browser. Switch to Manual Checkbox Attendance or use USB QR input."
        );
        setCameraActive(false);
        return;
      }
      try {
        const videoConstraints: MediaTrackConstraints = selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId } }
          : { facingMode };
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps?.torch));
        }
        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((all) => {
              if (!cancelled) {
                setDevices(all.filter((d) => d.kind === "videoinput"));
              }
            })
            .catch(() => {});
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!disabledRef.current && video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            const w = video.videoWidth;
            const h = video.videoHeight;
            if (w > 0 && h > 0) {
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                const imageData = ctx.getImageData(0, 0, w, h);
                const result = jsQR(imageData.data, w, h, { inversionAttempts: "dontInvert" });
                if (result?.data) {
                  const now = Date.now();
                  if (
                    result.data !== lastScanRef.current.code ||
                    now - lastScanRef.current.ts > 2500
                  ) {
                    lastScanRef.current = { code: result.data, ts: now };
                    if (soundEnabledRef.current) playScanBeep(true);
                    onSubmitRef.current(result.data);
                  }
                }
              }
            }
          }
          rafId = window.setTimeout(tick, 180);
        };
        rafId = window.setTimeout(tick, 200);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.name === "NotAllowedError"
              ? "Camera permission denied. Allow camera permission in browser settings or use Manual Checkbox Attendance."
              : `Camera unavailable: ${err.message}. You can continue using Manual Checkbox Attendance.`
            : "Could not access camera.";
        setCameraError(msg);
        setCameraActive(false);
      }
    };

    start();

    return () => {
      cancelled = true;
      window.clearTimeout(rafId);
      stopTracks();
    };
  }, [cameraActive, isCameraTabActive, selectedDeviceId, facingMode, stopTracks]);

  const handleSwitchCamera = () => {
    if (devices.length > 1) {
      const idx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
      const next = devices[(idx + 1) % devices.length];
      if (next) {
        setSelectedDeviceId(next.deviceId);
        return;
      }
    }
    setSelectedDeviceId("");
    setFacingMode((m) => (m === "environment" ? "user" : "environment"));
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setCameraError("Torch control is not supported on this camera.");
    }
  };

  const handleScanAgain = () => {
    lastScanRef.current = { code: "", ts: 0 };
    if (!cameraActive) setCameraActive(true);
  };

  return (
    <div className="space-y-3 rounded-lg border border-[#2563EB]/40 bg-blue-50/35 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-[#2563EB]" />
          <div>
            <p className="text-xs font-semibold text-[#0F172A]">
              QR Code Attendance Scanner (syncs directly with Manual Checkboxes)
            </p>
            <p className="text-[11px] text-[#64748B]">
              Marked: <strong className="text-[#16A34A]">{markedCount}</strong> • Remaining:{" "}
              <strong className="text-[#D97706]">{remainingCount}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? "Mute scan sound" : "Unmute scan sound"}
          >
            {soundEnabled ? (
              <Volume2 className="mr-1 h-3.5 w-3.5" />
            ) : (
              <VolumeX className="mr-1 h-3.5 w-3.5" />
            )}
            {soundEnabled ? "Sound On" : "Muted"}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onSwitchToManual}>
            <CheckSquare className="mr-1 h-3.5 w-3.5" /> Manual Attendance
          </Button>
        </div>
      </div>

      {isCameraTabActive && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={cameraActive ? "destructive" : "default"}
              disabled={disabled}
              onClick={() => setCameraActive((v) => !v)}
            >
              {cameraActive ? (
                <>
                  <CameraOff className="mr-1.5 h-4 w-4" /> Stop Camera
                </>
              ) : (
                <>
                  <Camera className="mr-1.5 h-4 w-4" /> Start Camera
                </>
              )}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled || !cameraActive}
              onClick={handleSwitchCamera}
            >
              <SwitchCamera className="mr-1.5 h-4 w-4" /> Switch Camera
            </Button>

            {torchSupported && (
              <Button
                type="button"
                size="sm"
                variant={torchOn ? "default" : "outline"}
                disabled={!cameraActive}
                onClick={handleToggleTorch}
              >
                <Flashlight className="mr-1.5 h-4 w-4" /> {torchOn ? "Torch On" : "Torch"}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={handleScanAgain}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Scan Again
            </Button>
          </div>

          {devices.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="qr-camera-select" className="text-[#64748B]">
                Camera:
              </label>
              <select
                id="qr-camera-select"
                className="h-8 rounded border bg-white px-2 text-xs"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
              >
                <option value="">Default ({facingMode === "environment" ? "Rear" : "Front"})</option>
                {devices.map((d, idx) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {cameraError && (
            <p
              role="alert"
              className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900"
            >
              {cameraError}
            </p>
          )}

          {cameraActive && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="relative max-w-sm overflow-hidden rounded-lg border bg-black">
                <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-6 rounded-lg border-2 border-dashed border-emerald-400/80"
                />
                <canvas ref={canvasRef} className="hidden" />
              </div>
              <div className="flex flex-col justify-between rounded-lg border bg-white p-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0F172A]">Scanning Instructions</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[#64748B]">
                    <li>Hold the student&apos;s ID QR card inside the green frame.</li>
                    <li>Valid scans immediately mark the student Present and check their box.</li>
                    <li>Duplicate scans within the same period are safely rejected.</li>
                    <li>Mobile devices require HTTPS; localhost works for local testing.</li>
                  </ul>
                </div>
                {lastScanned && (
                  <div className="mt-2 rounded border border-emerald-200 bg-emerald-50 p-2">
                    <p className="font-semibold text-[#16A34A]">
                      Last Scanned: {lastScanned.full_name} ({lastScanned.registration_number})
                    </p>
                    <p className="text-[11px] text-[#0F172A]">
                      Status: <strong>{lastScanned.status}</strong>
                      {lastScanned.already_marked ? " (Already Marked)" : ""} • {lastScanned.timestamp}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Always accessible USB / Keyboard / Manual QR input */}
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!manualQrInput.trim() || isScanningApi) return;
          onSubmitQrCode(manualQrInput.trim());
        }}
      >
        <Input
          aria-label="Scan or paste student QR code"
          className="min-w-[240px] flex-1 bg-background"
          placeholder="USB scanner / paste student QR code (e.g. PUCS:STU:...)"
          value={manualQrInput}
          onChange={(e) => onManualQrInputChange(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={!manualQrInput.trim() || isScanningApi}>
          {isScanningApi ? "Checking..." : "Scan QR Code"}
        </Button>
      </form>

      {lastScanned && !cameraActive && (
        <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
          <span className="font-semibold text-[#16A34A]">
            Last Scanned: {lastScanned.registration_number} — {lastScanned.full_name} ({lastScanned.status})
          </span>
          <span className="text-[11px] text-[#64748B]">{lastScanned.timestamp}</span>
        </div>
      )}

      {scanLog.length > 0 && (
        <div className="max-h-32 space-y-1 overflow-y-auto rounded border bg-white p-2 text-xs">
          {scanLog.map((item, idx) => (
            <p
              key={idx}
              className={`flex items-center gap-1.5 font-medium ${
                item.ok ? "text-[#16A34A]" : "text-[#DC2626]"
              }`}
            >
              {item.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <XCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{item.text}</span>
              {item.ts && <span className="ml-auto text-[10px] text-[#64748B]">{item.ts}</span>}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
