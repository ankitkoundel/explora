// App.js
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { ActivityIndicator, View } from "react-native";
// Gesture arbitration root (2026-08-31, post-merge item A). The horizontal and
// vertical pagers fight over diagonal swipes natively, before JS ever sees a
// touch; only react-native-gesture-handler can settle that on the UI thread.
// Reinstalled under the condition Move 1's deletion recorded: "if ever needed
// for real". This root view is inert by itself — it only enables arbitration
// declared elsewhere.
import { GestureHandlerRootView } from "react-native-gesture-handler";

import TabPager from "./src/components/TabPager"; // your root UI
import AppThemeProvider from "./src/theme/ThemeProvider";
import { initPerfExport } from "./src/utils/perfExport";

// Perf dashboard exporter (tools/perf-dashboard). Dev-only and self-disabling:
// in release builds this call returns immediately; in dev it health-checks the
// collector once and goes dormant if it is not running. See perfExport.js for
// the full zero-impact contract.
initPerfExport();

export default function App() {
  // Preload icon fonts BEFORE rendering UI to avoid first-frame delay/jump
  const [fontsLoaded] = useFonts({
    ...MaterialCommunityIcons.font,
    ...Feather.font,
  });

  if (!fontsLoaded) {
    // simple splash while fonts load (very quick)
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppThemeProvider>
        <TabPager />
      </AppThemeProvider>
    </GestureHandlerRootView>
  );
}
