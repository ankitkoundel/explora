// src/utils/logger.js
import Constants from "expo-constants";

// Enable logs in dev; allow overrides for prod debugging.
const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};
const FORCE = typeof globalThis !== "undefined" && !!globalThis.EXPLORA_DEBUG; // set at runtime if needed
const ENABLED = __DEV__ || FORCE || EXTRA?.DEBUG_LOGS === true;

// Centralized writer (avoids formatting costs when disabled)
const write = (method, tag, msg, extra) => {
  if (!ENABLED) return;
  try {
    const stamp = new Date().toISOString();
    const prefix = `[Explora][${tag}] ${stamp} — ${msg}`;
    if (extra !== undefined) {
      // Keep object as second argument for better console expand
      // eslint-disable-next-line no-console
      console[method](prefix, extra);
    } else {
      // eslint-disable-next-line no-console
      console[method](prefix);
    }
  } catch {
    // swallow logging errors
  }
};

export const log = (tag, msg, extra) => write("log", tag, msg, extra);
export const warn = (tag, msg, extra) => write("warn", tag, msg, extra);
export const error = (tag, msg, extra) => write("error", tag, msg, extra);

// ---- Tiny timing helpers (optional) ----
const _t = new Map(); // key -> t0
const _key = (tag, label) => `${tag}:${label || "default"}`;

export const time = (tag, label) => {
  if (!ENABLED) return;
  _t.set(_key(tag, label), (globalThis.performance?.now?.() ?? Date.now()));
};

export const timeEnd = (tag, label, extra) => {
  if (!ENABLED) return;
  const k = _key(tag, label);
  const t0 = _t.get(k);
  if (t0 == null) return;
  const t1 = (globalThis.performance?.now?.() ?? Date.now());
  const dt = Math.round(t1 - t0);
  _t.delete(k);
  write("log", tag, `time(${label || "default"}) = ${dt}ms`, extra);
};
