import React from "react";
import { NavLink } from "react-router-dom";
import { History, LayoutGrid, List, PlusSquare, ScanLine } from "lucide-react";

const LINKS = [
  { to: "/qr-records", label: "QR Dashboard", icon: LayoutGrid, end: true },
  { to: "/qr-records/list", label: "Patient QR List", icon: List, end: false },
  { to: "/qr-records/generate", label: "Generate QR Code", icon: PlusSquare, end: false },
  { to: "/qr-records/verify", label: "Scan & Verify QR", icon: ScanLine, end: false },
  { to: "/qr-records/history", label: "QR Access History", icon: History, end: false },
];

export default function QRSubNav() {
  return (
    <nav
      aria-label="QR Code Patient Records Navigation"
      className="no-print flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
    >
      {LINKS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-[#0F2942] text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`
            }
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

