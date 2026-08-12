// src/hooks/useSegments.js
import Constants from "expo-constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { client } from "../api/client";
import { log, warn } from "../utils/logger";

const SEEN_ENABLED = Boolean(
  Constants?.expoConfig?.extra?.SEEN_ENABLED ??
    Constants?.manifest?.extra?.SEEN_ENABLED ??
    false
);

// How long fetched data counts as "fresh". Within this window, remounts and
// preloads reuse cache instead of refetching. Pull-to-refresh always refetches.
const FRESH_MS = 60 * 1000; // 1 min for feed pages
const META_FRESH_MS = 5 * 60 * 1000; // 5 min for segments/categories

// ---------- helpers ----------
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

function extract(data) {
  const root = isObj(data) ? data : {};
  const items =
    Array.isArray(data) ? data :
    Array.isArray(root.items) ? root.items :
    Array.isArray(root.data?.items) ? root.data.items :
    Array.isArray(root.results) ? root.results :
    [];
  const hasMore =
    Boolean(root.hasMore ?? root.nextPage ?? root.next) ||
    items.length >= 20;
  return { items, hasMore };
}

function withoutSearch(params) {
  if (!isObj(params)) return {};
  const { q, query, search, ...rest } = params;
  return rest;
}
function hasSearch(params) {
  if (!isObj(params)) return false;
  const v = params.q ?? params.query ?? params.search;
  return typeof v === "string" && v.trim().length > 0;
}

// ---------- in-flight request dedupe ----------
// If the same fetch is already running, callers await the SAME promise instead
// of firing a duplicate network request. (Fixes the ~20x duplicate-request
// storm observed on first load, 2026-08.)
const inFlight = new Map(); // key -> Promise

function dedupe(key, fn) {
  const existing = inFlight.get(key);
  if (existing) return existing;
  const p = Promise.resolve()
    .then(fn)
    .finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

// ---------- categories: single known endpoint ----------
// (Changed 2026-08: previously raced 3 guessed URLs, causing two guaranteed
// 404s per load. The backend's real endpoint is /api/category/all.)
let categoriesCache = null; // { items, ts }

export async function fetchCategories() {
  if (categoriesCache && Date.now() - categoriesCache.ts < META_FRESH_MS) {
    return categoriesCache.items;
  }
  return dedupe("categories", async () => {
    if (categoriesCache && Date.now() - categoriesCache.ts < META_FRESH_MS) {
      return categoriesCache.items;
    }
    const started = Date.now();
    try {
      const res = await client.get("/api/category/all");
      const raw =
        Array.isArray(res.data) ? res.data :
        res.data?.items ?? res.data?.data?.items ?? [];
      const items = (raw || []).map((c, i) => ({
        id: c._id || c.id || String(i),
        key: c.key || c.slug || c.code || c._id || c.id || String(i),
        name: c.name || c.label || c.title || "Category",
        image: c.image || c.imageUrl || c.img || null,
        position: c.position ?? c.order ?? c.index ?? i,
      }));
      const sorted = items
        .filter(Boolean)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      categoriesCache = { items: sorted, ts: Date.now() };
      log("useSegments", `Categories in ${Date.now() - started}ms -> ${sorted.length}`);
      return sorted;
    } catch (e) {
      warn("useSegments", "Categories failed", e?.message);
      return categoriesCache?.items || [];
    }
  });
}

// ---------- segments list ----------
let segmentsCache = null; // { list, ts }

export async function fetchSegments() {
  if (segmentsCache && Date.now() - segmentsCache.ts < META_FRESH_MS) {
    return segmentsCache.list;
  }
  return dedupe("segments", async () => {
    if (segmentsCache && Date.now() - segmentsCache.ts < META_FRESH_MS) {
      return segmentsCache.list;
    }
    const t0 = Date.now();
    const { data } = await client.get("/api/segment/list");
    const list = (Array.isArray(data) ? data : data?.items || [])
      .filter((s) => s?.enabled)
      .sort((a, b) => (a?.position ?? 0) - (b?.position ?? 0))
      .map((s) => ({
        key: s.segment,
        label: s.effectiveLabel || s.label,
        position: s.position ?? 0,
      }));
    segmentsCache = { list, ts: Date.now() };
    log("useSegments", `Segments in ${Date.now() - t0}ms -> ${list.length}`);
    return list;
  });
}

// ---------- per-segment fetcher ----------
function makePageFetcher(segmentKey, baseParams) {
  return async function fetchPage(page, controller) {
    const url = `/api/${segmentKey}/list`;
    const searchPresent = hasSearch(baseParams);
    const paged = { page, limit: 20, ...baseParams };
    const sendParams = segmentKey === "top10" ? withoutSearch(paged) : paged;

    const t0 = Date.now();
    try {
      const res = await client.get(url, { params: sendParams, signal: controller?.signal });
      const out = extract(res.data);
      log("useSegments", `${segmentKey} page ${page} in ${Date.now() - t0}ms`);
      return out;
    } catch (e) {
      const status = e?.response?.status;
      if (status === 500 && searchPresent) {
        const retryParams = withoutSearch(sendParams);
        log("useSegments", `500 -> retry without search (${segmentKey} p${page})`);
        const res2 = await client.get(url, { params: retryParams, signal: controller?.signal });
        return extract(res2.data);
      }
      throw e;
    }
  };
}

// ---------- warm in-memory cache ----------
const memoryCache = new Map(); // key: `${segmentKey}|${JSON.stringify(params)}`

const isFresh = (entry, ttl = FRESH_MS) =>
  Boolean(entry && entry.ts && Date.now() - entry.ts < ttl);

// Expose a programmatic preloader to seed cache without mounting UI
export async function preloadSegment(segmentKey, baseParams = {}) {
  const params = { ...baseParams };
  if (params.seen === undefined && SEEN_ENABLED === false) params.seen = false;

  const cacheKey = `${segmentKey}|${JSON.stringify(params)}`;
  // If we already have a fresh page1, skip
  if (isFresh(memoryCache.get(cacheKey))) {
    log("useSegments", `Preload skipped (cached) -> ${segmentKey}`);
    return;
  }
  // If the same preload is already running, join it instead of duplicating.
  return dedupe(`preload|${cacheKey}`, async () => {
    if (isFresh(memoryCache.get(cacheKey))) return;
    try {
      const fetchPage = makePageFetcher(segmentKey, params);
      const { items, hasMore } = await fetchPage(1);
      memoryCache.set(cacheKey, { items, page: 1, hasMore: Boolean(hasMore), ts: Date.now() });
      log("useSegments", `Preloaded -> ${segmentKey} (${items.length})`);
    } catch (e) {
      // silent fail — prefetch is best-effort
      warn("useSegments", `Preload failed -> ${segmentKey}`, e?.message);
    }
  });
}

// ---------- hook ----------
export function useSegments(segmentKey, baseParams = {}) {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const params = useMemo(() => {
    const merged = { ...baseParams };
    if (merged.seen === undefined && SEEN_ENABLED === false) merged.seen = false;
    return merged;
  }, [baseParams]);
  const cacheKey = useMemo(() => `${segmentKey}|${JSON.stringify(params)}`, [segmentKey, params]);

  const fetchPage = useMemo(() => makePageFetcher(segmentKey, params), [segmentKey, params]);

  // abort handling
  const abortRef = useRef(null);
  const cancelInFlight = () => {
    abortRef.current?.abort?.();
    abortRef.current = null;
  };

  const load = useCallback(
    async (targetPage = 1, mode = "append") => {
      if (loading) return;
      setLoading(true);
      setError(null);

      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const { items: newItems, hasMore: more } = await fetchPage(targetPage, controller);
        setItems((prev) => (mode === "replace" ? newItems : [...prev, ...newItems]));
        setHasMore(Boolean(more));
        setPage(targetPage);

        if (mode === "replace") {
          memoryCache.set(cacheKey, { items: newItems, page: targetPage, hasMore: Boolean(more), ts: Date.now() });
        }
      } catch (e) {
        setError(e);
        warn("useSegments", "Load failed", e?.message || e);
      } finally {
        setLoading(false);
        abortRef.current = null;
      }
    },
    [fetchPage, loading, cacheKey]
  );

  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      await load(1, "replace");
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const loadMore = useCallback(async () => {
    if (loading || !hasMore) return;
    await load(page + 1, "append");
  }, [loading, hasMore, page, load]);

  // initial + deps change
  useEffect(() => {
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      setItems(cached.items);
      setPage(cached.page);
      setHasMore(cached.hasMore);
    } else {
      setItems([]);
      setPage(1);
      setHasMore(true);
    }
    setError(null);
    // Only hit the network if the cache is stale or missing. Fresh cache means
    // remounts (e.g. swiping back to a recent screen) render instantly with
    // zero requests. (Changed 2026-08: previously every mount refetched.)
    if (!isFresh(cached)) {
      reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  // cleanup
  useEffect(() => cancelInFlight, []);

  return { items, page, hasMore, loading, refreshing, error, reload, loadMore };
}

export default useSegments;