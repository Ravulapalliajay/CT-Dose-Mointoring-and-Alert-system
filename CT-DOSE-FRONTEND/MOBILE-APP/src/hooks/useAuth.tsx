import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { getSecureTokens, setSecureTokens } from "../services/api";
import { registerForPushNotificationsAsync } from "../services/notifications";

export interface UserProfile {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: "ADMIN" | "DOCTOR" | "TECHNICIAN" | "VIEWER";
  hospital_name?: string;
  department_name?: string;
  phone?: string;
  employee_id?: string;
  notification_preferences?: {
    in_app: boolean;
    email: boolean;
    push: boolean;
    critical_only: boolean;
  };
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    try {
      const tokens = await getSecureTokens();
      if (!tokens?.access) {
        setUser(null);
        return;
      }
      const res = await api.get("/auth/me/");
      setUser(res.data);
    } catch {
      await setSecureTokens(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const login = async (email: string, password: string) => {
    const res = await api.post("/auth/login/", { email, password });
    await setSecureTokens({ access: res.data.access, refresh: res.data.refresh });
    setUser(res.data.user);
    registerForPushNotificationsAsync().catch(() => undefined);
  };

  const logout = async () => {
    const tokens = await getSecureTokens();
    try {
      if (tokens?.refresh) {
        await api.post("/auth/logout/", { refresh: tokens.refresh });
      }
    } catch {
      // Ignore offline errors
    } finally {
      await setSecureTokens(null);
      setUser(null);
    }
  };

  const refreshUser = async () => {
    const res = await api.get("/auth/me/");
    setUser(res.data);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

