// src/components/TabPager.js
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Image,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import PagerView from "react-native-pager-view";
// Category tiles render through expo-image (2026-08-30, SDK 57): the core RN
// Image blanked a tile's remote picture the moment that tile re-rendered with
// its selected styling — tap a category, its thumbnail vanished, one by one
// (new-architecture recycling quirk in core Image). The article cards never
// suffered because they were already on expo-image; the tiles now stand on
// the same foundation. The logo above stays on core Image: it is a bundled
// static asset on a different code path and showed no symptom — move it too
// if it ever blinks.
import { Image as ExpoImage } from "expo-image";
import {
  fetchCategories,
  fetchSegments,
  fetchSegmentsPatiently,
  loadMetaFromDisk,
  preloadSegment,
} from "../hooks/useSegments";
import { onVerticalDragging } from "../utils/gestureBus";
import { setActiveSegment } from "../utils/activeSegment";
import { primeSeen } from "../utils/seen";
import { startAds } from "../utils/adStore";
import { isPushOn, readLaunchTap, setPushEnabled, startPush, subscribeOpen } from "../utils/pushStore";
import PushPrompt from "./PushPrompt";
import { FeedModeProvider } from "../context/FeedMode";
import { getBookmarkTotal } from "../utils/bookmarks";
import { useAppTheme } from "../theme/ThemeProvider"; // <- theme colors
import { LINKS, PUBLISHER_NAME } from "../config/links";
import { log, warn } from "../utils/logger";

// screens
import BelieveScreen from "../screens/BelieveScreen";
import MovieMinuteScreen from "../screens/MovieMinuteScreen";
import NewsScreen from "../screens/NewsScreen";
import ReadBitesScreen from "../screens/ReadBitesScreen";
import SearchScreen from "../screens/SearchScreen";
import TellMeWhyScreen from "../screens/TellMeWhyScreen";
import Top10Screen from "../screens/Top10Screen";

const SCREENS = {
  "tell-me-why": TellMeWhyScreen,
  "read-bites": ReadBitesScreen,
  "movie-minute": MovieMinuteScreen,
  top10: Top10Screen,
  believe: BelieveScreen,
  news: NewsScreen,
};

// The pill HUGS its text: height is lineHeight + 4 (2px of shell above and
// below). Keep that relationship if you change the font — the shell thickness
// is FILTER_PILL_H minus lineHeight, nothing else.
const FILTER_TXT_SIZE = 13;
const FILTER_TXT_LINE = 15;
const FILTER_PILL_H = FILTER_TXT_LINE + 4; // 19

// Saved mode is not a category, so it sits outside the rotating palette and
// always wears the same colour — the reader learns one shape for "my stuff".
const SAVED_COLOR = "#111827";

// Bright, playful palette for the active-filter pill. Every colour here is
// dark enough for white text — check contrast before adding more. Twelve
// colours since 2026-10-15 (owner's list has 12 categories), so no two
// categories share a pill colour.
const FILTER_COLORS = [
  "#E4572E", // vermilion
  "#17BEBB", // teal
  "#7B2CBF", // violet
  "#2D82B7", // azure
  "#06A77D", // emerald
  "#D62246", // crimson
  "#D97706", // amber
  "#5B5F97", // indigo
  "#BE185D", // rose
  "#4D7C0F", // olive
  "#92400E", // brown
  "#0E7490", // deep cyan
];

/**
 * Colour for a category, by its POSITION in the admin-ordered category list.
 * Position beats hashing here: hashing names into 8 buckets collided badly in
 * practice (Science, Technology and History all landed on one colour), whereas
 * position guarantees distinct colours while there are 12 or fewer categories
 * and degrades gracefully by wrapping after that.
 * Falls back to a name hash if the list has not loaded yet, so the pill is
 * never colourless. Derived, never stored — nothing to migrate, and a category
 * added in the admin picks up a colour with no code change.
 */
function colorForCategory(name, categories) {
  const key = String(name || "");
  // All and Saved are controls, not categories: they take no colour slot, so
  // the 12 real categories get the 12 colours one-to-one (2026-10-16).
  const list = (categories || []).filter((c) => !c.isAll && !c.isSaved);
  const idx = list.findIndex((c) => (c.key ?? c.id) === key);
  if (idx >= 0) return FILTER_COLORS[idx % FILTER_COLORS.length];
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return FILTER_COLORS[h % FILTER_COLORS.length];
}

/** Same hue, darker — pairs the × with its label without a second colour. */
function darken(hex, amount = 0.22) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * (1 - amount));
  const g = Math.round(((n >> 8) & 255) * (1 - amount));
  const b = Math.round((n & 255) * (1 - amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** Same hue, washed toward white — the pastel fill of a selected tile. */
function tint(hex, amount = 0.88) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(v + (255 - v) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}
const LAST_SEGMENT = "last:segment";   // segment KEY, not a page number
const LAST_CATEGORY = "last:category"; // active filter, restored on relaunch
const SEG_VIS = (k) => `seg:visible:${k}`;
const USAGE_TOTAL = "usage:total";
const USAGE_SEG = (k) => `usage:seg:${k}`;

const TOP_SAFE_PAD =
  Platform.OS === "android" ? Math.max(StatusBar.currentHeight ?? 24, 24) : 24;
const BOTTOM_RIBBON_HEIGHT = 60;
// How many sections each side of the active one stay mounted (REGRESSION 16).
// 0 = old behaviour (active only, blank neighbours). See the note at the render.
const MOUNT_RADIUS = 1;
// LAUNCH ORDER (owner decision 2026-10-16). At launch, build the reader's
// section FIRST and show it; the neighbours (MOUNT_RADIUS) start building on
// the very next frame. Same work as before, reordered: the first screen
// appears about one section-build sooner. Trade-off accepted by the owner: a
// swipe in the first instant after launch may meet a neighbour still being
// built (the REGRESSION 16 "sticky swipe", for that instant only — never
// after). Data preloading is not affected. To revert to "all three built
// before the first screen", set this to false.
const LAUNCH_ONE_SECTION_FIRST = true;

// LAUNCH TIMING (2026-10-16). Development builds only (__DEV__): one line per
// launch step in the Metro window, "[BOOT] +312ms primeSeen done (41ms)" —
// time since the app's code started, and since the previous step. Never prints
// in the Play Store build. Read with the owner's launch tests; remove or keep
// as wanted once the launch is tuned.
const BOOT_T0 = globalThis.performance?.now?.() ?? Date.now();
let bootLast = BOOT_T0;
function bootMark(label, extra) {
  if (!__DEV__) return;
  const now = globalThis.performance?.now?.() ?? Date.now();
  const total = Math.round(now - BOOT_T0);
  const step = Math.round(now - bootLast);
  bootLast = now;
  // eslint-disable-next-line no-console
  console.log(`[BOOT] +${total}ms ${label} (${step}ms)`, extra ?? "");
}

// One mounted section. memo() so a TabPager re-render (tab-stripe highlight,
// settled index, search state…) does NOT re-render every mounted section —
// measured 2026-09-23: without this, the settle render cost 60–120 ms on the
// dev build because all three mounted sections re-rendered with it, and the
// stripe highlight had to wait for them. Props here must stay stable-by-value:
// `onConsumeFocus` is a single useCallback in TabPager that takes segKey.
const SegmentPage = memo(function SegmentPage({
  Screen,
  segKey,
  category,
  savedMode,
  focusItemId,
  onConsumeFocus,
}) {
  return (
    <FeedModeProvider saved={savedMode}>
      <Screen
        segmentKey={segKey}
        category={category}
        focusItemId={focusItemId}
        onConsumeFocus={() => onConsumeFocus(segKey)}
      />
    </FeedModeProvider>
  );
});

function byUsageThenAdmin(usageMap, adminPositions) {
  return (a, b) => {
    const ua = usageMap[a.key] || 0;
    const ub = usageMap[b.key] || 0;
    if (ua !== ub) return ub - ua;
    const pa = adminPositions[a.key] ?? 9999;
    const pb = adminPositions[b.key] ?? 9999;
    return pa - pb;
  };
}

/* ---------------- Profile overlay ---------------- */
// "About QuickRead" links (feature/play-compliance, 2026-10-14): Google Play
// requires a news app's contact details and privacy policy to be reachable from
// inside the app. The pages live on the publisher's website (config/links.js)
// and open in the phone's browser.
const ABOUT_ROWS = [
  { key: "about", label: "About us", url: LINKS.about },
  { key: "privacy", label: "Privacy policy", url: LINKS.privacy },
  { key: "contact", label: "Contact us", url: LINKS.contact },
];
async function openAboutLink(row) {
  try {
    await Linking.openURL(row.url);
    log("NAV", "profile → open page", { page: row.key });
  } catch (e) {
    warn("NAV", "Could not open page", { page: row.key, error: e?.message });
  }
}

const ProfileOverlay = memo(function ProfileOverlay({
  visible,
  onClose,
  segments,
  savedCount,
  onApplyVisibility,
  pushOn,
  onTogglePush,
}) {
  const [vis, setVis] = useState({});

  useEffect(() => {
    if (!visible) return;
    (async () => {
      const map = {};
      for (const s of segments) {
        const raw = await AsyncStorage.getItem(SEG_VIS(s.key));
        map[s.key] = raw === null ? true : raw === "true";
      }
      setVis(map);
    })();
  }, [visible, segments]);

  // At least one section always stays on (owner, 2026-10-10): with every
  // section off the reader was left with only the search page.
  const onCount = segments.filter((s) => vis[s.key] ?? true).length;
  const toggle = async (k) => {
    const v = !(vis[k] ?? true);
    if (!v && onCount <= 1) return;
    setVis((m) => ({ ...m, [k]: v }));
    await AsyncStorage.setItem(SEG_VIS(k), String(v));
    onApplyVisibility?.(k, v);
  };

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} />
      <View style={[styles.sheetWrap, { marginBottom: BOTTOM_RIBBON_HEIGHT + 6 }]}>
        <View style={styles.sheetHandle} />
        <View style={styles.pHeader}>
          <Text style={styles.pTitle}>Profile</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Feather name="x" size={20} color="#111" />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 20 }}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.sectionTitle}>Preferences</Text>
          {segments.map((s) => {
            const on = vis[s.key] ?? true;
            const lastOn = on && onCount <= 1;
            return (
              <View key={s.key} style={styles.prefRow}>
                <Text style={styles.prefLabel}>{s.label}</Text>
                <Switch value={on} disabled={lastOn} onValueChange={() => toggle(s.key)} />
              </View>
            );
          })}
          {onCount <= 1 ? (
            <Text style={styles.prefHint}>At least one section stays on.</Text>
          ) : null}

          {/* Notifications (feature/notifications): on = registered for push.
              Off -> never asked again; on -> Android's dialog, or the phone's
              settings when Android no longer shows it. */}
          <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Notifications</Text>
          <View style={styles.prefRow}>
            <Text style={styles.prefLabel}>Breaking news notifications</Text>
            <Switch value={!!pushOn} onValueChange={(v) => onTogglePush?.(v)} />
          </View>

          <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Saved</Text>
          {/* Was a hardcoded empty state that never called getBookmarks — the
              bookmark icon saved correctly, but nothing ever displayed it.
              Saved articles now live behind the "Saved" tile on the Categories
              page, browsable segment by segment like any other feed. */}
          <View style={styles.emptyWrap}>
            {savedCount > 0 ? (
              <>
                <Text style={styles.emptyTitle}>
                  {savedCount} saved {savedCount === 1 ? "article" : "articles"}
                </Text>
                <Text style={styles.emptySub}>
                  Open the “Saved” tile on the categories screen to read them.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.emptyTitle}>It’s Empty Here</Text>
                <Text style={styles.emptySub}>
                  Tap the bookmark icon on an article to save it.
                </Text>
              </>
            )}
          </View>

          <Text style={[styles.sectionTitle, { marginTop: 16 }]}>About QuickRead</Text>
          {ABOUT_ROWS.map((row) => (
            <Pressable
              key={row.key}
              onPress={() => openAboutLink(row)}
              style={styles.prefRow}
              accessibilityRole="link"
              accessibilityLabel={`${row.label}, opens in your browser`}
            >
              <Text style={styles.prefLabel}>{row.label}</Text>
              <Feather name="external-link" size={16} color="#6b7280" />
            </Pressable>
          ))}
          <Text style={styles.publisherNote}>QuickRead is a product of {PUBLISHER_NAME}.</Text>
        </ScrollView>
      </View>
    </View>
  );
});

/* ---------------- Categories page (unchanged) ---------------- */
const CategoriesPage = memo(function CategoriesPage({
  categories,
  activeCategory,
  savedMode,
  savedCount,
  onPickCategory,
  onPickSaved,
  onOpenSearch,
}) {
  // NOTE: this page deliberately installs NO touch responder. Horizontal swipe
  // belongs to the parent PagerView (Categories is page 0, the leftmost stop;
  // swiping right opens the first segment). An earlier responder here also
  // claimed horizontal swipes and cycled the category filter with wraparound,
  // so one gesture had two owners: the same swipe could page, silently change
  // the filter, or both. Categories are chosen by tapping a tile.
  // "All" clears the filter, so it must send null. Its id ("__all__") exists
  // only to give React a stable key — it must never reach the API, or the
  // backend searches for a category literally named __all__ and returns
  // nothing.
  // Three kinds of tile: "Saved" switches the feed to a local source, "All"
  // clears the filter, everything else IS a filter. Sentinel ids exist only to
  // give React stable keys and must never reach the API.
  const pick = useCallback(
    (c) => {
      if (c?.isSaved) return onPickSaved?.();
      onPickCategory?.(c?.isAll ? null : c?.key ?? c?.id ?? null);
    },
    [onPickCategory, onPickSaved]
  );

  const logoLarge = require("../assets/logo_large.png");

  return (
    <View style={{ flex: 1, paddingTop: TOP_SAFE_PAD }}>
      <View style={{ alignItems: "center", paddingTop: 30, paddingBottom: 4 }}>
        <Image
          source={logoLarge}
          style={{ width: 180, height: 50, resizeMode: "contain", backgroundColor: "transparent" }}
        />
      </View>

      <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
        <Pressable
          onPress={onOpenSearch}
          accessibilityRole="button"
          accessible
          accessibilityLabel="Open search"
          style={[styles.catSearch, { justifyContent: "center" }]}
        >
          <Text style={styles.catSearchPlaceholder}>Search everything…</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.gridWrap}>
        {categories.map((c) => {
          const isActive = c.isSaved
            ? !!savedMode
            : c.isAll
            ? !savedMode && !activeCategory
            : !savedMode && (c.key ?? c.id) === activeCategory;
          // Selected look (owner, 2026-10-16): the whole tile takes a soft
          // pastel of the category's own pill colour, with a thin border and
          // label in that colour, so tile and filter pill read as one thing.
          // All and Saved are controls, so they use a neutral grey instead.
          const accent =
            c.isAll || c.isSaved ? SAVED_COLOR : colorForCategory(c.key ?? c.id, categories);
          return (
          <Pressable
            key={c.id ?? c.key ?? c.name}
            style={[
              styles.tile,
              isActive && { backgroundColor: tint(accent), borderColor: accent },
            ]}
            onPress={() => pick(c)}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={
              c.isSaved
                ? `Show saved articles${savedCount ? `, ${savedCount} saved` : ""}`
                : c.isAll
                ? "Show all categories"
                : `Filter by ${c.name}`
            }
          >
            <View
              style={[
                styles.tileImgWrap,
                c.isAll && styles.tileAll,
                c.isSaved && styles.tileSaved,
              ]}
            >
              {c.isSaved ? (
                <View style={styles.tileSavedInner}>
                  <Feather name="bookmark" size={22} color="#fff" />
                  {savedCount > 0 && (
                    <Text style={styles.tileSavedCount}>{savedCount}</Text>
                  )}
                </View>
              ) : c.isAll ? (
                <Text style={styles.tileAllGlyph}>☰</Text>
              ) : (
                // The WHOLE picture, centred, on the white tile (owner,
                // 2026-10-15): category pictures are transparent
                // illustrations, so "contain" and no grey box behind them.
                !!c.image && (
                  <ExpoImage
                    source={{ uri: c.image }}
                    style={styles.tileImg}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                  />
                )
              )}
            </View>
            <Text
              style={[
                styles.tileTxt,
                isActive && styles.tileTxtActive,
                isActive && !c.isAll && !c.isSaved && { color: darken(accent, 0.15) },
              ]}
            >
              {c.name}
            </Text>
          </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
});

/* ---------------- Tab pager with top stripe ---------------- */
function TabPagerImpl() {
  const { colors, isDark } = useAppTheme();
  const [segsAll, setSegsAll] = useState([]);
  const [segsVisible, setSegsVisible] = useState([]);
  const [adminPos, setAdminPos] = useState({});
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState(null);
  // Saved mode is its OWN flag, never a value inside `category`. category is
  // sent to the API; a sentinel in there is what emptied the feed when
  // "__all__" leaked into a request. Deliberately NOT persisted: reopening the
  // app should land in normal content, not in a bookmark list.
  const [savedMode, setSavedMode] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  const pagerRef = useRef(null);
  // Horizontal scrolling yields while a vertical drag is in progress (see
  // gestureBus.js for the nested-pager arbitration problem this addresses).
  const [horizontalEnabled, setHorizontalEnabled] = useState(true);
  useEffect(() => onVerticalDragging((v) => setHorizontalEnabled(!v)), []);
  const bootDone = useRef(false); // gates persistence until restore has run
  // Startup state (2026-09-25): "loading" (reading the saved section list, a few
  // ms, nothing shown), "connecting" (no saved list yet — first launch — and the
  // server is being reached, with retries), "failed" (retries exhausted — show a
  // Retry button), "ready". bootAttempt re-runs the boot effect on Retry.
  const [bootState, setBootState] = useState("loading");
  const [bootAttempt, setBootAttempt] = useState(0);
  const [index, setIndex] = useState(1);
  // OPENING PAGE (owner, 2026-10-16). The pager used to be drawn before the
  // section list had loaded, when Categories was its only page: every launch
  // opened ON Categories, then slid across to the reader's section once the
  // list arrived. Then a cover + jump was tried; the launch logs showed the
  // jump command sometimes reached the pager before its new pages did and was
  // lost (opened on the wrong section). Now the pager is not drawn at all
  // until boot knows the reader's section; it is then created already ON that
  // page (initialPage) with its pages present — no jump, no command, nothing
  // to go wrong. null = still deciding (a plain white page shows meanwhile).
  const [startPage, setStartPage] = useState(null);
  // Neighbour mounting during launch: 0 until the first screen is up, then
  // MOUNT_RADIUS for good (see LAUNCH_ONE_SECTION_FIRST).
  const [mountRadius, setMountRadius] = useState(
    LAUNCH_ONE_SECTION_FIRST ? 0 : MOUNT_RADIUS
  );
  // Launch timing marks (dev only, see bootMark).
  useEffect(() => {
    if (!LAUNCH_ONE_SECTION_FIRST || mountRadius === 0) return undefined;
    // Committed render that built the neighbours; the frame after it is the
    // end of the "a swipe might meet an unfinished page" window.
    const raf = requestAnimationFrame(() => bootMark("NEIGHBOURS READY — swipes are smooth"));
    return () => cancelAnimationFrame(raf);
  }, [mountRadius]);
  useEffect(() => {
    bootMark("TabPager first drawn");
  }, []);
  useEffect(() => {
    if (startPage === null) return undefined;
    bootMark("pager created on the section — committed", { startPage });
    const raf = requestAnimationFrame(() => {
      bootMark("FIRST FRAME — reader sees the section");
      // Very next step: build the neighbours. No pause.
      setMountRadius(MOUNT_RADIUS);
    });
    return () => cancelAnimationFrame(raf);
  }, [startPage]);

  // TAB-BAR / MOUNT SPLIT (2026-09-23, REGRESSION 16 step 2).
  // `stripeIndex` drives ONLY the top stripe highlight and follows the FINGER
  // (set from onPageScroll once the swipe is past halfway), so the label moves
  // with the page instead of waiting for the settle.
  // `mountCenter` drives ONLY which neighbours are mounted, and is set on a
  // short timer AFTER the settle render has committed. Without that split, the
  // settle render both recoloured the stripe and built the new far-side
  // neighbour in a single pass, so the highlight visibly lagged the page by the
  // neighbour's build time (measured 100–170 ms). NOTE: InteractionManager was
  // tried first and did NOT defer — the native pager is not an interaction it
  // tracks, so it fired inside the same render; it is also deprecated.
  // Measured on this device the scroll-position events arrive in a burst at
  // the settle, so `stripeIndex` cannot move earlier than the settle here; the
  // onPageScroll path is kept because it is correct where events do stream.
  // Final dev-build measurement 2026-09-23: settle → highlight committed
  // 45–75 ms on every swipe (was 100–170 ms with the mount in the same render).
  const [stripeIndex, setStripeIndex] = useState(1);
  const [mountCenter, setMountCenter] = useState(1);
  // The stripe never targets page 0 (Search): it is hidden there, and a swipe
  // back from Search always lands on page 1, so pointing at page 1 means the
  // strip is already centred when it reappears. Without this clamp the strip
  // jumped to the first tab and scrolled while still visible mid-swipe (owner
  // report 2026-09-24: "random left-right move" on the way to Search).
  useEffect(() => {
    setStripeIndex(Math.max(1, index));
    const t = setTimeout(() => setMountCenter(index), 32); // ~2 frames
    return () => clearTimeout(t);
  }, [index]);

  // Which section is on screen, for seen-marking (utils/activeSegment). Page 0
  // is Search: no section is active there.
  useEffect(() => {
    setActiveSegment(index >= 1 ? segsVisible[index - 1]?.key ?? null : null);
  }, [index, segsVisible]);

  const [profileOpen, setProfileOpen] = useState(false);

  // Search overlay + state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchBuf, setSearchBuf] = useState("");
  const [searchInitSegKey, setSearchInitSegKey] = useState(null);
  const [searchResume, setSearchResume] = useState(null); // { segKey, query }
  const [searchFocus, setSearchFocus] = useState(null);   // { segKey, itemId }
  // Notifications: profile switch state.
  const [pushOn, setPushOn] = useState(isPushOn());
  // Stable across renders (functional update, no deps) so SegmentPage's memo holds.
  // pushCover: a plain screen laid over the feed while a notification tap
  // lands, lifted the moment the target card is in place — the reader's first
  // sight is the notified article, never the first card and a jump
  // (owner, 2026-10-10).
  const [pushCover, setPushCover] = useState(false);
  const consumeFocus = useCallback((segKey) => {
    setSearchFocus((cur) => (cur?.segKey === segKey ? null : cur));
    setPushCover(false);
  }, []);
  useEffect(() => {
    if (!pushCover) return undefined;
    const t = setTimeout(() => setPushCover(false), 2500); // never stuck: lift even if not found
    return () => clearTimeout(t);
  }, [pushCover]);
  const [searchOrigin, setSearchOrigin] = useState(null); // 'categories' | 'feed' | null

  // -------- stripe scroller state
  const tabScrollRef = useRef(null);
  const tabLayoutsRef = useRef({}); // {idx:{x,width}}
  const [tabBarWidth, setTabBarWidth] = useState(0);
  const [tabContentWidth, setTabContentWidth] = useState(0);

  const centerTab = useCallback(
    (i) => {
      const layout = tabLayoutsRef.current[i];
      if (!layout || !tabScrollRef.current || tabBarWidth === 0) return;
      const { x, width } = layout;
      const targetCenter = x + width / 2;
      let targetX = targetCenter - tabBarWidth / 2;
      const maxScroll = Math.max(0, tabContentWidth - tabBarWidth);
      if (targetX < 0) targetX = 0;
      if (targetX > maxScroll) targetX = maxScroll;
      tabScrollRef.current.scrollTo({ x: targetX, animated: true });
    },
    [tabBarWidth, tabContentWidth]
  );

  const searchSegments = useMemo(
    () => segsVisible.filter((s) => s.key !== "top10"),
    [segsVisible]
  );

  // commit=false: work the list out but do not apply it — boot applies it
  // together with the starting page, in one render (see "ONE RENDER" below).
  const computeVisible = useCallback(async (segList, posMap, commit = true) => {
    // ONE storage read for everything (2026-10-16). It was up to 13 reads one
    // after another — visibility per section, the usage total, usage per
    // section — and this runs at every launch before the reader's section can
    // be shown. Same values, same rules, one trip.
    const keys = [
      ...segList.map((s) => SEG_VIS(s.key)),
      USAGE_TOTAL,
      ...segList.map((s) => USAGE_SEG(s.key)),
    ];
    let stored = {};
    try {
      stored = Object.fromEntries(await AsyncStorage.multiGet(keys));
    } catch {
      stored = {}; // unreadable: everything visible, admin order — the defaults
    }
    const vis = [];
    for (const s of segList) {
      const raw = stored[SEG_VIS(s.key)] ?? null;
      const isVisible = raw === null ? true : raw === "true";
      if (isVisible) vis.push(s);
    }
    const total = parseInt(stored[USAGE_TOTAL] || "0", 10) || 0;
    if (total >= 100) {
      const usage = {};
      for (const s of vis) {
        usage[s.key] = parseInt(stored[USAGE_SEG(s.key)] || "0", 10) || 0;
      }
      vis.sort(byUsageThenAdmin(usage, posMap));
      log("TabPager", "Applied usage-based ordering", { total });
    } else {
      vis.sort((a, b) => (posMap[a.key] ?? 0) - (posMap[b.key] ?? 0));
    }
    if (commit) setSegsVisible(vis);
    return vis;
  }, []);

  // boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      // 1) Saved list first: opens instantly even if the server is asleep or the
      //    phone is offline. 2) No saved list (first launch): reach the server
      //    patiently, showing "Connecting…", then Retry if it never answers.
      // Before this, a single failed fetch left the app blank for good.
      let segList;
      let cats;
      let fromDisk = false;
      // Where the reader was (section + filter): read NOW, alongside the rest,
      // instead of one-by-one at the end — it decides which page to show.
      const lastPlace = AsyncStorage.multiGet([LAST_CATEGORY, LAST_SEGMENT])
        .then((pairs) => Object.fromEntries(pairs))
        .catch(() => ({}));
      bootMark("boot start");
      const disk = await loadMetaFromDisk();
      bootMark("saved sections/categories read", { fromDisk: !!disk });
      if (!mounted) return;
      if (disk) {
        segList = disk.segments;
        cats = disk.categories;
        fromDisk = true;
      } else {
        setBootState("connecting");
        segList = await fetchSegmentsPatiently({ isCancelled: () => !mounted });
        if (!mounted) return;
        if (!segList) {
          setBootState("failed");
          return;
        }
        cats = await fetchCategories(); // never throws; [] on failure
        if (!mounted) return;
      }
      // Seen sets must be in memory before any section lays out its list
      // (the feed hook orders synchronously) — a few small storage reads.
      await primeSeen(segList.map((sg) => sg.key));
      bootMark("seen lists read");
      if (!mounted) return;
      const pos = {};
      segList.forEach((s, i) => (pos[s.key] = i));
      // Work out the visible sections WITHOUT applying them yet.
      const vis = await computeVisible(segList, pos, false);
      bootMark("visible sections worked out", { count: vis.length });
      if (!mounted) return;
      const { [LAST_CATEGORY]: savedCat = null, [LAST_SEGMENT]: savedSeg = null } =
        await lastPlace;
      bootMark("last section/filter read", { savedSeg, savedCat });
      if (!mounted) return;

      // Restore the last CATEGORY FILTER, but only if it still exists — a
      // category deleted in the admin panel must not strand the reader on an
      // empty feed with no visible cause.
      let restoredCat = null;
      if (savedCat) {
        // cats here are the real categories only — the "All" sentinel is added
        // below and must not validate a saved "__all__" back into existence.
        const stillExists = cats.some((c) => (c.key ?? c.id) === savedCat);
        if (stillExists) {
          restoredCat = savedCat;
          log("NAV", "restored category filter", { category: savedCat });
        } else {
          AsyncStorage.removeItem(LAST_CATEGORY).catch(() => {});
          log("NAV", "saved category no longer exists \u2014 cleared", { category: savedCat });
        }
      }

      // Restore the last SEGMENT BY KEY. Storing a page number was unsafe:
      // usage-based reordering can move a segment between sessions, so index 3
      // last night may be a different segment this morning. Falls back to the
      // first segment when the saved one is hidden or gone. Never page 0 —
      // the app must not open on Categories.
      let target = 1;
      if (savedSeg) {
        const found = vis.findIndex((s) => s.key === savedSeg);
        if (found >= 0) target = found + 1;
        else log("NAV", "saved segment not visible \u2014 opening first", { segment: savedSeg });
      }

      // ONE RENDER (2026-10-16). Everything the first screen needs is applied
      // together, with no await in between, so React draws it once: the
      // sections, the filter, and the starting page. Before, the sections
      // were applied first — which mounted the FIRST section (page 1) whatever
      // the reader's last section was, a wasted build of a whole section on
      // every launch — and the page was set a few storage reads later.
      bootMark("first screen applied — React now draws it");
      setBootState("ready");
      setAdminPos(pos);
      setSegsAll(segList);
      // "All" is a control, not a category: it clears the filter. It carries a
      // stable id so React has a real key (both fields were null before, which
      // made key={c.key || c.id} undefined), and isAll so the tile can render
      // as a labelled control instead of a blank image box.
      setCategories([
        { id: "__all__", key: null, name: "All", image: null, position: -1, isAll: true },
        { id: "__saved__", key: null, name: "Saved", image: null, position: -2, isSaved: true },
        ...cats,
      ]);
      setSegsVisible(vis);
      if (restoredCat) setCategory(restoredCat);
      setIndex(target);
      setMountCenter(target);
      setStripeIndex(target);
      // Creates the pager, already on the reader's section (see startPage).
      // Set once: a Retry or a later boot run never re-creates the pager.
      setStartPage((cur) => (cur === null ? target : cur));

      // Ads and notifications start after the first screen is decided, so
      // their own storage reads never queue in front of it. Neither blocks.
      startAds(); // sold ads (feature/ads): config, pacing, event queue
      startPush(); // notifications (feature/notifications): prompts, registration, taps

      // BOOT WARM-UP (Layer 2 of the zero-loading plan). Previously only the two
      // neighbours were preloaded, so any further swipe hit a cold segment. All
      // visible segments now warm at boot: current + neighbours immediately,
      // the rest 600ms later so they never compete with first paint. A full
      // first page is a few KB compressed, so the whole sweep costs less than
      // one hero image — see the bandwidth budget in docs/DECISIONS.md.
      //
      // The restored FILTER rides along. Preloads used to ignore it, which
      // meant that with a filter active every preload warmed the unfiltered
      // cache key while every screen asked for the filtered one — a 100% miss
      // rate, silently, since the day the preloader was written.
      setTimeout(() => {
        const segIdx = target - 1;
        if (segIdx < 0 || segIdx >= vis.length) return;
        const p = restoredCat ? { category: restoredCat } : {};
        const near = [vis[segIdx]?.key, vis[segIdx + 1]?.key, vis[segIdx - 1]?.key].filter(Boolean);
        near.forEach((k) => preloadSegment(k, p));
        setTimeout(() => {
          vis.forEach((s) => {
            if (!near.includes(s.key)) preloadSegment(s.key, p);
          });
        }, 600);
      }, 0);

      bootDone.current = true;

      // Opened from the saved list: refresh it in the background for the NEXT
      // launch. This session keeps the saved list — the tab bar must not
      // reshuffle under the reader (ADR-014). Admin changes to sections or
      // categories therefore reach a returning reader on their next open.
      if (fromDisk) {
        fetchSegments().catch(() => {});
        fetchCategories();
      }
    })();
    return () => { mounted = false; };
  }, [computeVisible, bootAttempt]);

  useEffect(() => {
    if (!segsAll.length) return;
    computeVisible(segsAll, adminPos);
  }, [segsAll, adminPos, computeVisible]);

  const totalPages = 1 + (segsVisible?.length || 0);
  const go = useCallback(
    (i) => {
      if (!pagerRef.current) return;
      const clamped = Math.max(0, Math.min(i, totalPages - 1));
      pagerRef.current.setPage(clamped);
      setIndex(clamped);
    },
    [totalPages]
  );

  // Persist the segment KEY (not the page number) so usage reordering cannot
  // land the reader on a different segment next launch. Page 0 is never saved:
  // Categories is a waypoint, not a place to reopen on.
  useEffect(() => {
    if (!bootDone.current) return;
    if (index < 1) return;
    const key = segsVisible[index - 1]?.key;
    if (key) AsyncStorage.setItem(LAST_SEGMENT, key).catch(() => {});
  }, [index, segsVisible]);

  // Persist the active filter. Guarded by bootDone so the initial null state
  // cannot erase a saved filter before the restore above has run.
  useEffect(() => {
    if (!bootDone.current) return;
    if (category) AsyncStorage.setItem(LAST_CATEGORY, category).catch(() => {});
    else AsyncStorage.removeItem(LAST_CATEGORY).catch(() => {});
  }, [category]);

  // Status bar icons: the <StatusBar> element alone was not enough on the
  // owner's phone (icons stayed white). Also set it directly, and again
  // whenever the app comes back to the foreground — Android re-applies the
  // phone theme's colour on resume.
  useEffect(() => {
    const apply = () => {
      try {
        StatusBar.setBarStyle("dark-content", false);
      } catch {}
    };
    apply();
    const sub = AppState.addEventListener("change", (st) => st === "active" && apply());
    return () => sub.remove();
  }, []);

  // ---- Notifications (feature/notifications) -----------------------------
  // Profile switch: reflects pushStore; refreshed each time the sheet opens
  // (the reader may have changed it in the phone's settings meanwhile).
  useEffect(() => {
    if (profileOpen) setPushOn(isPushOn());
  }, [profileOpen]);
  const onTogglePush = useCallback(async (on) => {
    setPushOn(on); // answer the switch at once; corrected below if Android says no
    setPushOn(await setPushEnabled(on));
  }, []);

  // A tapped notification lands on its section and, when it names an article,
  // ON THAT ARTICLE'S CARD — jumped to exactly as a search result is. The
  // full-article page is NOT opened (owner, 2026-10-10: land on the card; the
  // reader taps the text for Read More as usual). If the section is hidden in
  // the profile sheet, the reader lands on the first visible section.
  // A tap that opened the app arrives before the sections are known; it waits
  // here until they are (owner test 2026-10-10).
  const [pushOpen, setPushOpen] = useState(null); // { segment, itemId }
  useEffect(() => {
    const off = subscribeOpen((intent) => {
      // Cover at once, so a cold start never shows the search page or another
      // section first; lifted when the card is in place (consumeFocus).
      if (intent.itemId) setPushCover(true);
      setPushOpen({ ...intent });
    });
    readLaunchTap(); // started by a tap? know it before the sections finish loading
    return off;
  }, []);
  useEffect(() => {
    if (!pushOpen || !segsVisible.length) return;
    const { segment, itemId } = pushOpen;
    setPushOpen(null);
    setSearchOpen(false);
    setProfileOpen(false);
    const idx = segsVisible.findIndex((s) => s.key === segment);
    const page = idx >= 0 ? 1 + idx : 1;
    if (idx >= 0 && itemId) {
      setPushCover(true);
      setSearchFocus({ segKey: segment, itemId });
    }
    requestAnimationFrame(() => {
      // Straight there, no sideways slide through other sections.
      const p = pagerRef.current;
      if (p?.setPageWithoutAnimation) p.setPageWithoutAnimation(page);
      else p?.setPage?.(page);
      setIndex(page);
    });
    log("PUSH", "notification tap → navigate", { segment, itemId, page });
  }, [pushOpen, segsVisible]);

  const onApplyVisibility = useCallback(async () => {
    await computeVisible(segsAll, adminPos);
  }, [computeVisible, segsAll, adminPos]);

  // Preload neighbours of wherever the reader settles — with the LIVE filter,
  // so the warmed key is the one the screen will actually ask for. Because
  // `category` is a dependency, changing the filter re-warms both neighbours
  // for the new filter too.
  useEffect(() => {
    const segIdx = index - 1;
    if (segIdx < 0) return;
    const p = category ? { category } : {};
    const next = segsVisible[segIdx + 1]?.key;
    const prev = segsVisible[segIdx - 1]?.key;
    next && preloadSegment(next, p);
    prev && preloadSegment(prev, p);
  }, [index, segsVisible, category]);

  // onPageScroll fires EVERY ANIMATION FRAME of a swipe — ~60x/second. Calling
  // preloadSegment on each one meant hundreds of normalize+hash+Map+log cycles
  // per gesture. The dedupe cache swallowed the network calls, so this cost
  // nothing in the API logs and everything in battery and frame time.
  // This ref makes it fire once per neighbour per gesture instead.
  const lastPreloaded = useRef(null);
  const handlePageScroll = useCallback(
    (e) => {
      const { position, offset } = e.nativeEvent || {};
      if (typeof position !== "number" || typeof offset !== "number") return;
      // Stripe follows the finger: past halfway, highlight the page being
      // revealed. setState is a no-op when the value is unchanged.
      setStripeIndex(Math.max(1, offset > 0.5 ? position + 1 : position));
      if (offset <= 0.05) {
        // Settled on a page: clear the guard so the next swipe can preload.
        if (lastPreloaded.current !== null) lastPreloaded.current = null;
        return;
      }
      const segKey = segsVisible[position]?.key; // neighbour = position + 1 page
      if (!segKey || lastPreloaded.current === segKey) return;
      lastPreloaded.current = segKey;
      preloadSegment(segKey, category ? { category } : {});
    },
    [segsVisible, category]
  );

  // HOME = first segment AND no filter. Home means "everything", so landing on
  // the first segment while still filtered would leave the reader in a narrowed
  // feed with no obvious way out — the exact trap this button exists to escape.
  // Back clears the filter too (rung 4 of the ladder); both routes agree.
  // Entering saved mode also drops any category filter: "Saved" is a source,
  // not a narrowing of the current one, and combining the two would show an
  // empty feed with two different reasons for it.
  const enterSaved = useCallback(async () => {
    log("NAV", "entering saved mode");
    setCategory(null);
    setSavedMode(true);
    go(1);
  }, [go]);

  const exitSaved = useCallback(() => {
    log("NAV", "leaving saved mode");
    setSavedMode(false);
  }, []);

  // Keep the tile's badge honest. Bookmarks change on the card, not here, so
  // the count is refreshed whenever the reader is on Categories or opens the
  // profile sheet — both cheap, both read one AsyncStorage key.
  useEffect(() => {
    let alive = true;
    (async () => {
      const total = await getBookmarkTotal();
      if (alive) setSavedCount(total);
    })();
    return () => { alive = false; };
  }, [index, savedMode, profileOpen]);

  const goHome = useCallback(() => {
    if (category) {
      log("NAV", "home → clearing category filter", { category });
      setCategory(null);
    }
    if (savedMode) {
      log("NAV", "home → leaving saved mode");
      setSavedMode(false);
    }
    // Bottom bar always closes the profile sheet (queue item C, 2026-09-08):
    // navigating while the sheet stays open left the user on a covered screen.
    setProfileOpen(false);
    go(1);
  }, [category, savedMode, go]);

  const goCategories = useCallback(() => {
    setProfileOpen(false);
    go(0);
  }, [go]);

  // Back handling (search & resume)
  const isCategories = index === 0;
  const isHomeActive = index >= 1;
  const isProfileActive = profileOpen;

  const openSearch = useCallback(() => {
    Keyboard.dismiss();
    log("SEARCH", "Open from Categories → show overlay");
    setSearchOrigin("categories");
    setSearchInitSegKey(null);
    setSearchOpen(true);
  }, []);

  // Back ladder. Each rung fires only if the ones above it do not apply, so the
  // app exits at exactly one place: the first segment with nothing else open.
  //   1. search overlay open      -> close it
  //   2. search resume pending    -> reopen it
  //   3. profile sheet open       -> close it
  //   4. category filter active   -> clear it, stay on this segment
  //   4b. saved mode on           -> leave it, stay on this segment
  //   5. on Categories (page 0)   -> go to the first segment
  //   6. on a later segment       -> go to the first segment
  //   7. first segment, nothing   -> return false = let Android exit
  useEffect(() => {
    const onBack = () => {
      if (searchOpen) {
        log("SEARCH", "hardwareBackPress → close overlay", { origin: searchOrigin });
        setSearchOpen(false);
        if (searchOrigin === "feed") go(0);
        setSearchOrigin(null);
        return true;
      }
      if (searchResume) {
        log("SEARCH", "hardwareBackPress → reopen overlay from feed", searchResume);
        setSearchBuf(searchResume.query || "");
        setSearchInitSegKey(searchResume.segKey || null);
        setSearchOrigin("feed");
        setSearchOpen(true);
        setSearchResume(null);
        return true;
      }
      if (profileOpen) {
        log("NAV", "hardwareBackPress → close profile sheet");
        setProfileOpen(false);
        return true;
      }
      if (category) {
        log("NAV", "hardwareBackPress → clear category filter", { category });
        setCategory(null);
        return true;
      }
      if (savedMode) {
        log("NAV", "hardwareBackPress → leave saved mode");
        setSavedMode(false);
        return true;
      }
      if (index === 0) {
        log("NAV", "hardwareBackPress → Categories to first segment");
        go(1);
        return true;
      }
      if (index > 1) {
        log("NAV", "hardwareBackPress → back to first segment", { from: index });
        go(1);
        return true;
      }
      log("NAV", "hardwareBackPress → exit app (first segment, nothing open)");
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, [searchOpen, searchResume, searchOrigin, profileOpen, category, savedMode, index, go]);

  // ----- keep active tab centered in the top stripe
  // Re-centre on the highlight AND on every settled page change. `index` is a
  // dependency on purpose: the stripe target is clamped to page 1 around Search,
  // so a Search → back swipe leaves `stripeIndex` unchanged; without `index`
  // here a strip the reader had dragged aside stayed there with the highlighted
  // name off-screen (owner report 2026-09-24).
  useEffect(() => {
    const segIdx = Math.max(0, stripeIndex - 1);
    centerTab(segIdx);
  }, [stripeIndex, index, segsVisible.length, centerTab]);

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      {/* Phone status bar (clock, signal, battery): DARK icons. The header
          under it is always white, but Android picks the icon colour from the
          phone's own theme — in dark mode it drew white icons on our white
          header, invisible (owner, 2026-10-10). Other apps set it to contrast
          with their own header, as this does. */}
      <StatusBar barStyle="dark-content" />
      {startPage === null ? (
        // Still deciding where the reader was (a fraction of a second).
        <View style={{ flex: 1, backgroundColor: "#fff" }} />
      ) : (
      <PagerView
        ref={pagerRef}
        style={{ flex: 1 }}
        initialPage={startPage}
        scrollEnabled={horizontalEnabled}
        onPageSelected={(e) => setIndex(e.nativeEvent.position)}
        onPageScroll={handlePageScroll}
        orientation="horizontal"
        offscreenPageLimit={1}
      >
        {/* Page 0: Categories */}
        <View key="__categories__" style={{ flex: 1 }}>
          <CategoriesPage
            categories={categories}
            activeCategory={category}
            savedMode={savedMode}
            savedCount={savedCount}
            onPickCategory={(id) => {
              setSavedMode(false); // picking a category leaves saved mode
              setCategory(id ?? null);
              go(1);
            }}
            onPickSaved={enterSaved}
            onOpenSearch={openSearch}
          />
        </View>

        {/* Segment pages.
            NEIGHBOUR MOUNT (2026-09-23, REGRESSION 16 step 2). Only the ACTIVE
            section used to be mounted; every neighbour was a blank white View.
            So each section swipe landed on a white page and built that
            section's cards from scratch (measured ≈ 430–475 ms on the dev build
            even with the data cached) — the "sticky" swipe. Now the active
            section AND its immediate neighbours (one each side) are mounted;
            a swipe reveals a finished page, and the new far-side neighbour is
            built one interaction-tick after landing (see mountCenter), out of
            sight. Sections further away stay blank
            exactly as before, matching offscreenPageLimit={1} on the pager.
            Safe because: usage counting (ADR-014) fires only on a vertical
            swipe finishing IN a section, the gesture bus (ADR-015) is set only
            by the section actually being dragged, and each mounted section
            draws only ~4 cards. To revert: MOUNT_RADIUS = 0. */}
        {segsVisible.map((seg, i) => {
          const Screen = SCREENS[seg.key];
          const pageIndex = i + 1;
          const isMounted = Math.abs(pageIndex - mountCenter) <= mountRadius;
          return (
            <View key={seg.key} style={{ flex: 1, paddingTop: TOP_SAFE_PAD }}>
              {Screen && isMounted ? (
                <SegmentPage
                  Screen={Screen}
                  segKey={seg.key}
                  category={category}
                  savedMode={savedMode}
                  focusItemId={searchFocus?.segKey === seg.key ? searchFocus.itemId : null}
                  onConsumeFocus={consumeFocus}
                />
              ) : (
                <View style={{ flex: 1, backgroundColor: "#fff" }} />
              )}
            </View>
          );
        })}
      </PagerView>
      )}

      {/* ---- Startup: connecting / can't reach server (first launch only) ---- */}
      {(bootState === "connecting" || bootState === "failed") && (
        <View style={[StyleSheet.absoluteFill, styles.bootWrap, { backgroundColor: colors.background }]}>
          {bootState === "connecting" ? (
            <>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.bootTitle, { color: colors.text }]}>Connecting…</Text>
              <Text style={[styles.bootSub, { color: colors.mutedText }]}>
                The first open can take up to a minute.
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.bootTitle, { color: colors.text }]}>Can't reach QuickRead</Text>
              <Text style={[styles.bootSub, { color: colors.mutedText }]}>
                Check your connection and try again.
              </Text>
              <Pressable
                onPress={() => {
                  setBootState("loading");
                  setBootAttempt((n) => n + 1);
                }}
                style={[styles.bootBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.bootBtnText}>Retry</Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      {/* ---- Top stripe of tab names (visible on feed pages only) ---- */}
      {index >= 1 && (
        <View pointerEvents="box-none" style={styles.stripeWrap}>
          <View
            style={[
              styles.stripeBar,
              // make it fully transparent; no border/shadow
              { backgroundColor: "transparent", borderWidth: 0 },
            ]}
          >
            <ScrollView
              ref={tabScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.stripeRow}
              onLayout={(e) => setTabBarWidth(e.nativeEvent.layout.width)}
              onContentSizeChange={(w) => setTabContentWidth(w)}
            >
              {segsVisible.map((s, i) => {
                const active = i === Math.max(0, stripeIndex - 1);
                return (
                  <View
                    key={s.key}
                    onLayout={(e) => {
                      const { x, width } = e.nativeEvent.layout;
                      tabLayoutsRef.current[i] = { x, width };
                    }}
                    style={styles.stripeItem}
                  >
                    <Pressable
                      onPress={() => go(1 + i)}
                      hitSlop={8}
                      style={styles.stripeBtn}
                    >
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.stripeTxt,
                          { color: active ? colors.success : colors.mutedText },
                          active && styles.stripeTxtActive,
                        ]}
                      >
                        {s.label || s.key}
                      </Text>
                      {active && <View style={[styles.underBar, { backgroundColor: colors.warning }]} />}
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      )}

      {/* ---- Active filter pill (feed pages only, and only while filtering) ----
           Absolutely positioned so it costs NO layout space: the card must not
           shift up and down as a filter comes and goes. Sits tight above the nav
           bar and centred on the home button, which clears the filter too. The
           card's text block is top-anchored, so this floats over empty space
           rather than over Read More.
           The × is the only tap target; the name capsule is inert, so a stray
           tap on the label cannot drop the filter. */}
      {index >= 1 && (!!category || savedMode) && (
        <View pointerEvents="box-none" style={styles.filterDock}>
          <View
            style={[
              styles.filterName,
              {
                backgroundColor: savedMode
                  ? SAVED_COLOR
                  : colorForCategory(category, categories),
              },
            ]}
            pointerEvents="none"
          >
            <Text style={styles.filterTxt} numberOfLines={1}>
              {savedMode ? "Saved" : category}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              if (savedMode) {
                exitSaved();
                return;
              }
              log("NAV", "filter pill → clear", { category });
              setCategory(null);
            }}
            hitSlop={12}
            style={[
              styles.filterClear,
              {
                backgroundColor: darken(
                  savedMode ? SAVED_COLOR : colorForCategory(category, categories)
                ),
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              savedMode ? "Leave saved articles" : `Clear the ${category} filter`
            }
          >
            <Feather name="x" size={13} color="#fff" />
          </Pressable>
        </View>
      )}

      {/* bottom ribbon */}
      <View style={styles.navSafe}>
        <View style={styles.navBar}>
          <Pressable onPress={goCategories} style={styles.navBtn} hitSlop={10}>
            <Feather name="search" size={22} color={isCategories ? "#fff" : "#8e8e8e"} />
          </Pressable>
          <Pressable onPress={goHome} style={styles.navBtn} hitSlop={10}>
            <Feather name="home" size={22} color={isHomeActive ? "#fff" : "#8e8e8e"} />
          </Pressable>
          <Pressable
            onPress={() => setProfileOpen((v) => !v)}
            style={styles.navBtn}
            hitSlop={10}
          >
            <Feather name="user" size={22} color={isProfileActive ? "#fff" : "#8e8e8e"} />
          </Pressable>
        </View>
      </View>

      {/* Profile sheet */}
      <ProfileOverlay
        visible={profileOpen}
        onClose={() => setProfileOpen(false)}
        segments={segsAll}
        savedCount={savedCount}
        onApplyVisibility={onApplyVisibility}
        pushOn={pushOn}
        onTogglePush={onTogglePush}
      />

      {/* Notification tap landing: covers the feed until the card is in place.
          Always WHITE, like the feed it covers (2026-10-18): it used the phone's
          theme colour, so on a dark-mode phone it could flash black. */}
      {pushCover ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#fff", zIndex: 50, elevation: 50 }]} />
      ) : null}

      {/* Notifications: our permission cards. */}
      <PushPrompt />

      {/* Search overlay */}
      <SearchScreen
        visible={searchOpen}
        onClose={() => {
          setSearchOpen(false);
          if (searchOrigin === "feed") {
            go(0);
          }
          setSearchOrigin(null);
        }}
        segments={searchSegments}
        initialQuery={searchBuf}
        initialSegmentKey={searchInitSegKey}
        onPickResult={(segKey, item, q) => {
          const idx = segsVisible.findIndex((s) => s.key === segKey);
          const page = idx >= 0 ? 1 + idx : 1;

          setSearchOpen(false);
          setSearchResume({ segKey, query: q });
          const id = item?._id || item?.id;
          setSearchFocus(id ? { segKey, itemId: String(id) } : null);

          requestAnimationFrame(() => {
            pagerRef.current?.setPage?.(page);
            log("SEARCH", "navigate → segment page", { segKey, page, id, query: q });
            setIndex(page);
          });
        }}
      />
    </View>
  );
}

export default memo(TabPagerImpl);

/* ---------------- styles ---------------- */
const styles = StyleSheet.create({
  bootWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    zIndex: 50,
    elevation: 50,
  },
  bootTitle: { fontSize: 18, fontWeight: "700", marginTop: 16, textAlign: "center" },
  bootSub: { fontSize: 14, marginTop: 6, textAlign: "center" },
  bootBtn: { marginTop: 20, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 24 },
  bootBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  gridWrap: {
    padding: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  catSearch: {
    backgroundColor: "#f1f1f1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  catSearchPlaceholder: {
    color: "#777",
    fontSize: 14,
  },

  tile: {
    width: "48%",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e1e1e1",
    backgroundColor: "#fff",
    alignItems: "center",
    padding: 10,
  },
  tileImgWrap: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 10,
    // overflow:"hidden" REMOVED (2026-08-30, SDK 57): rounded-corner child
    // clipping misdraws on the new architecture — clipped images rendered
    // invisible until a style change forced that frame to redraw, which is
    // why only the ACTIVE tile (it gains a border) showed its picture. The
    // image now rounds its own corners below; nothing depends on clipping.
    marginBottom: 6,
    // Transparent (was #eee, 2026-10-15): the grey box made transparent
    // illustrations look boxed in. All and Saved set their own dark colour.
    backgroundColor: "transparent",
  },
  tileImg: { width: "100%", height: "100%" },
  tileTxt: { fontSize: 15, fontWeight: "600", textAlign: "center" },

  /* "All" reads as a control, not a category with a missing picture */
  tileAll: {
    backgroundColor: "#111",
    alignItems: "center",
    justifyContent: "center",
  },
  tileAllGlyph: { color: "#fff", fontSize: 26, lineHeight: 30 },

  /* "Saved" is a source, not a category — same dark treatment as All, with a
     count so the reader can see at a glance whether anything is in there. */
  tileSaved: { backgroundColor: SAVED_COLOR, alignItems: "center", justifyContent: "center" },
  tileSavedInner: { alignItems: "center", justifyContent: "center", gap: 2 },
  tileSavedCount: { color: "#fff", fontSize: 12, fontWeight: "700" },

  /* the current filter is visible at a glance: pastel fill + coloured border
     are set inline on the tile (they depend on the category's colour); the
     label only gets heavier here. The old 3px blue box is gone (2026-10-16). */
  tileTxtActive: { fontWeight: "800" },

  /* bottom ribbon */
  /* --- active filter pill --- */
  // Both pills share FILTER_PILL_H so they read as one control split in two.
  filterDock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: BOTTOM_RIBBON_HEIGHT + 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  filterClear: {
    width: FILTER_PILL_H,
    height: FILTER_PILL_H,
    borderRadius: FILTER_PILL_H / 2,
    alignItems: "center",
    justifyContent: "center",
    // Solid, not translucent: whatever is behind must not bleed through and
    // make the pill unreadable over a light card.
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  filterName: {
    height: FILTER_PILL_H,
    maxWidth: "60%",
    // Horizontal padding only. Vertical fit comes from FILTER_PILL_H vs
    // lineHeight above; an explicit lineHeight is essential because RN
    // otherwise reserves ascender/descender space and the pill reads as
    // padded even at paddingVertical: 0.
    paddingHorizontal: 11,
    paddingVertical: 0,
    borderRadius: FILTER_PILL_H / 2,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  filterTxt: {
    color: "#fff",
    fontSize: FILTER_TXT_SIZE,
    lineHeight: FILTER_TXT_LINE,
    fontWeight: "700",
    letterSpacing: 0.2,
    includeFontPadding: false, // Android: drops the extra glyph box padding
    textAlignVertical: "center",
  },

  navSafe: { backgroundColor: "#000" },
  navBar: {
    backgroundColor: "#000",
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 10,
    height: BOTTOM_RIBBON_HEIGHT,
  },
  navBtn: { flex: 1, alignItems: "center", justifyContent: "center" },

  /* profile sheet */
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  sheetWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: "86%",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 14,
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#e5e7eb",
    alignSelf: "center",
    marginTop: 8,
    marginBottom: 6,
  },

  pHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#eee",
  },
  pTitle: { fontSize: 18, fontWeight: "700" },

  sectionTitle: { fontWeight: "700", fontSize: 16, marginBottom: 8, color: "#111" },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#eee",
  },
  prefLabel: { flex: 1, color: "#111" },
  prefHint: { fontSize: 12, color: "#888", marginTop: 4 },
  publisherNote: { fontSize: 12, color: "#888", marginTop: 12, textAlign: "center" },

  emptyWrap: { paddingVertical: 20, alignItems: "center" },
  emptyTitle: { fontWeight: "700", color: "#111", marginBottom: 6 },
  emptySub: { color: "#6b7280", textAlign: "center" },

  /* --- top stripe of tabs --- */
  stripeWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: TOP_SAFE_PAD + 6,
    alignItems: "center",
    zIndex: 30,
  },
  // fully transparent; no border/shadow/padding “pill”
  stripeBar: {
    minHeight: 30,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    maxWidth: "94%",
    ...Platform.select({
      android: { elevation: 0 },
      ios: {
        shadowColor: "transparent",
        shadowOpacity: 0,
        shadowRadius: 0,
        shadowOffset: { width: 0, height: 0 },
      },
    }),
  },
  stripeRow: {
    alignItems: "center",
    gap: 6,
  },
  stripeItem: { marginHorizontal: 4 },
  stripeBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14 },
  stripeTxt: { fontSize: 13, fontWeight: "600" },
  stripeTxtActive: { fontSize: 14, fontWeight: "800" },
  underBar: {
    alignSelf: "center",
    height: 2,
    borderRadius: 1,
    marginTop: 2,
    width: "60%",
  },
});
