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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getBookmarks } from "../utils/bookmarks";
import { getSegments, getCategories, listContent } from "../api/v1";
import { log, warn } from "../utils/logger";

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
      log("useSegments", `Preloaded(v1) -> ${segmentKey} (${res.items.length}) in ${Date.now() - t0}ms`);
      return entry;
    } catch (e) {
      warn("useSegments", `Preload failed -> ${segmentKey}`, e?.message);
      return null;
    }
  });
}

/* --------------------------------- hook --------------------------------- */
export function useSegments(segmentKey, rawParams = {}) {
  const params = useMemo(() => normalizeParams(rawParams), [JSON.stringify(rawParams)]);
  const cacheKey = useMemo(() => cacheKeyFor(segmentKey, params), [segmentKey, params]);

  const [items, setItems] = useState([]);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const cursorRef = useRef(null);
  const busyRef = useRef(false);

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
        log("useSegments", `Saved(local) -> ${segmentKey} (${saved.length})`);
        return;
      }
      // Shares the dedupe key with preloadSegment — see the contract note there.
      // The null check is a belt-and-braces guard: if a future edit breaks that
      // contract again, this fetches for itself instead of throwing.
      let res = await dedupe(`preload|${cacheKey}`, () => listContent(segmentKey, apiParams(params)));
      if (!res || !Array.isArray(res.items)) {
        warn("useSegments", "Deduped result had no items — refetching", segmentKey);
        res = await listContent(segmentKey, apiParams(params));
      }
      setItems(res.items);
      setHasMore(res.hasMore);
      cursorRef.current = res.nextCursor;
      memoryCache.set(cacheKey, { ...res, ts: Date.now() });
    } catch (e) {
      setError(e);
      warn("useSegments", "Load failed", e?.message || e);
    } finally {
      setLoading(false);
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
    // Saved mode never reads the memory cache: un-saving an item must be
    // visible immediately on the next visit.
    if (params.saved) {
      setItems([]);
      setHasMore(false);
      cursorRef.current = null;
      setError(null);
      fetchFirstPage();
      return;
    }
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      setItems(cached.items);
      setHasMore(cached.hasMore);
      cursorRef.current = cached.nextCursor;
    } else {
      setItems([]);
      setHasMore(true);
      cursorRef.current = null;
    }
    setError(null);
    if (!isFresh(cached)) fetchFirstPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  return { items, hasMore, loading, refreshing, error, reload, loadMore };
}

export default useSegments;
