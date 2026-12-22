import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AlarmProvider } from "../context/AlarmContext";
import AlertsPage from "../pages/AlertsPage";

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
const mockPatch = vi.fn();

vi.mock("../services/api", () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
  },
}));

describe("Stage 1: Smart Audio Alarm & Advanced Alert Center", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();

    mockPost.mockResolvedValue({ data: { id: 99 } });
    mockPatch.mockResolvedValue({ data: { id: 1, status: "ACKNOWLEDGED" } });

    mockGet.mockImplementation((url: string) => {
      if (url === "/alerts/alarm-config/") {
        return Promise.resolve({
          data: {
            audio_alarm_settings: {
              enabled: true,
              volume: 0.8,
              play_on_warning: true,
              play_on_critical: true,
              critical_repeat_seconds: 4,
              snooze_minutes: 5,
            },
            active_critical_count: 1,
            active_warning_count: 1,
            active_alerts: [
              {
                id: 1,
                alert_id: "ALT-2026-0001",
                scan: 10,
                scan_code: "SCAN-2026-0010",
                scan_type: "Chest CT",
                scan_date: "2026-12-22",
                scanner_code: "CT-ER-01",
                scanner_name: "ER Scanner",
                patient: 5,
                patient_code: "CT005",
                patient_name: "Demo Patient",
                recorded_ctdivol: "18.00",
                recorded_dlp: "720.00",
                category: "CRITICAL",
                status: "OPEN",
                trigger_reason: "Exceeded 150% DRL",
                created_at: "2026-12-22T10:00:00Z",
              },
            ],
          },
        });
      }
      if (url === "/alerts/") {
        return Promise.resolve({
          data: {
            results: [
              {
                id: 1,
                alert_id: "ALT-2026-0001",
                scan: 10,
                scan_code: "SCAN-2026-0010",
                scan_type: "Chest CT",
                scan_date: "2026-12-22",
                scanner_code: "CT-ER-01",
                scanner_name: "ER Scanner",
                department_name: "Radiology",
                patient: 5,
                patient_code: "CT005",
                patient_name: "Demo Patient",
                recorded_ctdivol: "18.00",
                recorded_dlp: "720.00",
                reference_ctdivol: "10.00",
                reference_dlp: "400.00",
                category: "CRITICAL",
                status: "OPEN",
                status_label: "New",
                trigger_reason: "Exceeded 150% DRL",
                created_at: "2026-12-22T10:00:00Z",
              },
            ],
          },
        });
      }
      if (url === "/alerts/alarm-events/") {
        return Promise.resolve({
          data: [
            {
              id: 1,
              alert_code: "ALT-2026-0001",
              patient_code: "CT005",
              scanner_code: "CT-ER-01",
              event_type: "TRIGGERED",
              severity: "CRITICAL",
              actor_name: "Tech Guard",
              details: "Automated CRITICAL dose alarm triggered",
              created_at: "2026-12-22T10:00:00Z",
            },
          ],
        });
      }
      if (url === "/dose/analytics/") {
        return Promise.resolve({ data: { kpis: { normal_scans: 12 } } });
      }
      return Promise.resolve({ data: { results: [] } });
    });
  });

  it("renders Green/Yellow/Red cards, Mute/Snooze controls, and preserves alerts when muted", async () => {
    render(
      <MemoryRouter>
        <AlarmProvider>
          <AlertsPage />
        </AlarmProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("ALT-2026-0001")).toBeInTheDocument();
    });

    expect(screen.getByText(/Green – Normal Dose/i)).toBeInTheDocument();
    expect(screen.getByText(/Yellow – Warning/i)).toBeInTheDocument();
    expect(screen.getByText(/Red – Critical/i)).toBeInTheDocument();
    expect(screen.getByText("CT005 • SCAN-2026-0010")).toBeInTheDocument();

    // Mute should not hide or delete the alert row
    fireEvent.click(screen.getByRole("button", { name: /^Mute$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Unmute$/i })).toBeInTheDocument();
    });
    expect(screen.getByText("ALT-2026-0001")).toBeInTheDocument();

    // Test alarm sound button triggers /api/alerts/test-alarm/
    fireEvent.click(screen.getByRole("button", { name: /Test Critical/i }));
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/alerts/test-alarm/", {
        severity: "CRITICAL",
      });
    });

    // Switch to Alarm Events & Acknowledgments tab
    fireEvent.click(
      screen.getByRole("button", { name: /Alarm Events & Acknowledgments/i })
    );
    expect(
      screen.getByText("Automated CRITICAL dose alarm triggered")
    ).toBeInTheDocument();
  });
});
