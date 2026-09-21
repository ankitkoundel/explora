// Admin/src/api/client.js
// THE single API client for the admin panel.
// - Base URL comes from VITE_API_BASE (see .env.example); no hardcoded hosts.
// - Attaches the admin's login token to every request.
// - On 401 (expired/invalid session) it clears the token and sends the user to /login.
// RULES.md R10/R8: no other file may hardcode a server URL or call axios directly.
import axios from "axios";

export const API_BASE = (
  import.meta.env.VITE_API_BASE || "http://localhost:5000"
).replace(/\/$/, "");

const TOKEN_KEY = "explora_admin_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}
export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}
export function isLoggedIn() {
  return Boolean(getToken());
}

const client = axios.create({
  baseURL: API_BASE,
  // STOPGAP (2026-09-21, queue item F): raised from 60000 to 300000 (5 minutes).
  // A bulk import that retries slow images can legitimately run past 60 s while the
  // server finishes correctly; the browser then reported a failure that never
  // happened. This only buys headroom. The real fix is the Phase 4 background-job
  // move (PLAN F11) — see docs/REGRESSION.md known gap 8.
  timeout: 300000,
});

client.interceptors.request.use((cfg) => {
  const token = getToken();
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err?.response?.status;
    const isLoginCall = String(err?.config?.url || "").includes("/api/auth/login");
    if (status === 401 && !isLoginCall) {
      clearToken();
      if (window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }
    return Promise.reject(err);
  }
);

export async function login(username, password) {
  const { data } = await client.post("/api/auth/login", { username, password });
  if (data?.token) setToken(data.token);
  return data;
}

export function logout() {
  clearToken();
  window.location.assign("/login");
}

export default client;
