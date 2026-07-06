// App.js
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { ActivityIndicator, View } from "react-native";

import TabPager from "./src/components/TabPager"; // your root UI
import AppThemeProvider from "./src/theme/ThemeProvider";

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
    <AppThemeProvider>
      <TabPager />
    </AppThemeProvider>
  );
}
