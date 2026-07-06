import { StyleSheet, View } from "react-native";
import { useAppTheme } from "../theme/ThemeProvider";

export default function SkeletonList({ rows = 6 }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ padding: 12 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={styles.row}>
          <View style={[styles.thumb, { backgroundColor: colors.skeletonBase }]} />
          <View style={{ flex: 1 }}>
            <View style={[styles.line, { backgroundColor: colors.skeletonBase }]} />
            <View
              style={[
                styles.line,
                { width: "60%", marginTop: 6, backgroundColor: colors.skeletonHi },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  thumb: { width: 64, height: 64, borderRadius: 8 },
  line: { height: 14, borderRadius: 7, width: "85%" },
});
