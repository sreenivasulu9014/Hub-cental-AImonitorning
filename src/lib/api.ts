export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:3001/api";

export function apiFetch(path: string, init: RequestInit = {}) {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new Error("Use a relative NEXWATCH API path.");
  }
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("auth_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`${API_BASE_URL}${path}`, { ...init, headers, cache: init.cache || "no-store" });
}
