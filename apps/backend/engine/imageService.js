// Backend/engine/imageService.js
// ONE image pipeline for the whole engine (audit A18: S3 logic previously
// duplicated across 8+ files). Sharp -> WebP -> S3, plus URL->Key parsing and
// BATCHED deletes via DeleteObjectsCommand (audit A17: legacy looped one-by-one).
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectsCommand } = require("@aws-sdk/client-s3");
const { s3, S3_BUCKET } = require("../utils/s3");
const logger = require("../utils/logger");

/** Resize+convert a buffer and upload. Returns the public S3 URL. */
async function processAndUpload(buffer, keyPrefix, { width, height }) {
  const optimized = await sharp(buffer)
    .resize(width, height, { fit: "cover" })
    .webp({ quality: 80 })
    .toBuffer();

  const Key = `${keyPrefix}/${uuidv4()}.webp`;
  const uploader = new Upload({
    client: s3,
    params: { Bucket: S3_BUCKET, Key, Body: optimized, ContentType: "image/webp" },
  });
  const result = await uploader.done();
  return result.Location || `https://${S3_BUCKET}.s3.amazonaws.com/${Key}`;
}

/** Extract the S3 object key from a stored URL (only for our own bucket). */
function keyFromUrl(url) {
  try {
    const u = new URL(String(url));
    if (!u.hostname.startsWith(`${S3_BUCKET}.s3`)) return null;
    return decodeURIComponent(u.pathname.replace(/^\//, ""));
  } catch {
    return null;
  }
}

/** Best-effort batched delete of many image URLs (max 1000 per S3 call). */
async function deleteByUrls(urls) {
  const keys = (urls || []).map(keyFromUrl).filter(Boolean);
  if (!keys.length) return { deleted: 0 };
  let deleted = 0;
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000).map((Key) => ({ Key }));
    try {
      await s3.send(
        new DeleteObjectsCommand({ Bucket: S3_BUCKET, Delete: { Objects: chunk, Quiet: true } })
      );
      deleted += chunk.length;
    } catch (e) {
      // Never fail a content delete because image cleanup hiccuped.
      logger.warn({ err: e.message, count: chunk.length }, "s3 batch delete failed");
    }
  }
  return { deleted };
}

module.exports = { processAndUpload, keyFromUrl, deleteByUrls };
