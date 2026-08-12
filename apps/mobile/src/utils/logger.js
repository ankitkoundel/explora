// src/utils/logger.js
import Constants from "expo-constants";

// Logging is OPT-IN via DEBUG_LOGS=true (see .env.example / app.config.js extra),
// or at runtime by setting globalThis.EXPLORA_DEBUG = true.
// Errors always print. (Changed 2026-08: previously __DEV__ forced all logs on,
// which flooded the console and slowed dev mode.)
const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};
const FORCE = typeof globalThis !== "undefined" && !!globalThis.EXPLORA_DEBUG; // set at runtime if needed
const ENABLED = FORCE || EXTRA?.DEBUG_LOGS === true;

// Centralized writer (avoids formatting costs when disabled)
const write = (method, tag, msg, extra, always = false) => {
  if (!ENABLED && !always) return;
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
// Errors are always visible, even with DEBUG_LOGS off.
export const error = (tag, msg, extra) => write("error", tag, msg, extra, true);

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