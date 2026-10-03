// src/utils/activeSegment.js
// Which section the reader is looking at, as a tiny module-level store
// (same pattern as gestureBus). Sections next to the active one are mounted
// too (REGRESSION 16 step 2), so a SegmentPager cannot assume it is on screen.
// A React context would re-render every mounted section on each section swipe
// — exactly the cost step 2 removed — so pagers subscribe and keep a ref.
// null = no section (the Search page).
let current = null;
const subscribers = new Set();

export function setActiveSegment(key) {
  const next = key || null;
  if (next === current) return;
  current = next;
  subscribers.forEach((fn) => {
    try { fn(current); } catch {}
  });
}

export function getActiveSegment() {
  return current;
}

/** Calls fn now and on every change. Returns an unsubscribe function. */
export function subscribeActiveSegment(fn) {
  subscribers.add(fn);
  try { fn(current); } catch {}
  return () => subscribers.delete(fn);
}
