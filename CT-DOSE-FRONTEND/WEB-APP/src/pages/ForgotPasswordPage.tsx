import React, { useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import HospitalLogo from "../components/HospitalLogo";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"request" | "confirm" | "done">("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const res = await api.post("/auth/password-reset/", { email });
      setMessage(res.data.detail);
      if (res.data.dev_reset_token) {
        setToken(res.data.dev_reset_token);
      }
      setStep("confirm");
    } catch (err: any) {
      setError(err.response?.data?.message || "Unable to issue password reset request.");
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    try {
      const res = await api.post("/auth/password-reset/confirm/", {
        email,
        token,
        new_password: newPassword,
      });
      setMessage(res.data.detail);
      setStep("done");
    } catch (err: any) {
      setError(err.response?.data?.detail || err.response?.data?.message || "Password reset failed.");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F6F8] p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center justify-between rounded-xl bg-[#0F2942] p-4">
          <HospitalLogo size={36} />
        </div>
        <h1 className="text-xl font-bold text-[#0F2942]">Reset Password</h1>
        <p className="mt-1 text-sm text-slate-600">
          Request a reset token and configure a new password for your account.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            {message}
          </div>
        )}

        {step === "request" && (
          <form onSubmit={handleRequest} className="mt-5 space-y-4">
            <div>
              <label htmlFor="reset-email" className="mb-1 block text-sm font-medium text-slate-800">
                Email Address
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="min-h-[46px] w-full rounded-lg bg-[#1D6FA5] text-sm font-semibold text-white hover:bg-[#0F2942]"
            >
              Send Reset Instructions
            </button>
          </form>
        )}

        {step === "confirm" && (
          <form onSubmit={handleConfirm} className="mt-5 space-y-4">
            <div>
              <label htmlFor="reset-token" className="mb-1 block text-sm font-medium text-slate-800">
                Reset Token
              </label>
              <input
                id="reset-token"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-pass" className="mb-1 block text-sm font-medium text-slate-800">
                New Password
              </label>
              <input
                id="new-pass"
                type="password"
                minLength={8}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="min-h-[46px] w-full rounded-lg bg-[#1D6FA5] text-sm font-semibold text-white hover:bg-[#0F2942]"
            >
              Confirm New Password
            </button>
          </form>
        )}

        <div className="mt-6 text-center text-sm">
          <Link to="/login" className="font-medium text-[#1D6FA5] hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

