import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import api from "../services/api";

export function buildProtectedQrUrl(qrIdentifier: string): string {
  if (!qrIdentifier) return "";
  if (qrIdentifier.startsWith("http://") || qrIdentifier.startsWith("https://")) {
    return qrIdentifier;
  }
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost:5173";
  return `${origin}/qr/scan/${qrIdentifier}`;
}

export async function downloadQRCodePng(
  qrIdentifier: string,
  patientCode: string
): Promise<void> {
  try {
    const res = await api.get(`/qr/download/${encodeURIComponent(patientCode)}/`, {
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: "image/png" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `patient_qr_${patientCode}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    return;
  } catch {
    const payload = buildProtectedQrUrl(qrIdentifier);
    const dataUrl = await QRCode.toDataURL(payload, {
      width: 480,
      margin: 2,
      color: {
        dark: "#0F2942",
        light: "#FFFFFF",
      },
    });
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `patient_qr_${patientCode}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

export default function QRCodeImage({
  value,
  size = 180,
  alt = "Patient Record QR Code",
  encodeUrl = true,
}: {
  value: string;
  size?: number;
  alt?: string;
  encodeUrl?: boolean;
}) {
  const [src, setSrc] = useState<string>("");

  useEffect(() => {
    let active = true;
    if (!value) return;
    const encoded = encodeUrl ? buildProtectedQrUrl(value) : value;
    QRCode.toDataURL(encoded, {
      width: size * 2,
      margin: 2,
      color: {
        dark: "#0F2942",
        light: "#FFFFFF",
      },
    }).then((url) => {
      if (active) setSrc(url);
    });
    return () => {
      active = false;
    };
  }, [value, size, encodeUrl]);

  if (!src) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400"
      >
        Generating...
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className="rounded-lg border border-slate-200 bg-white p-1"
    />
  );
}
