export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:3001/api";

export function monitoringError(status?: number) {
  if (status === 401) return "Your session has expired. Sign in again to view your monitors.";
  if (status === 403) return "Your account does not have access to this monitoring workspace.";
  if (status === 429) return "Too many monitoring requests. Wait a moment and refresh.";
  return "The monitoring service is temporarily unavailable. Try refreshing.";
}

export function apiFetch(path: string, init: RequestInit = {}) {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error("Use a relative NEXWATCH API path.");
  }
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("auth_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API_BASE_URL}${path}`, { ...init, headers, cache: init.cache || "no-store" });
}
