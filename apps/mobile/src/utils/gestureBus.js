// src/utils/gestureBus.js
// Coordination channel between the two nested pagers (2026-08-26).
//
// The horizontal TabPager and vertical SegmentPager are both NATIVE pagers,
// and their gesture arbitration is first-past-the-touch-slop with the parent
// inspecting the event stream first — so a diagonal vertical swipe can be
// claimed by the horizontal pager before the vertical one ever sees it
// (nested ViewPager2's known weakness; there is no angle test in native code).
//
// This bus lets the vertical pager announce "a vertical drag is in progress"
// so the horizontal pager can disable its own scrolling for exactly that
// window. Module-level pub/sub in the perfBus style, NOT a context: a context
// would re-render the tree on every drag start/stop, and this must cost
// nothing.
//
// Known, accepted limitation (documented at the fix's decision point): this
// cures mid-gesture steals, but if the parent claims at FIRST TOUCH before the
// child reports dragging, no JS-level signal can arrive in time. Whether that
// race bites in practice is an on-device question; the structural fix (an
// angle-aware recogniser on the horizontal pager) stays in reserve.
const listeners = new Set();
let dragging = false;

export function setVerticalDragging(v) {
  const next = !!v;
  if (dragging === next) return;
  dragging = next;
  for (const fn of listeners) {
    try { fn(dragging); } catch {}
  }
}

export function isVerticalDragging() {
  return dragging;
}

/** Subscribe; returns unsubscribe. Fires only on changes. */
export function onVerticalDragging(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}
