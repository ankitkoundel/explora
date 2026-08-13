// Frontend/src/context/SegmentsContext.js
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from "react";
import client from "../api/client";

const SegmentsContext = createContext();
export const useSegments = () => useContext(SegmentsContext);

// "tell-me-why" -> "Tell Me Why"
const pretty = (s) =>
  String(s || "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

const ENDPOINT = "/api/segment/enabled"; // base URL lives in api/client.js

export const SegmentsProvider = ({ children }) => {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);

  const normalize = (arr) =>
    (Array.isArray(arr) ? arr : []).map((s) => {
      const computedLabel =
        (s && typeof s.effectiveLabel === "string" && s.effectiveLabel.trim()) ||
        (s && typeof s.label === "string" && s.label.trim()) ||
        pretty(s?.segment);
      return { ...s, computedLabel };
    });

  const fetchSegments = useCallback(async () => {
    let cancelled = false;
    setLoading(true);
    try {
      const res = await client.get(ENDPOINT);
      if (cancelled) return;
      setList(normalize(res.data));
    } catch (err) {
      if (!cancelled) {
        console.error("[SegmentsContext] fetch error:", err?.message || err);
        setList([]);
      }
    } finally {
      if (!cancelled) setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const cleanup = fetchSegments();
    return () => {
      // if fetchSegments returns a cleanup (it does), call it
      if (typeof cleanup === "function") cleanup();
    };
  }, [fetchSegments]);

  const byKey = useMemo(() => {
    const map = Object.create(null);
    for (const s of list) map[s.segment] = s;
    return map;
  }, [list]);

  const labelFor = useCallback(
    (key) => (byKey[key]?.computedLabel ? byKey[key].computedLabel : pretty(key)),
    [byKey]
  );

  const refetch = useCallback(() => {
    fetchSegments();
  }, [fetchSegments]);

  return (
    <SegmentsContext.Provider value={{ list, loading, labelFor, refetch, byKey }}>
      {children}
    </SegmentsContext.Provider>
  );
};
