import React, { useEffect, useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import api, { downloadPdfReport, openPdfForPrint } from "../services/api";
import { CTScan, Patient } from "../types";

export default function ReportsPage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [scans, setScans] = useState<CTScan[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [selectedScan, setSelectedScan] = useState("");
  const [monthlyYear, setMonthlyYear] = useState(String(new Date().getFullYear()));
  const [monthlyMonth, setMonthlyMonth] = useState("");
  const [alertCategory, setAlertCategory] = useState("");

  useEffect(() => {
    Promise.all([
      api.get("/patients/", { params: { page_size: 100 } }),
      api.get("/scans/", { params: { page_size: 100 } }),
    ]).then(([pRes, sRes]) => {
      const pList: Patient[] = pRes.data.results || [];
      const sList: CTScan[] = sRes.data.results || [];
      setPatients(pList);
      setScans(sList);
      if (pList[0]) setSelectedPatient(String(pList[0].id));
      if (sList[0]) setSelectedScan(String(sList[0].id));
    });
  }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-[#0F2942]">Hospital CT Dose PDF Reports</h2>
        <p className="mt-1 text-sm text-slate-600">
          Generate, download, and print standardized PDF reports with hospital header, CTDIvol (mGy),
          DLP (mGy·cm), configured Diagnostic Reference Levels, alert status, and reviewing staff.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#0F2942]">
              <FileText className="h-5 w-5 text-[#1D6FA5]" />
              <h3 className="font-semibold">1. Individual Patient Dose History</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Complete scan timeline, cumulative CTDIvol/DLP, and reviewing staff for one patient.
            </p>
            <select
              value={selectedPatient}
              onChange={(e) => setSelectedPatient(e.target.value)}
              aria-label="Select patient for PDF report"
              className="mt-4 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.patient_id} — {p.full_name}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={!selectedPatient}
              onClick={() =>
                downloadPdfReport(
                  `/reports/patient/${selectedPatient}/`,
                  `patient_dose_report_${selectedPatient}.pdf`
                )
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D6FA5] py-2.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              disabled={!selectedPatient}
              onClick={() => openPdfForPrint(`/reports/patient/${selectedPatient}/`)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#0F2942]">
              <FileText className="h-5 w-5 text-[#1D6FA5]" />
              <h3 className="font-semibold">2. Individual CT Scan Report</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Detailed dose record, scanner metadata, DRL comparison, and clinical review notes.
            </p>
            <select
              value={selectedScan}
              onChange={(e) => setSelectedScan(e.target.value)}
              aria-label="Select CT scan for PDF report"
              className="mt-4 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {scans.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.scan_id} — {s.patient_code} ({s.scan_type})
                </option>
              ))}
            </select>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={!selectedScan}
              onClick={() =>
                downloadPdfReport(
                  `/reports/scan/${selectedScan}/`,
                  `ct_scan_report_${selectedScan}.pdf`
                )
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D6FA5] py-2.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              disabled={!selectedScan}
              onClick={() => openPdfForPrint(`/reports/scan/${selectedScan}/`)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#0F2942]">
              <FileText className="h-5 w-5 text-[#1D6FA5]" />
              <h3 className="font-semibold">3. Monthly Hospital Dose Report</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Hospital-wide monthly scan volume, average CTDIvol/DLP, and review alerts summary.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <input
                type="number"
                value={monthlyYear}
                onChange={(e) => setMonthlyYear(e.target.value)}
                aria-label="Report Year"
                className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
              />
              <select
                value={monthlyMonth}
                onChange={(e) => setMonthlyMonth(e.target.value)}
                aria-label="Report Month"
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">All Months</option>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Month {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() =>
                downloadPdfReport("/reports/monthly/", `monthly_dose_report_${monthlyYear}.pdf`, {
                  year: monthlyYear,
                  ...(monthlyMonth ? { month: monthlyMonth } : {}),
                })
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D6FA5] py-2.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() =>
                openPdfForPrint("/reports/monthly/", {
                  year: monthlyYear,
                  ...(monthlyMonth ? { month: monthlyMonth } : {}),
                })
              }
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#0F2942]">
              <FileText className="h-5 w-5 text-[#1D6FA5]" />
              <h3 className="font-semibold">4. Scanner-Wise Dose Report</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Mean CTDIvol, mean DLP, scan volume, and alert counts grouped by CT scanner.
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => downloadPdfReport("/reports/scanners/", "scanner_wise_dose_report.pdf")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D6FA5] py-2.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => openPdfForPrint("/reports/scanners/")}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#0F2942]">
              <FileText className="h-5 w-5 text-[#1D6FA5]" />
              <h3 className="font-semibold">5. Protocol-Wise Dose Comparison</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Benchmark recorded mean protocol doses against approved local DRL thresholds.
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => downloadPdfReport("/reports/protocols/", "protocol_wise_dose_report.pdf")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D6FA5] py-2.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => openPdfForPrint("/reports/protocols/")}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-[#0F2942]">
              <FileText className="h-5 w-5 text-[#1D6FA5]" />
              <h3 className="font-semibold">6. Alert History Report</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Audit report of Warning and Critical dose alerts, statuses, and clinical reviewers.
            </p>
            <select
              value={alertCategory}
              onChange={(e) => setAlertCategory(e.target.value)}
              aria-label="Filter alert report by category"
              className="mt-4 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Alert Categories</option>
              <option value="WARNING">Warning Only</option>
              <option value="CRITICAL">Critical Only</option>
            </select>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() =>
                downloadPdfReport(
                  "/reports/alerts/",
                  "alert_history_report.pdf",
                  alertCategory ? { category: alertCategory } : {}
                )
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1D6FA5] py-2.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() =>
                openPdfForPrint("/reports/alerts/", alertCategory ? { category: alertCategory } : {})
              }
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

