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

// API_BASE=auto (dev scripts): the PC's CURRENT Wi-Fi/Ethernet IPv4 address,
// read when the bundler starts — the same moment Expo picks the address the
// phone uses for the bundler itself. The address used to be written into
// package.json and broke twice in a week when the router handed the PC a new
// one (.194 <-> .195, it moves between router bands). Virtual adapters
// (Hyper-V, WSL, VirtualBox, VMware, VPNs) are skipped; private LAN ranges
// win; localhost if nothing fits. Release builds never use this: eas.json
// sets the Render URL.
function lanBase(port = 5000) {
  const os = require("os");
  const skip = /vEthernet|WSL|VirtualBox|VMware|Hyper-V|Loopback|Bluetooth|vpn|tap|tun|docker/i;
  const found = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if (skip.test(name)) continue;
    for (const a of addrs || []) {
      if (a.family === "IPv4" && !a.internal) found.push(a.address);
    }
  }
  const rank = (ip) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  found.sort((x, y) => rank(x) - rank(y));
  return `http://${found[0] || "localhost"}:${port}`;
}
const apiBase = () =>
  process.env.API_BASE === "auto" ? lanBase() : process.env.API_BASE || "http://localhost:5000";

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
  // App icon (2026-09-25): teal #12B5C2 background, chosen for contrast with the
  // monkey/banana and for being rare among common app colours (greens, reds, blues).
  // logo_icon.png is the square legacy/iOS/web icon; Android uses the adaptive pair
  // below. logo_icon_source.png (transparent monkey, 389 px) is the source artwork.
  icon: "./src/assets/logo_icon.png",
  scheme: "quickread",
  version: "1.0.0",

  // Android identity - required by EAS Build. Permanent once published.
  android: {
    package: "com.quickread.app",
    // Firebase project "QuickRead" (feature/notifications): lets Android give
    // this app a push address. Identifies the project only — not a secret; the
    // sending key lives in EAS credentials (FCM V1), never in the repo.
    googleServicesFile: "./google-services.json",
    adaptiveIcon: {
      foregroundImage: "./src/assets/adaptive-icon.png",
      backgroundColor: "#12B5C2",
    },
  },

  // Splash: same teal so the launch feels continuous with the icon.
  splash: {
    image: "./src/assets/adaptive-icon.png",
    resizeMode: "contain",
    backgroundColor: "#12B5C2",
  },

  extra: {
    // EAS Build project link (created by "eas build:configure").
    eas: {
      projectId: "017fc3b4-d045-465f-b11e-a3b352afb3d2",
    },

    // Backend base URL
    API_BASE: apiBase(),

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
    // Push notifications (feature/notifications). Status-bar icon: the monkey
    // as a white silhouette (Android shows only the shape), tinted QuickRead
    // teal; "news" is the Android channel the backend sends to.
    [
      "expo-notifications",
      { icon: "./src/assets/notification-icon.png", color: "#12B5C2", defaultChannel: "news" },
    ],
  ],
};
