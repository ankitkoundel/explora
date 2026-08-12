// src/api/client.js (drop-in)
import axios from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";

const EXTRA =
  Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};
// Request/response logging is OPT-IN via DEBUG_LOGS=true.
// (Changed 2026-08: previously __DEV__ forced it on, flooding the console.)
const DEBUG = !!EXTRA.DEBUG_LOGS ||
  (typeof globalThis !== "undefined" && !!globalThis.EXPLORA_DEBUG);

const envBase =
  (EXTRA.API_BASE || process.env.API_BASE || "").trim();

const defaultBase =
  Platform.OS === "android" ? "http://10.0.2.2:5000" : "http://localhost:5000";

export const API_BASE = (envBase || defaultBase).replace(/\/$/, "");

const client = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

DEBUG && console.log(`[API] Base -> ${API_BASE}`);

// small helper for compact response logging
function briefData(d) {
  if (Array.isArray(d)) return `Array(${d.length})`;
  if (d?.data && Array.isArray(d.data)) return `data:Array(${d.data.length})`;
  if (d && typeof d === "object") return "object";
  return typeof d;
}

// ── interceptors ──────────────────────────────────────────
client.interceptors.request.use((cfg) => {
  if (DEBUG) {
    const method = (cfg.method || "get").toUpperCase();
    const path = `${cfg.baseURL || ""}${cfg.url || ""}`;
    const payload = cfg.params || cfg.data || "";
    console.log(`[API→] ${method} ${path}`, payload);
  }
  return cfg;
});

client.interceptors.response.use(
  (res) => {
    if (DEBUG) {
      const method = (res.config?.method || "get").toUpperCase();
      const url = `${res.config?.baseURL || ""}${res.config?.url || ""}`;
      console.log(`[API←] ${method} ${url} -> ${res.status} ${briefData(res.data)}`);
    }
    return res;
  },
  (err) => {
    if (DEBUG) {
      const cfg = err?.config || {};
      const method = (cfg.method || "get").toUpperCase();
      const url = `${cfg.baseURL || ""}${cfg.url || ""}`;
      const status = err?.response?.status;
      console.log(
        `[API×] ${method} ${url} -> ${status || "ERR"} ${err?.message || ""}`
      );
    }
    return Promise.reject(err);
  }
);

export { client };