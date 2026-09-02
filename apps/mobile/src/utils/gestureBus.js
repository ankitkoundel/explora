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
import { createRef } from "react";

// ---------------------------------------------------------------------------
// ANGLE-AWARE ARBITRATION (2026-08-31, post-merge item A). The pub/sub below
// (vertical-drag announcements) could only act AFTER a touch had already been
// arbitrated natively — it lost the first-touch race by construction. This
// section fixes that at the native layer via react-native-gesture-handler:
//
//   - TabPager wraps its horizontal PagerView in a Native gesture registered
//     under HORIZONTAL_PAGER_REF.
//   - Every SegmentPager lays a "steepness detector" Pan over its vertical
//     pager: it ACTIVATES once the finger has moved STEEP_ACTIVATE_Y px
//     vertically before SHALLOW_FAIL_X px horizontally, and FAILS the other
//     way round. That Pan declares blocksExternalGesture(HORIZONTAL_PAGER_REF),
//     so the horizontal pager must WAIT for the detector to fail before it may
//     claim anything. Steep swipe -> detector alive -> horizontal locked out for
//     that gesture; shallow swipe -> detector fails instantly -> horizontal
//     proceeds. Decided on the UI thread, before JS is consulted.
//
// The two numbers below are the tuning knobs (item A3): raise STEEP_ACTIVATE_Y
// or lower SHALLOW_FAIL_X to make horizontal swipes win more often; the
// opposite protects vertical swipes more aggressively.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// THE DESIGN THAT WORKS (2026-08-31, after three failed "restrain the pager"
// constructions — detector inside the pager, detector above it, and direct
// scroll toggling on detection). All three lost the same race: the pager's
// internal scroller claims a touch natively, and neither the gesture library
// (proven twice) nor JavaScript (too slow) can take it back.
//
// So the horizontal pager never gets the touch at all: its native swiping is
// OFF permanently (scrollEnabled={false}). Horizontal navigation is OUR
// gesture — a Pan that accepts only FLAT swipes (fails the moment vertical
// travel exceeds HORIZONTAL_FAIL_Y before horizontal exceeds
// HORIZONTAL_ACTIVATE_X) and, on release, asks the pager to move one segment.
// Steeper swipes fail the detector instantly and belong to the vertical pager,
// which runs simultaneously. A 45° swipe cannot change segments because
// nothing is listening for it. Vertical is king by construction.
//
// Trade-off (owner-approved 2026-08-31): the segment no longer follows the
// finger during a horizontal drag — it SNAPS on release with the pager's own
// animation. Live drag-along traded for a horizontal swipe that never fires
// by accident.
//
// Angle limit: tan(θ) = FAIL_Y / ACTIVATE_X → 14/24 ≈ 30° from horizontal.
// Raise FAIL_Y or lower ACTIVATE_X to allow steeper horizontal swipes.
// ---------------------------------------------------------------------------
// MEASURED CORRECTION (2026-09-02): the first tuning judged the swipe by its
// FIRST few millimetres (activate 24px sideways, fail at 14px of vertical
// wobble) — and the log showed all sixteen test gestures, flat ones included,
// failing instantly: real thumbs wobble more than that gate allowed. The
// judgment now happens AT RELEASE over the whole gesture: the detector wakes
// on modest horizontal movement, and a page change commits only if NET travel
// was decisively horizontal (DOMINANCE ratio) and far/fast enough. Steep
// swipes may wake the detector freely — at release their travel is
// vertical-dominant, nothing commits, and the vertical pager was scrolling
// simultaneously all along. Net travel does not jitter.
export const HORIZONTAL_DETECTOR_REF = createRef();
// THE REFRAME THAT ENDED THE SIEGE (2026-09-02): eight rounds fought for
// OWNERSHIP of the gesture — wait-relationships, manual activation, responder
// blocking, freezing — and every one lost to the native layer (all measured,
// see the log record in PLAN). But the goal never required ownership, only
// DETECTION, and the capture-phase detector proved 15/15 reliable at ~15px.
// So the CLAIM IS THE TRIGGER: recognise a decisively flat swipe → turn the
// page ourselves, immediately. The vertical pager may "win" its meaningless
// prize (a few px of scroll that settles back). Termination is irrelevant.
// TWO-TIER RECOGNITION (2026-09-02, tuned from the owner's own swipe log:
// every RECOGNISED swipe paged 24/24 — the "empty" ones were real horizontal
// flicks whose natural ARC (10-15px of vertical drift) failed the strict
// ratio and were never seen). Tier 1 catches short crisp swipes; tier 2 lets
// a longer pull qualify at a gentler ratio, so honest arcs register while
// 40°+ diagonals still fail both tiers and stay vertical.
export const HORIZONTAL_ACTIVATE_X = 20;   // tier 1: short and decisively flat…
export const HORIZONTAL_DOMINANCE = 2.0;   // …at 2× flatness (≈27°)
export const HORIZONTAL_LONG_X = 32;       // tier 2: a longer pull…
export const HORIZONTAL_LONG_DOMINANCE = 1.6; // …may arc up to ≈32°
export const HORIZONTAL_COOLDOWN_MS = 250; // was 400 — it was eating eager swipe chains
// TIER 3 — THE FLICK (2026-09-02, from the rejection log): quick horizontal
// swipes are SHORT — the owner's log showed nine dead-flat swipes in a row at
// dx 12-19, every one refused for ending before 20px. A flick lives on SPEED,
// which native pagers honour and the distance tiers ignored. Short + fast +
// flat = intentional.
export const HORIZONTAL_FLICK_MIN_X = 8;    // barely any distance needed…
export const HORIZONTAL_FLICK_VX = 0.5;     // …at ≥0.5 px/ms (500 px/s) horizontal speed
export const HORIZONTAL_FLICK_DOMINANCE = 1.5; // still clearly flatter than tall

// FREEZE CHANNEL (2026-09-02): on the new architecture, a JS responder cannot
// block a native scroller (blockNativeResponder is a known no-op on Fabric),
// so a claimed flat swipe was being hijacked by the vertical pager 1-26ms
// later, every time. If we can't hold the gesture, we take away the thief's
// hands: TabPager announces a claim here, every SegmentPager freezes its
// scrolling for the claim's duration, and the freeze lifts on release or
// termination. The race window (freeze takes ~a frame) is real and measured.
const freezeListeners = new Set();
export function freezeVerticalPagers(frozen) {
  for (const fn of freezeListeners) {
    try { fn(frozen); } catch {}
  }
}
export function onFreezeVerticalPagers(fn) {
  if (typeof fn !== "function") return () => {};
  freezeListeners.add(fn);
  return () => freezeListeners.delete(fn);
}

/** Angle from horizontal in degrees, for the dev measurement log. */
export const angleDeg = (dx, dy) =>
  Math.round((Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI);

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
