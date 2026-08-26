// src/utils/perfExport.js
// ============================================================================
// OPTIONAL exporter for the perf dashboard (tools/perf-dashboard). The
// zero-impact contract, in order of defence:
//
//   1. Release builds: __DEV__ is false -> this module does NOTHING. Not a
//      timer, not a request, not a listener.
//   2. Dev builds without the collector running: ONE health check against
//      <API host>:5050 with a 1.5s timeout, then permanently dormant for the
//      session. That single request is the entire cost of the feature
//      existing.
//   3. Collector running: samples batch out every 3 seconds, every send
//      wrapped so a dying collector produces silence, never an error.
//   4. Delete tools/perf-dashboard entirely and the app neither knows nor
//      cares — case 2 applies forever.
//
// No configuration: the collector's address is derived from API_BASE, which
// already points at the dev PC. A connection-speed probe (timed 25KB download)
// is stamped onto every session so historical runs can be compared
// like-for-like ("was the app slow, or was the network?").
// ============================================================================
import Constants from "expo-constants";
import { Platform } from "react-native";
import { allSamples, onSample } from "./perf";

const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};
const PORT = 5050;
const FLUSH_MS = 3000;

let base = null;
let session = null;
let queue = [];
let started = false;

function apiHost() {
  const m = String(EXTRA.API_BASE || "").match(/^https?:\/\/([^/:]+)/);
  return m ? m[1] : null;
}

function send(samples) {
  if (!base || !samples.length) return;
  try {
    fetch(`${base}/ingest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session, samples }),
    }).catch(() => {});
  } catch {}
}

function flush() {
  if (!queue.length) return;
  const batch = queue;
  queue = [];
  send(batch);
}

export async function initPerfExport() {
  if (!__DEV__ || started) return;
  started = true;

  const host = apiHost();
  if (!host) return;
  const candidate = `http://${host}:${PORT}`;

  // Auto-detect: is the collector up? One request, short timeout, then done.
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${candidate}/health`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return;
  } catch {
    return; // no collector — dormant for the whole session
  }

  base = candidate;
  session = `${new Date().toISOString().slice(0, 10)}_${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;

  // Connection probe: rough but honest kbps for this session's context.
  let kbps = null;
  try {
    const t0 = Date.now();
    const res = await fetch(`${base}/probe?bytes=25000`, { cache: "no-store" });
    await res.arrayBuffer();
    const secs = (Date.now() - t0) / 1000;
    if (secs > 0) kbps = Math.round(25000 / 1024 / secs);
  } catch {}

  send([
    {
      kind: "meta",
      platform: Platform.OS,
      device: Constants?.deviceName || null,
      appVersion: Constants?.expoConfig?.version || null,
      kbps,
      at: Date.now(),
    },
  ]);

  // Samples recorded before this async init finished (ttfc, the first data
  // marks) are already in perf's buffer — ship them so no session is missing
  // its own beginning.
  queue.push(...allSamples());
  onSample((s) => queue.push(s));
  setInterval(flush, FLUSH_MS);
  console.log(`[PerfExport] connected -> ${base} (session ${session}${kbps ? `, ~${kbps} KB/s` : ""})`);
}
