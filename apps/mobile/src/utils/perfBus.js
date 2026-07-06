// src/utils/perfBus.js
// Tiny event bus to collect swipe dt values and compute rolling stats (dev-only UI).

const listeners = new Set();
const buffer = [];
const MAX = 120; // keep last ~120 events (~30s if ~4/s)

export function emitDt(dt) {
  if (typeof dt !== "number" || !isFinite(dt)) return;
  buffer.push(dt);
  if (buffer.length > MAX) buffer.shift();
  for (const fn of listeners) {
    try { fn(dt); } catch {}
  }
}

export function currentWindow() {
  return buffer.slice(); // shallow copy
}

export function onDt(handler) {
  if (typeof handler !== "function") return () => {};
  listeners.add(handler);
  return () => listeners.delete(handler);
}
