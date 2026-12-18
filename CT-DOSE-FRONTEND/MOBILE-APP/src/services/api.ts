import axios from "axios";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const TOKEN_KEY = "ct_dose_mobile_tokens";

export function resolveApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.replace(/\/$/, "");
  }
  if (__DEV__) {
    const hostUri = Constants.expoConfig?.hostUri;
    if (hostUri) {
      const host = hostUri.split(":")[0];
      return `http://${host}:8000/api`;
    }
    if (Platform.OS === "android") {
      return "http://10.0.2.2:8000/api";
    }
  }
  return (
    (Constants.expoConfig?.extra?.apiUrl as string) ||
    "https://api.ctdose-hospital.example.com/api"
  );
}

export const API_BASE_URL = resolveApiBaseUrl();

export interface StoredTokens {
  access: string;
  refresh: string;
}

export async function getSecureTokens(): Promise<StoredTokens | null> {
  try {
    if (Platform.OS === "web") {
      const raw = localStorage.getItem(TOKEN_KEY);
      return raw ? JSON.parse(raw) : null;
    }
    const raw = await SecureStore.getItemAsync(TOKEN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function setSecureTokens(tokens: StoredTokens | null): Promise<void> {
  if (Platform.OS === "web") {
    if (!tokens) localStorage.removeItem(TOKEN_KEY);
    else localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
    return;
  }
  if (!tokens) {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } else {
    await SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify(tokens));
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use(async (config) => {
  const tokens = await getSecureTokens();
  if (tokens?.access) {
    config.headers.Authorization = `Bearer ${tokens.access}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes("/auth/login/") &&
      !original.url?.includes("/auth/refresh/")
    ) {
      original._retry = true;
      const tokens = await getSecureTokens();
      if (tokens?.refresh) {
        try {
          const res = await axios.post(`${API_BASE_URL}/auth/refresh/`, {
            refresh: tokens.refresh,
          });
          const updated: StoredTokens = {
            access: res.data.access,
            refresh: res.data.refresh || tokens.refresh,
          };
          await setSecureTokens(updated);
          original.headers.Authorization = `Bearer ${updated.access}`;
          return api(original);
        } catch {
          await setSecureTokens(null);
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;

