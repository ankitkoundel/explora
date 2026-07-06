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

// ---------- categories: fetch fastest ----------
export async function fetchCategories() {
  const endpoints = [
    "/api/category/list",
    "/api/categories/list",
    "/api/category/all",
  ];

  const started = Date.now();

  const attempts = endpoints.map(async (url) => {
    const res = await client.get(url);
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
    const sorted = items.filter(Boolean).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    if (!sorted.length) throw new Error("Empty categories");
    return { url, items: sorted };
  });

  try {
    const { url, items } = await Promise.any(attempts);
    log("useSegments", `Categories via ${url} in ${Date.now() - started}ms -> ${items.length}`);
    return items;
  } catch (e) {
    warn("useSegments", "Categories failed (all attempts)", e?.message);
    return [];
  }
}

// ---------- segments list ----------
export async function fetchSegments() {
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
  log("useSegments", `Segments in ${Date.now() - t0}ms -> ${list.length}`);
  return list;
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

// Expose a programmatic preloader to seed cache without mounting UI
export async function preloadSegment(segmentKey, baseParams = {}) {
  const params = { ...baseParams };
  if (params.seen === undefined && SEEN_ENABLED === false) params.seen = false;

  const cacheKey = `${segmentKey}|${JSON.stringify(params)}`;
  // If we already have a fresh page1, skip
  if (memoryCache.get(cacheKey)?.items?.length) {
    log("useSegments", `Preload skipped (cached) -> ${segmentKey}`);
    return;
  }
  try {
    const fetchPage = makePageFetcher(segmentKey, params);
    const { items, hasMore } = await fetchPage(1);
    memoryCache.set(cacheKey, { items, page: 1, hasMore: Boolean(hasMore), ts: Date.now() });
    log("useSegments", `Preloaded -> ${segmentKey} (${items.length})`);
  } catch (e) {
    // silent fail — prefetch is best-effort
    warn("useSegments", `Preload failed -> ${segmentKey}`, e?.message);
  }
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
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  // cleanup
  useEffect(() => cancelInFlight, []);

  return { items, page, hasMore, loading, refreshing, error, reload, loadMore };
}

export default useSegments;
