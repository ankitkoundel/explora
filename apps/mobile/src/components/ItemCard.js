// src/components/ItemCard.js
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { Image } from "expo-image";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import PagerView from "react-native-pager-view";
import { Linking } from "react-native";
import ArticleReader from "./ArticleReader";
import { useAppTheme } from "../theme/ThemeProvider";
import { isBookmarked, toggleBookmark } from "../utils/bookmarks";
import { buildSizedUrl } from "../utils/imageUrl";
import { log, warn } from "../utils/logger";

// Self-contained fallback (1x1 gray PNG as data URI) — replaces via.placeholder.com,
// an external service that is often down/blocked and could hang missing-image cards (audit A8).
const FALLBACK_IMG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPcvGvPfwAGyQLKnufG0gAAAABJRU5ErkJggg==";
const getAspectRatio = (segmentKey) => (segmentKey === "top10" ? 2 / 3 : 16 / 9);

// ---- Capsule layout constants (keep pills in sync & width-stable) ----
const ICON_SIZE = 20;
const ICON_SLOT = 28;            // fixed slot per icon (prevents reflow when font loads)
const ICON_GAP = 14;             // visual space between icon slots
const CAPSULE_PAD_H = 10;        // horizontal padding inside capsules
const CAPSULE_PAD_V = 4;         // vertical padding inside capsules
const CAPSULE_HEIGHT = ICON_SLOT + CAPSULE_PAD_V * 2; // <-- identical height for both pills
const RIGHT_CAPSULE_MINW =
  ICON_SLOT * 4 + ICON_GAP * 3 + CAPSULE_PAD_H * 2;   // stable width for 4 icons

function pickSingleUrl(item, segmentKey) {
  const candidates = [item?.image, item?.image1, item?.imageUrl, item?.img].filter(
    (u) => typeof u === "string"
  );
  const url =
    candidates.find((u) => /^https?:\/\//i.test(u?.trim())) ||
    candidates.find((u) => u?.trim()) ||
    "";
  if (url) log("ItemCard", `Image chosen for ${segmentKey}`, url);
  else warn("ItemCard", `No image field found for ${segmentKey}`, item);
  return url || FALLBACK_IMG;
}
function sanitizeArray(arr = [], segmentKey = "top10") {
  const out = (Array.isArray(arr) ? arr : [])
    .filter((u) => typeof u === "string" && /^https?:\/\//i.test(u.trim()))
    .map((u) => u.trim());
  if (out.length) log("ItemCard", `Using ${out.length} images[] for ${segmentKey}`);
  else warn("ItemCard", `images[] empty/invalid for ${segmentKey}`);
  return out.length ? out : [FALLBACK_IMG];
}

// News meta line (owner, 2026-10-07; News only): "3 hours ago · The Hindu".
// Relative for the first 7 days, then the date ("7 Oct 2026"). The time is
// publishedAt when the admin set one, otherwise the upload time.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function newsWhen(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!iso || Number.isNaN(t)) return "";
  const min = Math.floor((now - t) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? "1 hour ago" : `${h} hours ago`;
  const d = Math.floor(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  const date = new Date(t);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function ItemCardImpl({ item, segmentKey, style, heroSplit = 0.3 }) {
  const { colors } = useAppTheme();
  const { width, height } = useWindowDimensions();
  const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};

  // Request at most screen width, capped by IMAGE_TARGET_WIDTH (default 900)
  const targetW = useMemo(() => {
    const cap = Number(EXTRA?.IMAGE_TARGET_WIDTH) > 0 ? Number(EXTRA.IMAGE_TARGET_WIDTH) : 900;
    const base = Math.round(width);
    return Math.min(cap, base);
  }, [width, EXTRA?.IMAGE_TARGET_WIDTH]);

  const id = useMemo(() => item?._id || item?.id || item?.slug || null, [item]);

  const [vote, setVote] = useState(0); // -1,0,1
  const [booked, setBooked] = useState(false);

  useEffect(() => {
    let mounted = true;
    isBookmarked(segmentKey, id).then((v) => mounted && setBooked(v));
    return () => {
      mounted = false;
    };
  }, [segmentKey, id]);

  const onBookmark = async () => setBooked(await toggleBookmark(segmentKey, id, item));

  // READ MORE.
  // hasFullArticle is a flag the list DOES carry (the body itself is
  // detailOnly, so the feed never ships it). readMoreUrl is a plain field.
  // In-app body wins; a link-only item opens the browser directly rather than
  // showing an overlay with nothing in it.
  const hasBody = !!item?.hasFullArticle;
  const readMoreUrl = item?.readMoreUrl || "";
  const canReadMore = hasBody || !!readMoreUrl;
  const [readerOpen, setReaderOpen] = useState(false);

  const onReadMore = async () => {
    if (hasBody) {
      log("ItemCard", "Read More opened", { segmentKey, id });
      setReaderOpen(true);
      return;
    }
    try {
      await Linking.openURL(readMoreUrl);
      log("ItemCard", "Read More external", { segmentKey, id, url: readMoreUrl });
    } catch (e) {
      warn("ItemCard", "Could not open Read More link", e?.message);
    }
  };
  const onShare = async () => {
    try {
      const title = item?.title || item?.question || item?.fact || "QuickRead";
      const link =
        item?.url ||
        item?.link ||
        item?.shareUrl ||
        (Array.isArray(item?.images) && item.images[0]) ||
        pickSingleUrl(item, segmentKey);
      await Share.share({ title, message: `${title}\n${link}` });
      log("ItemCard", "Share tapped", { segmentKey, id });
    } catch (e) {
      warn("ItemCard", "Share failed", e?.message);
    }
  };

  const ar = getAspectRatio(segmentKey);
  const isTop10 = segmentKey === "top10";

  const pagerRef = useRef(null);
  // The image list is worked out ONCE, inside the initialiser. It used to be
  // worked out on every render for Top 10 (a wasted pass over 10 URLs each time).
  const [imgUris, setImgUris] = useState(() =>
    isTop10 ? sanitizeArray(item?.images, segmentKey) : [pickSingleUrl(item, segmentKey)]
  );
  const [page, setPage] = useState(0);
  const errorLogged = useRef({});

  // BUILT-TWICE FIX (2026-09-21, REGRESSION 16). This effect exists to reset the
  // images when a card is handed a DIFFERENT item. It also ran on first mount,
  // where it re-set the very list the initialiser above had just produced — as
  // a new array, so React re-rendered every card a second time on every section
  // visit (visible in the debug log as each "Image chosen" line appearing
  // twice). The first run is now skipped; later runs behave exactly as before.
  const didMountRef = useRef(false);
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (isTop10) {
      const clean = sanitizeArray(item?.images, segmentKey);
      setImgUris(clean);
      setPage(0);
      errorLogged.current = {};
    } else {
      setImgUris([pickSingleUrl(item, segmentKey)]);
      errorLogged.current = {};
    }
  }, [item, segmentKey, isTop10]);

  const sizedUris = useMemo(
    () => imgUris.map((u) => buildSizedUrl(u || FALLBACK_IMG, targetW, { ar })),
    [imgUris, targetW, ar]
  );

  // MICRO-THUMB placeholders (ADR-010). The stored ~1-2KB rendition shows
  // instantly — pixelated but recognisably the picture — and the full image
  // fades in over it. Thumbs deliberately BYPASS buildSizedUrl: they are
  // already tiny, and a CDN transform of a 1KB file is pure waste. Where no
  // thumb exists (all pre-backfill content) every prop below resolves to
  // exactly the old behaviour: no placeholder, transition 0.
  const thumbUris = useMemo(() => {
    const valid = (u) => (typeof u === "string" && /^https?:\/\//i.test(u.trim()) ? u.trim() : null);
    if (isTop10) {
      const arr = Array.isArray(item?.imagesThumb) ? item.imagesThumb : [];
      return imgUris.map((_, i) => valid(arr[i]));
    }
    return [valid(item?.imageThumb)];
  }, [item, isTop10, imgUris]);
  const handleImgError = (idx = 0) => {
    if (!errorLogged.current[idx]) {
      warn("ItemCard", "Image failed to load", imgUris[idx]);
      errorLogged.current[idx] = true;
    }
    setImgUris((prev) => prev.map((u, i) => (i === idx ? FALLBACK_IMG : u)));
  };

  const goNext = () => {
    if (!isTop10 || imgUris.length <= 1) return;
    const next = (page + 1) % imgUris.length;
    setPage(next);
    pagerRef.current?.setPage?.(next);
    log("ItemCard", `Top10 next -> ${next + 1}/${imgUris.length}`);
  };
  const goPrev = () => {
    if (!isTop10 || imgUris.length <= 1) return;
    if (page === 0) return;
    const prev = page - 1;
    setPage(prev);
    pagerRef.current?.setPage?.(prev);
    log("ItemCard", `Top10 prev -> ${prev + 1}/${imgUris.length}`);
  };

  const titleTxt = item?.title || item?.question || item?.fact || item?.name || "Untitled";
  const subTxt = item?.summary || item?.answer || item?.description || "";

  // Small logo on the left capsule
  const logoSmall = require("../assets/logo_small.png");

  // Animated icon “pop” on press
  const likeScale = useRef(new Animated.Value(1)).current;
  const dislikeScale = useRef(new Animated.Value(1)).current;
  const bookmarkScale = useRef(new Animated.Value(1)).current;
  const shareScale = useRef(new Animated.Value(1)).current;

  const animatePress = (animVal) => {
    Animated.sequence([
      Animated.timing(animVal, { toValue: 0.9, duration: 100, useNativeDriver: true }),
      Animated.spring(animVal, { toValue: 1, friction: 3, useNativeDriver: true }),
    ]).start();
  };

  // 40/60 split (you currently pass 0.3; keep as is unless you change the prop)
  const pageH = style?.height ?? height;
  const heroHeight = Math.max(180, Math.round(pageH * heroSplit));

  return (
    <View style={[styles.card, style, { backgroundColor: colors.surface }]}>
      {/* IMAGE */}
      <View
        style={[
          styles.imageWrapper,
          isTop10 ? { aspectRatio: ar } : { height: heroHeight },
        ]}
      >
        {isTop10 && sizedUris.length > 1 ? (
          <>
            <PagerView
              ref={pagerRef}
              style={styles.pager}
              initialPage={0}
              orientation="horizontal"
              scrollEnabled={false}
              onPageSelected={(e) => setPage(e.nativeEvent.position)}
            >
              {sizedUris.map((uri, idx) => (
                <View key={`${id ?? "x"}:${idx}`} style={{ flex: 1 }}>
                  <Image
                    source={{ uri: uri || FALLBACK_IMG }}
                    style={styles.imageFill}
                    contentFit="cover"
                    placeholder={thumbUris[idx] ? { uri: thumbUris[idx] } : undefined}
                    placeholderContentFit="cover"
                    // 300ms eased cross-dissolve: under ~200ms a crossfade reads
                    // as a CUT, not a fade (that mistake shipped first as 150).
                    // On fast WiFi the full image can still land before the
                    // fade has room to breathe — the transition only stretches
                    // out on slow connections, which is exactly where it earns
                    // its keep.
                    transition={
                      thumbUris[idx]
                        ? { duration: 300, effect: "cross-dissolve", timing: "ease-in-out" }
                        : 0
                    }
                    // "memory-disk" (2026-08-30, SDK 57): the previous value "immutable" was
                    // never a real cachePolicy — expo-image v2 silently ignored the unknown
                    // word, v3's stricter native enum rejects it with a console error on
                    // EVERY card render. "memory-disk" delivers the intended behaviour: our
                    // image filenames are unique per upload, so aggressive caching is safe.
                    cachePolicy="memory-disk"
                    priority="high"
                    allowDownscaling
                    onError={() => handleImgError(idx)}
                  />
                </View>
              ))}
            </PagerView>

            {/* dots on right */}
            <View style={styles.vdotsRight}>
              {sizedUris.map((_, i) => (
                <View
                  key={`dot-${i}`}
                  style={[styles.vdot, { backgroundColor: i === page ? "#fff" : "#999" }]}
                />
              ))}
            </View>

            {/* tap halves */}
            <Pressable style={styles.topHalf} onPress={goPrev} />
            <Pressable style={styles.bottomHalf} onPress={goNext} />
          </>
        ) : (
          <Image
            source={{ uri: sizedUris[0] || FALLBACK_IMG }}
            style={styles.imageFill}
            contentFit="cover"
            placeholder={thumbUris[0] ? { uri: thumbUris[0] } : undefined}
            placeholderContentFit="cover"
            transition={
              thumbUris[0]
                ? { duration: 300, effect: "cross-dissolve", timing: "ease-in-out" }
                : 0
            }
            cachePolicy="memory-disk" // see note on the top10 Image above
            priority="high"
            allowDownscaling
            onError={() => handleImgError(0)}
          />
        )}
      </View>

      {/* SPLIT CAPSULES */}
      <View style={styles.capsuleRow}>
        {/* Left: Logo capsule (synced height/padding with right capsule) */}
        {/* Pills take the CARD's surface colour (2026-09-25): hard-coded white read
            as notches in light mode but as floating capsules in dark mode. */}
        <View style={[styles.leftCapsule, { backgroundColor: colors.surface }]}>
          <Image source={logoSmall} style={styles.brandLogo} contentFit="contain" />
        </View>

        {/* Right: Icons capsule (fixed slots + stable width) */}
        <View style={[styles.rightCapsule, { backgroundColor: colors.surface }]}>
          {/* 👍 Like */}
          <Pressable
            onPress={() => {
              setVote(vote === 1 ? 0 : 1);
              animatePress(likeScale);
            }}
            hitSlop={8}
          >
            <Animated.View style={[styles.iconSlot, { transform: [{ scale: likeScale }] }]}>
              <MaterialCommunityIcons
                name={vote === 1 ? "thumb-up" : "thumb-up-outline"}
                size={ICON_SIZE}
                color={colors.success}
              />
            </Animated.View>
          </Pressable>

          {/* 👎 Dislike */}
          <Pressable
            onPress={() => {
              setVote(vote === -1 ? 0 : -1);
              animatePress(dislikeScale);
            }}
            hitSlop={8}
          >
            <Animated.View style={[styles.iconSlot, { transform: [{ scale: dislikeScale }] }]}>
              <MaterialCommunityIcons
                name={vote === -1 ? "thumb-down" : "thumb-down-outline"}
                size={ICON_SIZE}
                color={colors.danger}
              />
            </Animated.View>
          </Pressable>

          {/* 🔖 Bookmark */}
          <Pressable
            onPress={() => {
              onBookmark();
              animatePress(bookmarkScale);
            }}
            hitSlop={8}
          >
            <Animated.View style={[styles.iconSlot, { transform: [{ scale: bookmarkScale }] }]}>
              <MaterialCommunityIcons
                name={booked ? "bookmark" : "bookmark-outline"}
                size={ICON_SIZE}
                color={colors.warning}
              />
            </Animated.View>
          </Pressable>

          {/* 📤 Share */}
          <Pressable
            onPress={() => {
              onShare();
              animatePress(shareScale);
            }}
            hitSlop={8}
          >
            <Animated.View style={[styles.iconSlot, { transform: [{ scale: shareScale }] }]}>
              <MaterialCommunityIcons name="share-variant" size={ICON_SIZE} color={colors.primary} />
            </Animated.View>
          </Pressable>
        </View>
      </View>

      {/* TEXT — the whole white area under the picture is one tap target for
          Read More (owner, 2026-10-07): it opens the full article page, or the
          link when there is only a link. Cards with neither are not tappable.
          Vertical swipes that start here still page the feed (a press is
          cancelled as soon as the finger moves). */}
      <Pressable
        style={styles.textWrap}
        onPress={canReadMore ? onReadMore : undefined}
        disabled={!canReadMore}
        accessibilityRole={canReadMore ? "button" : undefined}
        accessibilityLabel={canReadMore ? (hasBody ? "Read the full article" : "Open the full story") : undefined}
      >
        <Text style={[styles.title, { color: colors.text }]}>{titleTxt}</Text>
        {!!subTxt && (
          <Text style={[styles.subtitle, { color: colors.mutedText }]} numberOfLines={3}>
            {subTxt}
          </Text>
        )}

        {segmentKey === "news" && (
          <Text style={[styles.newsMeta, { color: colors.mutedText }]} numberOfLines={1}>
            {[newsWhen(item?.publishedAt || item?.createdAt), item?.source].filter(Boolean).join(" · ")}
          </Text>
        )}

        {canReadMore && (
          <Pressable
            onPress={onReadMore}
            hitSlop={8}
            style={styles.readMoreRow}
            accessibilityRole="button"
            accessibilityLabel={hasBody ? "Read the full article" : "Open the full story"}
          >
            <Text style={[styles.readMoreTxt, { color: colors.primary }]}>
              {hasBody ? "Read More" : "Open full story"}
            </Text>
            <MaterialCommunityIcons
              name={hasBody ? "chevron-right" : "open-in-new"}
              size={hasBody ? 18 : 14}
              color={colors.primary}
            />
          </Pressable>
        )}
      </Pressable>

      {hasBody && (
        <ArticleReader
          visible={readerOpen}
          segmentKey={segmentKey}
          item={item}
          onClose={() => setReaderOpen(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // No top inset (2026-10-07): the 8 px gap under the section tabs now belongs
  // to the header (SegmentPager cardWindow marginTop), so a card dragged up
  // slides under the tabs from its first pixel instead of moving a white strip.
  card: { padding: 0 },

  imageWrapper: {
    width: "100%",
    overflow: "hidden",
    backgroundColor: "#eee",
    position: "relative",
    // corners (rounded top, square bottom)
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  pager: { flex: 1 },
  imageFill: { width: "100%", height: "100%" },

  vdotsRight: {
    position: "absolute",
    right: 6,
    top: 0,
    bottom: 0,
    width: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  vdot: { width: 6, height: 6, borderRadius: 3, opacity: 0.9 },

  topHalf: { position: "absolute", left: 0, right: 0, top: 0, height: "50%" },
  bottomHalf: { position: "absolute", left: 0, right: 0, bottom: 0, height: "50%" },

  // Split capsules (no stroke/border; background comes from the theme at render)
  capsuleRow: {
    alignSelf: "center",
    marginTop: -14,
    marginBottom: 8,
    width: "92%",
    flexDirection: "row",
    alignItems: "center",            // vertical centering inside fixed-height pills
    justifyContent: "space-between",
  },

  // Keep capsules in sync (same padding & fixed height)
  leftCapsule: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingHorizontal: CAPSULE_PAD_H,
    paddingVertical: CAPSULE_PAD_V,
    marginLeft: -14,
    height: CAPSULE_HEIGHT,          // <- fixed height, matches right capsule
  },
  rightCapsule: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingHorizontal: CAPSULE_PAD_H,
    paddingVertical: CAPSULE_PAD_V,
    marginRight: -14,
    minWidth: RIGHT_CAPSULE_MINW,    // <- width-stable to prevent jump
    justifyContent: "space-between", // distribute fixed icon slots evenly
    height: CAPSULE_HEIGHT,          // <- fixed height, matches left capsule
  },
  iconSlot: {
    width: ICON_SLOT,
    height: ICON_SLOT,               // ensures true vertical centering
    alignItems: "center",
    justifyContent: "center",
  },

  // Keep logo proportional (no distortion) and centered nicely
  brandLogo: {
    height: CAPSULE_HEIGHT - CAPSULE_PAD_V * 2,
    width: undefined,
    aspectRatio: 3.8,
  },

  // NEW: text wrapper for horizontal padding
  // flex: 1 so the tap target runs from under the picture to the card's bottom.
  textWrap: {
    flex: 1,
    paddingHorizontal: 12,
  },

  title: { fontSize: 16, fontWeight: "700", marginTop: 4, marginBottom: 6 },
  subtitle: { fontSize: 14 },
  newsMeta: { fontSize: 12, marginTop: 6, opacity: 0.85 },

  // Text link rather than a fifth capsule icon: the capsule width is fixed for
  // four slots, and "Read More" needs to say what it is.
  readMoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 8,
    alignSelf: "flex-start",
  },
  readMoreTxt: { fontSize: 14, fontWeight: "700" },
});

export default React.memo(ItemCardImpl, (a, b) => {
  const ga = a.item?._id || a.item?.id || a.item?.slug;
  const gb = b.item?._id || b.item?.id || b.item?.slug;
  if (ga !== gb) return false;
  if (a.segmentKey !== b.segmentKey) return false;
  const ph = a.style?.height ?? 0,
    nh = b.style?.height ?? 0;
  return ph === nh;
});
