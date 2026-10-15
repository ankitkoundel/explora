// src/components/SegmentPager.js
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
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
import useSegmentList, { hasUnseenElsewhere, markSectionFinished } from "../hooks/useSegments";
import { markSeen } from "../utils/seen";
import { subscribeActiveSegment } from "../utils/activeSegment";
import { recordImpression, requestAd, revealAd, withdrawAd } from "../utils/adStore";
import { noteSwipe } from "../utils/pushStore";
import AdCard from "./AdCard";
import { useFeedMode } from "../context/FeedMode";
import { log } from "../utils/logger";
import { emitDt } from "../utils/perfBus";
import { setVerticalDragging } from "../utils/gestureBus";
import ItemCard from "./ItemCard";
import SkeletonList from "./SkeletonList";

const USAGE_TOTAL = "usage:total";
const USAGE_SEG = (k) => `usage:seg:${k}`;

// Bottom bar colour (TabPager navBar) and card corner radius (ItemCard image,
// AdCard frame): the window cards move in is rounded at all four corners.
const BAR_BLACK = "#000";
const CARD_CORNER = 12;
// Gap between the section tabs and the card window. It used to be inside every
// card (8 px white strip on top) and moved with the card when dragged.
const WINDOW_TOP_GAP = 8;
const TOP_SAFE_PAD =
  Platform.OS === "android"
    ? Math.max(StatusBar.currentHeight ?? 24, 24)
    : 24;

// SEEN GOES TO THE BACK (owner decision 2026-10-02). A card counts as seen once
// the reader has stayed on it this long in the section on screen — a quick
// flick past does not count. Ordering itself lives in the feed hook.
const SEEN_DWELL_MS = 1500;

// "Caught up" toast (owner wording). Shown EVERY time the reader arrives at the
// end of a section moving forward — owner decision 2026-10-03, after testing a
// once-per-session version.
const TOAST_MS = 3000;
const TOAST_TEXT = {
  section: {
    title: "This one's finished! 🐒",
    sub: "Swipe sideways for more to explore. Stay curious.",
  },
  everything: {
    title: "You've read everything! 🐒",
    sub: "Time to rest your eyes. We'll have more soon.",
  },
};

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
  const { items, tailStart, hasMore, loading, settled, stale, error, reload, loadMore } =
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
  const [isRefreshing, setIsRefreshing] = useState(false);
  // The white overlay (overlayAnim) that lived here is GONE (2026-08-25). It
  // was the loading indicator from before the skeleton worked: a full-screen
  // white sheet shown whenever `loading` was true — for ANY reason. That
  // included pull-to-refresh and every loadMore near the end of a segment, so
  // readers got a white flash over content mid-scroll. It would also have
  // painted over disk-hydrated content during the silent background refresh,
  // defeating stale-while-revalidate entirely. The `settled` skeleton now owns
  // the only genuinely-empty state; nothing may cover content that exists.

  // `data` is the hook's items, full stop (2026-09-09). A per-screen local
  // shuffle used to shadow it for every section except News; it fetched
  // nothing and lived only in this screen, so leaving the section far enough
  // for it to unmount brought the cache's original order back. The shuffle
  // now lives in the hook and is applied to the fetched list before caching
  // (see handleRefresh).
  const data = useMemo(() => items || [], [items]);

  // ---- Sold ads as cards (feature/ads, session 3) -------------------------
  // The PAGER draws `rows`: the content cards (`data`) with ad cards slotted
  // in after some of them. Everything that counts positions in the CONTENT —
  // seen marking, the seen tail, the caught-up toast, load-more, search
  // jump-to-card, prefetch — keeps working on `data` through each row's `ci`
  // (content index); only the pager position `index` and the render window
  // are in rows. An ad row is placed directly after the card the reader is
  // on (rows after the reader shift, the reader does not), so the next swipe
  // reveals it. Unseen placed ads are withdrawn when the section goes off
  // screen or its list is re-laid from the top; seen ones stay where they are
  // (removing a row behind the reader would move the reader).
  const [adRows, setAdRows] = useState([]); // [{ afterId, entry, revealed }]
  const adRowsRef = useRef(adRows);
  adRowsRef.current = adRows;
  const idOfItem = (it) => String(it?._id || it?.id || "");
  const firstIdRef = useRef(null);
  useEffect(() => {
    const first = data.length ? idOfItem(data[0]) : null;
    const prev = adRowsRef.current;
    if (prev.length) {
      const relaid = firstIdRef.current !== null && first !== firstIdRef.current;
      const ids = new Set(data.map(idOfItem));
      const keep = relaid ? [] : prev.filter((r) => ids.has(r.afterId));
      prev.forEach((r) => !keep.includes(r) && !r.revealed && withdrawAd(r.entry));
      if (keep.length !== prev.length) setAdRows(keep);
    }
    firstIdRef.current = first;
  }, [data]);
  useEffect(() => () => adRowsRef.current.forEach((r) => !r.revealed && withdrawAd(r.entry)), []);
  const rows = useMemo(() => {
    if (!adRows.length) return data.map((item, ci) => ({ kind: "item", item, ci }));
    const after = new Map();
    for (const r of adRows) after.set(r.afterId, [...(after.get(r.afterId) || []), r]);
    const out = [];
    data.forEach((item, ci) => {
      out.push({ kind: "item", item, ci });
      for (const r of after.get(idOfItem(item)) || []) out.push({ kind: "ad", adRow: r, ci });
    });
    return out;
  }, [data, adRows]);
  // Content index of the pager position (an ad row maps to the card before it).
  const ci = rows[index]?.ci ?? Math.min(index, Math.max(0, data.length - 1));
  const adImpressionTimer = useRef(null);
  // True only between a finger starting a drag on THIS pager and the page it
  // lands on. PagerView also fires onPageSelected when a section mounts (every
  // neighbour section, at app start) and for search jumps; those are not the
  // reader moving through cards and must not count toward ads (owner test
  // 2026-10-06: an ad was placed in News, a neighbour, from mount events alone,
  // and appeared after one swipe).
  const swipeArrivalRef = useRef(false);
  // Height the pager is actually given on screen. Cards are laid out at
  // `usableHeight`, which runs under the app's bottom bar (and the phone's own
  // navigation bar); an ad card is a clean framed image/video whose bottom
  // corners and speaker button must show, so it is told how much to keep clear
  // (owner test 2026-10-06: corners hidden, speaker half cut with a fixed 68 px).
  const [viewportH, setViewportH] = useState(0);
  // Flush with the bottom bar (owner, 2026-10-06: no strip between card and bar).
  // Article cards get the same number (2026-10-14, feature/play-compliance): a
  // News card fits its whole summary into the part of the card the reader can
  // see, so it must know how much of it sits under the bars (ItemCard
  // fit-to-card).
  const adBottomGap = viewportH ? Math.max(0, usableHeight - (viewportH - TOP_SAFE_PAD - WINDOW_TOP_GAP)) : 108;
  // ROUNDED VIEWING WINDOW (owner, 2026-10-07). Cards move inside a window
  // rounded at all four corners — white behind the top corners (under the
  // section tabs), black behind the bottom ones (the bottom bar). A card
  // dragged up or down slides under a rounded edge, never a square one, and
  // every card, article or ad, in every section, rounds into the bar. A first
  // version rounded each card's own bottom; that looked right at rest but
  // showed square-vs-rounded corners mid-drag (owner test, same day).
  const slotStyle = useMemo(() => ({ height: usableHeight, width: "100%" }), [usableHeight]);
  useEffect(() => () => clearTimeout(adImpressionTimer.current), []);

  useEffect(() => {
    renderedRef.current = new Set();
  }, [rows]);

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
      ...getUrlsForItem(data[ci + 1]),
      ...(lookAhead >= 2 ? getUrlsForItem(data[ci + 2]) : []),
      ...getUrlsForItem(data[ci - 1]),
    ].slice(0, 4 + (lookAhead - 1));
    if (urls.length) {
      log("SegPager", "Prefetch neighbors", {
        count: urls.length,
        index: ci,
        lookAhead,
        offscreenLimit,
      });
      urls.forEach((u) => RNImage.prefetch(u).catch(() => {}));
    }
  }, [ci, data, offscreenLimit]);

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
      swipeArrivalRef.current = true;
      t0.current = Date.now();
      log("SegPager", "beginDrag", { idx: index, ts: t0.current, offscreenLimit });
    } else if (state === "settling") {
      log("SegPager", "settling", { idx: index });
    } else if (state === "idle") {
      swipeArrivalRef.current = false;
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

  // ---- Seen marking -------------------------------------------------------
  // Only the section ON SCREEN marks cards: neighbours are mounted too and sit
  // on their card 0 unseen. Refs + an imperative timer, so becoming active or
  // inactive never re-renders this pager (see utils/activeSegment).
  const activeRef = useRef(false);
  const seenTimerRef = useRef(null);
  const liveRef = useRef({ rows: [], index: 0, savedMode: false, stale: false });
  liveRef.current = { rows, index, savedMode, stale };
  const armSeenTimer = useCallback(() => {
    clearTimeout(seenTimerRef.current);
    const { rows: rs, index: i, savedMode: sm, stale: st } = liveRef.current;
    if (!activeRef.current || sm || st) return;
    const row = rs[i];
    if (!row || row.kind !== "item") return; // ad cards are never "seen" content
    const id = String(row.item?._id || row.item?.id || "");
    if (!id) return;
    seenTimerRef.current = setTimeout(() => markSeen(segmentKey, id), SEEN_DWELL_MS);
  }, [segmentKey]);
  useEffect(
    () =>
      subscribeActiveSegment((key) => {
        const isActive = key === segmentKey;
        if (isActive === activeRef.current) return;
        activeRef.current = isActive;
        armSeenTimer();
        if (!isActive) {
          // Leaving the section: placed ads not yet reached are withdrawn so
          // another section may get one. They are all ahead of the reader
          // (reaching one reveals it), so removing them moves nothing.
          const pend = adRowsRef.current.filter((r) => !r.revealed);
          if (pend.length) {
            pend.forEach((r) => withdrawAd(r.entry));
            setAdRows((prev) => prev.filter((r) => r.revealed));
          }
        }
      }),
    [segmentKey, armSeenTimer]
  );
  useEffect(() => {
    armSeenTimer();
  }, [index, rows, savedMode, stale, armSeenTimer]);
  useEffect(() => () => clearTimeout(seenTimerRef.current), []);

  // ---- Caught-up toast ----------------------------------------------------
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((kind) => {
    setToast(TOAST_TEXT[kind]);
    clearTimeout(toastTimerRef.current);
    toastOpacity.setValue(0);
    Animated.timing(toastOpacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    toastTimerRef.current = setTimeout(() => {
      Animated.timing(toastOpacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(
        () => setToast(null)
      );
    }, TOAST_MS);
  }, [toastOpacity]);
  useEffect(() => () => clearTimeout(toastTimerRef.current), []);
  // Called on every page change with the page the reader came from. The END of
  // a section is the first seen card (where the reruns begin) or, when there is
  // no seen tail, the last card. The toast fires each time the reader ARRIVES
  // there moving forward — swiping back up and down again shows it again.
  // While more pages exist, loadMore (triggered before the tail, below) slots
  // new unseen cards in first, so the toast never fires early.
  const prevIndexRef = useRef(0);
  // Content indices. Returns true when the toast fired (no ad is placed then).
  const maybeToast = (i, prev) => {
    if (savedMode || stale || hasMore || data.length < 2) return false;
    const end = tailStart > 0 && tailStart < data.length ? tailStart : data.length - 1;
    if (!(prev < end && i >= end)) return false;
    markSectionFinished(segmentKey);
    showToast(hasUnseenElsewhere(segmentKey) ? "section" : "everything");
    return true;
  };

  // focusItemId seek logic...
  const seekState = useRef({ target: null, tries: 0, lastLen: 0, done: false, guardUntil: 0 });
  // After a jump, hold the target for a moment. A section mounted by the jump
  // reports its native initial page (0) AFTER our jump and threw the reader
  // back to the first card; a list refresh can do the same (owner test
  // 2026-10-10: "Why do seasons happen?" landed on "airplanes"). While the
  // guard lasts, any page change the reader did not swipe is corrected.
  const JUMP_GUARD_MS = 2500;
  const targetRow = () => {
    const s = seekState.current;
    if (!s.target) return -1;
    const ci = data.findIndex((it) => String(it?._id || it?.id) === s.target);
    return ci < 0 ? -1 : rows.findIndex((r) => r.kind === "item" && r.ci === ci);
  };
  useEffect(() => {
    if (!focusItemId) return;
    seekState.current = {
      target: String(focusItemId),
      tries: 0,
      lastLen: 0,
      done: false,
      guardUntil: 0,
    };
  }, [focusItemId]);

  useEffect(() => {
    const s = seekState.current;
    if (!s.target) return;
    if (s.done) {
      // Guard: the list changed under a fresh jump — put the reader back.
      if (Date.now() < s.guardUntil) {
        const r = targetRow();
        if (r >= 0 && r !== index) {
          const p = pagerRef.current;
          if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(r);
          else p?.setPage?.(r);
          setIndex(r);
          log("SegPager", "jumpToId re-applied (list changed)", { seg: segmentKey, row: r });
        }
      }
      return;
    }

    const idx = data.findIndex(
      (it) => String(it?._id || it?.id) === s.target
    );

    if (idx >= 0) {
      const rowIdx = Math.max(0, rows.findIndex((r) => r.kind === "item" && r.ci === idx));
      const p = pagerRef.current;
      if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(rowIdx);
      else p?.setPage?.(rowIdx);
      setIndex(rowIdx);
      s.done = true;
      s.guardUntil = Date.now() + JUMP_GUARD_MS;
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
    // focusItemId too: when the target arrives while this section's list is
    // already loaded and unchanged (a notification tap), nothing else would
    // re-run the seek (owner test 2026-10-10: landed on the first card).
  }, [focusItemId, data, rows, segmentKey, onConsumeFocus, loadMore]);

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
  // No "back to card one" step any more (REGRESSION 14, 2026-09-09). Pull-to-
  // refresh only exists on card one, so the reader IS on page 0; and with the
  // pager slots keyed by position (see the render below) a refresh never
  // moves a native view, so the pager stays on page 0 by itself. The old
  // `key` bump rebuilt the whole pager (image blink); the interim ref-based
  // "go to 0" lost to the native pager following a moved view.
  try {
    // Every section refetches so newly added articles can appear. News keeps
    // the server's newest-first order; every other section is timeless, so a
    // pull there gives a FRESH LIST — the hook shuffles the fetched page and
    // caches that order, so it sticks when the reader leaves and comes back
    // (the old per-screen shuffle neither fetched nor survived a remount).
    await reload({ shuffle: segmentKey !== "news" });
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
      onLayout={(e) => setViewportH(e.nativeEvent.layout.height)}
      style={{
        flex: 1,
        paddingTop: TOP_SAFE_PAD,
        backgroundColor: "#fff",
        opacity: stale ? 0.6 : 1,
      }}
    >
      {/* Black behind the window's two bottom corners (the bottom bar's colour). */}
      <View pointerEvents="none" style={styles.barUnderlay} />
      <View style={styles.cardWindow}>
      <PagerView
        ref={pagerRef}
        style={{ flex: 1 }}
        initialPage={0}
        orientation="vertical"
        offscreenPageLimit={offscreenLimit}
        onPageSelected={(e) => {
          const pos = e.nativeEvent.position;
          // Jump guard (see seekState): a page change the reader did not swipe,
          // right after a jump, is the pager undoing it — re-apply the jump.
          if (!swipeArrivalRef.current && Date.now() < seekState.current.guardUntil) {
            const r = targetRow();
            if (r >= 0 && r !== pos) {
              const p = pagerRef.current;
              if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(r);
              else p?.setPage?.(r);
              setIndex(r);
              log("SegPager", "jumpToId re-applied (pager reset)", { seg: segmentKey, from: pos, row: r });
              return;
            }
          }
          setIndex(pos);
          clearTimeout(adImpressionTimer.current);
          const row = rows[pos];

          // On an ad card: it counts for pacing now; an impression after 1 s.
          if (row?.kind === "ad") {
            const r = row.adRow;
            if (!r.revealed) {
              r.revealed = true;
              revealAd(r.entry);
            }
            adImpressionTimer.current = setTimeout(() => recordImpression(r.entry), 1000);
            log("SegPager", `Ad after card ${row.ci + 1} for ${segmentKey}`, { ad: r.entry.ad.id });
            return;
          }

          const i = row ? row.ci : pos; // content index from here on
          const curr = data[i];
          log("SegPager", `Page ${i + 1}/${data.length} for ${segmentKey}`, {
            id: curr?._id || curr?.id,
            category: category || "ALL",
            offscreenLimit,
          });

          // Load more near the end of the list AND before the seen tail, so new
          // unseen cards arrive ahead of any rerun.
          const nearTail = tailStart < data.length && i >= tailStart - 3;
          if (i >= data.length - 3 || nearTail) {
            try {
              loadMore?.({ readerIndex: i });
            } catch {}
          }
          const toastFired = maybeToast(i, prevIndexRef.current);
          prevIndexRef.current = i;

          // Sold ads: every card the reader SWIPES onto counts toward the next
          // ad; when one is due (utils/adStore pacing) it is placed right after
          // this card. Not for mount/search-jump selections, not in saved mode,
          // over a stale list, on the toast arrival, or when an ad already
          // follows this card.
          const swiped = swipeArrivalRef.current;
          swipeArrivalRef.current = false;
          // Notifications: real swipes count toward "ask after N swipes".
          if (swiped && activeRef.current && !savedMode) noteSwipe();
          // Placed up to TWO cards ahead of the one the reader would see it
          // after (lookahead), so an image or video has two swipes to load
          // before it is reached (owner test 2026-10-06: the video ad took
          // time to load when placed only one card ahead). The ad still
          // appears after the same number of cards; the store accounts for
          // the lookahead when deciding it is due.
          if (swiped && activeRef.current && !savedMode && !stale && !toastFired && curr) {
            const lookahead = Math.max(0, Math.min(2, data.length - 1 - i));
            const target = data[i + lookahead];
            const targetId = idOfItem(target);
            const taken = adRowsRef.current.some((r) => r.afterId === targetId);
            if (target && !taken) {
              const entry = requestAd(segmentKey, { lookahead });
              if (entry) {
                setAdRows((prev) => [...prev, { afterId: targetId, entry, revealed: false }]);
              }
            }
          }
        }}
        onPageScrollStateChanged={onStateChange}
      >
        {rows.map((row, i) => {
          const near = Math.abs(i - index) <= offscreenLimit + 1;
          if (near) renderedRef.current.add(i);
          const shouldRender = near || renderedRef.current.has(i);
          if (row.kind === "ad") {
            return (
              <View key={`slot-${i}`} style={slotStyle}>
                {shouldRender ? (
                  <AdCard entry={row.adRow.entry} style={pageStyle} isCurrent={i === index} bottomGap={adBottomGap} />
                ) : null}
              </View>
            );
          }
          const item = row.item;
          // SLOT KEYED BY POSITION, CARD KEYED BY ARTICLE (REGRESSION 14,
          // 2026-09-09). The pager's children used to be keyed by article id,
          // so a pull-to-refresh that reorders the list physically MOVED the
          // native page views — and the native pager followed the view it was
          // showing to its new position (observed: "Page 20/20" right after a
          // pull on card one). With the slot keyed by position nothing moves,
          // the pager simply stays on page 0 and slot 0 re-renders with the
          // new first article. The ItemCard keeps an article-id key so it
          // renews when its article changes (ItemCard holds per-article local
          // state such as the vote) and stays put when it doesn't — a News
          // refresh that returns the same items re-renders nothing and the
          // images never blink. Windowing (renderedRef) is position-based
          // already, so this is the key it always assumed.
          const cardKey = String(item._id || item.id || i);
          return (
            <View key={`slot-${i}`} style={slotStyle}>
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
                    key={cardKey}
                    item={item}
                    segmentKey={segmentKey}
                    style={pageStyle}
                    bottomGap={adBottomGap}
                  />
                </ScrollView>
              ) : (
                <ItemCard key={cardKey} item={item} segmentKey={segmentKey} style={pageStyle} bottomGap={adBottomGap} />
              )}
            </View>
          );
        })}
      </PagerView>
      </View>
      {toast && (
        <Animated.View pointerEvents="none" style={[styles.toast, { opacity: toastOpacity }]}>
          <Text style={styles.toastTitle}>{toast.title}</Text>
          <Text style={styles.toastSub}>{toast.sub}</Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // The window cards move in. Black inside, so the card being uncovered by the
  // native "stack" motion (patches/react-native-pager-view, held behind at 92%
  // and dimmed) sits in a dark frame, as in the owner's Inshorts reference.
  cardWindow: {
    flex: 1,
    marginTop: WINDOW_TOP_GAP,
    overflow: "hidden",
    borderRadius: CARD_CORNER,
    backgroundColor: BAR_BLACK,
  },
  barUnderlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: CARD_CORNER * 2,
    backgroundColor: BAR_BLACK,
  },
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
  // Dark pill reads on both themes and on any card image.
  toast: {
    position: "absolute",
    left: 24,
    right: 24,
    bottom: 96,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: "rgba(17, 24, 39, 0.94)",
    alignItems: "center",
  },
  toastTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  toastSub: { color: "#E5E7EB", fontSize: 13, marginTop: 3, textAlign: "center" },

});
