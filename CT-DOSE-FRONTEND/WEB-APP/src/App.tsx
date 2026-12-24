import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import DashboardLayout from "./layouts/DashboardLayout";
import LoginPage from "./pages/LoginPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import DashboardPage from "./pages/DashboardPage";
import PatientsPage from "./pages/PatientsPage";
import PatientDoseHistoryPage from "./pages/PatientDoseHistoryPage";
import ScanRegistrationPage from "./pages/ScanRegistrationPage";
import DoseMonitoringPage from "./pages/DoseMonitoringPage";
import VATrackDashboardPage from "./pages/VATrackDashboardPage";
import AITrendAnalysisPage from "./pages/AITrendAnalysisPage";
import AlarmAnalyticsPage from "./pages/AlarmAnalyticsPage";
import AlertsPage from "./pages/AlertsPage";
import ScanHistoryPage from "./pages/ScanHistoryPage";
import ScannersPage from "./pages/ScannersPage";
import ReportsPage from "./pages/ReportsPage";
import AuditLogPage from "./pages/AuditLogPage";
import AdminSettingsPage from "./pages/AdminSettingsPage";
import QRDashboardPage from "./pages/QRDashboardPage";
import QRListPage from "./pages/QRListPage";
import QRGeneratePage from "./pages/QRGeneratePage";
import QRDetailsPage from "./pages/QRDetailsPage";
import QRPrintCardPage from "./pages/QRPrintCardPage";
import QRVerifyPage from "./pages/QRVerifyPage";
import QRPatientMedicalRecordPage from "./pages/QRPatientMedicalRecordPage";
import QRAccessHistoryPage from "./pages/QRAccessHistoryPage";
import { UserRole } from "./types";

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactElement;
  allowedRoles?: UserRole[];
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F8] text-sm font-medium text-[#0F2942]">
        Loading clinical session...
      </div>
    );
  }
  if (!user) {
    const next = `${window.location.pathname}${window.location.search}`;
    const loginTarget =
      next && next !== "/" && next !== "/login"
        ? `/login?next=${encodeURIComponent(next)}`
        : "/login";
    return <Navigate to={loginTarget} replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="patients" element={<PatientsPage />} />
            <Route path="patient-dose-history" element={<PatientDoseHistoryPage />} />
            <Route
              path="scans/new"
              element={
                <ProtectedRoute allowedRoles={["ADMIN", "TECHNICIAN"]}>
                  <ScanRegistrationPage />
                </ProtectedRoute>
              }
            />
            <Route path="dose-monitoring" element={<DoseMonitoringPage />} />
            <Route path="vatrack-analytics" element={<VATrackDashboardPage />} />
            <Route path="ai-trends" element={<AITrendAnalysisPage />} />
            <Route path="alerts" element={<AlertsPage />} />
            <Route path="alarm-analytics" element={<AlarmAnalyticsPage />} />
            <Route path="scan-history" element={<ScanHistoryPage />} />
            <Route path="scanners" element={<ScannersPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route
              path="audit-log"
              element={
                <ProtectedRoute allowedRoles={["ADMIN"]}>
                  <AuditLogPage />
                </ProtectedRoute>
              }
            />
            <Route path="qr-records" element={<QRDashboardPage />} />
            <Route path="qr-records/list" element={<QRListPage />} />
            <Route
              path="qr-records/generate"
              element={
                <ProtectedRoute allowedRoles={["ADMIN", "TECHNICIAN"]}>
                  <QRGeneratePage />
                </ProtectedRoute>
              }
            />
            <Route path="qr-records/verify" element={<QRVerifyPage />} />
            <Route
              path="qr-records/history"
              element={
                <ProtectedRoute allowedRoles={["ADMIN", "DOCTOR", "TECHNICIAN"]}>
                  <QRAccessHistoryPage />
                </ProtectedRoute>
              }
            />
            <Route path="qr-records/:qrId" element={<QRDetailsPage />} />
            <Route path="qr-records/:qrId/print" element={<QRPrintCardPage />} />
            <Route path="qr/scan/:token" element={<QRPatientMedicalRecordPage />} />
            <Route
              path="settings"
              element={
                <ProtectedRoute allowedRoles={["ADMIN"]}>
                  <AdminSettingsPage />
                </ProtectedRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

