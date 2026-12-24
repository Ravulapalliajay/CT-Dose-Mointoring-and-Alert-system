import React, { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ScanLine, ShieldAlert } from "lucide-react";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import QRPatientMedicalView from "../components/QRPatientMedicalView";
import { QRVerifyResponse } from "../types";

function extractToken(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.includes("/qr/scan/")) {
    return trimmed.split("/qr/scan/")[1].split(/[?#]/)[0].replace(/\/+$/, "");
  }
  const m = trimmed.match(/(QR-[A-Za-z0-9_-]+)/);
  return m ? m[1] : trimmed;
}

export default function QRVerifyPage() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<QRVerifyResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraMsg, setCameraMsg] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const verifyRawToken = async (raw: string) => {
    const clean = extractToken(raw);
    if (!clean) {
      setError("Enter or scan a valid QR token or protected URL.");
      return;
    }
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const res = await api.get<QRVerifyResponse>(`/qr/scan/${encodeURIComponent(clean)}/`);
      setResult(res.data);
      stopCamera();
    } catch (err: any) {
      setError(
        err.response?.data?.detail ||
          err.response?.data?.message ||
          "QR verification failed."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyRawToken(token);
  };

  const startCameraScanner = async () => {
    setCameraMsg("");
    setError("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraMsg("Camera API unavailable in this browser context. Use token/URL entry below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
        if (!DetectorCtor) {
          setCameraMsg(
            "Live camera preview active. Automatic in-browser QR decoding requires Chromium BarcodeDetector; you can also scan with a phone camera or paste the token below."
          );
          return;
        }
        const detector = new DetectorCtor({ formats: ["qr_code"] });
        timerRef.current = window.setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const scanned = codes[0].rawValue;
              setToken(scanned);
              await verifyRawToken(scanned);
            }
          } catch {
            // ignore transient frame read errors
          }
        }, 450);
      }, 100);
    } catch {
      setCameraMsg("Camera permission denied or no camera device detected.");
    }
  };

  return (
    <div className="space-y-6">
      <QRSubNav />

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F2942]">Scan &amp; Verify Patient QR Code</h2>
            <p className="mt-1 text-sm text-slate-600">
              Scan with the in-app camera or paste a QR identifier / protected URL to view complete medical and CT radiation dose records.
            </p>
          </div>
          <button
            type="button"
            onClick={cameraActive ? stopCamera : startCameraScanner}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0F2942] hover:bg-sky-50"
          >
            {cameraActive ? (
              <>
                <CameraOff className="h-4 w-4 text-rose-600" aria-hidden="true" />
                <span>Stop Camera Scanner</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
                <span>Open In-App Camera Scanner</span>
              </>
            )}
          </button>
        </div>

        {cameraActive && (
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-950 p-3 text-center">
            <video
              ref={videoRef}
              muted
              playsInline
              className="mx-auto max-h-64 rounded-lg object-cover"
            />
            <p className="mt-2 text-xs text-sky-200">
              Align the patient QR card inside the frame to verify automatically.
            </p>
          </div>
        )}
        {cameraMsg && (
          <p className="mt-3 text-xs font-medium text-amber-700">{cameraMsg}</p>
        )}

        <form onSubmit={handleVerify} className="mt-4 flex flex-wrap gap-3">
          <input
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste scanned QR identifier or protected scan URL (e.g. QR-...)"
            aria-label="QR identifier"
            className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942] disabled:opacity-60"
          >
            <ScanLine className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? "Verifying..." : "Verify QR Code"}</span>
          </button>
        </form>

        {error && (
          <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {result && (
        <QRPatientMedicalView
          result={result}
          onScanAnother={() => {
            setResult(null);
            setToken("");
            setError("");
          }}
        />
      )}
    </div>
  );
}
