// src/utils/imageUrl.js
import Constants from "expo-constants";

// Grab config values from app.config.js
const EXTRA = Constants?.expoConfig?.extra || Constants?.manifest?.extra || {};

const CDN_TYPE = EXTRA.IMAGE_CDN_TYPE || "none"; // imgix | imagekit | cloudinary | none
const ALLOWED = (EXTRA.IMAGE_CDN_DOMAINS || []).map((s) => s.toLowerCase());
const TARGET_W = Number(EXTRA.IMAGE_TARGET_WIDTH) || 900;

// Quick helper to check if a host is in allowlist
function isAllowedHost(url) {
  try {
    const { hostname } = new URL(url);
    return !ALLOWED.length || ALLOWED.includes(hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Core builder
export function buildSizedUrl(rawUrl, width = TARGET_W, opts = {}) {
  if (!rawUrl || typeof rawUrl !== "string") return rawUrl;

  // skip data: URIs or already optimized
  if (/^data:/.test(rawUrl)) return rawUrl;

  // Only optimize if allowed host
  if (!isAllowedHost(rawUrl)) return rawUrl;

  const ar = opts.ar ? `&ar=${opts.ar}` : "";
  const fm = "&fm=webp"; // request modern format
  const dpr = typeof window !== "undefined" && window.devicePixelRatio > 1 ? `&dpr=${Math.round(window.devicePixelRatio)}` : "";

  switch (CDN_TYPE) {
    case "imgix":
      return `${rawUrl}?auto=format,compress&w=${width}${dpr}${ar}`;
    case "imagekit":
      return `${rawUrl}?tr=w-${width}${dpr ? `,dpr-${Math.round(window.devicePixelRatio)}` : ""}`;
    case "cloudinary":
      return rawUrl.replace("/upload/", `/upload/f_auto,q_auto,w_${width}${dpr ? `,dpr_${Math.round(window.devicePixelRatio)}` : ""}/`);
    case "none":
    default:
      // fallback: just append width param if asked
      return rawUrl;
  }
}
