// src/components/AdCard.js
// A sold ad drawn AS A CARD in a section's vertical feed (feature/ads; owner
// 2026-10-03/06: ads flow like content, as a clean image or video page). The
// reader swipes onto it and past it exactly like an article.
//
// Look (owner, 2026-10-06): the ad image — or video — alone, filling a card
// with all four corners rounded (12 px) and the same 8 px top inset as an
// the window cards move in; the bottom stops above the app's bottom bar and
// the phone's navigation bar (measured, see bottomGap) so the lower corners show. No ribbon. One tiny "Ad" mark in the top-right corner is the
// only label — kept on purpose: ads must be identifiable (Google Play ads
// policy, ASCI code, India's 2023 dark-pattern guidelines list "disguised
// advertisement"). It is the smallest form of that, not a design element.
// Tap anywhere: open the advertiser's (UTM-tagged) link and record a click.
// Impressions are counted by SegmentPager (1 s on this card).
//
// Video (session 4): plays muted and looping only while this card is the one on
// screen, in the section on screen, with the app in the foreground; paused
// otherwise. A small speaker button (bottom-right) turns sound on/off; it
// resets to muted whenever the reader leaves the card. The poster image shows
// until the first frame is ready.
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { memo, useEffect, useState } from "react";
import { AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "../theme/ThemeProvider";
import { subscribeActiveSegment } from "../utils/activeSegment";
import { recordClick } from "../utils/adStore";
import { warn } from "../utils/logger";

function VideoAd({ ad, segment, isCurrent }) {
  const [muted, setMuted] = useState(true);
  const [sectionOnScreen, setSectionOnScreen] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const player = useVideoPlayer(ad.mediaUrl, (p) => {
    p.loop = true;
    p.muted = true;
  });

  useEffect(() => subscribeActiveSegment((key) => setSectionOnScreen(key === segment)), [segment]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  const playing = isCurrent && sectionOnScreen && appActive;
  useEffect(() => {
    try {
      if (playing) player.play();
      else player.pause();
    } catch {}
  }, [playing, player]);
  useEffect(() => {
    if (!isCurrent) setMuted(true);
  }, [isCurrent]);
  useEffect(() => {
    try {
      player.muted = muted;
    } catch {}
  }, [muted, player]);

  return (
    <>
      {ad.thumbUrl ? (
        <Image source={{ uri: ad.thumbUrl }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
      ) : null}
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
        // TextureView, not SurfaceView: a SurfaceView is drawn outside the
        // normal view tree and ignores the pager's stack motion (scale, dim,
        // depth) and the window's rounded corners.
        surfaceType="textureView"
        allowsFullscreen={false}
        allowsPictureInPicture={false}
      />
      <Pressable
        style={styles.speaker}
        onPress={() => setMuted((m) => !m)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={muted ? "Turn sound on" : "Turn sound off"}
      >
        <Feather name={muted ? "volume-x" : "volume-2"} size={18} color="#fff" />
      </Pressable>
    </>
  );
}

// bottomGap: how far the card's frame stops above the bottom of its page, so
// the lower corners and the speaker button clear the app's bottom bar and the
// phone's navigation bar (measured by SegmentPager).
function AdCard({ entry, style, isCurrent, bottomGap = 108 }) {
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
    <View style={[styles.card, style, { backgroundColor: colors.surface, paddingBottom: bottomGap }]}>
      <Pressable style={styles.frame} onPress={open} accessibilityRole="link" accessibilityLabel="Advertisement">
        {ad.mediaType === "video" ? (
          <VideoAd ad={ad} segment={entry.segment} isCurrent={!!isCurrent} />
        ) : (
          <Image source={{ uri: ad.mediaUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} cachePolicy="memory-disk" />
        )}
        <Text style={styles.adMark}>Ad</Text>
      </Pressable>
    </View>
  );
}

export default memo(
  AdCard,
  (a, b) => a.entry === b.entry && a.style === b.style && a.isCurrent === b.isCurrent && a.bottomGap === b.bottomGap
);

const styles = StyleSheet.create({
  card: {}, // no top inset: the gap under the tabs is the header's (see ItemCard)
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
  speaker: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
});
