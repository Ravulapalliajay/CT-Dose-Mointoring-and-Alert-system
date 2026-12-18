import React from "react";

export default function HospitalLogo({
  size = 40,
  showText = true,
}: {
  size?: number;
  showText?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-3">
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <circle cx="24" cy="24" r="22" fill="#0F2942" stroke="#1D6FA5" strokeWidth="2.5" />
        <circle cx="24" cy="24" r="13" stroke="#E8F2FA" strokeWidth="2.5" strokeDasharray="6 3" />
        <rect x="21.5" y="14" width="5" height="20" rx="1.5" fill="#60A5FA" />
        <rect x="14" y="21.5" width="20" height="5" rx="1.5" fill="#60A5FA" />
      </svg>
      {showText && (
        <div className="leading-tight">
          <div className="text-base font-bold tracking-tight text-white">
            CT DoseGuard
          </div>
          <div className="text-[11px] font-medium text-sky-200">
            Radiation Safety Platform
          </div>
        </div>
      )}
    </div>
  );
}

