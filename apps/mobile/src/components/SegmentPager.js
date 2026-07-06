// src/components/SegmentPager.js
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Platform,
  RefreshControl,
  Image as RNImage,
  ScrollView,
  StatusBar,
  StyleSheet,
  useWindowDimensions,
  View
} from "react-native";
import PagerView from "react-native-pager-view";
import useSegmentList from "../hooks/useSegments";
import { log } from "../utils/logger";
import { emitDt } from "../utils/perfBus";
import ItemCard from "./ItemCard";
import SkeletonList from "./SkeletonList";

const USAGE_TOTAL = "usage:total";
const USAGE_SEG = (k) => `usage:seg:${k}`;

const TOP_SAFE_PAD =
  Platform.OS === "android"
    ? Math.max(StatusBar.currentHeight ?? 24, 24)
    : 24;

async function incUsage(segKey) {
  try {
    const [tRaw, sRaw] = await Promise.all([
      AsyncStorage.getItem(USAGE_TOTAL),
      AsyncStorage.getItem(USAGE_SEG(segKey)),
    ]);
    const t = (parseInt(tRaw || "0", 10) || 0) + 1;
    const s = (parseInt(sRaw || "0", 10) || 0) + 1;
    await Promise.all([
      AsyncStorage.setItem(USAGE_TOTAL, String(t)),
      AsyncStorage.setItem(USAGE_SEG(segKey), String(s)),
    ]);
  } catch {}
}

export default function SegmentPager({
  segmentKey,
  baseParams,
  category,
  focusItemId,
  onConsumeFocus,
}) {
  const { height } = useWindowDimensions();
  const usableHeight = Math.max(300, height - TOP_SAFE_PAD);
  const pageStyle = useMemo(() => ({ height: usableHeight }), [usableHeight]);

  const mergedBaseParams = useMemo(
    () => ({ ...(baseParams || {}), ...(category ? { category } : {}) }),
    [baseParams, category]
  );

  const {
    items,
    loading,
    error,
    reload,
    onViewableItemsChanged,
    loadMore,
  } = useSegmentList(segmentKey, { baseParams: mergedBaseParams });

  const pagerRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [localItems, setLocalItems] = useState([]);
  const [pagerKey, setPagerKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const overlayAnim = useRef(new Animated.Value(1)).current;

useEffect(() => {
  if (!loading && items && items.length > 0) {
    Animated.timing(overlayAnim, {
      toValue: 0,
      duration: 400,
      useNativeDriver: true,
    }).start();
  } else {
    overlayAnim.setValue(1);
  }
}, [loading, items]);

  const data = useMemo(
    () => (localItems.length ? localItems : items || []),
    [items, localItems]
  );

  // shuffle util
  const shuffleArray = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};
  const baseOffscreen = useMemo(() => {
    const cfg = Number(EXTRA?.PERF_OFFSCREEN_LIMIT);
    if (Number.isFinite(cfg) && cfg > 0 && cfg <= 5) return cfg;
    const base = Platform.OS === "ios" ? 3 : 2;
    return height >= 800 ? 3 : base;
  }, [height]);

  const [offscreenLimit, setOffscreenLimit] = useState(baseOffscreen);
  useEffect(() => {
    setOffscreenLimit(baseOffscreen);
    log("SegPager", "Base offscreenPageLimit", { base: baseOffscreen });
  }, [baseOffscreen]);

  const ADAPTIVE = (EXTRA?.PERF_ADAPTIVE ?? true) !== false;

  const dtBuf = useRef({ arr: [], lastAvg: 0, cooldown: 0 });
  const pushDt = (dt) => {
    const s = dtBuf.current;
    if (!Number.isFinite(dt) || dt < 60 || dt > 1200) return;
    s.arr.push(dt);
    if (s.arr.length > 40) s.arr.shift();
    const avg = Math.round(s.arr.reduce((a, b) => a + b, 0) / s.arr.length);
    s.lastAvg = avg;
    if (s.cooldown > 0) s.cooldown -= 1;

    if (!ADAPTIVE || s.arr.length < 10 || s.cooldown > 0) return;

    if (avg > 320 && offscreenLimit < 4 && height >= 900) {
      setOffscreenLimit(4);
      s.cooldown = 6;
      log("SegPager", "Adaptive bump → 4", { avg, height });
    } else if (avg > 260 && offscreenLimit < 3) {
      setOffscreenLimit(3);
      s.cooldown = 6;
      log("SegPager", "Adaptive bump → 3", { avg });
    }
    if (avg < 190 && offscreenLimit > 2) {
      setOffscreenLimit(2);
      s.cooldown = 6;
      log("SegPager", "Adaptive relax → 2", { avg });
    }
  };

  const getUrlsForItem = (it) => {
    if (!it) return [];
    const arr = Array.isArray(it.images) ? it.images : [];
    const single =
      it?.imageUrl || it?.image || (Array.isArray(it?.images) ? it.images[0] : null);
    const urls = arr.length ? arr : [single].filter(Boolean);
    return urls
      .filter((u) => typeof u === "string")
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));
  };

  // prefetch warm cards
  useEffect(() => {
    if (!data.length) return;
    const warmCards = Math.min(8, 4 + offscreenLimit * 2);
    const warm = data.slice(0, warmCards);
    const maxUrls = 6 + offscreenLimit * 3;
    const urls = warm.flatMap(getUrlsForItem).slice(0, maxUrls);
    if (urls.length) {
      log("SegPager", "Warm prefetch", {
        cards: warmCards,
        urls: urls.length,
        offscreenLimit,
      });
      urls.forEach((u) => RNImage.prefetch(u).catch(() => {}));
    }
  }, [data, offscreenLimit]);

  // prefetch neighbors
  useEffect(() => {
    if (!data.length) return;
    const lookAhead = Math.min(2, Math.max(1, offscreenLimit - 1));
    const urls = [
      ...getUrlsForItem(data[index + 1]),
      ...(lookAhead >= 2 ? getUrlsForItem(data[index + 2]) : []),
      ...getUrlsForItem(data[index - 1]),
    ].slice(0, 4 + (lookAhead - 1));
    if (urls.length) {
      log("SegPager", "Prefetch neighbors", {
        count: urls.length,
        index,
        lookAhead,
        offscreenLimit,
      });
      urls.forEach((u) => RNImage.prefetch(u).catch(() => {}));
    }
  }, [index, data, offscreenLimit]);

  const lastState = useRef("idle");
  const t0 = useRef(0);
  const onStateChange = (e) => {
    const state = e.nativeEvent.pageScrollState;
    if (state === lastState.current) return;

    if (state === "dragging") {
      t0.current = Date.now();
      log("SegPager", "beginDrag", { idx: index, ts: t0.current, offscreenLimit });
    } else if (state === "settling") {
      log("SegPager", "settling", { idx: index });
    } else if (state === "idle") {
      const dt = Date.now() - (t0.current || Date.now());
      log("SegPager", "momentumEnd", { idx: index, dt, offscreenLimit });
      incUsage(segmentKey);
      if (__DEV__) emitDt(dt);
      pushDt(dt);
    }
    lastState.current = state;
  };

  // focusItemId seek logic...
  const seekState = useRef({ target: null, tries: 0, lastLen: 0, done: false });
  useEffect(() => {
    if (!focusItemId) return;
    seekState.current = {
      target: String(focusItemId),
      tries: 0,
      lastLen: 0,
      done: false,
    };
  }, [focusItemId]);

  useEffect(() => {
    const s = seekState.current;
    if (!s.target || s.done) return;

    const idx = data.findIndex(
      (it) => String(it?._id || it?.id) === s.target
    );

    if (idx >= 0) {
      const p = pagerRef.current;
      if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(idx);
      else p?.setPage?.(idx);
      setIndex(idx);
      s.done = true;
      log("SegPager", "jumpToId", {
        seg: segmentKey,
        focusItemId: s.target,
        idx,
        total: data.length,
      });
      try {
        onConsumeFocus?.();
      } catch {}
      return;
    }

    if (s.tries >= 6) {
      s.done = true;
      log("SegPager", "jumpToId not found after tries", {
        seg: segmentKey,
        focusItemId: s.target,
        total: data.length,
      });
      try {
        onConsumeFocus?.();
      } catch {}
      return;
    }

    if (data.length > s.lastLen) {
      s.lastLen = data.length;
      s.tries += 1;
      try {
        log("SegPager", "seek loadMore()", {
          try: s.tries,
          len: data.length,
          seg: segmentKey,
        });
        loadMore?.();
      } catch {}
    }
  }, [data, segmentKey, onConsumeFocus, loadMore]);

  if (loading && !items) return <SkeletonList />;

  const handleRefresh = async () => {
  console.log(
    "[QuickRead][PullRefresh] " +
      new Date().toISOString() +
      ` — Manual pull-to-refresh ${segmentKey}`
  );
  setIsRefreshing(true);
  try {
    if (segmentKey === "news") {
      await reload();
    } else {
      setLocalItems(shuffleArray(items));
    }
    // Force PagerView remount so it always starts at page 0
    setPagerKey((k) => k + 1);
    setIndex(0);
    console.log(
      "[QuickRead][PullRefresh] " +
        new Date().toISOString() +
        ` — Forced PagerView reset for ${segmentKey}`
    );
  } catch (err) {
    console.log(
      "[QuickRead][PullRefresh] " +
        new Date().toISOString() +
        ` — Error:`,
      err
    );
  } finally {
    setIsRefreshing(false);
  }
  };

  return (
    <View
      style={{ flex: 1, paddingTop: TOP_SAFE_PAD, backgroundColor: "#fff" }}
    >
      <PagerView
        key={pagerKey}
        ref={pagerRef}
        style={{ flex: 1 }}
        initialPage={0}
        orientation="vertical"
        offscreenPageLimit={offscreenLimit}
        onPageSelected={(e) => {
          const i = e.nativeEvent.position;
          setIndex(i);

          const curr = data[i];
          log("SegPager", `Page ${i + 1}/${data.length} for ${segmentKey}`, {
            id: curr?._id || curr?.id,
            category: category || "ALL",
            offscreenLimit,
          });

          if (i >= data.length - 3) {
            try {
              loadMore?.();
            } catch {}
          }
          try {
            onViewableItemsChanged?.({ viewableItems: [{ item: curr }] });
          } catch {}
        }}
        onPageScrollStateChanged={onStateChange}
      >
        {data.map((item, i) => (
          <View
            key={String(item._id || item.id || i)}
            style={{ height: usableHeight, width: "100%" }}
          >
            {i === 0 ? (
              <ScrollView
                style={{ flex: 1 }}
                refreshControl={
                  <RefreshControl
                    refreshing={isRefreshing}
                    onRefresh={handleRefresh}
                    tintColor="#000000"
                    colors={['#000000']}
                    progressBackgroundColor="#ffffff"
                  />
                }
              >
                <ItemCard
                  item={item}
                  segmentKey={segmentKey}
                  style={pageStyle}
                />
              </ScrollView>
            ) : (
              <ItemCard item={item} segmentKey={segmentKey} style={pageStyle} />
            )}
          </View>
        ))}
      </PagerView>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: "#fff", opacity: overlayAnim },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
});
