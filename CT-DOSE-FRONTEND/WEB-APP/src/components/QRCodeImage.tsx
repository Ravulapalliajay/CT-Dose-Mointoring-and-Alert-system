import React, { useEffect, useState } from "react";
import QRCode from "qrcode";

export async function downloadQRCodePng(
  qrIdentifier: string,
  patientCode: string
): Promise<void> {
  const dataUrl = await QRCode.toDataURL(qrIdentifier, {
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

export default function QRCodeImage({
  value,
  size = 180,
  alt = "Patient Record QR Code",
}: {
  value: string;
  size?: number;
  alt?: string;
}) {
  const [src, setSrc] = useState<string>("");

  useEffect(() => {
    let active = true;
    if (!value) return;
    QRCode.toDataURL(value, {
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
  }, [value, size]);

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

