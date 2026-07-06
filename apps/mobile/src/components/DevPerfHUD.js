// src/components/DevPerfHUD.js
import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { currentWindow, onDt } from "../utils/perfBus";

function computeStats(arr) {
  const a = arr.filter((x) => typeof x === "number").slice(-60); // last window
  if (!a.length) return { avg: 0, p50: 0, p90: 0, last: 0, n: 0 };
  const last = a[a.length - 1] ?? 0;
  const sum = a.reduce((s, v) => s + v, 0);
  const avg = Math.round(sum / a.length);
  const sorted = [...a].sort((x, y) => x - y);
  const p = (q) => sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor(sorted.length * q)))];
  return { avg, p50: Math.round(p(0.5)), p90: Math.round(p(0.9)), last: Math.round(last), n: a.length };
}

export default function DevPerfHUD() {
  if (!__DEV__) return null;

  const [stats, setStats] = useState(() => computeStats(currentWindow()));

  useEffect(() => {
    const off = onDt(() => setStats(computeStats(currentWindow())));
    return off;
  }, []);

  const bg = Platform.OS === "ios" ? "rgba(0,0,0,0.6)" : "rgba(20,20,20,0.7)";

  return (
    <View pointerEvents="none" style={[styles.wrap, { backgroundColor: bg }]}>
      <Text style={styles.line}>dt last {stats.last} ms</Text>
      <Text style={styles.line}>avg {stats.avg} · p50 {stats.p50} · p90 {stats.p90} ({stats.n})</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    right: 10,
    top: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  line: { color: "#fff", fontSize: 12, lineHeight: 14 },
});
