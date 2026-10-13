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

// SLEEPING SERVER (2026-10-13). On Render's free plan the server sleeps after
// a quiet spell. While it wakes, Render answers with its own "Application
// loading" WEB PAGE instead of our data. Pages then waited forever on numbers
// that never came (owner test: Dashboard stuck on "Loading…" for 10+ minutes).
// Now: a web page where data was expected counts as "server waking up". Reads
// (GET) are retried every 10 s for up to 2 minutes — every retry also nudges
// the server awake. Anything else fails at once with a plain message, so the
// admin can press the button again. A paid plan never sleeps and never shows
// this.
const WAKE_RETRY_MS = 10000;
const WAKE_MAX_TRIES = 12;
const isWakePage = (res) => {
  const type = String(res?.headers?.["content-type"] || "");
  const body = res?.data;
  return type.includes("text/html") || (typeof body === "string" && /^\s*</.test(body));
};
export const WAKING_MESSAGE = "The server is waking up — try again in a minute.";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

client.interceptors.response.use(
  async (res) => {
    if (!isWakePage(res)) return res;
    const cfg = res.config || {};
    const tries = cfg.__wakeTries || 0;
    if (String(cfg.method || "get").toLowerCase() === "get" && tries < WAKE_MAX_TRIES) {
      await wait(WAKE_RETRY_MS);
      return client({ ...cfg, __wakeTries: tries + 1 });
    }
    const err = new Error(WAKING_MESSAGE);
    err.code = "SERVER_WAKING";
    err.config = cfg;
    return Promise.reject(err);
  },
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
