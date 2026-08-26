// src/theme/palette.js

// QuickRead brand-aligned colors
// Greens/Yellows taken from your logo; primary stays as your brand blue.

const light = {
  // core surfaces
  background: "#FFFFFF",
  surface: "#FFFFFF",
  border: "#E5E7EB",

  // text
  text: "#111827",
  mutedText: "#6B7280",

  // brand
  primary: "#2563EB",       // brand blue (Share icon, links, accents)
  // semantic additions
  success: "#22C55E",       // Like (green)
  danger: "#EF4444",        // Dislike (red)
  warning: "#FACC15",       // Bookmark active (banana yellow)
  iconMuted: "#9AA0A6",     // Inactive icon gray

  // optional extras you might already be using
  card: "#FFFFFF",

  // Loading placeholders. SkeletonList has always read these two; they were
  // never defined, so every block rendered with backgroundColor: undefined —
  // transparent on a white page. The component drew nothing for months and
  // nobody noticed, because the guard that showed it was dead code
  // (`loading && !items`, where items is always an array). Fixed 2026-08-25.
  skeletonBase: "#E4E7EB",
  skeletonHi: "#F1F3F5",
};

const dark = {
  background: "#0B0F14",
  surface: "#111827",
  border: "#1F2937",

  text: "#F9FAFB",
  mutedText: "#9CA3AF",

  primary: "#3B82F6",
  success: "#22C55E",
  danger: "#F87171",
  warning: "#FACC15",
  iconMuted: "#9AA0A6",

  card: "#111827",

  skeletonBase: "#1E2735",
  skeletonHi: "#283242",
};

export const palette = { light, dark };
export default palette;
