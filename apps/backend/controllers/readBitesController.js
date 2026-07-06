// Backend/controllers/readBitesController.js
const mongoose = require("mongoose");
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectCommand } = require("@aws-sdk/client-s3");

const ReadBitesContent = require("../models/ReadBitesContent");
const { s3, S3_BUCKET } = require("../utils/s3");

// ------------ helpers ------------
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
    console.log("🧹 [ReadBites] deleted old S3 object:", Key);
  } catch (e) {
    console.warn("⚠️  [ReadBites] delete skipped/failed:", e.message);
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

// ------------ CREATE ------------
/**
 * POST /api/read-bites/upload
 * form: title, summary, affiliateLink, image1(file)
 * note: image field name is "image1"
 */
exports.uploadReadBites = async (req, res) => {
  try {
    console.log("[ReadBites] upload request received");

    const { title, summary } = req.body;
    const affiliateLink = req.body.affiliateLink || req.body.affiliatelink || "";

    const file = req.files?.image1?.[0];
    if (!file) return res.status(400).json({ error: "image1 is required" });

    const optimized = await sharp(file.buffer)
      .resize(480, 270, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();

    const imageUrl = await uploadBufferWebp(optimized, "read-bites");

    const doc = await ReadBitesContent.create({
      title,
      summary,
      affiliateLink,
      image: imageUrl,
    });

    console.log("✅ [ReadBites] uploaded & saved:", imageUrl);
    return res.status(201).json({ ok: true, id: String(doc._id), image: imageUrl });
  } catch (err) {
    console.error("🔥 [ReadBites] upload error:", err.message || err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// ------------ UPDATE ------------
/**
 * PUT /api/read-bites/:id
 * multipart: title?, summary?, affiliateLink?, image1?(file)
 */
exports.updateReadBites = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await ReadBitesContent.findById(id);
    if (!doc) return res.status(404).json({ error: "Read Bite not found" });

    const { title, summary } = req.body;
    const affiliateLink = req.body.affiliateLink || req.body.affiliatelink;

    if (typeof title === "string" && title.trim()) doc.title = title.trim();
    if (typeof summary === "string" && summary.trim()) doc.summary = summary.trim();
    if (typeof affiliateLink === "string") doc.affiliateLink = affiliateLink.trim();

    if (req.file) {
      const optimized = await sharp(req.file.buffer)
        .resize(480, 270, { fit: "cover" })
        .webp({ quality: 80 })
        .toBuffer();

      const newUrl = await uploadBufferWebp(optimized, "read-bites");
      await tryDeleteS3ByUrl(doc.image); // best-effort cleanup
      doc.image = newUrl;
    }

    await doc.save();
    console.log("✅ [ReadBites] updated:", id);

    return res.json({
      ok: true,
      item: {
        _id: String(doc._id),
        title: doc.title,
        summary: doc.summary,
        affiliateLink: doc.affiliateLink,
        image: doc.image,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    });
  } catch (err) {
    console.error("🔥 [ReadBites] update error:", err.message || err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// ------------ LIST ------------
/**
 * GET /api/read-bites/list?page=&limit=&q=
 */
exports.listReadBites = async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = Math.min(100, parseInt(req.query.limit || "10", 10));
    const q = String(req.query.q || "").trim();

    const filter = {};
    if (q.length >= 2) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: regex }, { summary: regex }];
    }

    const skip = (Math.max(1, page) - 1) * Math.max(1, limit);
    const [total, items] = await Promise.all([
      ReadBitesContent.countDocuments(filter),
      ReadBitesContent.find(filter)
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
        summary: d.summary,
        affiliateLink: d.affiliateLink || "",
        image: d.image,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      })),
    });
  } catch (err) {
    console.error("🔥 [ReadBites] list error:", err.message || err);
    res.status(500).json({ error: "Failed to fetch list" });
  }
};

// ------------ DELETE ------------
/**
 * DELETE /api/read-bites/:id
 */
exports.deleteReadBite = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await ReadBitesContent.findById(id);
    if (!doc) return res.status(404).json({ error: "Read Bite not found" });

    await tryDeleteS3ByUrl(doc.image);
    await doc.deleteOne();

    res.json({ ok: true, id });
  } catch (err) {
    console.error("🔥 [ReadBites] delete error:", err.message || err);
    res.status(500).json({ error: "Failed to delete read bite" });
  }
};

// ------------ BULK DELETE ------------
/**
 * POST /api/read-bites/bulk-delete
 * body: { ids: string[] }
 */
exports.bulkDeleteReadBites = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: "No ids provided" });

    const docs = await ReadBitesContent.find({ _id: { $in: ids } }).lean();
    for (const d of docs) await tryDeleteS3ByUrl(d.image);

    const result = await ReadBitesContent.deleteMany({ _id: { $in: ids } });
    res.json({ ok: true, deleted: result.deletedCount || 0 });
  } catch (err) {
    console.error("🔥 [ReadBites] bulk-delete error:", err.message || err);
    res.status(500).json({ error: "Bulk delete failed" });
  }
};
