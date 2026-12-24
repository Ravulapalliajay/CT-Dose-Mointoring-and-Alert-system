import React, { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import HospitalLogo from "../components/HospitalLogo";
import ModalDialog from "../components/ModalDialog";
import api from "../services/api";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const nextRaw = searchParams.get("next") || (location.state as { from?: string } | null)?.from || "/";
  const nextPath = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [registerOpen, setRegisterOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    password: "",
  });
  const [regMsg, setRegMsg] = useState("");
  const [regErr, setRegErr] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email.trim(), password, rememberMe);
      navigate(nextPath, { replace: true });
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.detail ||
          "Invalid email or password. Please verify your credentials."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegErr("");
    setRegMsg("");
    try {
      await api.post("/auth/register/", regForm);
      setRegMsg("Viewer account created. You can now sign in with your credentials.");
      setEmail(regForm.email);
      setRegForm({ first_name: "", last_name: "", email: "", phone: "", password: "" });
    } catch (err: any) {
      const details = err.response?.data?.details;
      const firstErr =
        details && typeof details === "object"
          ? Object.values(details).flat().join(" ")
          : err.response?.data?.message;
      setRegErr(firstErr || "Could not complete registration.");
    }
  };

  const demoLogin = async (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError("");
    setSubmitting(true);
    try {
      await login(demoEmail, demoPassword, rememberMe);
      navigate(nextPath, { replace: true });
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.detail ||
          "Demo sign-in failed. Ensure the backend server is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row bg-[#F4F6F8]">
      <div className="flex flex-col justify-between bg-[#0F2942] p-8 text-white lg:w-5/12 lg:p-12">
        <div>
          <HospitalLogo size={46} />
          <h1 className="mt-10 text-3xl font-bold tracking-tight">
            Hospital CT Radiation Dose Monitoring &amp; Alert System
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-sky-100/85">
            Centralized monitoring for CTDIvol (mGy) and DLP (mGy·cm), protocol-specific Diagnostic
            Reference Levels (DRLs), automated review alerts, and clinical audit reporting.
          </p>
        </div>

        <div className="mt-10 rounded-xl border border-white/15 bg-white/5 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Development Demo Accounts</span>
          </div>
          <p className="mt-1.5 text-xs text-sky-100/75">
            Select a role below to populate credentials for demonstration (change admin credentials in production).
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              disabled={submitting}
              onClick={() => demoLogin("admin@citygeneral.org", "Admin@CTDose2026!")}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-left hover:bg-white/20 disabled:opacity-60"
            >
              <div className="font-semibold">Admin</div>
              <div className="truncate text-sky-200">admin@citygeneral.org</div>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => demoLogin("dr.marcus@citygeneral.org", "Doctor@CT2026!")}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-left hover:bg-white/20 disabled:opacity-60"
            >
              <div className="font-semibold">Doctor</div>
              <div className="truncate text-sky-200">dr.marcus@citygeneral.org</div>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => demoLogin("tech.alex@citygeneral.org", "Tech@CT2026!")}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-left hover:bg-white/20 disabled:opacity-60"
            >
              <div className="font-semibold">Technician</div>
              <div className="truncate text-sky-200">tech.alex@citygeneral.org</div>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => demoLogin("viewer@citygeneral.org", "Viewer@CT2026!")}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-left hover:bg-white/20 disabled:opacity-60"
            >
              <div className="font-semibold">Viewer</div>
              <div className="truncate text-sky-200">viewer@citygeneral.org</div>
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-[#0F2942]">Staff Sign In</h2>
            <p className="mt-1 text-sm text-slate-600">
              Sign in with your authorized hospital email and password.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-800">
                Hospital Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@citygeneral.org"
                  className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D6FA5]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-800">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white pl-10 pr-12 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1D6FA5]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="inline-flex cursor-pointer items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#1D6FA5]"
                />
                <span>Remember me</span>
              </label>
              <Link to="/forgot-password" className="font-medium text-[#1D6FA5] hover:underline">
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] w-full rounded-lg bg-[#1D6FA5] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#0F2942] disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-slate-200 bg-[#F4F6F8] p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#0F2942]">
              One-Click Demo Logins
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => demoLogin("admin@citygeneral.org", "Admin@CTDose2026!")}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F2942] hover:border-[#1D6FA5] hover:bg-sky-50 disabled:opacity-60"
              >
                Demo Admin
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => demoLogin("dr.marcus@citygeneral.org", "Doctor@CT2026!")}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F2942] hover:border-[#1D6FA5] hover:bg-sky-50 disabled:opacity-60"
              >
                Demo Doctor
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => demoLogin("tech.alex@citygeneral.org", "Tech@CT2026!")}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F2942] hover:border-[#1D6FA5] hover:bg-sky-50 disabled:opacity-60"
              >
                Demo Technician
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => demoLogin("viewer@citygeneral.org", "Viewer@CT2026!")}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F2942] hover:border-[#1D6FA5] hover:bg-sky-50 disabled:opacity-60"
              >
                Demo Viewer
              </button>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-200 pt-5 text-center text-sm text-slate-600">
            Need read-only access?{" "}
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="font-semibold text-[#1D6FA5] hover:underline"
            >
              Register Viewer Account
            </button>
          </div>
        </div>
      </div>

      <ModalDialog
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        title="Register Viewer Account"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleRegister} className="space-y-4">
          {regErr && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {regErr}
            </div>
          )}
          {regMsg && (
            <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              {regMsg}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-fn" className="mb-1 block text-sm font-medium text-slate-700">
                First Name
              </label>
              <input
                id="reg-fn"
                required
                value={regForm.first_name}
                onChange={(e) => setRegForm({ ...regForm, first_name: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="reg-ln" className="mb-1 block text-sm font-medium text-slate-700">
                Last Name
              </label>
              <input
                id="reg-ln"
                required
                value={regForm.last_name}
                onChange={(e) => setRegForm({ ...regForm, last_name: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="reg-email" className="mb-1 block text-sm font-medium text-slate-700">
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={regForm.email}
              onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="reg-pass" className="mb-1 block text-sm font-medium text-slate-700">
              Password (minimum 8 characters)
            </label>
            <input
              id="reg-pass"
              type="password"
              minLength={8}
              autoComplete="new-password"
              required
              value={regForm.password}
              onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRegisterOpen(false)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942]"
            >
              Create Viewer Account
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

