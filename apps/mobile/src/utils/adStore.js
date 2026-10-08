// src/utils/adStore.js
// Sold ads in the feed (feature/ads, session 3 — app). A module store, like
// gestureBus/activeSegment: no React context, so nothing re-renders while the
// reader swipes. Three jobs:
//
// 1. CONFIG — GET /api/v1/ads at startup, every 2 minutes while the app is open
//    and whenever it returns to the foreground; saved on the phone so a
//    sleeping server or no signal still has the last known ads. The admin's
//    kill switch therefore reaches readers within a few minutes.
//
// 2. PACING — decided here, on the phone (no reader identifier leaves it):
//      card rule  first ad after `firstAfter` card arrivals in this app
//                 session, then one at most every `every` arrivals
//      time rule  at least `minGapSec` between any two ads, app-wide
//      same ad    not again within `sameAdCooldownMin` on this phone
//    Image and video ads are paced alike (video since session 4).
//    An arrival that is due but fails a rule shows nothing; the next eligible
//    arrival places the ad. Among eligible ads, the one shown longest ago wins
//    (never-shown first), so ads rotate. Times survive app restarts.
//    Pacing counts when an ad is SEEN (revealAd), not when it is placed: a
//    placed ad the reader never reaches is withdrawn and costs nothing.
//
// 3. EVENTS — impressions (ad on screen ≥ 1 s) and clicks are queued, saved on
//    the phone, and sent in batches (every 15 s, at 20 events, and when the app
//    goes to the background). Failed sends stay queued.
//
// The ad is shown AS A CARD (owner, 2026-10-03: ads should flow like content;
// a small "Sponsored" word keeps them honest). SegmentPager places it right
// after the card the reader is on, so the next swipe reveals it. It exists
// only in what the pager draws: the section's content list, and everything
// that counts positions in it (seen order, seen tail, toast, load-more, search
// jump), never sees ads. At most one placed-but-unseen ad exists app-wide.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { getAds, postAdEvents } from "../api/v1";
import { log, warn } from "./logger";

const CONFIG_KEY = "ads:v1:config";
const PACING_KEY = "ads:v1:pacing";
const QUEUE_KEY = "ads:v1:queue";
const REFRESH_MS = 2 * 60 * 1000;
const FLUSH_MS = 15 * 1000;
const FLUSH_AT = 20;
const QUEUE_MAX = 500;
const BATCH_MAX = 200;
const PACING_KEEP_MS = 2 * 24 * 3600 * 1000;

const DEFAULTS = { enabled: false, firstAfter: 4, every: 8, minGapSec: 120, sameAdCooldownMin: 180, ads: [] };

let config = { ...DEFAULTS };
let pacing = { lastAdAt: 0, lastShownByAd: {} };
let queue = [];
let started = false;
let flushing = false;
let cardsSinceAd = 0; // card arrivals since the last ad (or app start)
let adsThisSession = 0;
let pending = null; // placed in a section, not yet seen: { id, ad, segment }
let seq = 0;

/* ------------------------------ helpers -------------------------------- */
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

function normalize(c) {
  return {
    enabled: !!c?.enabled,
    firstAfter: Math.max(1, num(c?.firstAfter, DEFAULTS.firstAfter)),
    every: Math.max(2, num(c?.every, DEFAULTS.every)),
    minGapSec: Math.max(0, num(c?.minGapSec, DEFAULTS.minGapSec)),
    sameAdCooldownMin: Math.max(0, num(c?.sameAdCooldownMin, DEFAULTS.sameAdCooldownMin)),
    ads: Array.isArray(c?.ads) ? c.ads.filter((a) => a && a.id && a.mediaUrl && a.link) : [],
  };
}

const save = (key, value) => AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
async function load(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ------------------------------- config -------------------------------- */
async function refreshConfig() {
  try {
    const fresh = normalize(await getAds());
    config = fresh;
    save(CONFIG_KEY, fresh);
    // Warm the image cache so an ad appears instantly when its slot comes up
    // (for a video ad, its poster; the video itself loads when the card is placed).
    const urls = fresh.enabled ? fresh.ads.map((a) => (a.mediaType === "video" ? a.thumbUrl : a.mediaUrl)).filter(Boolean) : [];
    if (urls.length) ExpoImage.prefetch(urls).catch(() => {});
    log("Ads", "config", { enabled: fresh.enabled, ads: fresh.ads.length, every: fresh.every, gap: fresh.minGapSec, cooldown: fresh.sameAdCooldownMin });
  } catch (e) {
    warn("Ads", "config refresh failed — keeping the saved copy", e?.message);
  }
}

/** Call once the app is up (TabPager boot). Safe to call again. */
export async function startAds() {
  if (started) return;
  started = true;
  const [savedConfig, savedPacing, savedQueue] = await Promise.all([
    load(CONFIG_KEY),
    load(PACING_KEY),
    load(QUEUE_KEY),
  ]);
  if (savedConfig) config = normalize(savedConfig);
  if (savedPacing && typeof savedPacing === "object") {
    pacing = { lastAdAt: num(savedPacing.lastAdAt, 0), lastShownByAd: savedPacing.lastShownByAd || {} };
  }
  if (Array.isArray(savedQueue)) queue = savedQueue.slice(-QUEUE_MAX);
  refreshConfig();
  setInterval(() => {
    if (AppState.currentState === "active") refreshConfig();
  }, REFRESH_MS);
  setInterval(flush, FLUSH_MS);
  AppState.addEventListener("change", (state) => {
    if (state === "active") refreshConfig();
    else flush();
  });
}

/* ------------------------------- pacing -------------------------------- */
function pickAd(segmentKey, now) {
  if (!config.enabled || !config.ads.length) return null;
  if (now - pacing.lastAdAt < config.minGapSec * 1000) return null;
  const cooldown = config.sameAdCooldownMin * 60 * 1000;
  const eligible = config.ads.filter(
    (a) =>
      (!a.segments?.length || a.segments.includes(segmentKey)) &&
      now - num(pacing.lastShownByAd[a.id], 0) >= cooldown
  );
  if (!eligible.length) return null;
  // Shown longest ago first; never-shown ads count as 0. Array.sort is stable,
  // so ties keep the server's order (oldest ad first).
  eligible.sort((x, y) => num(pacing.lastShownByAd[x.id], 0) - num(pacing.lastShownByAd[y.id], 0));
  return eligible[0];
}

function savePacing(now) {
  for (const [id, t] of Object.entries(pacing.lastShownByAd)) {
    if (now - t > PACING_KEEP_MS) delete pacing.lastShownByAd[id];
  }
  save(PACING_KEY, pacing);
}

/**
 * The reader has just arrived on a content card in the section on screen.
 * Returns an ad entry to PLACE after that card, or null. Placing is not
 * showing: pacing is charged in revealAd when the reader actually reaches it.
 */
export function requestAd(segmentKey, { lookahead = 0 } = {}) {
  if (!segmentKey) return null;
  cardsSinceAd += 1;
  if (pending || !config.enabled) return null;
  const due = adsThisSession === 0 ? config.firstAfter : config.every;
  // `lookahead`: the caller places the ad that many cards further on, so it is
  // due that many arrivals early — the reader still meets it after `due` cards.
  if (cardsSinceAd + lookahead < due) return null;
  const ad = pickAd(segmentKey, Date.now());
  if (!ad) return null;
  pending = { id: `ad-${++seq}`, ad, segment: segmentKey };
  log("Ads", "placed", { id: ad.id, segment: segmentKey });
  return pending;
}

/** The reader has swiped onto the ad card: now it counts for pacing. */
export function revealAd(entry) {
  if (!entry) return;
  const now = Date.now();
  pacing.lastAdAt = now;
  pacing.lastShownByAd[entry.ad.id] = now;
  savePacing(now);
  cardsSinceAd = 0;
  adsThisSession += 1;
  if (pending === entry) pending = null;
  log("Ads", "seen", { id: entry.ad.id, segment: entry.segment });
}

/** A placed ad the reader never reached (left the section, list re-laid). */
export function withdrawAd(entry) {
  if (entry && pending === entry) {
    pending = null;
    log("Ads", "withdrawn", { id: entry.ad.id });
  }
}

function queueEvent(type, ad, segment) {
  queue.push({ adId: ad.id, type, segment: segment || "", ts: Date.now() });
  if (queue.length > QUEUE_MAX) queue = queue.slice(-QUEUE_MAX);
  save(QUEUE_KEY, queue);
  if (queue.length >= FLUSH_AT) flush();
}

/** The ad has been on screen long enough to count (AdOverlay decides: 1 s). */
export function recordImpression(entry) {
  if (entry?.ad) queueEvent("impression", entry.ad, entry.segment);
}

export function recordClick(entry) {
  if (entry?.ad) queueEvent("click", entry.ad, entry.segment);
}

async function flush() {
  if (flushing || !queue.length) return;
  flushing = true;
  const batch = queue.slice(0, BATCH_MAX);
  try {
    await postAdEvents(batch);
    queue = queue.slice(batch.length);
    save(QUEUE_KEY, queue);
    log("Ads", "events sent", { n: batch.length, left: queue.length });
  } catch (e) {
    warn("Ads", "events not sent — kept for later", e?.message);
  } finally {
    flushing = false;
  }
}
