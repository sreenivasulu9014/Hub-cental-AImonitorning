export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:3001/api";

export function apiUrl(path: string) {
  return /^https?:\/\//i.test(path) ? path : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("auth_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(apiUrl(path), { ...init, headers, cache: init.cache || "no-store" });
}
