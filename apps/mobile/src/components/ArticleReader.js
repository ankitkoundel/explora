// src/components/ArticleReader.js
// Full-screen "Read More" overlay. Slides up over the card, scrolls, closes on
// X or Android back. Deliberately self-contained (RULES R7):
//   - it is a Modal, so it renders above the pager without TabPager knowing
//   - it fetches its own content, so no props thread through SegmentPager
//   - the vertical article swipe underneath keeps working untouched
//
// Why it fetches: fullArticle is detailOnly, so the feed list never carries
// article bodies. The body is loaded the moment a reader opens one, and only
// then.
//
// SUMMARY IS NOT REPEATED HERE. The card already showed it, so restating it
// makes a reader either read the same words twice or hunt for the line they
// left off at. The registry carries a per-segment `readerShowsSummary` switch
// (all false today); when a segment turns it on, the summary renders as a
// STANDFIRST — muted italic above a divider — so the eye reads it as an intro
// and drops to the body, rather than as the article's first paragraph.
// The editorial rule that goes with this: a full article always opens from the
// beginning. The summary is a teaser, never paragraph one.
//
// SHOW_SUMMARY is the local mirror of that registry flag. It stays hardcoded
// until a segment actually needs `true`; at that point the value comes from
// /api/v1/segments instead of this constant.
//
// EXCEPTION, per article (`showSummary` prop, 2026-10-14, feature/play-
// compliance): a News card fits its whole summary on the card (ItemCard
// fit-to-card). On a very small phone with very large text it may still have
// to cut the summary with "…"; that card passes showSummary, and this page
// then shows the full summary as the standfirst, so the reader never loses
// the end of it. Such a card opens this page even without a full article.
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { getContentItem } from "../api/v1";
import { useAppTheme } from "../theme/ThemeProvider";
import { log, warn } from "../utils/logger";

// Mirrors engine/registry.js `readerShowsSummary`, which is false for every
// segment. Flip per-segment via the API when that changes — see the note above.
const SHOW_SUMMARY = false;

/** Segment-aware title/body pickers — mirrors the registry's field shapes. */
function pickTitle(item) {
  return item?.title || item?.question || "";
}
function pickSummary(item) {
  return item?.summary || item?.answer || item?.fact || "";
}

export default function ArticleReader({ visible, segmentKey, item, showSummary = false, onClose }) {
  const { colors, isDark } = useAppTheme();
  const id = item?.id || item?._id || null;

  const [full, setFull] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!visible || !id) return;
    // Only fetch when there is a body to fetch. A News card whose summary was
    // cut (showSummary) opens this page without one: it shows the title, the
    // full summary and, if there is one, the "Open full story" link.
    if (!item?.hasFullArticle) {
      setFull(item);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const data = await getContentItem(segmentKey, id);
        if (!alive) return;
        setFull(data);
        log("ArticleReader", "Loaded article", { segmentKey, id });
      } catch (e) {
        if (!alive) return;
        setError(e?.message || "Could not load this article");
        warn("ArticleReader", "Load failed", e?.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [visible, segmentKey, id, item]);

  // Reset between articles so a previous body never flashes behind a new one.
  useEffect(() => {
    if (!visible) {
      setFull(null);
      setError(null);
    }
  }, [visible]);

  const openExternal = useCallback(async () => {
    const url = full?.readMoreUrl || item?.readMoreUrl;
    if (!url) return;
    try {
      await Linking.openURL(url);
      log("ArticleReader", "Opened external link", { url });
    } catch (e) {
      warn("ArticleReader", "Could not open link", e?.message);
    }
  }, [full, item]);

  const shown = full || item || {};
  const title = pickTitle(shown);
  const body = shown.fullArticle || "";
  const summary = pickSummary(shown);
  const image = shown.image || item?.image || null;
  const externalUrl = shown.readMoreUrl || item?.readMoreUrl || null;

  return (
    <Modal
      visible={!!visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      transparent={false}
      statusBarTranslucent
    >
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {/* This page follows the app's theme, so its status-bar icons must too:
            light icons on the dark page, dark icons on the light one. */}
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
        {/* header */}
        <View style={[styles.header, { borderBottomColor: colors.mutedText + "33" }]}>
          <Text
            style={[styles.headerTitle, { color: colors.mutedText }]}
            numberOfLines={1}
          >
            Read More
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close article"
          >
            <MaterialCommunityIcons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {!!image && (
            <Image
              source={{ uri: image }}
              style={styles.hero}
              contentFit="cover"
              transition={120}
            />
          )}

          {!!title && (
            <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          )}

          {(SHOW_SUMMARY || showSummary) && !!summary && (
            <View style={styles.standfirstWrap}>
              <Text style={[styles.standfirst, { color: colors.mutedText }]}>
                {summary}
              </Text>
              <View style={[styles.rule, { backgroundColor: colors.mutedText + "33" }]} />
            </View>
          )}

          {loading && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
              <Text style={[styles.hint, { color: colors.mutedText }]}>
                Loading article…
              </Text>
            </View>
          )}

          {!!error && !loading && (
            <View style={styles.center}>
              <Text style={[styles.hint, { color: colors.danger }]}>{error}</Text>
            </View>
          )}

          {!loading && !error && !!body && (
            <Text style={[styles.body, { color: colors.text }]}>{body}</Text>
          )}

          {!!externalUrl && (
            <Pressable
              onPress={openExternal}
              style={[styles.linkBtn, { borderColor: colors.primary }]}
              accessibilityRole="link"
              accessibilityLabel="Open the full story in your browser"
            >
              <MaterialCommunityIcons
                name="open-in-new"
                size={18}
                color={colors.primary}
              />
              <Text style={[styles.linkTxt, { color: colors.primary }]}>
                Open full story
              </Text>
            </Pressable>
          )}

          <View style={{ height: 48 }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 48, // clears the status bar (statusBarTranslucent)
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: 13, fontWeight: "600", letterSpacing: 0.5 },

  scroll: { paddingHorizontal: 20, paddingTop: 16 },
  hero: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 12,
    marginBottom: 16,
    backgroundColor: "#eee",
  },
  title: { fontSize: 24, fontWeight: "700", lineHeight: 32, marginBottom: 18 },
  // Standfirst: deliberately unlike body text, so a repeated summary reads as
  // an introduction to skim past rather than the first paragraph to read.
  standfirstWrap: { marginBottom: 20 },
  standfirst: { fontSize: 16, lineHeight: 24, fontStyle: "italic", marginBottom: 14 },
  rule: { height: StyleSheet.hairlineWidth, width: "100%" },
  // Long-form reading: generous line height, comfortable measure.
  body: { fontSize: 17, lineHeight: 28 },

  center: { alignItems: "center", paddingVertical: 28, gap: 10 },
  hint: { fontSize: 14 },

  linkBtn: {
    marginTop: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  linkTxt: { fontSize: 15, fontWeight: "600" },
});
