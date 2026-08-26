// src/utils/perf.js
// Measurement layer for the zero-loading work (Phase 3 asks for recorded
// numbers; ADR-009 needs its layers verified rather than vibed). Built in the
// same style as perfBus (capped buffer + listeners) and deliberately separate
// from it: perfBus answers "how do swipes FEEL", this answers "where did
// content COME FROM and how long did it take".
//
// Three sample kinds:
//   ttfc   — cold start to the first content anywhere, one per process. T0 is
//            module evaluation, so this includes bundle+boot work after JS
//            starts but not native process spawn; treat it as a RELATIVE
//            number for before/after comparisons, not an absolute cold-start.
//   data   — per segment+filter key: time from needing content to having it,
//            tagged with source: "memory-mount" (sync, zero frames),
//            "memory" (effect cache hit), "disk" (Layer 1 hydration),
//            "network" (fetched), "saved" (device bookmarks).
//   fetch  — raw first-page request durations, including time spent waiting
//            on an in-flight deduped request, because that wait IS the
//            reader's wait.
//
// Interpreting a summary: lots of data/memory-mount at ~0ms means Layers 1–2
// are doing their job and any remaining roughness is rendering or image
// decode (Layer 4's territory). data/network samples during normal browsing
// mean the warm-up is missing keys and we look at WHICH ones.
//
// Recording is always on (a few hundred small objects, capped); printing is
// __DEV__ only.

const T0 = Date.now();
const MAX_SAMPLES = 300;
const SUMMARY_EVERY = 20;

const samples = [];
const listeners = new Set();
let firstContentSeen = false;
let sinceSummary = 0;

function notify(sample) {
  for (const fn of listeners) {
    try { fn(sample); } catch {}
  }
}

function push(sample) {
  samples.push(sample);
  if (samples.length > MAX_SAMPLES) samples.shift();
  if (__DEV__) {
    const src = sample.source ? ` ${sample.source}` : "";
    console.log(`[Perf] ${sample.kind} ${sample.segment || ""}${src} ${sample.ms}ms`);
    if (++sinceSummary >= SUMMARY_EVERY) {
      sinceSummary = 0;
      dumpSummary();
    }
  }
  notify(sample);
}

/** First content of the process + every per-key time-to-content. */
export function markDataReady(segment, source, ms) {
  const m = Math.max(0, Math.round(ms || 0));
  if (!firstContentSeen) {
    firstContentSeen = true;
    push({ kind: "ttfc", segment, source, ms: Date.now() - T0, at: Date.now() });
  }
  push({ kind: "data", segment, source, ms: m, at: Date.now() });
}

/** Raw first-page request duration (network or wait-on-inflight). */
export function markFetch(segment, ms) {
  push({ kind: "fetch", segment, ms: Math.max(0, Math.round(ms || 0)), at: Date.now() });
}

/** Reserved for Step 2: hero image request+decode per card. */
export function markImage(segment, ms) {
  push({ kind: "image", segment, ms: Math.max(0, Math.round(ms || 0)), at: Date.now() });
}

export function onSample(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function allSamples() {
  return samples.slice();
}

/** { "data/disk": { n, p50, p95, max }, ... } */
export function summary() {
  const groups = {};
  for (const s of samples) {
    const key = s.source ? `${s.kind}/${s.source}` : s.kind;
    (groups[key] = groups[key] || []).push(s.ms);
  }
  const out = {};
  for (const [key, arr] of Object.entries(groups)) {
    const sorted = [...arr].sort((a, b) => a - b);
    const pick = (q) =>
      sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor(sorted.length * q)))];
    out[key] = {
      n: sorted.length,
      p50: pick(0.5),
      p95: pick(0.95),
      max: sorted[sorted.length - 1],
    };
  }
  return out;
}

export function dumpSummary() {
  if (!__DEV__) return;
  const s = summary();
  const lines = Object.entries(s)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `  ${k.padEnd(20)} n=${String(v.n).padStart(3)}  p50=${v.p50}ms  p95=${v.p95}ms  max=${v.max}ms`);
  console.log(`[Perf] ---- summary ----\n${lines.join("\n")}\n[Perf] -----------------`);
}
