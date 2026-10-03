// src/hooks/useSegments.js
// v1-native data layer (Stage 2B). What died here, on purpose:
//  - multi-shape response parsing (extract())        -> v1 envelope only
//  - retry-on-500-without-search                     -> v1 search works
//  - top10 withoutSearch exclusion (audit A11)       -> v1 search covers top10
//  - the { baseParams } wrapper mismatch (audit A5)  -> plain { q, category, limit }
//  - dead `seen` param on every request (audit A6)   -> removed from the wire
//  - category-by-id mismatch                          -> categories expose key = name
// Kept from the perf work: in-flight dedupe + freshness caching — and screen &
// preloader now build IDENTICAL cache keys, so the residual double-fetch is gone.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getBookmarks } from "../utils/bookmarks";
import { getSeenSync } from "../utils/seen";
import { getSegments, getCategories, listContent } from "../api/v1";
import { log, warn } from "../utils/logger";
import { markDataReady, markFetch } from "../utils/perf";

const FRESH_MS = 60 * 1000; // feed pages
const META_FRESH_MS = 5 * 60 * 1000; // segments & categories

/* ---------------------- normalization & cache keys ---------------------- */
// Accepts either plain params or a legacy { baseParams: {...} } wrapper and
// reduces to the ONLY params v1 knows. One function used by hook + preloader
// = one cache key format everywhere.
function normalizeParams(input) {
  const src = input && input.baseParams ? { ...input, ...input.baseParams } : { ...(input || {}) };
  const out = {};
  if (src.q && String(src.q).trim()) out.q = String(src.q).trim();
  if (src.category && src.category !== "ALL") out.category = String(src.category);
  if (src.limit) out.limit = Math.min(Math.max(1, Number(src.limit) || 20), 20);
  // SAVED MODE is a LOCAL source, not a query. It is deliberately kept out of
  // `category`: category is sent to the API, and a sentinel in there is exactly
  // what emptied the feed when "__all__" leaked into a request. `saved` never
  // reaches apiParams() below, so it cannot leak by construction.
  if (src.saved) out.saved = true;
  return out;
}

/** The subset that may be sent to the server. Saved mode never queries. */
const apiParams = ({ saved, ...rest }) => rest;

const cacheKeyFor = (segmentKey, params) =>
  `${segmentKey}|${params.q || ""}|${params.category || ""}|${params.limit || 20}|${
    params.saved ? "saved" : ""
  }`;

/* --------------------------- in-flight dedupe --------------------------- */
const inFlight = new Map();
function dedupe(key, fn) {
  const existing = inFlight.get(key);
  if (existing) return existing;
  const p = Promise.resolve().then(fn).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

/* ------------------------- segments & categories ------------------------ */
let segmentsCache = null; // { list, ts }
let categoriesCache = null; // { items, ts }

// ---- Section/category list on disk (2026-09-25, launch fix) -----------------
// Content was already cached on disk, but the SECTION LIST was not: if the one
// startup fetch failed (server asleep, bad signal), the app had nothing to draw
// and stayed blank with only the Search page. Measured on the preview build: a
// first open after 20 min idle on Render's free tier never recovered until the
// app was force-closed. The list is now saved after every successful fetch and
// read back at boot, so the app opens from the saved copy immediately.
// Prefix is outside DISK_PREFIX on purpose: the feed-cache pruner must not drop it.
const META_SEGMENTS_KEY = "meta:v1:segments";
const META_CATEGORIES_KEY = "meta:v1:categories";

// Every segment key the app knows about, from the saved list or the network.
// Used to tell "this section is finished" from "everything is finished".
let knownSegmentKeys = [];
function rememberSegmentKeys(list) {
  if (Array.isArray(list) && list.length) knownSegmentKeys = list.map((s) => s?.key).filter(Boolean);
}

function saveMeta(key, value) {
  AsyncStorage.setItem(key, JSON.stringify({ value, ts: Date.now() })).catch(() => {});
}

export async function loadMetaFromDisk() {
  try {
    const [[, rawSegs], [, rawCats]] = await AsyncStorage.multiGet([
      META_SEGMENTS_KEY,
      META_CATEGORIES_KEY,
    ]);
    const segments = rawSegs ? JSON.parse(rawSegs)?.value : null;
    if (!Array.isArray(segments) || !segments.length) return null;
    rememberSegmentKeys(segments);
    const categories = rawCats ? JSON.parse(rawCats)?.value : null;
    return { segments, categories: Array.isArray(categories) ? categories : [] };
  } catch {
    return null;
  }
}

// First launch ever (nothing on disk) with the server slow or unreachable:
// retry instead of giving up after one attempt. The schedule covers a free-tier
// Render wake-up (30–60 s) with margin; each attempt is itself bounded by the
// API client's timeout. Returns the list, or null after the last attempt.
const SEGMENT_RETRY_DELAYS_MS = [0, 3000, 6000, 10000, 15000, 20000];

export async function fetchSegmentsPatiently({ isCancelled = () => false } = {}) {
  for (let i = 0; i < SEGMENT_RETRY_DELAYS_MS.length; i++) {
    if (SEGMENT_RETRY_DELAYS_MS[i]) {
      await new Promise((r) => setTimeout(r, SEGMENT_RETRY_DELAYS_MS[i]));
    }
    if (isCancelled()) return null;
    try {
      return await fetchSegments();
    } catch (e) {
      warn("useSegments", `Segments attempt ${i + 1} failed`, e?.message);
    }
  }
  return null;
}

export async function fetchSegments() {
  if (segmentsCache && Date.now() - segmentsCache.ts < META_FRESH_MS) return segmentsCache.list;
  return dedupe("segments", async () => {
    if (segmentsCache && Date.now() - segmentsCache.ts < META_FRESH_MS) return segmentsCache.list;
    const t0 = Date.now();
    const list = await getSegments(); // already { key, label, position }, ordered
    segmentsCache = { list, ts: Date.now() };
    rememberSegmentKeys(list);
    if (list.length) saveMeta(META_SEGMENTS_KEY, list);
    log("useSegments", `Segments(v1) in ${Date.now() - t0}ms -> ${list.length}`);
    return list;
  });
}

export async function fetchCategories() {
  if (categoriesCache && Date.now() - categoriesCache.ts < META_FRESH_MS) return categoriesCache.items;
  return dedupe("categories", async () => {
    if (categoriesCache && Date.now() - categoriesCache.ts < META_FRESH_MS) return categoriesCache.items;
    const t0 = Date.now();
    try {
      const raw = await getCategories();
      // key = NAME: content stores the category name, so the picker must pass
      // the name (previously it passed the DB id and could never match).
      const items = raw.map((c, i) => ({
        id: c.id,
        key: c.name,
        name: c.name,
        image: c.image || null,
        position: c.position ?? i,
      }));
      categoriesCache = { items, ts: Date.now() };
      saveMeta(META_CATEGORIES_KEY, items);
      log("useSegments", `Categories(v1) in ${Date.now() - t0}ms -> ${items.length}`);
      return items;
    } catch (e) {
      warn("useSegments", "Categories failed", e?.message);
      return categoriesCache?.items || [];
    }
  });
}

/* ----------------------------- feed caching ----------------------------- */
// cacheKey -> { items, nextCursor, hasMore, ts }
const memoryCache = new Map();
const isFresh = (entry, ttl = FRESH_MS) => !!(entry && entry.ts && Date.now() - entry.ts < ttl);

/**
 * CONTRACT: this resolves to { items, nextCursor, hasMore } — the SAME shape
 * fetchFirstPage expects — or null if the fetch failed.
 *
 * That matters because both share the dedupe key `preload|<cacheKey>`. Whoever
 * calls first installs the promise and the other receives its value. This used
 * to return undefined, so when a preload won the race at boot the screen got
 * undefined and threw "Cannot read property 'items' of undefined" — intermittent,
 * cold-start only, and invisible whenever the cache happened to be warm.
 * Both sides must keep returning the same shape.
 */
export async function preloadSegment(segmentKey, rawParams = {}) {
  const params = normalizeParams(rawParams);
  // Nothing to preload from the network in saved mode — the items are already
  // on the device.
  if (params.saved) return null;
  const cacheKey = cacheKeyFor(segmentKey, params);
  const cached = memoryCache.get(cacheKey);
  if (isFresh(cached)) {
    log("useSegments", `Preload skipped (cached) -> ${segmentKey}`);
    return cached;
  }
  return dedupe(`preload|${cacheKey}`, async () => {
    const again = memoryCache.get(cacheKey);
    if (isFresh(again)) return again;
    try {
      const t0 = Date.now();
      const res = await listContent(segmentKey, apiParams(params));
      const entry = {
        items: res.items,
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        ts: Date.now(),
      };
      memoryCache.set(cacheKey, entry);
      writeDisk(cacheKey, entry);
      log("useSegments", `Preloaded(v1) -> ${segmentKey} (${res.items.length}) in ${Date.now() - t0}ms`);
      return entry;
    } catch (e) {
      warn("useSegments", `Preload failed -> ${segmentKey}`, e?.message);
      return null;
    }
  });
}

/* ------------------------------ disk cache ------------------------------ */
// Stale-while-revalidate (Layer 1 of the zero-loading plan, ADR pending).
// Memory cache dies with the process, so every cold start began from nothing —
// that was the white page. Each first page is now also written to device
// storage; a cold start hydrates from disk in one frame and the network swap
// happens silently behind content that is already on screen.
//
// Rules that keep it honest:
//  - the disk entry keeps its ORIGINAL ts, so isFresh() still says no and the
//    background refetch still fires; hydration must never masquerade as fresh
//  - saved mode never touches disk, same reason it never touched memoryCache:
//    AsyncStorage bookmarks are the source of truth and a copy goes stale the
//    moment an item is un-saved
//  - capped at the 12 most recently used keys so category combinations cannot
//    accumulate forever (a full entry is a few KB; the cap keeps the lot under
//    ~100KB)
//  - a corrupt or half-written entry reads as absent, never as a crash
const DISK_PREFIX = "feedcache:v1:"; // bump v1 if the entry shape ever changes
const DISK_MAX_KEYS = 12;

async function readDisk(cacheKey) {
  try {
    const raw = await AsyncStorage.getItem(DISK_PREFIX + cacheKey);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !Array.isArray(entry.items)) return null;
    return entry;
  } catch {
    return null;
  }
}

// Fisher–Yates. Used by pull-to-refresh in every section except News: those
// sections are timeless, so "refresh" means "a fresh list", not "newest
// first" (owner decision, restated 2026-09-11). The shuffled order is what
// gets cached, so it survives leaving and returning to the section.
function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function writeDisk(cacheKey, entry) {
  // Fire-and-forget: a failed persist costs one future hydration, nothing else.
  AsyncStorage.setItem(DISK_PREFIX + cacheKey, JSON.stringify(entry))
    .then(pruneDisk)
    .catch(() => {});
}

let pruneBusy = false;
async function pruneDisk() {
  if (pruneBusy) return;
  pruneBusy = true;
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(DISK_PREFIX));
    if (keys.length <= DISK_MAX_KEYS) return;
    const pairs = await AsyncStorage.multiGet(keys);
    const byAge = pairs
      .map(([k, v]) => {
        let ts = 0;
        try { ts = JSON.parse(v)?.ts || 0; } catch {}
        return { k, ts };
      })
      .sort((a, b) => b.ts - a.ts);
    const drop = byAge.slice(DISK_MAX_KEYS).map((x) => x.k);
    if (drop.length) await AsyncStorage.multiRemove(drop);
  } catch {
  } finally {
    pruneBusy = false;
  }
}

/* -------------------------- seen goes to the back -------------------------- */
// Owner decision 2026-10-02. Whenever a list is LAID OUT — first open, return
// to a section, disk hydration, pull-to-refresh — unseen cards come first and
// seen ones form a tail, each group keeping its own order (a stable split).
// So News stays newest-first inside both groups, and a pull-to-refresh shuffle
// (applied before the split) shuffles each group separately: a seen card can
// never come back to the top. The order is never changed while a reader is in
// the list — only at those layout moments — so no card moves under a finger.
// `tailStart` = index of the first seen card (= length when none are seen).
// Saved mode (bookmarks) is the reader's own list and is never reordered.
const idOf = (it) => String(it?._id || it?.id || "");

function orderForReader(segmentKey, params, list) {
  const arr = Array.isArray(list) ? list : [];
  if (params.saved) return { items: arr, tailStart: arr.length };
  const seen = getSeenSync(segmentKey);
  if (!seen.size) return { items: arr, tailStart: arr.length };
  const unseen = [];
  const seenTail = [];
  for (const it of arr) (seen.has(idOf(it)) ? seenTail : unseen).push(it);
  return { items: [...unseen, ...seenTail], tailStart: unseen.length };
}

// Sections the reader has scrolled to the end of in this app session. The
// cached first page alone cannot answer "finished?" for a long section — its
// later pages are never cached, so it always reports more to come (owner test
// 2026-10-03: the "read everything" toast could never appear).
const finishedSections = new Set();
export function markSectionFinished(segmentKey) {
  if (segmentKey) finishedSections.add(segmentKey);
}

/**
 * Does any OTHER section still have something new? Picks the toast wording
 * ("this one's finished — swipe sideways" vs "you've read everything").
 * A section counts as done if the reader reached its end this session, or if
 * its whole list is loaded and every card is seen. Otherwise — not loaded,
 * more pages on the server, unseen cards — it counts as having something new:
 * never tell a reader there is nothing left when we cannot know that.
 */
export function hasUnseenElsewhere(currentKey) {
  for (const k of knownSegmentKeys) {
    if (k === currentKey || finishedSections.has(k)) continue;
    const entry = memoryCache.get(cacheKeyFor(k, {}));
    if (!entry) return true;
    if (entry.hasMore) return true;
    const seen = getSeenSync(k);
    if ((entry.items || []).some((it) => !seen.has(idOf(it)))) return true;
  }
  return false;
}

/* ------------------------- last-shown per segment ------------------------- */
// Layer 3 completion (2026-08-27). Keep-previous-on-filter-change originally
// lived inside the hook instance — which works only if the component SURVIVES
// the transition. The real flow often kills it: picking a filter on the
// Categories page while the target segment sits beyond the horizontal pager's
// offscreen window, so the segment REMOUNTS cold with the filtered key and has
// nothing to keep. This module-level map remembers what each segment last
// displayed (six entries, a few KB) so a cold filtered mount can show that,
// dimmed and touch-dead per option B, instead of a skeleton. Saved mode never
// participates, for the usual reason: bookmarks are re-read from the device.
const lastShownPerSegment = new Map(); // segmentKey -> { key, entry }

/* --------------------------------- hook --------------------------------- */
export function useSegments(segmentKey, rawParams = {}) {
  const params = useMemo(() => normalizeParams(rawParams), [JSON.stringify(rawParams)]);
  const cacheKey = useMemo(() => cacheKeyFor(segmentKey, params), [segmentKey, params]);

  // MOUNT HYDRATION, synchronous. State that begins empty and fills in an
  // effect always costs one painted frame of skeleton, even when the answer is
  // already sitting in the memory cache — effects run AFTER paint. Reading the
  // cache in the initializers puts warm content on the very first frame, which
  // is what makes a swipe to a preloaded segment indistinguishable from one
  // that was already open. Saved mode starts empty on purpose (bookmarks are
  // re-read from the device every visit).
  const mountEntryRef = useRef(undefined);
  const mountStaleRef = useRef(false);
  if (mountEntryRef.current === undefined) {
    mountEntryRef.current = params.saved ? null : memoryCache.get(cacheKey) || null;
    // Cold filtered mount: fall back to whatever this segment last showed,
    // marked stale — content-under-dim instead of a skeleton (option B).
    if (!mountEntryRef.current && !params.saved) {
      const last = lastShownPerSegment.get(segmentKey);
      if (last && last.key !== cacheKey && last.entry?.items?.length) {
        mountEntryRef.current = last.entry;
        mountStaleRef.current = true;
      }
    }
  }
  const mountOrderRef = useRef(null);
  if (mountOrderRef.current === null) {
    mountOrderRef.current = orderForReader(segmentKey, params, mountEntryRef.current?.items || []);
  }
  const [items, setItems] = useState(() => mountOrderRef.current.items);
  const [tailStart, setTailStart] = useState(() => mountOrderRef.current.tailStart);
  const tailStartRef = useRef(tailStart);
  tailStartRef.current = tailStart;
  // Lay a list out for the reader (see "seen goes to the back").
  const showList = (list) => {
    const o = orderForReader(segmentKey, params, list);
    setItems(o.items);
    setTailStart(o.tailStart);
  };
  const [hasMore, setHasMore] = useState(() =>
    mountEntryRef.current && !mountStaleRef.current ? mountEntryRef.current.hasMore : true
  );
  const [loading, setLoading] = useState(false);
  // Has THIS cacheKey finished loading at least once?
  //
  // `loading` alone cannot answer that. The fetch starts inside an effect, which
  // React runs after the first paint, so there is always at least one render
  // where nothing has loaded AND nothing is loading. A consumer checking
  // `!loading && items.length === 0` reads that frame as "this segment is
  // empty" and paints the empty state before the request has even begun.
  // Same class of bug as savedMode-vs-category: two distinct states inferred
  // from one value. Keep them apart.
  const [settled, setSettled] = useState(() => !!mountEntryRef.current && !mountStaleRef.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const cursorRef = useRef(mountStaleRef.current ? null : mountEntryRef.current?.nextCursor || null);
  const busyRef = useRef(false);
  // LAYER 3 (ADR-009, option B — owner decision 2026-08-26): when the filter
  // changes, the previous filter's cards STAY on screen, dimmed and
  // touch-blocked, until the new set lands — a filter switch is never a blank.
  // `stale` is true exactly while displayed items belong to a previous key.
  const [stale, setStale] = useState(() => mountStaleRef.current);
  const staleRef = useRef(stale); // live mirror for the fetch's error path
  staleRef.current = stale;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // Live mirror of the current key, for the late-response guard below.
  const cacheKeyRef = useRef(cacheKey);
  cacheKeyRef.current = cacheKey;
  const networkKeyRef = useRef(null); // last cacheKey the NETWORK filled
  // PERF: one `data` sample per key per hook instance — first source to settle
  // a key wins, later arrivals for the same key (e.g. the silent refresh after
  // a disk hydration) are the background machinery, not the reader's wait.
  const perfKeyRef = useRef(null);
  const perfT0Ref = useRef(Date.now());
  const rememberShown = (entry) => {
    if (params.saved) return;
    if (entry?.items?.length) lastShownPerSegment.set(segmentKey, { key: cacheKey, entry });
  };
  const markOnce = (source) => {
    if (perfKeyRef.current === cacheKey) return;
    perfKeyRef.current = cacheKey;
    markDataReady(segmentKey, source, Date.now() - perfT0Ref.current);
  };

  const fetchFirstPage = useCallback(async (opts) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError(null);
    try {
      // SAVED MODE: items come from device storage, not the API. No cursor, no
      // pagination — a bookmark list is small and complete by definition — and
      // no memoryCache write, because the source of truth is AsyncStorage and
      // caching it would show stale items right after un-saving one.
      if (params.saved) {
        const saved = await getBookmarks(segmentKey);
        showList(saved);
        setHasMore(false);
        cursorRef.current = null;
        setStale(false);
        markOnce("saved");
        log("useSegments", `Saved(local) -> ${segmentKey} (${saved.length})`);
        return;
      }
      // Shares the dedupe key with preloadSegment — see the contract note there.
      // The null check is a belt-and-braces guard: if a future edit breaks that
      // contract again, this fetches for itself instead of throwing.
      const fetchT0 = Date.now();
      let res = await dedupe(`preload|${cacheKey}`, () => listContent(segmentKey, apiParams(params)));
      if (!res || !Array.isArray(res.items)) {
        warn("useSegments", "Deduped result had no items — refetching", segmentKey);
        res = await listContent(segmentKey, apiParams(params));
      }
      markFetch(segmentKey, Date.now() - fetchT0);
      // LATE-RESPONSE GUARD: this closure belongs to ONE key. If the reader
      // has switched filters while the request was in flight, applying its
      // result would overwrite the newer filter's screen with abandoned data
      // and mark the wrong key settled. Pre-existing race; masked before
      // Layer 3 because the blank-and-refill usually outran it — keeping
      // stale content on screen would have made the late writer visible.
      if (cacheKeyRef.current !== cacheKey) return;
      // opts.shuffle (pull-to-refresh outside News): reorder BEFORE storing,
      // so screen, memory cache and disk cache all hold the same fresh order.
      const list = opts?.shuffle ? shuffleArray(res.items) : res.items;
      showList(list); // shuffle first, then the stable seen split
      setHasMore(res.hasMore);
      cursorRef.current = res.nextCursor;
      networkKeyRef.current = cacheKey; // a late disk read must not undo this
      setStale(false);
      markOnce("network");
      const entry = { items: list, nextCursor: res.nextCursor, hasMore: res.hasMore, ts: Date.now() };
      memoryCache.set(cacheKey, entry);
      writeDisk(cacheKey, entry);
      rememberShown(entry);
    } catch (e) {
      // Same late-response guard as the success path: a failure belonging to
      // an abandoned key must not touch the newer key's screen.
      if (cacheKeyRef.current !== cacheKey) return;
      setError(e);
      warn("useSegments", "Load failed", e?.message || e);
      // LAYER 3 FOLLOW-UP (REGRESSION 12, 2026-09-09): if the cards on screen
      // are STALE — they belong to the filter the reader just left — and the
      // fetch for the new filter has failed, holding them dimmed forever is a
      // dead end (only the pill's × escapes). Drop them so the consumer's
      // empty-with-error branch shows the offline state with "Try again".
      // Content that is NOT stale stays put: a failed background refresh of
      // the reader's own cards must never interrupt them.
      if (staleRef.current) {
        showList([]);
        setStale(false);
        cursorRef.current = null;
        log("useSegments", `Stale + fetch failed -> offline state for ${cacheKey}`);
      }
    } finally {
      setLoading(false);
      setSettled(true);
      busyRef.current = false;
    }
  }, [cacheKey, segmentKey, params]);

  const reload = useCallback(async (opts) => {
    setRefreshing(true);
    memoryCache.delete(cacheKey); // pull-to-refresh always refetches
    try {
      await fetchFirstPage(opts); // { shuffle: true } outside News
    } finally {
      setRefreshing(false);
    }
  }, [cacheKey, fetchFirstPage]);

  // `readerIndex` (optional): where the reader is. New unseen cards are
  // inserted BEFORE the seen tail so they are met before any rerun — unless the
  // reader is already in the tail, in which case everything is appended: cards
  // must never shift under the one on screen.
  const loadMore = useCallback(async ({ readerIndex } = {}) => {
    if (params.saved) return; // the local list is already complete
    // While stale cards are displayed, page 2 of the NEW key under the OLD
    // cards would interleave two filters' content. The window is sub-second;
    // pagination resumes the moment fresh items land.
    if (stale) return;
    if (busyRef.current || !hasMore || !cursorRef.current) return;
    busyRef.current = true;
    setLoading(true);
    try {
      const res = await listContent(segmentKey, { ...apiParams(params), cursor: cursorRef.current });
      const prev = itemsRef.current;
      const T = Math.min(tailStartRef.current, prev.length);
      const have = new Set(prev.map(idOf));
      const seen = getSeenSync(segmentKey);
      const fresh = res.items.filter((it) => !have.has(idOf(it)));
      const newUnseen = fresh.filter((it) => !seen.has(idOf(it)));
      const newSeen = fresh.filter((it) => seen.has(idOf(it)));
      const readerInTail = Number.isFinite(readerIndex) && readerIndex >= T && T < prev.length;
      if (readerInTail) {
        setItems([...prev, ...newUnseen, ...newSeen]);
      } else {
        setItems([...prev.slice(0, T), ...newUnseen, ...prev.slice(T), ...newSeen]);
        setTailStart(T + newUnseen.length);
      }
      setHasMore(res.hasMore);
      cursorRef.current = res.nextCursor;
    } catch (e) {
      setError(e);
      warn("useSegments", "loadMore failed", e?.message || e);
    } finally {
      setLoading(false);
      busyRef.current = false;
    }
  }, [segmentKey, params, hasMore, stale]);

  useEffect(() => {
    if (mountEntryRef.current && !mountStaleRef.current) {
      rememberShown(mountEntryRef.current);
      markOnce("memory-mount");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    perfT0Ref.current = Date.now();
    // Saved mode never reads the memory cache: un-saving an item must be
    // visible immediately on the next visit.
    if (params.saved) {
      showList([]);
      setHasMore(false);
      cursorRef.current = null;
      setError(null);
      setSettled(false);
      fetchFirstPage();
      return;
    }
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      showList(cached.items);
      setHasMore(cached.hasMore);
      cursorRef.current = cached.nextCursor;
      setStale(false);
      rememberShown(cached);
      markOnce("memory");
      // Cached items are an answer, so this key is settled straight away and no
      // skeleton appears. A stale-but-present cache still refreshes below; that
      // refresh must not put a loading screen over content already on display.
      setSettled(true);
    } else {
      // LAYER 3: if the previous key's cards are on screen, KEEP them (dimmed
      // via `stale`) instead of blanking — the fetch below replaces them. A
      // truly empty screen (first mount, no cache) keeps today's behaviour.
      if (itemsRef.current.length) setStale(true);
      else showList([]);
      setHasMore(true);
      cursorRef.current = null;
      setSettled(false);
      // Hydrate from disk IN PARALLEL with the network fetch below. Disk
      // usually wins by hundreds of ms and puts last session's content on
      // screen; when the network answers, it overwrites. The guard covers the
      // rare inversion — a slow disk read landing after a fast response must
      // not drag the screen back to stale data.
      let cancelled = false;
      readDisk(cacheKey).then((entry) => {
        if (cancelled || !entry) return;
        if (networkKeyRef.current === cacheKey) return; // network already won
        showList(entry.items);
        setHasMore(entry.hasMore);
        cursorRef.current = entry.nextCursor;
        memoryCache.set(cacheKey, entry); // original ts: stale on purpose
        setSettled(true);
        setStale(false);
        rememberShown(entry);
        markOnce("disk");
        log("useSegments", `Hydrated(disk) -> ${segmentKey} (${entry.items.length})`);
      });
      setError(null);
      if (!isFresh(cached)) fetchFirstPage();
      return () => { cancelled = true; };
    }
    setError(null);
    if (!isFresh(cached)) fetchFirstPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  return { items, tailStart, hasMore, loading, settled, stale, refreshing, error, reload, loadMore };
}

export default useSegments;
