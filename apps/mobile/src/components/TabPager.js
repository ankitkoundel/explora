// src/components/TabPager.js
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackHandler,
  Image,
  Keyboard,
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
import { fetchCategories, fetchSegments, preloadSegment } from "../hooks/useSegments";
import { useAppTheme } from "../theme/ThemeProvider"; // <- theme colors
import { log } from "../utils/logger";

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

const LAST_INDEX = "last:index";
const SEG_VIS = (k) => `seg:visible:${k}`;
const USAGE_TOTAL = "usage:total";
const USAGE_SEG = (k) => `usage:seg:${k}`;

const TOP_SAFE_PAD =
  Platform.OS === "android" ? Math.max(StatusBar.currentHeight ?? 24, 24) : 24;
const BOTTOM_RIBBON_HEIGHT = 60;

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

/* ---------------- Profile overlay (unchanged) ---------------- */
const ProfileOverlay = memo(function ProfileOverlay({
  visible,
  onClose,
  segments,
  onApplyVisibility,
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

  const toggle = async (k) => {
    const v = !(vis[k] ?? true);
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
          {segments.map((s) => (
            <View key={s.key} style={styles.prefRow}>
              <Text style={styles.prefLabel}>{s.label}</Text>
              <Switch value={vis[s.key] ?? true} onValueChange={() => toggle(s.key)} />
            </View>
          ))}

          <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Saved</Text>
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>It’s Empty Here</Text>
            <Text style={styles.emptySub}>Click on the bookmark icon to save an article</Text>
          </View>
        </ScrollView>
      </View>
    </View>
  );
});

/* ---------------- Categories page (unchanged) ---------------- */
const CategoriesPage = memo(function CategoriesPage({
  categories,
  activeCategory,
  onPickCategory,
  onOpenSearch,
}) {
  const start = useRef({ x: 0, y: 0 });
  const currentIndex = useMemo(() => {
    const id = activeCategory ?? null;
    return Math.max(0, categories.findIndex((c) => (c.key ?? c.id) === id));
  }, [activeCategory, categories]);

  const pick = useCallback(
    (c) => onPickCategory?.(c?.key ?? c?.id ?? null),
    [onPickCategory]
  );

  const onGrant = useCallback((e) => {
    const t = e.nativeEvent;
    start.current = { x: t.pageX, y: t.pageY };
  }, []);
  const onRelease = useCallback(
    (e) => {
      const t = e.nativeEvent;
      const dx = t.pageX - start.current.x;
      const dy = t.pageY - start.current.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        const dir = dx < 0 ? "next" : "prev";
        const len = categories.length;
        let idx = currentIndex;
        idx = dir === "next" ? (idx + 1) % len : (idx - 1 + len) % len;
        pick(categories[idx]);
      }
    },
    [categories, currentIndex, pick]
  );

  const logoLarge = require("../assets/logo_large.png");

  return (
    <View
      style={{ flex: 1, paddingTop: TOP_SAFE_PAD }}
      onStartShouldSetResponder={() => true}
      onResponderGrant={onGrant}
      onResponderRelease={onRelease}
    >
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
        {categories.map((c) => (
          <Pressable key={c.key || c.id} style={styles.tile} onPress={() => pick(c)}>
            <View style={styles.tileImgWrap}>
              {!!c.image && (
                <Image source={{ uri: c.image }} style={styles.tileImg} resizeMode="cover" />
              )}
            </View>
            <Text style={styles.tileTxt}>{c.name}</Text>
          </Pressable>
        ))}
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

  const pagerRef = useRef(null);
  const [index, setIndex] = useState(1);

  const [profileOpen, setProfileOpen] = useState(false);

  // Search overlay + state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchBuf, setSearchBuf] = useState("");
  const [searchInitSegKey, setSearchInitSegKey] = useState(null);
  const [searchResume, setSearchResume] = useState(null); // { segKey, query }
  const [searchFocus, setSearchFocus] = useState(null);   // { segKey, itemId }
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

  const computeVisible = useCallback(async (segList, posMap) => {
    const vis = [];
    for (const s of segList) {
      const raw = await AsyncStorage.getItem(SEG_VIS(s.key));
      const isVisible = raw === null ? true : raw === "true";
      if (isVisible) vis.push(s);
    }
    const total = parseInt((await AsyncStorage.getItem(USAGE_TOTAL)) || "0", 10) || 0;
    if (total >= 100) {
      const usage = {};
      for (const s of vis) {
        usage[s.key] =
          parseInt((await AsyncStorage.getItem(USAGE_SEG(s.key))) || "0", 10) || 0;
      }
      vis.sort(byUsageThenAdmin(usage, posMap));
      log("TabPager", "Applied usage-based ordering", { total });
    } else {
      vis.sort((a, b) => (posMap[a.key] ?? 0) - (posMap[b.key] ?? 0));
    }
    setSegsVisible(vis);
  }, []);

  // boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [segList, cats] = await Promise.all([fetchSegments(), fetchCategories()]);
      if (!mounted) return;

      const pos = {};
      segList.forEach((s, i) => (pos[s.key] = i));
      setAdminPos(pos);
      setSegsAll(segList);
      setCategories([{ id: null, key: null, name: "All", image: null, position: -1 }, ...cats]);

      await computeVisible(segList, pos);

      const lastIndexRaw = await AsyncStorage.getItem(LAST_INDEX);
      const saved = lastIndexRaw ? parseInt(lastIndexRaw, 10) : 1;
      const target = Number.isFinite(saved) ? Math.max(1, saved) : 1;
      setIndex(target);
      requestAnimationFrame(() => pagerRef.current?.setPage?.(target));

      setTimeout(() => {
        const segIdx = target - 1;
        if (segIdx >= 0 && segIdx < segsVisible.length) {
          const next = segsVisible[segIdx + 1]?.key;
          const prev = segsVisible[segIdx - 1]?.key;
          next && preloadSegment(next);
          prev && preloadSegment(prev);
        }
      }, 0);
    })();
    return () => { mounted = false; };
  }, [computeVisible, segsVisible.length]);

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

  useEffect(() => {
    AsyncStorage.setItem(LAST_INDEX, String(index)).catch(() => {});
  }, [index]);

  const onApplyVisibility = useCallback(async () => {
    await computeVisible(segsAll, adminPos);
  }, [computeVisible, segsAll, adminPos]);

  // preload neighbors
  useEffect(() => {
    const segIdx = index - 1;
    if (segIdx < 0) return;
    const next = segsVisible[segIdx + 1]?.key;
    const prev = segsVisible[segIdx - 1]?.key;
    next && preloadSegment(next);
    prev && preloadSegment(prev);
  }, [index, segsVisible]);

  const handlePageScroll = useCallback(
    (e) => {
      const { position, offset } = e.nativeEvent || {};
      if (typeof position !== "number" || typeof offset !== "number") return;
      if (offset > 0.05) {
        const neighborPage = position + 1;
        const segKey = segsVisible[neighborPage - 1]?.key;
        if (segKey) preloadSegment(segKey);
      }
    },
    [segsVisible]
  );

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
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, [searchOpen, searchResume, searchOrigin, go]);

  // ----- keep active tab centered in the top stripe
  useEffect(() => {
    const segIdx = Math.max(0, index - 1);
    centerTab(segIdx);
  }, [index, segsVisible.length, centerTab]);

  return (
    <View style={{ flex: 1, backgroundColor: "#fff" }}>
      <PagerView
        ref={pagerRef}
        style={{ flex: 1 }}
        initialPage={1}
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
            onPickCategory={(id) => {
              setCategory(id ?? null);
              go(1);
            }}
            onOpenSearch={openSearch}
          />
        </View>

        {/* Segment pages */}
        {segsVisible.map((seg, i) => {
          const Screen = SCREENS[seg.key];
          const pageIndex = i + 1;
          const isActive = pageIndex === index;
          return (
            <View key={seg.key} style={{ flex: 1, paddingTop: TOP_SAFE_PAD }}>
              {Screen && isActive ? (
                <Screen
                  segmentKey={seg.key}
                  category={category}
                  focusItemId={searchFocus?.segKey === seg.key ? searchFocus.itemId : null}
                  onConsumeFocus={() => {
                    if (searchFocus?.segKey === seg.key) setSearchFocus(null);
                  }}
                />
              ) : (
                <View style={{ flex: 1, backgroundColor: "#fff" }} />
              )}
            </View>
          );
        })}
      </PagerView>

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
                const active = i === Math.max(0, index - 1);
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

      {/* bottom ribbon */}
      <View style={styles.navSafe}>
        <View style={styles.navBar}>
          <Pressable onPress={() => go(0)} style={styles.navBtn} hitSlop={10}>
            <Feather name="search" size={22} color={isCategories ? "#fff" : "#8e8e8e"} />
          </Pressable>
          <Pressable onPress={() => go(1)} style={styles.navBtn} hitSlop={10}>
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
        onApplyVisibility={onApplyVisibility}
      />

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
    overflow: "hidden",
    marginBottom: 6,
    backgroundColor: "#eee",
  },
  tileImg: { width: "100%", height: "100%" },
  tileTxt: { fontSize: 15, fontWeight: "600", textAlign: "center" },

  /* bottom ribbon */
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
