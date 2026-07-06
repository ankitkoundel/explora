// backend/controllers/believeController.js
const mongoose = require("mongoose");
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectCommand } = require("@aws-sdk/client-s3");

const BelieveContent = require("../models/BelieveContent");
const { s3, S3_BUCKET } = require("../utils/s3");

// ---------- helpers ----------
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
    console.log("🧹 [Believe] deleted old S3 object:", Key);
  } catch (e) {
    console.warn("⚠️  [Believe] delete skipped/failed:", e.message);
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

// ---------- CREATE ----------
/**
 * POST /api/believe/upload
 * form-data: title, fact, image(file)
 */
exports.uploadBelieve = async (req, res) => {
  try {
    console.log("📥 [Believe] upload request received");

    const { title, fact } = req.body;
    const file = req.file;

    if (!file) return res.status(400).json({ error: "Image is required" });

    const optimized = await sharp(file.buffer)
      .resize(480, 270, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();

    const imageUrl = await uploadBufferWebp(optimized, "believe");

    const doc = await BelieveContent.create({
      title,
      fact,
      image: imageUrl,
    });

    console.log("✅ [Believe] uploaded & saved:", imageUrl);
    return res.status(201).json({ ok: true, id: String(doc._id), image: imageUrl });
  } catch (err) {
    console.error("🔥 [Believe] upload error:", err.message || err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// ---------- UPDATE ----------
/**
 * PUT /api/believe/:id
 * form-data: title?, fact?, image?(file)
 */
exports.updateBelieve = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await BelieveContent.findById(id);
    if (!doc) return res.status(404).json({ error: "Believe item not found" });

    const { title, fact } = req.body;
    if (typeof title === "string" && title.trim()) doc.title = title.trim();
    if (typeof fact === "string" && fact.trim()) doc.fact = fact.trim();

    if (req.file) {
      const optimized = await sharp(req.file.buffer)
        .resize(480, 270, { fit: "cover" })
        .webp({ quality: 80 })
        .toBuffer();

      const newUrl = await uploadBufferWebp(optimized, "believe");
      await tryDeleteS3ByUrl(doc.image); // best-effort cleanup
      doc.image = newUrl;
    }

    await doc.save();
    console.log("✅ [Believe] updated:", id);

    return res.json({
      ok: true,
      item: {
        _id: String(doc._id),
        title: doc.title,
        fact: doc.fact,
        image: doc.image,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    });
  } catch (err) {
    console.error("🔥 [Believe] update error:", err.message || err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// ---------- LIST ----------
/**
 * GET /api/believe/list?page=&limit=&q=
 */
exports.listBelieve = async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = Math.min(100, parseInt(req.query.limit || "10", 10));
    const q = String(req.query.q || "").trim();

    const filter = {};
    if (q.length >= 2) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: regex }, { fact: regex }];
    }

    const skip = (Math.max(1, page) - 1) * Math.max(1, limit);
    const [total, items] = await Promise.all([
      BelieveContent.countDocuments(filter),
      BelieveContent.find(filter)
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
      items: items.map((d) => ({
        id: String(d._id),
        title: d.title,
        fact: d.fact,
        image: d.image,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      })),
    });
  } catch (err) {
    console.error("🔥 [Believe] list error:", err.message || err);
    res.status(500).json({ error: "Failed to fetch list" });
  }
};

// ---------- DELETE ----------
/**
 * DELETE /api/believe/:id
 */
exports.deleteBelieve = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await BelieveContent.findById(id);
    if (!doc) return res.status(404).json({ error: "Believe item not found" });

    await tryDeleteS3ByUrl(doc.image);
    await doc.deleteOne();

    res.json({ ok: true, id });
  } catch (err) {
    console.error("🔥 [Believe] delete error:", err.message || err);
    res.status(500).json({ error: "Failed to delete item" });
  }
};

// ---------- BULK DELETE ----------
/**
 * POST /api/believe/bulk-delete
 * body: { ids: string[] }
 */
exports.bulkDeleteBelieve = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: "No ids provided" });

    const docs = await BelieveContent.find({ _id: { $in: ids } }).lean();
    for (const d of docs) await tryDeleteS3ByUrl(d.image);

    const result = await BelieveContent.deleteMany({ _id: { $in: ids } });
    res.json({ ok: true, deleted: result.deletedCount || 0 });
  } catch (err) {
    console.error("🔥 [Believe] bulk-delete error:", err.message || err);
    res.status(500).json({ error: "Bulk delete failed" });
  }
};
