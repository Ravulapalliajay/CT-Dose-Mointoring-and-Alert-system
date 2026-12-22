import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AlarmProvider } from "../context/AlarmContext";
import EmergencyAlertOverlay from "../components/EmergencyAlertOverlay";
import StatusBadge from "../components/StatusBadge";
import AlarmAnalyticsPage from "../pages/AlarmAnalyticsPage";
import AlertsPage from "../pages/AlertsPage";
import { playNormalDoseSilence, speakVoiceAnnouncement } from "../utils/audioAlarm";

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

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

describe("Multi-Level Alarm, Voice, Emergency Overlay & Analytics", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();

    mockPost.mockResolvedValue({
      data: {
        id: 1,
        escalation_count: 1,
        escalated_to_name: "Dr. Lead Radiologist",
      },
    });
    mockPatch.mockResolvedValue({ data: { id: 1, status: "ACKNOWLEDGED" } });

    mockGet.mockImplementation((url: string) => {
      if (url === "/alerts/alarm-config/") {
        return Promise.resolve({
          data: {
            audio_alarm_settings: {
              enabled: true,
              volume: 0.8,
              play_on_warning: true,
              play_on_high_priority: true,
              play_on_critical: true,
              voice_announcements_enabled: true,
              high_priority_repeat_seconds: 8,
              critical_repeat_seconds: 4,
              snooze_minutes: 5,
              escalation_minutes: 5,
            },
            active_critical_count: 1,
            active_high_priority_count: 1,
            active_warning_count: 1,
            active_alerts: [
              {
                id: 1,
                alert_id: "ALT-2026-0901",
                scan: 91,
                scan_code: "SCAN-2026-0901",
                scan_type: "Chest CT",
                scan_date: "2026-12-22",
                scanner_code: "CT02",
                scanner_name: "Emergency CT 02",
                department_name: "Emergency Radiology",
                patient: 5,
                patient_code: "CT005",
                patient_name: "Demo Patient",
                recorded_ctdivol: "22.50",
                recorded_dlp: "910.00",
                category: "CRITICAL",
                status: "OPEN",
                trigger_reason: "CTDIvol 22.50 mGy exceeded 150% DRL (15.0 mGy)",
                escalation_due_at: new Date(Date.now() + 180000).toISOString(),
                escalation_count: 0,
                created_at: "2026-12-22T10:00:00Z",
              },
              {
                id: 2,
                alert_id: "ALT-2026-0902",
                scan: 92,
                scan_code: "SCAN-2026-0902",
                scan_type: "Head CT",
                scan_date: "2026-12-22",
                scanner_code: "CT01",
                scanner_name: "Main CT 01",
                department_name: "Neuro Radiology",
                patient: 6,
                patient_code: "CT006",
                patient_name: "Demo Two",
                recorded_ctdivol: "76.00",
                recorded_dlp: "1100.00",
                category: "HIGH_PRIORITY",
                status: "OPEN",
                trigger_reason: "Exceeded 125% high-priority review tier",
                escalation_due_at: new Date(Date.now() + 180000).toISOString(),
                escalation_count: 0,
                created_at: "2026-12-22T10:05:00Z",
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
                alert_id: "ALT-2026-0901",
                scan: 91,
                scan_code: "SCAN-2026-0901",
                scan_type: "Chest CT",
                scan_date: "2026-12-22",
                scanner_code: "CT02",
                scanner_name: "Emergency CT 02",
                department_name: "Emergency Radiology",
                patient: 5,
                patient_code: "CT005",
                patient_name: "Demo Patient",
                recorded_ctdivol: "22.50",
                recorded_dlp: "910.00",
                reference_ctdivol: "10.00",
                reference_dlp: "400.00",
                category: "CRITICAL",
                status: "OPEN",
                status_label: "New",
                trigger_reason: "CTDIvol 22.50 mGy exceeded 150% DRL (15.0 mGy)",
                escalation_due_at: new Date(Date.now() + 180000).toISOString(),
                escalation_count: 0,
                created_at: "2026-12-22T10:00:00Z",
              },
            ],
          },
        });
      }
      if (url === "/alerts/analytics/") {
        return Promise.resolve({
          data: {
            summary: {
              total_alarms: 14,
              warning_alarms: 6,
              high_priority_alarms: 5,
              critical_alarms: 3,
              acknowledged_alarms: 10,
              unacknowledged_alarms: 4,
              escalated_alarms: 2,
              avg_acknowledgment_minutes: 3.4,
            },
            monthly_trends: [
              {
                month: "2026-12",
                total: 14,
                warning: 6,
                high_priority: 5,
                critical: 3,
                acknowledged: 10,
              },
            ],
            department_stats: [
              {
                department_id: 1,
                department_name: "Emergency Radiology",
                total: 8,
                warning: 3,
                high_priority: 3,
                critical: 2,
                unacknowledged: 2,
              },
            ],
            recent_events: [
              {
                id: 50,
                alert_code: "ALT-2026-0901",
                patient_code: "CT005",
                scanner_code: "CT02",
                event_type: "ESCALATED",
                severity: "CRITICAL",
                actor_name: "Dr. Lead Radiologist",
                details: "Unacknowledged alert escalated to supervisor",
                created_at: "2026-12-22T10:06:00Z",
              },
            ],
          },
        });
      }
      if (url === "/dose/analytics/") {
        return Promise.resolve({ data: { kpis: { normal_scans: 22 } } });
      }
      return Promise.resolve({ data: { results: [] } });
    });
  });

  it("renders four-level StatusBadge classifications accurately", () => {
    render(
      <div>
        <StatusBadge value="NORMAL" />
        <StatusBadge value="WARNING" />
        <StatusBadge value="HIGH_PRIORITY" />
        <StatusBadge value="CRITICAL" />
      </div>
    );
    expect(screen.getByText(/NORMAL/i)).toBeInTheDocument();
    expect(screen.getByText(/WARNING/i)).toBeInTheDocument();
    expect(screen.getByText(/HIGH PRIORITY/i)).toBeInTheDocument();
    expect(screen.getByText(/CRITICAL/i)).toBeInTheDocument();
  });

  it("triggers full-screen EmergencyAlertOverlay for critical alarms and supports controls", async () => {
    render(
      <MemoryRouter>
        <AlarmProvider>
          <EmergencyAlertOverlay />
        </AlarmProvider>
      </MemoryRouter>
    );

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText(/ALT-2026-0901/)).toBeInTheDocument();
    expect(screen.getByText("CT005")).toBeInTheDocument();
    expect(screen.getByText("CT02")).toBeInTheDocument();
    expect(screen.getByText("Emergency Radiology")).toBeInTheDocument();
    expect(screen.getAllByText(/22\.50\s*mGy/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/910\.00\s*mGy·cm/i)).toBeInTheDocument();
    expect(screen.getByText(/Acknowledge Alert/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Acknowledge Alert/i }));
    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith(
        "/alerts/1/acknowledge/",
        expect.objectContaining({ notes: expect.any(String) })
      );
    });
  });

  it("renders 4-level cards, department strip, Voice test, and manual Escalate in AlertsPage", async () => {
    render(
      <MemoryRouter>
        <AlarmProvider>
          <AlertsPage />
        </AlarmProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("ALT-2026-0901")).toBeInTheDocument();
    });
    expect(screen.getByText(/Orange – High Priority/i)).toBeInTheDocument();
    expect(screen.getByText("Emergency Radiology")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Test Voice/i }));
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/alerts/test-alarm/", { severity: "VOICE" });
    });

    fireEvent.click(screen.getByRole("button", { name: /^Escalate$/i }));
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        "/alerts/1/escalate/",
        expect.objectContaining({ reason: expect.any(String) })
      );
    });
  });

  it("renders AlarmAnalyticsPage metrics, department breakdown, and escalation log", async () => {
    render(
      <MemoryRouter>
        <AlarmAnalyticsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("3.4 min")).toBeInTheDocument();
    });
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByText("Emergency Radiology")).toBeInTheDocument();
    expect(
      screen.getByText("Unacknowledged alert escalated to supervisor")
    ).toBeInTheDocument();
  });

  it("keeps Normal dose silent and degrades safely when speechSynthesis is absent", () => {
    expect(playNormalDoseSilence()).toBeUndefined();
    expect(
      speakVoiceAnnouncement("Critical CT dose alert. Patient CT005. Scanner CT02.", 0.85)
    ).toBe(false);
  });
});
