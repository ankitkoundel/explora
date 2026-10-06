// src/components/AdCard.js
// A sold ad drawn AS A CARD in a section's vertical feed (feature/ads,
// session 3; owner 2026-10-03/06: ads should flow like content, as a clean
// image page). The reader swipes onto it and past it exactly like an article.
//
// Look (owner, 2026-10-06): the ad image alone, filling a card with all four
// corners rounded (12 px) and the same 8 px top inset as an article card; the
// bottom stops above the app's bottom bar so the lower corners show. No ribbon.
// One tiny "Ad" mark in the top-right corner is the only label — kept on
// purpose: ads must be identifiable (Google Play ads policy, ASCI code, India's
// 2023 dark-pattern guidelines list "disguised advertisement"). It is the
// smallest form of that, not a design element.
// Tap anywhere: open the advertiser's (UTM-tagged) link and record a click.
// Impressions are counted by SegmentPager (1 s on this card).
import { Image } from "expo-image";
import { memo } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "../theme/ThemeProvider";
import { recordClick } from "../utils/adStore";
import { warn } from "../utils/logger";

const BOTTOM_BAR_CLEARANCE = 68; // app's bottom bar (60) + 8 px breathing room

function AdCard({ entry, style }) {
  const { colors } = useAppTheme();
  const { ad } = entry;

  const open = async () => {
    recordClick(entry);
    try {
      await Linking.openURL(ad.link);
    } catch (e) {
      warn("Ads", "could not open ad link", e?.message);
    }
  };

  return (
    <View style={[styles.card, style, { backgroundColor: colors.surface }]}>
      <Pressable style={styles.frame} onPress={open} accessibilityRole="link" accessibilityLabel="Advertisement">
        <Image source={{ uri: ad.mediaUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} cachePolicy="memory-disk" />
        <Text style={styles.adMark}>Ad</Text>
      </Pressable>
    </View>
  );
}

export default memo(AdCard, (a, b) => a.entry === b.entry && a.style === b.style);

const styles = StyleSheet.create({
  card: { paddingTop: 8, paddingBottom: BOTTOM_BAR_CLEARANCE },
  frame: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#111",
    borderRadius: 12,
  },
  adMark: {
    position: "absolute",
    top: 8,
    right: 10,
    color: "rgba(255,255,255,0.75)",
    fontSize: 10,
    fontWeight: "600",
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowRadius: 2,
  },
});
