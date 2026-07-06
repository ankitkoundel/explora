import { createContext, useContext, useMemo } from "react";
import { useColorScheme } from "react-native";
import { palette } from "./palette";

// Rename to avoid clashing with React Navigation's ThemeProvider
const AppThemeCtx = createContext({ colors: palette.light, isDark: false });
export const useAppTheme = () => useContext(AppThemeCtx);

export default function AppThemeProvider({ children }) {
  const scheme = useColorScheme();
  const isDark = scheme === "dark";
  const value = useMemo(
    () => ({ colors: isDark ? palette.dark : palette.light, isDark }),
    [isDark]
  );
  return <AppThemeCtx.Provider value={value}>{children}</AppThemeCtx.Provider>;
}
