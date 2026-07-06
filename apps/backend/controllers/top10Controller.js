// Backend/controllers/top10Controller.js
const mongoose = require("mongoose");
const Top10Content = require("../models/Top10Content");
const { s3, S3_BUCKET } = require("../utils/s3");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectCommand } = require("@aws-sdk/client-s3");
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");

console.log("📘 Top10Content controller loaded");

/* ========================================================================== */
/* helpers                                                                    */
/* ========================================================================== */

function extractS3KeyFromUrl(url) {
  try {
    const u = new URL(url);
    return u.pathname.startsWith("/") ? u.pathname.slice(1) : u.pathname;
  } catch {
    return null;
  }
}

async function tryDeleteS3ByUrl(url) {
  const Key = extractS3KeyFromUrl(url);
  if (!S3_BUCKET || !Key) return;
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key }));
    console.log("🧹 [Top10] deleted old S3 object:", Key);
  } catch (e) {
    console.warn("⚠️  [Top10] delete skipped/failed:", e.message);
  }
}

async function uploadBufferWebp(buffer, keyPrefix) {
  const Key = `${keyPrefix}/${uuidv4()}.webp`;
  const uploader = new Upload({
    client: s3,
    params: {
      Bucket: S3_BUCKET,
      Key,
      Body: buffer,
      ContentType: "image/webp",
    },
  });
  const out = await uploader.done();
  return (
    out.Location ||
    `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`
  );
}

async function processSingleImage(fileBuffer) {
  return sharp(fileBuffer)
    .resize(720, 1080, { fit: "cover" })
    .webp({ quality: 80 })
    .toBuffer();
}

/**
 * Normalize a Top10 doc (raw Mongo object or lean object) into the shape
 * the UI expects. This accommodates legacy shapes created by older bulk
 * uploads (image1..image10, points1..points10 / point1..point10).
 */
function normalizeTop10(d) {
  // images[] (prefer array, fallback to legacy fields)
  let images = Array.isArray(d.images) ? d.images.filter(Boolean) : [];
  if (images.length === 0) {
    for (let i = 1; i <= 10; i++) {
      const v =
        d[`images${i}`] ||
        d[`image${i}`] ||
        (d.images && d.images[`images${i}`]) ||
        (d.images && d.images[`image${i}`]);
      if (typeof v === "string" && v.trim()) images.push(v.trim());
    }
  }

  // points[] (prefer array, fallback to legacy fields)
  let points = Array.isArray(d.points) ? d.points.map(String) : [];
  if (points.length === 0) {
    for (let i = 1; i <= 10; i++) {
      const v =
        d[`points${i}`] ||
        d[`point${i}`] ||
        (d.points && d.points[`points${i}`]) ||
        (d.points && d.points[`point${i}`]);
      if (typeof v === "string" && v.trim()) points[i - 1] = v.trim();
    }
    points = (points || []).map((p) => (p == null ? "" : String(p)));
  }

  return {
    id: String(d._id),
    title: d.title,
    category: d.category,
    images,
    points,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

/* ========================================================================== */
/* CREATE                                                                     */
/* ========================================================================== */
/**
 * POST /api/top10/upload
 * body: title, category, points1..points10
 * files: images1..images10 (exactly 10 required)
 */
exports.uploadTop10 = async (req, res) => {
  try {
    console.log("📥 [Top 10] upload request received");
    const { title, category } = req.body;

    // Collect 10 points
    const points = [];
    for (let i = 1; i <= 10; i++) {
      const point = req.body[`points${i}`] ?? req.body[`point${i}`]; // accept alias
      if (!point) {
        console.log(`❌ Missing points${i}`);
        return res.status(400).json({ error: `points${i} is required` });
      }
      points.push(String(point));
    }

    // Collect 10 image files
    const files = [];
    for (let i = 1; i <= 10; i++) {
      const f =
        req.files?.[`images${i}`]?.[0] ||
        req.files?.[`image${i}`]?.[0]; // accept alias
      if (!f) {
        console.log(`❌ Missing images${i}`);
        return res.status(400).json({ error: `images${i} is required` });
      }
      files.push(f);
    }

    const imageUrls = [];
    for (let i = 0; i < files.length; i++) {
      const optimized = await processSingleImage(files[i].buffer);
      const url = await uploadBufferWebp(optimized, "top10");
      imageUrls.push(url);
      console.log(`✅ Uploaded & resized images${i + 1} → ${url}`);
    }

    const newTop10 = await Top10Content.create({
      title,
      category,
      points,
      images: imageUrls,
    });

    console.log("✅ [Top 10] entry saved");
    return res
      .status(201)
      .json({ ok: true, id: String(newTop10._id), images: imageUrls });
  } catch (error) {
    console.error("🔥 [Top 10] upload error:", error.message || error);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

/* ========================================================================== */
/* UPDATE                                                                     */
/* ========================================================================== */
/**
 * PUT /api/top10/:id
 * Partial update:
 * - title?, category?
 * - points1?..points10? (or point1..point10; also accepts JSON array via `points`)
 * - images1?..images10? (or image1..image10; only provided slots replaced)
 * - NEW: accepts full images array via `images` (JSON or native array of URLs)
 */
exports.updateTop10 = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }

    const doc = await Top10Content.findById(id);
    if (!doc) return res.status(404).json({ error: "Top 10 item not found" });

    // text fields
    const { title, category } = req.body;
    if (typeof title === "string" && title.trim()) doc.title = title.trim();
    if (typeof category === "string" && category.trim()) doc.category = category.trim();

    // points (either points array JSON or points1..points10 / point1..point10)
    if (req.body.points) {
      try {
        const arr = Array.isArray(req.body.points)
          ? req.body.points
          : JSON.parse(req.body.points);
        if (Array.isArray(arr) && arr.length === 10) {
          doc.points = arr.map((p) => String(p));
        }
      } catch {
        // ignore bad JSON; fallback to individual fields below
      }
    }
    for (let i = 1; i <= 10; i++) {
      const v = req.body[`points${i}`] ?? req.body[`point${i}`];
      if (typeof v === "string") {
        if (!Array.isArray(doc.points)) doc.points = [];
        doc.points[i - 1] = v;
      }
    }

    // NEW: allow replacing the whole images array via JSON/array of URLs
    if (req.body.images) {
      try {
        const arr = Array.isArray(req.body.images)
          ? req.body.images
          : JSON.parse(req.body.images);
        if (Array.isArray(arr) && arr.length) {
          doc.images = arr.map((u) => String(u));
        }
      } catch {
        // ignore if not valid JSON
      }
    }

    // images via file uploads (replace only the slots you provide)
    for (let i = 1; i <= 10; i++) {
      const f =
        req.files?.[`images${i}`]?.[0] ||
        req.files?.[`image${i}`]?.[0]; // accept alias
      if (!f) continue;

      const optimized = await processSingleImage(f.buffer);
      const newUrl = await uploadBufferWebp(optimized, "top10");

      const oldUrl = Array.isArray(doc.images) ? doc.images[i - 1] : null;
      if (oldUrl) await tryDeleteS3ByUrl(oldUrl);

      if (!Array.isArray(doc.images)) doc.images = [];
      doc.images[i - 1] = newUrl;
    }

    await doc.save();
    console.log("✅ [Top 10] updated:", id);

    return res.json({
      ok: true,
      item: normalizeTop10(doc),
    });
  } catch (err) {
    console.error("🔥 [Top 10] update error:", err.message || err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

/* ========================================================================== */
/* RAW (debug)                                                                */
/* ========================================================================== */
/**
 * GET /api/top10/raw/:id
 * Returns the raw document plus a `normalized` preview so we can see what the UI
 * will receive after normalization.
 */
exports.rawTop10 = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await Top10Content.findById(id).lean();
    if (!doc) return res.status(404).json({ error: "Not found" });

    return res.json({
      raw: doc,
      normalized: normalizeTop10(doc),
    });
  } catch (err) {
    console.error("🔥 [Top 10] raw error:", err.message || err);
    res.status(500).json({ error: "Failed to fetch raw item" });
  }
};

/* ========================================================================== */
/* LIST                                                                       */
/* ========================================================================== */
/**
 * GET /api/top10/list?page=&limit=&q=
 * q matches title, category, or any point text (supports legacy point fields)
 */
exports.listTop10 = async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = Math.min(100, parseInt(req.query.limit || "10", 10));
    const q = String(req.query.q || "").trim();

    const filter = {};
    if (q.length >= 2) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

      // dynamic OR for legacy point fields (points1..points10 and point1..point10)
      const legacyPointFields = [];
      for (let i = 1; i <= 10; i++) {
        legacyPointFields.push({ [`points${i}`]: regex });
        legacyPointFields.push({ [`point${i}`]: regex });
      }

      filter.$or = [
        { title: regex },
        { category: regex },
        { points: { $elemMatch: regex } }, // modern array
        ...legacyPointFields, // legacy fields
      ];
    }

    const skip = (Math.max(1, page) - 1) * Math.max(1, limit);
    const [total, items] = await Promise.all([
      Top10Content.countDocuments(filter),
      Top10Content.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    res.json({
      page: Math.max(1, page),
      limit: Math.max(1, limit),
      total,
      totalPages: Math.max(1, Math.ceil(total / Math.max(1, limit))),
      count: items.length,
      items: items.map(normalizeTop10),
    });
  } catch (err) {
    console.error("🔥 [Top 10] list error:", err.message || err);
    res.status(500).json({ error: "Failed to fetch list" });
  }
};

/* ========================================================================== */
/* DELETE                                                                     */
/* ========================================================================== */
/**
 * DELETE /api/top10/:id
 */
exports.deleteTop10 = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await Top10Content.findById(id);
    if (!doc) return res.status(404).json({ error: "Top 10 item not found" });

    // cleanup all images
    if (Array.isArray(doc.images)) {
      for (const url of doc.images) await tryDeleteS3ByUrl(url);
    }
    await doc.deleteOne();

    res.json({ ok: true, id });
  } catch (err) {
    console.error("🔥 [Top 10] delete error:", err.message || err);
    res.status(500).json({ error: "Failed to delete item" });
  }
};

/* ========================================================================== */
/* BULK DELETE                                                                */
/* ========================================================================== */
/**
 * POST /api/top10/bulk-delete
 * body: { ids: string[] }
 */
exports.bulkDeleteTop10 = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: "No ids provided" });

    const docs = await Top10Content.find({ _id: { $in: ids } }).lean();
    for (const d of docs) {
      if (Array.isArray(d.images)) {
        for (const url of d.images) await tryDeleteS3ByUrl(url);
      }
    }

    const result = await Top10Content.deleteMany({ _id: { $in: ids } });
    res.json({ ok: true, deleted: result.deletedCount || 0 });
  } catch (err) {
    console.error("🔥 [Top 10] bulk-delete error:", err.message || err);
    res.status(500).json({ error: "Bulk delete failed" });
  }
};
