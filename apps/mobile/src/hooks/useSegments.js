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

export async function fetchSegments() {
  if (segmentsCache && Date.now() - segmentsCache.ts < META_FRESH_MS) return segmentsCache.list;
  return dedupe("segments", async () => {
    if (segmentsCache && Date.now() - segmentsCache.ts < META_FRESH_MS) return segmentsCache.list;
    const t0 = Date.now();
    const list = await getSegments(); // already { key, label, position }, ordered
    segmentsCache = { list, ts: Date.now() };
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
  if (mountEntryRef.current === undefined) {
    mountEntryRef.current = params.saved ? null : memoryCache.get(cacheKey) || null;
  }
  const [items, setItems] = useState(() => mountEntryRef.current?.items || []);
  const [hasMore, setHasMore] = useState(() =>
    mountEntryRef.current ? mountEntryRef.current.hasMore : true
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
  const [settled, setSettled] = useState(() => !!mountEntryRef.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const cursorRef = useRef(mountEntryRef.current?.nextCursor || null);
  const busyRef = useRef(false);
  const networkKeyRef = useRef(null); // last cacheKey the NETWORK filled
  // PERF: one `data` sample per key per hook instance — first source to settle
  // a key wins, later arrivals for the same key (e.g. the silent refresh after
  // a disk hydration) are the background machinery, not the reader's wait.
  const perfKeyRef = useRef(null);
  const perfT0Ref = useRef(Date.now());
  const markOnce = (source) => {
    if (perfKeyRef.current === cacheKey) return;
    perfKeyRef.current = cacheKey;
    markDataReady(segmentKey, source, Date.now() - perfT0Ref.current);
  };

  const fetchFirstPage = useCallback(async () => {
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
        setItems(saved);
        setHasMore(false);
        cursorRef.current = null;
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
      setItems(res.items);
      setHasMore(res.hasMore);
      cursorRef.current = res.nextCursor;
      networkKeyRef.current = cacheKey; // a late disk read must not undo this
      markOnce("network");
      const entry = { items: res.items, nextCursor: res.nextCursor, hasMore: res.hasMore, ts: Date.now() };
      memoryCache.set(cacheKey, entry);
      writeDisk(cacheKey, entry);
    } catch (e) {
      setError(e);
      warn("useSegments", "Load failed", e?.message || e);
    } finally {
      setLoading(false);
      setSettled(true);
      busyRef.current = false;
    }
  }, [cacheKey, segmentKey, params]);

  const reload = useCallback(async () => {
    setRefreshing(true);
    memoryCache.delete(cacheKey); // pull-to-refresh always refetches
    try {
      await fetchFirstPage();
    } finally {
      setRefreshing(false);
    }
  }, [cacheKey, fetchFirstPage]);

  const loadMore = useCallback(async () => {
    if (params.saved) return; // the local list is already complete
    if (busyRef.current || !hasMore || !cursorRef.current) return;
    busyRef.current = true;
    setLoading(true);
    try {
      const res = await listContent(segmentKey, { ...apiParams(params), cursor: cursorRef.current });
      setItems((prev) => [...prev, ...res.items]);
      setHasMore(res.hasMore);
      cursorRef.current = res.nextCursor;
    } catch (e) {
      setError(e);
      warn("useSegments", "loadMore failed", e?.message || e);
    } finally {
      setLoading(false);
      busyRef.current = false;
    }
  }, [segmentKey, params, hasMore]);

  useEffect(() => {
    if (mountEntryRef.current) markOnce("memory-mount");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    perfT0Ref.current = Date.now();
    // Saved mode never reads the memory cache: un-saving an item must be
    // visible immediately on the next visit.
    if (params.saved) {
      setItems([]);
      setHasMore(false);
      cursorRef.current = null;
      setError(null);
      setSettled(false);
      fetchFirstPage();
      return;
    }
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      setItems(cached.items);
      setHasMore(cached.hasMore);
      cursorRef.current = cached.nextCursor;
      markOnce("memory");
      // Cached items are an answer, so this key is settled straight away and no
      // skeleton appears. A stale-but-present cache still refreshes below; that
      // refresh must not put a loading screen over content already on display.
      setSettled(true);
    } else {
      setItems([]);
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
        setItems(entry.items);
        setHasMore(entry.hasMore);
        cursorRef.current = entry.nextCursor;
        memoryCache.set(cacheKey, entry); // original ts: stale on purpose
        setSettled(true);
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

  return { items, hasMore, loading, settled, refreshing, error, reload, loadMore };
}

export default useSegments;
