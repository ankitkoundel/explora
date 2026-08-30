// src/screens/SearchScreen.js
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import PagerView from "react-native-pager-view";
import useSegmentList from "../hooks/useSegments";
import { log } from "../utils/logger";

// ---- top safe pad so header doesn't breach the status bar (Android)
const TOP_SAFE_PAD =
  Platform.OS === "android" ? Math.max(StatusBar.currentHeight ?? 24, 24) : 24;

const DEFAULT_SEGMENTS = [
  { key: "tell-me-why", label: "Tell Me Why" },
  { key: "read-bites", label: "Read Bites" },
  { key: "movie-minute", label: "Movie Minute" },
];

// ---- tiny util
const timeAgo = (iso) => {
  try {
    const d = new Date(iso || Date.now());
    const diff = Math.max(0, Date.now() - d.getTime());
    const m = Math.floor(diff / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  } catch {
    return "";
  }
};

// ---- tongue-in-cheek “no results” lines (10 each)
const QUIPS = {
  "tell-me-why": [
    "We asked ‘why’ about {q}; reality answered ‘because’.",
    "The universe typed ¯\\_(ツ)_/¯ when we mentioned {q}.",
    "No whys for {q}—just vibes.",
    "Science is buffering on {q}…",
    "If there’s an answer to {q}, it’s hiding behind a hypothesis.",
    "Even Google blinked at {q}.",
    "{q}? That question slipped through a wormhole.",
    "Reason saw {q} and took a long lunch.",
    "Plot twist: {q} has no explanatory monologue.",
    "Our curiosity asked about {q}. The void asked, “why you like this?”",
  ],
  "read-bites": [
    "Snack drawer’s empty for {q}—try another flavor.",
    "No nibbles of {q}. Maybe order the entrée.",
    "Chef’s missing the {q} recipe.",
    "Menu says ‘out of {q}’.",
    "We checked the crumbs—no {q}.",
    "Bite-sized facts about {q} are on a diet.",
    "Kitchen’s open; {q} is being dramatic.",
    "All sizzle, no {q}.",
    "That tapas plate of {q} ghosted us.",
    "The buffet skipped the {q} station.",
  ],
  "movie-minute": [
    "Roll camera on {q}… nothing in frame.",
    "Director’s note on {q}: try another take.",
    "{q} must’ve hit the cutting-room floor.",
    "No spoilers for {q}—because there’s nothing to spoil.",
    "Even the bloopers skipped {q}.",
    "The title card for {q} never showed.",
    "Popcorn’s hot; {q} isn’t.",
    "Credits rolled early on {q}.",
    "Zoom, enhance… {q} still not visible.",
    "Sequel idea: actually finding {q}.",
  ],
  news: [
    "Breaking: no headlines for {q}.",
    "Front page snubbed {q}.",
    "Newsroom yawned at {q}.",
    "No scoop on {q}—just loop.",
    "Ticker says: try another topic than {q}.",
    "Sources on {q} say… silence.",
    "Presses paused pending better keywords than {q}.",
    "No dispatches filed under {q}.",
    "Developing story: we’re still looking for {q}.",
    "Bulletin: nothing to report on {q}.",
  ],
  believe: [
    "No miracles registered for {q}.",
    "Faith checked in; {q} didn’t.",
    "The oracle shrugged at {q}.",
    "{q} is still on a pilgrimage.",
    "Not even a parable surfaced for {q}.",
    "Revelation is running late on {q}.",
    "We asked the stars about {q}; they blinked.",
    "Prophecy about {q}: TBD.",
    "Hymn book closed on {q}.",
    "Amen… now try a new keyword, not {q}.",
  ],
  default: [
    "We looked everywhere for {q}. Even under the sofa.",
    "{q} is playing hide-and-seek.",
    "If {q} exists, it evaded us majestically.",
    "404 vibes for {q}. Try a synonym.",
    "The search spirits heard {q} and went on break.",
    "The index card for {q} fell behind the cabinet.",
    "We summoned results for {q}; they RSVP’d ‘maybe’.",
    "Nada on {q}. Let’s pivot.",
    "We lost a staring contest with {q}.",
    "Our data gnomes unionized over {q}.",
  ],
};
const hash = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h) + s.charCodeAt(i) | 0;
  return Math.abs(h);
};

// ---- helpers to inject the searched term into a quip
const formatTerm = (s = "") => {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > 40 ? t.slice(0, 40) + "…" : t || "that";
};
const getQuip = (segKey, q) => {
  const pool = QUIPS[segKey] || QUIPS.default;
  const i = hash(`${segKey}|${q}`) % pool.length;
  return pool[i].replace(/\{q\}/g, formatTerm(q));
};

export default function SearchScreen({
  visible,
  onClose,
  segments = DEFAULT_SEGMENTS,
  initialQuery = "",
  initialSegmentKey,
  onPickResult, // notify parent which segment/item was tapped (includes query)
}) {
  // ⚠️ Do NOT early-return before hooks (avoid React static-flag error)
  const isOpen = !!visible;

  const segs = useMemo(() => (segments.length ? segments : DEFAULT_SEGMENTS), [segments]);

  const firstSegKey = useMemo(
    () => initialSegmentKey || segs[0]?.key || "tell-me-why",
    [initialSegmentKey, segs]
  );
  const firstIdx = Math.max(0, segs.findIndex((s) => s.key === firstSegKey));

  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [segIdx, setSegIdx] = useState(firstIdx);

  const pagerRef = useRef(null);
  const inputRef = useRef(null);

  // chip centering infra
  const chipScrollRef = useRef(null);
  const chipLayoutsRef = useRef({}); // {index:{x,width}}
  const [chipBarWidth, setChipBarWidth] = useState(0);
  const [chipContentWidth, setChipContentWidth] = useState(0);

  const centerChip = useCallback(
    (i) => {
      const layout = chipLayoutsRef.current[i];
      if (!layout || !chipScrollRef.current || chipBarWidth === 0) return;
      const { x, width } = layout;
      const targetCenter = x + width / 2;
      let targetX = targetCenter - chipBarWidth / 2;
      const maxScroll = Math.max(0, chipContentWidth - chipBarWidth);
      if (targetX < 0) targetX = 0;
      if (targetX > maxScroll) targetX = maxScroll;
      chipScrollRef.current.scrollTo({ x: targetX, animated: true });
    },
    [chipBarWidth, chipContentWidth]
  );

  // track open/close cycles to reset state on each open
  const openedOnceRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      openedOnceRef.current = false;
      return;
    }
    if (openedOnceRef.current) return;
    openedOnceRef.current = true;

    setInput(initialQuery);
    setQuery(initialQuery);
    setSegIdx(firstIdx);

    requestAnimationFrame(() => {
      const p = pagerRef.current;
      if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(firstIdx);
      else p?.setPage?.(firstIdx);
      centerChip(firstIdx);
    });

    // InteractionManager was deprecated in RN 0.86 (SDK 57). Its job here was
    // only "wait until the open animation settles before focusing the input";
    // a frame callback plus the same platform delay achieves that without the
    // deprecated API. The timeout handle is cleared on close, so a fast
    // open-then-close can never focus a dead input.
    let focusTimer = null;
    requestAnimationFrame(() => {
      focusTimer = setTimeout(() => {
        inputRef.current?.focus?.();
        log("SEARCH", "focus(raf+timeout) fired");
      }, Platform.OS === "android" ? 60 : 0);
    });
    return () => focusTimer && clearTimeout(focusTimer);
  }, [isOpen, initialQuery, firstIdx, centerChip]);

  useEffect(() => {
    if (!isOpen) return;
    requestAnimationFrame(() => centerChip(segIdx));
  }, [segIdx, centerChip, isOpen]);

  // debounce input -> query (300ms)
  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => setQuery((input || "").trim()), 300);
    return () => clearTimeout(t);
  }, [input, isOpen]);

  const goToIdx = useCallback(
    (i) => {
      const clamped = Math.max(0, Math.min(i, segs.length - 1));
      if (clamped === segIdx) return;
      setSegIdx(clamped);
      const p = pagerRef.current;
      if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(clamped);
      else p?.setPage?.(clamped);
    },
    [segs.length, segIdx]
  );

  const [initIdx] = useState(firstIdx); // keep initialPage stable

  // render conditionally at the end (hooks always ran)
  if (!isOpen) return null;

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlay]} pointerEvents="auto">
      {/* Plain View (2026-08-30, SDK 57): SafeAreaView is deprecated in RN
          0.86, and it was redundant here anyway — TOP_SAFE_PAD already pads
          past the status bar, the same approach every other screen uses. */}
      <View style={[styles.container, { paddingTop: TOP_SAFE_PAD }]}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.backBtn}>
            <Text style={styles.backTxt}>‹</Text>
          </Pressable>
          <TextInput
            ref={inputRef}
            value={input}
            onChangeText={setInput}
            placeholder="Search everything…"
            style={styles.searchInput}
            returnKeyType="search"
            autoFocus={true}
            blurOnSubmit={false}
            onSubmitEditing={() => setQuery((input || "").trim())}
          />
        </View>

        {/* Fixed-height chip bar */}
        <View style={styles.chipBar}>
          <ScrollView
            ref={chipScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
            onLayout={(e) => setChipBarWidth(e.nativeEvent.layout.width)}
            onContentSizeChange={(w) => setChipContentWidth(w)}
          >
            {segs.map((s, i) => {
              const active = i === segIdx;
              return (
                <View
                  key={s.key}
                  onLayout={(e) => {
                    const { x, width } = e.nativeEvent.layout;
                    chipLayoutsRef.current[i] = { x, width };
                  }}
                  style={{ marginRight: i === segs.length - 1 ? 0 : 8, alignSelf: "center" }}
                >
                  <Pressable onPress={() => goToIdx(i)} style={[styles.chip, active && styles.chipActive]}>
                    <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>
                      {s.label}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>

        {/* One page per segment with real results */}
        <PagerView
          ref={pagerRef}
          style={styles.pager}
          initialPage={initIdx}
          onPageSelected={(e) => setSegIdx(e.nativeEvent.position)}
          orientation="horizontal"
        >
          {segs.map((s) => (
            <View key={s.key} style={styles.page}>
              <SegmentResults segKey={s.key} query={query} onPick={onPickResult} />
            </View>
          ))}
        </PagerView>
      </View>
    </View>
  );
}

/* ---------- A page of results for one segment ---------- */
function SegmentResults({ segKey, query, onPick }) {
  const q = (query || "").trim();

  // only send search params when user typed something
  const params = useMemo(() => (q ? { limit: 20, q } : { limit: 20 }), [q]);

  const { items, loading, error, reload } = useSegmentList(segKey, params);

  // client-side fallback filter (in case backend ignores q)
  const shown = useMemo(() => {
    if (!q) return [];
    const src = items || [];
    const titleOf = (it) =>
      it?.title || it?.question || it?.headline || it?.name || it?.fact || "";
    const needle = q.toLowerCase();
    return src.filter((it) => String(titleOf(it)).toLowerCase().includes(needle));
  }, [items, q]);

  if (!q) {
    return <Text style={styles.placeholder}>Type to search…</Text>;
  }

  if (loading && !items) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.msgWrap}>
        <Text style={styles.errorTxt}>{String(error?.message || error)}</Text>
        <Pressable onPress={reload} style={styles.retryBtn}>
          <Text style={styles.retryTxt}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if ((shown?.length ?? 0) === 0) {
    // use a quip that includes the searched term
    return <Text style={styles.placeholder}>{getQuip(segKey, q)}</Text>;
  }

  return (
    <FlatList
      data={shown}
      keyExtractor={(it, idx) => String(it._id || it.id || idx)}
      renderItem={({ item }) => (
        <ResultRow item={item} segKey={segKey} onPick={onPick} query={q} />
      )}
      onRefresh={reload}
      refreshing={!!loading}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
    />
  );
}

function ResultRow({ item, segKey, onPick, query }) {
  const title =
    item?.title || item?.question || item?.headline || item?.name || item?.fact || "Untitled";
  const when = item?.updatedAt || item?.createdAt;
  const thumb =
    (Array.isArray(item?.images) && item.images[0]) ||
    item?.image ||
    item?.imageUrl ||
    item?.img ||
    "https://via.placeholder.com/96x96.png?text=No+Img";

  return (
    <Pressable
      style={styles.row}
      onPress={() => {
        log("SEARCH", "pick → navigate", {
          segKey,
          id: item?._id || item?.id,
          title: title?.slice(0, 80),
          query,
        });
        onPick?.(segKey, item, query); // pass query up so parent can resume
      }}
    >
      <Image source={{ uri: thumb }} style={styles.thumb} resizeMode="cover" />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={styles.rowTitle}>
          {title}
        </Text>
        <Text style={styles.rowMeta}>{timeAgo(when)}</Text>
      </View>
    </Pressable>
  );
}

/* ---------------- styles ---------------- */
const styles = StyleSheet.create({
  overlay: {
    backgroundColor: "#fff",
    zIndex: 9999, // ensure above pager/ribbon
    elevation: 20, // Android layering
  },

  container: { flex: 1, backgroundColor: "#fff" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#e5e7eb",
  },
  backBtn: { paddingRight: 8 },
  backTxt: { fontSize: 20, color: "#111" },

  searchInput: {
    flex: 1,
    backgroundColor: "#f1f1f1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
  },

  chipBar: {
    height: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#e5e7eb",
  },
  chipRow: {
    paddingHorizontal: 10,
    alignItems: "center",
  },
  chip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#fff",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: "#eef2ff", borderColor: "#4f46e5" },
  chipTxt: { fontSize: 13, color: "#333" },
  chipTxtActive: { fontWeight: "700", color: "#1f2937" },

  pager: { flex: 1 },

  page: {
    flex: 1,
    alignItems: "stretch",
    justifyContent: "flex-start",
    paddingTop: 12,
  },

  // states
  loadingWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  msgWrap: { alignItems: "center", paddingTop: 20 },
  errorTxt: { color: "#cc2255" },
  retryBtn: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#ddd",
  },
  retryTxt: { color: "#111" },
  // ⬇️ padding added left/right
  placeholder: { color: "#666", textAlign: "center", paddingTop: 16, paddingHorizontal: 16 },

  // list/rows
  listContent: { paddingBottom: 20 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomColor: "#eee",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 72, height: 72, borderRadius: 8, backgroundColor: "#eee", marginRight: 10 },
  rowTitle: { fontSize: 15, fontWeight: "600", color: "#111" },
  rowMeta: { fontSize: 12, color: "#666", marginTop: 4 },
});
