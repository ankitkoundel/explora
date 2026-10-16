// Backend/utils/processImage.js
const sharp = require("sharp");

// Generic helper: resize + webp based on kind
async function processImage(buffer, kind = "default") {
  // CATEGORY TILES (owner, 2026-10-15): category pictures are illustrations,
  // usually transparent PNGs, often square or tall. They used to be cut to a
  // 480x270 news-photo shape ("cover"), which trimmed their top and bottom for
  // good. Now the WHOLE picture is kept: fitted inside 512x512, never cropped,
  // never enlarged, transparency kept (WebP stores the alpha channel). The app
  // shows it whole and centred on the tile (TabPager).
  if (kind === "category") {
    return sharp(buffer)
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85, alphaQuality: 100 })
      .toBuffer();
  }

  const sizes = {
    top10: { w: 720, h: 1080 },
    default: { w: 480, h: 270 },
  };
  const { w, h } = sizes[kind] || sizes.default;

  return sharp(buffer)
    .resize(w, h, { fit: "cover" })
    .webp({ quality: 80 })
    .toBuffer();
}

// Legacy export kept for older callers
async function processTop10Image(buffer) {
  return processImage(buffer, "top10");
}

module.exports = {
  processImage,
  processTop10Image,
};
