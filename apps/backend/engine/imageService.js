// Backend/engine/imageService.js
// ONE image pipeline for the whole engine (audit A18: S3 logic previously
// duplicated across 8+ files). Sharp -> WebP -> S3, plus URL->Key parsing and
// BATCHED deletes via DeleteObjectsCommand (audit A17: legacy looped one-by-one).
//
// Phase 3 addition: processUrlAndUpload — the same pipeline, but sourcing the
// image from a remote URL instead of an uploaded file. Bulk CSV import needs
// this; without it the downloader would have stayed stranded inside a route
// file, which is the R9 violation the bulk-upload migration exists to fix.
const axios = require("axios");
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectsCommand } = require("@aws-sdk/client-s3");
const { s3, S3_BUCKET } = require("../utils/s3");
const logger = require("../utils/logger");

/* --------------------------- remote fetch config -------------------------- */
// Same names and defaults the legacy bulk route used, so existing .env values
// keep working unchanged.
const HTTP_TIMEOUT_MS = Number(process.env.BULK_HTTP_TIMEOUT_MS || 45000);
const HTTP_RETRIES = Number(process.env.BULK_HTTP_RETRIES || 4);
const RETRY_DELAY_MS = Number(process.env.BULK_HTTP_RETRY_DELAY_MS || 2000);
// NEW: a ceiling the legacy downloader never had. It pulled whole responses
// into memory with no limit, so one oversized URL in a spreadsheet could
// exhaust the server. 15 MB is far above any real photograph; exceeding it
// fails that one row, not the import.
const MAX_IMAGE_BYTES = Number(process.env.BULK_MAX_IMAGE_BYTES || 15 * 1024 * 1024);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Friendly, URL-safe fragment for an S3 key (kept from the legacy importer). */
const slug = (str) =>
  String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/* ------------------------------ core pipeline ----------------------------- */
/** Resize + convert to WebP. The single place those numbers are applied. */
async function resizeToWebp(buffer, { width, height }, quality = 80) {
  return sharp(buffer).resize(width, height, { fit: "cover" }).webp({ quality }).toBuffer();
}

/**
 * Thumb dimensions (ADR-010): ~1/7.5 scale at quality 40 lands a 480x270 hero
 * at 64x36 (~1KB) and a 720x1080 top10 portrait at 96x144 (~2KB) — small
 * enough to arrive in tens of ms on weak 3G, real enough to be recognisably
 * the picture rather than a colour wash.
 */
function thumbSizeOf({ width, height }) {
  return {
    width: Math.max(16, Math.round(width / 7.5)),
    height: Math.max(16, Math.round(height / 7.5)),
  };
}

/** Put an already-optimized buffer in S3 and return its public URL. */
async function putObject(Key, Body, ContentType = "image/webp") {
  const uploader = new Upload({
    client: s3,
    params: { Bucket: S3_BUCKET, Key, Body, ContentType },
  });
  const result = await uploader.done();
  return result.Location || `https://${S3_BUCKET}.s3.amazonaws.com/${Key}`;
}

/**
 * Resize+convert a buffer and upload BOTH renditions (ADR-010).
 * Returns { url, thumb }. The thumb shares the full image's filename under a
 * thumbs/ subfolder, so the pair is visibly a pair in the S3 console. BREAKING
 * CHANGE (2026-08-26): previously returned a bare URL string; the controller
 * and bulk importer were updated in the same commit.
 */
async function processAndUpload(buffer, keyPrefix, size) {
  const name = `${uuidv4()}.webp`;
  const [optimized, tiny] = await Promise.all([
    resizeToWebp(buffer, size, 80),
    resizeToWebp(buffer, thumbSizeOf(size), 40),
  ]);
  const [url, thumb] = await Promise.all([
    putObject(`${keyPrefix}/${name}`, optimized),
    putObject(`${keyPrefix}/thumbs/${name}`, tiny),
  ]);
  return { url, thumb };
}

/* ------------------------------- remote source ---------------------------- */
/**
 * Fetch a remote image into a buffer, retrying transient failures.
 * Throws with a readable message after the last attempt — bulk import turns
 * that message into a per-row error rather than aborting the file.
 */
async function fetchImageBuffer(url, { label = "" } = {}) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error("image URL is not a valid web address");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("image URL must start with http:// or https://");
  }

  let lastErr;
  for (let attempt = 1; attempt <= HTTP_RETRIES; attempt++) {
    try {
      const response = await axios.get(parsed.toString(), {
        responseType: "arraybuffer",
        timeout: HTTP_TIMEOUT_MS,
        headers: { "User-Agent": "ExploraBulkUploader/1.0" },
        maxRedirects: 3,
        maxContentLength: MAX_IMAGE_BYTES,
        maxBodyLength: MAX_IMAGE_BYTES,
        validateStatus: (s) => s >= 200 && s < 400,
      });
      const buf = Buffer.from(response.data);
      if (buf.length > MAX_IMAGE_BYTES) {
        // Not retryable: a smaller file will not appear on the next attempt.
        throw Object.assign(new Error(`image is larger than the ${Math.round(MAX_IMAGE_BYTES / 1048576)} MB limit`), { fatal: true });
      }
      return buf;
    } catch (err) {
      if (err && err.fatal) throw err;
      lastErr = err;
      logger.warn({ label, attempt, err: err.message }, "image download attempt failed");
      if (attempt < HTTP_RETRIES) await sleep(RETRY_DELAY_MS);
    }
  }
  throw new Error(
    `image download failed after ${HTTP_RETRIES} attempts: ${lastErr?.message || "unknown error"}`
  );
}

/**
 * Fetch a remote image, resize it, and upload it. Returns the public S3 URL.
 *
 * `nameHint` produces a readable object key (e.g. news/why-the-sky-is-blue-a1b2c3d4.webp)
 * the way the legacy importer did, because a bulk import can add hundreds of
 * objects at once and unreadable keys make the S3 console useless. Uniqueness
 * comes from the suffix either way.
 */
async function processUrlAndUpload({ url, keyPrefix, size, nameHint = "", label = "" }) {
  const buffer = await fetchImageBuffer(url, { label });
  const base = slug(nameHint);
  const name = base ? `${base}-${uuidv4().slice(0, 8)}.webp` : `${uuidv4()}.webp`;
  const [optimized, tiny] = await Promise.all([
    resizeToWebp(buffer, size, 80),
    resizeToWebp(buffer, thumbSizeOf(size), 40),
  ]);
  const [fullUrl, thumb] = await Promise.all([
    putObject(`${keyPrefix}/${name}`, optimized),
    putObject(`${keyPrefix}/thumbs/${name}`, tiny),
  ]);
  return { url: fullUrl, thumb };
}

/* --------------------------------- deletes -------------------------------- */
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

module.exports = { processAndUpload, processUrlAndUpload, resizeToWebp, thumbSizeOf, putObject, keyFromUrl, deleteByUrls };
