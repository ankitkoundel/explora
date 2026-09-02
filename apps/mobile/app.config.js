// app.config.js
// Expo config with environment-style "extra" for API base + seen-toggle + perf + image CDN

const bool = (v, def = false) => {
  if (v === undefined) return def;
  const s = String(v).trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes";
};

const int = (v, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
};

const list = (v) =>
  v === undefined || v === null
    ? undefined
    : String(v)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

module.exports = {
  name: "QuickRead",
  slug: "quickread",
  icon: "./src/assets/logo_icon.png", // favicon/app icon
  scheme: "quickread",
  version: "1.0.0",

  // Android identity - required by EAS Build. Permanent once published.
  android: {
    package: "com.quickread.app",
  },

  extra: {
    // EAS Build project link (created by "eas build:configure").
    eas: {
      projectId: "017fc3b4-d045-465f-b11e-a3b352afb3d2",
    },

    // Backend base URL
    API_BASE: process.env.API_BASE || "http://localhost:5000",

    // Hide seen items? Off for testing; flip via env for prod.
    SEEN_ENABLED: bool(process.env.SEEN_ENABLED, false),

    // Enable logs in non-dev builds when needed.
    DEBUG_LOGS: bool(process.env.DEBUG_LOGS, false),

    // Offscreen pages for PagerView; 3 is a good balance.
    PERF_OFFSCREEN_LIMIT: int(process.env.PERF_OFFSCREEN_LIMIT, 3),

    // ---------- Image CDN tuning ----------
    // IMAGE_CDN_TYPE: "imgix" | "imagekit" | "cloudinary" | "none"
    IMAGE_CDN_TYPE: (process.env.IMAGE_CDN_TYPE || "none").toLowerCase(),

    // Optional: allowlist of hostnames to apply sizing for (comma-separated)
    ...(process.env.IMAGE_CDN_DOMAINS
      ? { IMAGE_CDN_DOMAINS: list(process.env.IMAGE_CDN_DOMAINS) }
      : {}),

    // Force a target width for requested images (pixels). Defaults to 900.
    IMAGE_TARGET_WIDTH: int(process.env.IMAGE_TARGET_WIDTH, 900),
  },

  plugins: [
    "expo-font",
    "expo-asset",
    // Required by SDK 57's expo-image (the tool asked for this addition but
    // cannot write to a dynamic .js config itself).
    "expo-image",
  ],
};
