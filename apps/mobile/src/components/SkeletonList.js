// src/components/SkeletonList.js
// Loading placeholder for the feed.
//
// Rewritten 2026-08-25 for two reasons found together:
//
// 1. It was INVISIBLE. Every block was painted with colors.skeletonBase /
//    colors.skeletonHi, and neither existed in palette.js — both resolved to
//    undefined, which React Native treats as transparent. White blocks on a
//    white page. It went unnoticed because the guard that rendered this
//    component was dead code (`loading && !items`, where items is always an
//    array, so the condition was never true). Fixing the guard revealed it.
//
// 2. It was the WRONG SHAPE. It drew six list rows with 64px thumbnails, but
//    the feed is a full-screen vertical pager showing ONE card per page: hero
//    image across the top ~30%, two pill controls overlapping its lower edge,
//    then a title and up to three summary lines. A placeholder that does not
//    match causes a visible jump when real content arrives, which is the
//    opposite of what a placeholder is for.
//
// Mirrors ItemCard's geometry deliberately. If that card's layout changes,
// this should follow — the two are a pair.
//
// ALWAYS LIGHT (2026-10-18). The feed is light-only: pages, cards and the
// "Nothing to show" screen are fixed white (SegmentPager). This placeholder
// used the PHONE's theme, so on a dark-mode phone it painted a near-black
// page for the moment a list was loading — a black flash between white
// screens (owner test: fast swipes with a category filter, where every
// section asks for its filtered list on arrival). It now always uses the
// light palette, matching the page it sits in. The Read More page still
// follows the phone's theme on purpose; this change does not touch it.
import { useEffect, useRef } from "react";
import { Animated, Platform, StatusBar, StyleSheet, useWindowDimensions, View } from "react-native";
import { palette } from "../theme/palette";

// Matches SegmentPager's TOP_SAFE_PAD so the hero block starts where the real
// image starts.
const TOP_SAFE_PAD =
  Platform.OS === "android" ? Math.max(StatusBar.currentHeight ?? 24, 24) : 24;

// ItemCard: heroSplit 0.3, floor of 180. CAPSULE_HEIGHT = ICON_SLOT(28) + pad.
const HERO_SPLIT = 0.3;
const CAPSULE_HEIGHT = 40;

// The feed's colours, whatever the phone's theme (see ALWAYS LIGHT above).
const colors = palette.light;

export default function SkeletonList({ heroSplit = HERO_SPLIT }) {
  const { height } = useWindowDimensions();
  const pulse = useRef(new Animated.Value(0.55)).current;

  // Slow breathing rather than a fast shimmer: this sits under real content for
  // a few hundred milliseconds, and anything quicker reads as a glitch.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1500, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 1500, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const usableHeight = Math.max(300, height - TOP_SAFE_PAD);
  const heroHeight = Math.max(180, Math.round(usableHeight * heroSplit));
  const base = { backgroundColor: colors.skeletonBase };
  const hi = { backgroundColor: colors.skeletonHi };

  return (
    <View style={[styles.root, { paddingTop: TOP_SAFE_PAD, backgroundColor: colors.surface }]}>
      <Animated.View style={{ opacity: pulse }}>
        {/* Hero image */}
        <View style={[styles.hero, base, { height: heroHeight }]} />

        {/* The two pill controls, overlapping the image's lower edge */}
        <View style={styles.capsuleRow}>
          <View style={[styles.leftCapsule, hi]} />
          <View style={[styles.rightCapsule, hi]} />
        </View>

        {/* Title, then summary lines */}
        <View style={styles.textWrap}>
          <View style={[styles.titleLine, base]} />
          <View style={[styles.line, base, { width: "96%" }]} />
          <View style={[styles.line, base, { width: "88%" }]} />
          <View style={[styles.line, base, { width: "54%" }]} />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: {
    width: "100%",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  capsuleRow: {
    alignSelf: "center",
    marginTop: -14,
    marginBottom: 8,
    width: "92%",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  leftCapsule: { width: 96, height: CAPSULE_HEIGHT, borderRadius: 16, marginLeft: -14 },
  rightCapsule: { width: 132, height: CAPSULE_HEIGHT, borderRadius: 16, marginRight: -14 },
  textWrap: { paddingHorizontal: 12, marginTop: 4 },
  titleLine: { height: 18, borderRadius: 9, width: "72%", marginBottom: 12 },
  line: { height: 13, borderRadius: 7, marginBottom: 8 },
});
