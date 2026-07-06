// Backend/utils/processImage.js
const sharp = require("sharp");

// Generic helper: resize + webp based on kind
async function processImage(buffer, kind = "default") {
  const sizes = {
    top10: { w: 720, h: 1080 },
    category: { w: 480, h: 270 },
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
