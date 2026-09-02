// src/components/SegmentPager.js
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  RefreshControl,
  Image as RNImage,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import PagerView from "react-native-pager-view";
import useSegmentList from "../hooks/useSegments";
import { useFeedMode } from "../context/FeedMode";
import { log } from "../utils/logger";
import { emitDt } from "../utils/perfBus";
import { setVerticalDragging } from "../utils/gestureBus";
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

  // Read BEFORE mergedBaseParams below: that useMemo runs during this render and
  // referencing savedMode before its const declaration would throw.
  const { saved: savedMode } = useFeedMode();

  const mergedBaseParams = useMemo(
    // `saved` comes from context rather than props: the six Screen files between
    // TabPager and here are passthroughs, and threading one boolean would mean
    // editing eight files. useSegments strips it before any request.
    () => ({
      ...(baseParams || {}),
      ...(category ? { category } : {}),
      ...(savedMode ? { saved: true } : {}),
    }),
    [baseParams, category, savedMode]
  );

  // v1 contract (2B): plain params — the legacy wrapper object and the dead
  // viewability callback are gone (audit A5/A7).
  const { items, loading, settled, stale, error, reload, loadMore } =
    useSegmentList(segmentKey, mergedBaseParams);

  const pagerRef = useRef(null);
  const [index, setIndex] = useState(0);
  // WINDOWED RENDERING (2026-08-26). PagerView is not virtualized: data.map
  // mounts EVERY card at once, so a 20-item segment built 20 full-screen cards
  // (each choosing images, laying out text) before first interaction.
  // Measured: segments with 1-3 items mounted in 11-46ms; News and Tell Me Why
  // with 20 items took 447-539ms of pure render on a warm cache — that gap WAS
  // the "not perfect" horizontal feel. Only pages within offscreenLimit+1 of
  // the current position render their card now; the rest are empty shells of
  // the right height that fill in as the reader approaches. One page per swipe
  // + a 3-4 page window means a shell can never reach the screen unfilled.
  // Once rendered, a card stays rendered (back-swipes never regress and memory
  // never exceeds the old render-everything behaviour); the set resets when
  // the data array itself is replaced.
  const renderedRef = useRef(new Set());

  // NO gesture-handler wrapper here (2026-09-02). The Native handler that
  // briefly lived on this pager was cancelling TabPager's horizontal detector
  // AT TOUCH-DOWN (began→died in 1ms, sixteen times in the measurement log) —
  // its one-sided "simultaneous" declaration was not honoured. The detector
  // now manages its own activation up in TabPager; this pager scrolls as a
  // plain native view and is cancelled only when a decisively FLAT swipe
  // activates the detector, which is correct.
  const [localItems, setLocalItems] = useState([]);
  const [pagerKey, setPagerKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // The white overlay (overlayAnim) that lived here is GONE (2026-08-25). It
  // was the loading indicator from before the skeleton worked: a full-screen
  // white sheet shown whenever `loading` was true — for ANY reason. That
  // included pull-to-refresh and every loadMore near the end of a segment, so
  // readers got a white flash over content mid-scroll. It would also have
  // painted over disk-hydrated content during the silent background refresh,
  // defeating stale-while-revalidate entirely. The `settled` skeleton now owns
  // the only genuinely-empty state; nothing may cover content that exists.

  const data = useMemo(
    () => (localItems.length ? localItems : items || []),
    [items, localItems]
  );
  useEffect(() => {
    renderedRef.current = new Set();
  }, [data]);

  // (The freeze channel that briefly lived here is gone — the claim-as-trigger
  // design in TabPager needs nothing from this pager. See gestureBus.js.)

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

    // Tell the horizontal pager to stand down while a finger is dragging
    // vertically (and only then — settling means the finger is up, and the
    // next touch is a new gesture that must be free to go either way).
    setVerticalDragging(state === "dragging");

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

  // If this pager unmounts mid-drag (segment hidden, data replaced), release
  // the horizontal lock — the axis must never stay frozen.
  useEffect(() => () => setVerticalDragging(false), []);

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

  // Was `loading && !items`, which never fired: items initialises to [] and an
  // empty array is truthy, so this guard was dead from the day it was written.
  // `settled` is the real question — has this segment+category answered yet.
  // Layer 3 refinement: skeleton ONLY when there is also nothing to show. A
  // filter switch keeps the previous cards on screen (dimmed below), so an
  // unsettled key with kept content must render the content, not a skeleton.
  if (!settled && data.length === 0) return <SkeletonList />;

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

  // `settled` is redundant with the early return above, and deliberately kept:
  // this line is the one that painted "Nothing to show" over a segment that had
  // not been asked for yet, and it should not depend on a guard 30 lines up
  // staying where it is.
  const isEmpty = settled && !loading && data.length === 0;

  // OFFLINE STATE (REGRESSION 9, fixed 2026-08-29). An empty screen EXPLAINED
  // BY A FAILURE must not claim the section is empty — "pull down to refresh"
  // is exactly the wrong advice when the network is the problem. Three
  // deliberate boundaries: content-on-screen with a failed background refresh
  // stays silent (never interrupt a reader over machinery); saved mode is
  // excluded (bookmarks are local — a network error there is another bug and
  // must stay visible as one); the copy admits both dead-WiFi and dead-server,
  // because from the phone they are indistinguishable and the honest claim is
  // "couldn't reach", not a diagnosis.
  if (isEmpty && error && !savedMode) {
    return (
      <View style={styles.emptyRoot}>
        <MaterialCommunityIcons name="wifi-off" size={44} color="#c7c7c7" />
        <Text style={styles.emptyTitle}>Can't connect</Text>
        <Text style={styles.emptySub}>
          We couldn't reach the server. Check your connection and try again.
        </Text>
        <TouchableOpacity
          style={[styles.retryBtn, loading && { opacity: 0.5 }]}
          disabled={loading}
          onPress={reload}
          accessibilityRole="button"
          accessibilityLabel="Retry loading content"
        >
          <Text style={styles.retryText}>{loading ? "Trying…" : "Try again"}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (isEmpty) {
    return (
      <View style={styles.emptyRoot}>
        <MaterialCommunityIcons
          name={savedMode ? "bookmark-outline" : "text-search"}
          size={44}
          color="#c7c7c7"
        />
        <Text style={styles.emptyTitle}>
          {savedMode ? "Nothing saved here yet" : "Nothing to show"}
        </Text>
        <Text style={styles.emptySub}>
          {savedMode
            ? "Tap the bookmark icon on an article to save it, and it will appear here."
            : category
            ? `No articles in ${category} for this section. Swipe to another section, or clear the filter.`
            : "No articles in this section yet. Pull down to refresh."}
        </Text>
      </View>
    );
  }

  return (
    // Option B (owner decision 2026-08-26): while `stale` is true the previous
    // filter's cards are visibly dimmed AND touch-dead — a reader can never
    // act on content that belongs to the filter they just left. On the warm
    // path the swap is same-frame and this state never gets a frame to paint.
    <View
      pointerEvents={stale ? "none" : "auto"}
      style={{
        flex: 1,
        paddingTop: TOP_SAFE_PAD,
        backgroundColor: "#fff",
        opacity: stale ? 0.6 : 1,
      }}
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
        }}
        onPageScrollStateChanged={onStateChange}
      >
        {data.map((item, i) => {
          const near = Math.abs(i - index) <= offscreenLimit + 1;
          if (near) renderedRef.current.add(i);
          const shouldRender = near || renderedRef.current.has(i);
          return (
            <View
              key={String(item._id || item.id || i)}
              style={{ height: usableHeight, width: "100%" }}
            >
              {!shouldRender ? null : i === 0 ? (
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
          );
        })}
      </PagerView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Shown whenever a segment resolves to zero items — an empty saved list, or a
  // category filter with no matches here. Before this, the skeleton simply never
  // faded and the screen looked stuck.
  emptyRoot: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    gap: 10,
  },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: "#111", marginTop: 4 },
  emptySub: { fontSize: 14, lineHeight: 21, color: "#6B7280", textAlign: "center" },
  retryBtn: {
    marginTop: 20,
    paddingVertical: 10,
    paddingHorizontal: 28,
    borderRadius: 22,
    backgroundColor: "#111827",
  },
  retryText: { color: "#fff", fontSize: 15, fontWeight: "600" },

});
