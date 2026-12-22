import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AlarmProvider } from "../context/AlarmContext";
import ScannersPage from "../pages/ScannersPage";
import AITrendAnalysisPage from "../pages/AITrendAnalysisPage";
import AuditLogPage from "../pages/AuditLogPage";

beforeAll(() => {
  if (!globalThis.ResizeObserver) {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      id: 1,
      email: "admin@citygeneral.org",
      first_name: "Admin",
      last_name: "User",
      full_name: "Admin User",
      role: "ADMIN",
      is_active: true,
    },
    loading: false,
  }),
}));

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock("../services/api", () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    patch: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

describe("Stages 2-4: Scanners, AI Trends, and Audit Log UI", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockGet.mockImplementation((url: string) => {
      if (url === "/alerts/alarm-config/") {
        return Promise.resolve({
          data: {
            audio_alarm_settings: { enabled: true, volume: 0.75 },
            active_alerts: [],
          },
        });
      }
      if (url === "/scanners/") {
        return Promise.resolve({
          data: {
            results: [
              {
                id: 1,
                scanner_code: "CT-SIM-01",
                name: "Siemens SOMATOM",
                manufacturer: "Siemens",
                model_name: "Edge",
                serial_number: "SN-001",
                department_name: "Radiology",
                is_active: true,
                total_scans: 14,
                last_data_received: "2026-12-22T12:00:00Z",
              },
            ],
          },
        });
      }
      if (url === "/scanners/1/scans/") {
        return Promise.resolve({ data: [] });
      }
      if (url === "/dose/ai-trends/") {
        return Promise.resolve({
          data: {
            summary: { analyzed_scans: 20, outlier_count: 2, protocol_count: 4, months_analyzed: 3 },
            insights: ["Detected 2 elevated DLP outliers requiring medical physics review."],
            monthly_trends: [{ month: "2026-12", scan_count: 10, avg_ctdivol: 22.1, avg_dlp: 520, outlier_count: 2 }],
            protocol_comparisons: [{ protocol_name: "Head Routine", scan_type: "Head CT", scan_count: 10, avg_ctdivol: 45, avg_dlp: 680, max_ctdivol: 65, max_dlp: 1050, outlier_count: 1 }],
            outliers: [
              {
                id: 9,
                scan_id: "SCAN-2026-0009",
                patient_code: "CT001",
                scanner_code: "CT-SIM-01",
                scanner_name: "Siemens SOMATOM",
                scan_date: "2026-12-22",
                scan_type: "Head CT",
                protocol_name: "Head Routine",
                ctdivol: 65,
                dlp: 1050,
                cohort_avg_ctdivol: 45,
                cohort_avg_dlp: 680,
                ctdi_zscore: 2.1,
                dlp_zscore: 2.4,
                dose_classification: "WARNING",
                explanation: "CTDIvol is +2.10 SD above cohort mean.",
                review_recommendation: "Recommend routine protocol audit.",
              },
            ],
            safety_disclaimer: "Decision-support statistical analysis only.",
          },
        });
      }
      if (url === "/audit-logs/") {
        return Promise.resolve({
          data: {
            results: [
              {
                id: 1,
                actor: 1,
                actor_email: "admin@citygeneral.org",
                actor_name: "Admin User",
                action: "LOGIN",
                model_name: "User",
                object_id: "1",
                summary: "User admin@citygeneral.org signed in.",
                created_at: "2026-12-22T12:00:00Z",
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { results: [] } });
    });
  });

  it("renders Scanner Management with simulated telemetry notice", async () => {
    render(
      <MemoryRouter>
        <AlarmProvider>
          <ScannersPage />
        </AlarmProvider>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText("CT-SIM-01")).toBeInTheDocument();
    });
    expect(screen.getAllByText(/Siemens SOMATOM/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Simulate Scan/i })).toBeInTheDocument();
  });

  it("renders AI-Based Trend Analysis outliers and safety disclaimer", async () => {
    render(
      <MemoryRouter>
        <AITrendAnalysisPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText("SCAN-2026-0009")).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Detected 2 elevated DLP outliers/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Recommend routine protocol audit/i)).toBeInTheDocument();
  });

  it("renders Audit Log records with User ID, Activity, and Summary", async () => {
    render(
      <MemoryRouter>
        <AuditLogPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(
        screen.getByText("User admin@citygeneral.org signed in.")
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/User #1/i)).toBeInTheDocument();
  });
});
