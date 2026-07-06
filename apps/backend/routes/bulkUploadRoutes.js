// Backend/routes/bulkUploadRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");
const axios = require("axios");
const sharp = require("sharp");
const crypto = require("crypto");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage"); // AWS SDK v3
const progress = require("../utils/progressStore");
const { s3, S3_BUCKET } = require("../utils/s3");

// MODELS
const NewsContent = require("../models/NewsContent");
const Top10Content = require("../models/Top10Content");
const MovieMinuteContent = require("../models/MovieMinuteContent");
const ReadBitesContent = require("../models/ReadBitesContent");
const BelieveContent = require("../models/BelieveContent");
const TellMeWhyContent = require("../models/TellMeWhyContent");

// ─────────────────────────────────────────────────────────────
// Multer temp storage
const upload = multer({
  dest: path.join(process.cwd(), "uploads"),
  limits: { fileSize: 50 * 1024 * 1024 },
});

// Network retry config
const HTTP_TIMEOUT_MS = Number(process.env.BULK_HTTP_TIMEOUT_MS || 45000);
const HTTP_RETRIES = Number(process.env.BULK_HTTP_RETRIES || 4);
const RETRY_DELAY_MS = Number(process.env.BULK_HTTP_RETRY_DELAY_MS || 2000);

// ─────────────────────────────────────────────────────────────
// Helpers
function isCSV(filename) { return path.extname(filename).toLowerCase() === ".csv"; }
function isJSON(filename) { return path.extname(filename).toLowerCase() === ".json"; }

// Normalize headers: lower-case + trimmed
async function parseCSVFile(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    fs.createReadStream(filePath)
      .pipe(csv({
        separator: ",",
        mapHeaders: ({ header }) => String(header || "").replace(/\uFEFF/g, "").trim().toLowerCase(),
        mapValues: ({ value }) => (typeof value === "string" ? value.trim() : value),
      }))
      .on("data", (row) => rows.push(row))
      .on("end", () => resolve(rows))
      .on("error", (err) => reject(err));
  });
}

async function parseJSONFile(filePath) {
  const raw = await fs.promises.readFile(filePath, "utf-8");
  const data = JSON.parse(raw);
  return Array.isArray(data) ? data : [data];
}

// Friendly slugs for S3 keys
const slug = (str) => String(str || "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

if (!S3_BUCKET) console.error("❌ S3_BUCKET not set — uploads will fail until .env is fixed");

// Normalize segment aliases so /top-10, /Top10, etc, resolve properly
function normalizeSegment(seg) {
  const s = String(seg || "").toLowerCase().replace(/[\s_]+/g, "-");
  if (["top10", "top-10"].includes(s)) return "top10";
  if (["movieminute", "movie_minute", "movie minute"].includes(s)) return "movie-minute";
  if (["readbites", "read_bites", "read bites"].includes(s)) return "read-bites";
  if (["tellmewhy", "tell_me_why", "tell me why"].includes(s)) return "tell-me-why";
  return s;
}

// S3 uploader (SDK v3)
async function uploadBufferToS3(buffer, key, contentType = "image/webp") {
  const uploader = new Upload({
    client: s3,
    params: { Bucket: S3_BUCKET, Key: key, Body: buffer, ContentType: contentType },
  });
  const out = await uploader.done();
  return out.Location || `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function downloadImageToBuffer(url, rowIndex, tag = "") {
  let lastErr;
  for (let attempt = 1; attempt <= HTTP_RETRIES; attempt++) {
    try {
      console.log(`[BulkUpload] 🌐 [${rowIndex}${tag}] Download (attempt ${attempt}/${HTTP_RETRIES}) -> ${url}`);
      const response = await axios.get(url, {
        responseType: "arraybuffer",
        timeout: HTTP_TIMEOUT_MS,
        headers: { "User-Agent": "ExploraBulkUploader/1.0" },
        maxRedirects: 3,
        validateStatus: (s) => s >= 200 && s < 400,
      });
      return Buffer.from(response.data);
    } catch (err) {
      lastErr = err;
      console.warn(`[BulkUpload] ⚠️  [${rowIndex}${tag}] Download failed: ${err.message}`);
      if (attempt < HTTP_RETRIES) await sleep(RETRY_DELAY_MS);
    }
  }
  throw new Error(`Image download failed after ${HTTP_RETRIES} attempts: ${lastErr?.message || "unknown"}`);
}

async function processToWebp(buffer, { width, height }) {
  return sharp(buffer).resize(width, height, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
}

async function processImageUrlToS3({ url, width, height, keyPrefix, base, rowIndex, tag = "" }) {
  const fileBase = slug(base) || "item";
  const unique = crypto.randomBytes(4).toString("hex");
  const key = `${keyPrefix}/${fileBase}-${unique}.webp`;

  const original = await downloadImageToBuffer(url, rowIndex, tag);
  const webp = await processToWebp(original, { width, height });
  const s3Url = await uploadBufferToS3(webp, key);
  return s3Url;
}

// ─────────────────────────────────────────────────────────────
// CSV report helpers
const REPORT_DIR = path.join(process.cwd(), "uploads", "reports");
function ensureReportDir() {
  if (!fs.existsSync(REPORT_DIR)) fs.mkdirSync(REPORT_DIR, { recursive: true });
}
function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function buildCsv(rows, headerOrder) {
  const header = headerOrder.join(",");
  const lines = rows.map((r) => headerOrder.map((h) => csvEscape(r[h])).join(","));
  return [header, ...lines].join("\n");
}

// ─────────────────────────────────────────────────────────────
// SEGMENT CONFIG (Top-10 has NO summary)
const SEGMENT_CONFIG = {
  news: {
    model: NewsContent,
    required: ["title", "summary", "image"],
    imageField: "image",
    size: { w: 480, h: 270 },
    build: ({ row, imageUrl }) => ({ title: row.title, summary: row.summary, image: imageUrl }),
    keyPrefix: "news",
    uniqueQuery: (row) => ({ title: row.title }),
  },
  "movie-minute": {
    model: MovieMinuteContent,
    required: ["title", "summary", "image"],
    imageField: "image",
    size: { w: 480, h: 270 },
    build: ({ row, imageUrl }) => ({ title: row.title, summary: row.summary, image: imageUrl }),
    keyPrefix: "movie-minute",
    uniqueQuery: (row) => ({ title: row.title }),
  },
  "read-bites": {
    model: ReadBitesContent,
    required: ["title", "summary", "image"],
    imageField: "image",
    size: { w: 480, h: 270 },
    build: ({ row, imageUrl }) => ({
      title: row.title,
      summary: row.summary,
      affiliateLink: row.affiliatelink || row.affiliateLink || "",
      image: imageUrl,
    }),
    keyPrefix: "read-bites",
    uniqueQuery: (row) => ({ title: row.title }),
  },
  believe: {
    model: BelieveContent,
    required: ["title", "fact", "image"],
    imageField: "image",
    size: { w: 480, h: 270 },
    build: ({ row, imageUrl }) => ({ title: row.title, fact: row.fact, image: imageUrl }),
    keyPrefix: "believe",
    uniqueQuery: (row) => ({ title: row.title }),
  },
  "tell-me-why": {
    model: TellMeWhyContent,
    required: ["question", "answer", "image"],
    imageField: "image",
    size: { w: 480, h: 270 },
    build: ({ row, imageUrl }) => ({ question: row.question, answer: row.answer, image: imageUrl }),
    keyPrefix: "tell-me-why",
    uniqueQuery: (row) => ({ question: row.question }),
  },
  // ⬇️ Top-10: no summary; require title + category; write arrays directly
  top10: {
    model: Top10Content,
    required: ["title", "category"], // ← no summary here
    imageField: null,
    size: { w: 720, h: 1080 },
    build: ({ row, imageUrlsArray }) => {
      const points = [];
      for (let i = 1; i <= 10; i++) {
        const v = row[`point${i}`] ?? row[`points${i}`] ?? "";
        points.push(String(v || ""));
      }
      const images = [];
      for (let i = 1; i <= 10; i++) {
        images.push(imageUrlsArray[i - 1] || "");
      }
      return {
        title: String(row.title || "").trim(),
        category: String(row.category || "").trim(),
        points,
        images,
      };
    },
    keyPrefix: "top10",
    uniqueQuery: (row) => ({ title: row.title, category: row.category || "" }),
  },
};

// ─────────────────────────────────────────────────────────────
// PROGRESS + REPORT endpoints
router.post("/init", (req, res) => {
  const id = uuidv4();
  progress.create(id);
  console.log(`[BulkUpload] 🆔 Init created uploadId=${id}`);
  res.json({ uploadId: id });
});

router.get("/progress/:id", (req, res) => {
  const p = progress.get(req.params.id);
  if (!p) return res.status(404).json({ error: "Not found" });
  res.json(p);
});

// Serve generated report files
router.get("/report/:id", (req, res) => {
  const file = path.join(REPORT_DIR, `${req.params.id}.csv`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Report not found" });
  console.log(`[BulkUpload] 📤 Sending report ${file}`);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="bulk_report_${req.params.id}.csv"`);
  fs.createReadStream(file).pipe(res);
});

// ─────────────────────────────────────────────────────────────
// MAIN UPLOAD
// POST /api/bulk-upload/:segment?uploadId=abc
router.post("/:segment", upload.single("file"), async (req, res) => {
  const segmentRaw = (req.params.segment || "").trim();
  const segment = normalizeSegment(segmentRaw);
  const file = req.file;
  const uploadId = req.query.uploadId || uuidv4();

  console.log("==========================================================");
  console.log(`[BulkUpload] ▶ START for segment="${segmentRaw}" (normalized="${segment}")`);
  console.log(`[BulkUpload] ⚙️ TIMEOUT=${HTTP_TIMEOUT_MS}ms, RETRIES=${HTTP_RETRIES}, DELAY=${RETRY_DELAY_MS}ms`);
  console.log(`[BulkUpload] 🆔 uploadId=${uploadId}`);

  if (!file) {
    console.error("[BulkUpload] ❌ No file provided (field 'file').");
    return res.status(400).json({ error: "No file uploaded. Use field name 'file'." });
  }
  console.log(`[BulkUpload] 📦 File received: ${file.originalname}`);
  console.log(`[BulkUpload] 🗂️ Temp path: ${file.path}`);
  progress.update(uploadId, { status: "upload_received" });

  try {
    const cfg = SEGMENT_CONFIG[segment];
    if (!cfg) {
      console.error(`[BulkUpload] ❌ Unsupported segment "${segmentRaw}"`);
      try { await fs.promises.unlink(file.path); } catch {}
      progress.finish(uploadId, { status: "failed", error: `Unsupported segment "${segmentRaw}"` });
      return res.status(400).json({ error: `Unsupported segment "${segmentRaw}"` });
    }

    // Parse rows
    let rows = [];
    if (isCSV(file.originalname)) {
      console.log("[BulkUpload] 🔎 Detected type: CSV");
      rows = await parseCSVFile(file.path);
    } else if (isJSON(file.originalname)) {
      console.log("[BulkUpload] 🔎 Detected type: JSON");
      rows = await parseJSONFile(file.path);
    } else {
      console.error("[BulkUpload] ❌ Unsupported file type. Use .csv or .json");
      try { await fs.promises.unlink(file.path); } catch {}
      progress.finish(uploadId, { status: "failed", error: "Unsupported file type" });
      return res.status(400).json({ error: "Unsupported file type. Please upload .csv or .json" });
    }

    const total = rows.length;
    console.log(`[BulkUpload] 📊 Parsed rows: ${total}`);
    progress.update(uploadId, { status: "processing", total, current: 0, success: 0, errorCount: 0, duplicates: 0 });

    if (total === 0) {
      try { await fs.promises.unlink(file.path); } catch {}
      progress.finish(uploadId, { status: "done", total: 0, current: 0, success: 0, errorCount: 0, duplicates: 0 });
      return res.status(200).json({ status: "completed", processed: 0, success: 0, errorCount: 0, duplicates: 0, errors: [] });
    }

    ensureReportDir();
    const reportRows = [];

    let successCount = 0;
    let duplicateCount = 0;
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const idx = i + 1;
      const row = rows[i];
      console.log(`[BulkUpload] ⏳ Row ${idx}/${total} (${Math.round((idx / total) * 100)}%)`);

      const reportLine = { ...row, status: "", reason: "" };

      try {
        // 0) Required fields
        for (const f of (cfg.required || [])) {
          if (!row[f] || String(row[f]).trim() === "") {
            throw new Error(`Missing required field: ${f}`);
          }
        }

        // 1) Duplicate check
        if (cfg.uniqueQuery) {
          const exists = await cfg.model.exists(cfg.uniqueQuery(row));
          if (exists) {
            duplicateCount++;
            console.warn(`[BulkUpload] 🔁 Row ${idx} skipped as DUPLICATE`);
            reportLine.status = "duplicate";
            reportLine.reason = "Duplicate (already exists)";
            continue;
          }
        }

        // 2) Images
        let imageUrlForDoc = "";
        const top10Images = []; // will become array in order 1..10

        if (segment === "top10") {
          for (let n = 1; n <= 10; n++) {
            const source = row[`images${n}`] || row[`image${n}`] || "";
            if (!source) { top10Images.push(""); continue; }
            try {
              const s3Url = await processImageUrlToS3({
                url: source,
                width: cfg.size.w,
                height: cfg.size.h,
                keyPrefix: cfg.keyPrefix,
                base: `${row.title}-${n}`,
                rowIndex: idx,
                tag: `#${n}`,
              });
              top10Images.push(s3Url);
              console.log(`[BulkUpload] ☁️ [${idx}#${n}] Uploaded -> ${s3Url}`);
            } catch (e) {
              throw new Error(`image${n} failed: ${e.message}`);
            }
          }
        } else if (cfg.imageField) {
          const sourceUrl = row[cfg.imageField];
          if (!sourceUrl) throw new Error(`Missing required field: ${cfg.imageField}`);
          imageUrlForDoc = await processImageUrlToS3({
            url: sourceUrl,
            width: cfg.size.w,
            height: cfg.size.h,
            keyPrefix: cfg.keyPrefix,
            base: row.title || row.question || "item",
            rowIndex: idx,
          });
          console.log(`[BulkUpload] ☁️ [${idx}] Uploaded -> ${imageUrlForDoc}`);
        }

        // 3) Save/Merge
        let doc;
        if (segment === "top10") {
          // Build Top-10 doc with arrays (no summary anywhere)
          doc = new Top10Content(
            cfg.build({
              row,
              imageUrlsArray: top10Images,
            })
          );
        } else {
          // Other segments as configured
          doc = new cfg.model(cfg.build({ row, imageUrl: imageUrlForDoc }));
        }
        await doc.save();
        successCount++;
        reportLine.status = "ok";
        reportLine.reason = "";
        console.log(`[BulkUpload] ✅ Saved row ${idx}`);
      } catch (err) {
        console.error(`[BulkUpload] ❌ Row ${idx} failed: ${err.message}`);
        errors.push({ index: idx, reason: err.message, raw: row });
        reportLine.status = "error";
        reportLine.reason = err.message;
      } finally {
        reportRows.push(reportLine);
        progress.update(uploadId, {
          current: i + 1,
          success: successCount,
          errorCount: errors.length,
          duplicates: duplicateCount,
        });
      }
    }

    // Cleanup temp file
    try { await fs.promises.unlink(file.path); console.log("[BulkUpload] 🧹 Temp file removed"); }
    catch (e) { console.warn("[BulkUpload] ⚠ Temp file cleanup failed:", e.message); }

    // Write report CSV
    const headerOrder = [...Object.keys(rows[0] || {}), "status", "reason"];
    const reportCsv = buildCsv(reportRows, headerOrder);
    const reportPath = path.join(REPORT_DIR, `${uploadId}.csv`);
    await fs.promises.writeFile(reportPath, reportCsv, "utf8");
    console.log(`[BulkUpload] 📝 Report written: ${reportPath}`);

    const reportUrl = `/api/bulk-upload/report/${uploadId}`;
    const summary = {
      status: "completed",
      processed: total,
      success: successCount,
      errorCount: errors.length,
      duplicates: duplicateCount,
      errors,
      reportUrl,
      uploadId,
    };

    console.log("[BulkUpload] ✅ COMPLETED:", summary);
    console.log("==========================================================");
    progress.finish(uploadId, { status: "done", total, current: total, success: successCount, errorCount: errors.length, duplicates: duplicateCount, reportUrl });

    return res.status(200).json(summary);
  } catch (err) {
    console.error("[BulkUpload] 🛑 Fatal error:", err.message);
    try { await fs.promises.unlink(file.path); } catch {}
    progress.finish(uploadId, { status: "failed", error: err.message });
    return res.status(500).json({ error: "Bulk upload failed", details: err.message });
  }
});

module.exports = router;
