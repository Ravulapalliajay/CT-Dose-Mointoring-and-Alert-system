import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  QrCode,
  Settings,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import HospitalLogo from "../components/HospitalLogo";
import { NotificationItem, UserRole } from "../types";

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}> = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/patients", label: "Patients", icon: Users, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/qr-records", label: "QR Code Patient Records", icon: QrCode, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/scans/new", label: "Register CT Scan", icon: PlusCircle, roles: ["ADMIN", "TECHNICIAN"] },
  { to: "/dose-monitoring", label: "Dose Monitoring", icon: Activity, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/vatrack-analytics", label: "VATrack Dataset Analytics", icon: BarChart3, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/alerts", label: "Dose Alerts", icon: ShieldAlert, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/scan-history", label: "Scan History", icon: ClipboardList, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/reports", label: "PDF Reports", icon: FileText, roles: ["ADMIN", "DOCTOR", "TECHNICIAN", "VIEWER"] },
  { to: "/settings", label: "Admin Settings", icon: Settings, roles: ["ADMIN"] },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = async () => {
    try {
      const [listRes, countRes] = await Promise.all([
        api.get("/notifications/", { params: { channel: "IN_APP", page_size: 10 } }),
        api.get("/notifications/unread-count/"),
      ]);
      setNotifications(listRes.data.results || []);
      setUnreadCount(countRes.data.unread_count || 0);
    } catch {
      // Non-blocking polling
    }
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 25000);
    return () => clearInterval(timer);
  }, [location.pathname]);

  const handleMarkRead = async (id: number) => {
    await api.post(`/notifications/${id}/read/`);
    loadNotifications();
  };

  const handleMarkAllRead = async () => {
    await api.post("/notifications/mark-all-read/");
    loadNotifications();
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const visibleNav = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.role) : false
  );

  return (
    <div className="flex min-h-screen bg-[#F4F6F8] text-slate-900">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#0F2942] text-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <HospitalLogo size={36} />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-sky-200 hover:bg-white/10 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-[#1D6FA5] text-white shadow-sm"
                      : "text-sky-100/85 hover:bg-white/10 hover:text-white"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 text-xs text-sky-200/80">
          <div className="font-semibold text-white">
            {user?.hospital_name || "City General Medical Center"}
          </div>
          <div className="mt-0.5">{user?.department_name || "Radiation Safety Unit"}</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#1D6FA5]">
                CT Radiation Safety &amp; DRL Monitoring
              </p>
              <h1 className="text-base font-semibold text-[#0F2942] sm:text-lg">
                {visibleNav.find((n) => n.to === location.pathname)?.label || "Clinical Portal"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-expanded={notifOpen}
                aria-label="Toggle notifications"
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <span className="text-sm font-semibold text-[#0F2942]">
                      Notifications ({unreadCount} unread)
                    </span>
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs font-medium text-[#1D6FA5] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-sm text-slate-500">
                        No notifications available.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3.5 text-sm ${
                            n.is_read ? "bg-white" : "bg-[#E8F2FA]/60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#0F2942]">{n.title}</p>
                            {!n.is_read && (
                              <button
                                type="button"
                                onClick={() => handleMarkRead(n.id)}
                                className="shrink-0 text-xs font-medium text-[#1D6FA5] hover:underline"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                            <span>{new Date(n.created_at).toLocaleString()}</span>
                            {n.alert && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNotifOpen(false);
                                  navigate("/alerts");
                                }}
                                className="font-medium text-[#1D6FA5] hover:underline"
                              >
                                Open Alerts
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden items-center gap-2.5 rounded-lg border border-slate-200 bg-[#F4F6F8] px-3 py-1.5 sm:flex">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0F2942] text-xs font-bold text-white">
                {user?.first_name?.[0]}
                {user?.last_name?.[0]}
              </div>
              <div className="text-left leading-tight">
                <div className="text-xs font-semibold text-slate-900">{user?.full_name}</div>
                <div className="text-[11px] font-medium text-[#1D6FA5]">{user?.role}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

