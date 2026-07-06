// backend/controllers/tellMeWhyController.js
const mongoose = require("mongoose");
const sharp = require("sharp");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectCommand } = require("@aws-sdk/client-s3");

const TellMeWhyContent = require("../models/TellMeWhyContent");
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
    console.log("🧹 [TellMeWhy] deleted old S3 object:", Key);
  } catch (e) {
    console.warn("⚠️  [TellMeWhy] delete skipped/failed:", e.message);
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
 * POST /api/tell-me-why/upload
 * form-data: title, question, answer, image(file)
 */
exports.uploadTellMeWhy = async (req, res) => {
  try {
    console.log("❓ [Tell Me Why] upload request received");
    const { title, question, answer } = req.body;

    const file = req.file;
    if (!file) return res.status(400).json({ error: "Image is required" });

    const optimized = await sharp(file.buffer)
      .resize(480, 270, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();

    const imageUrl = await uploadBufferWebp(optimized, "tell-me-why");

    const doc = await TellMeWhyContent.create({
      title,
      question,
      answer,
      image: imageUrl,
    });

    console.log("✅ [Tell Me Why] Uploaded & saved:", imageUrl);
    return res.status(201).json({ ok: true, id: String(doc._id), image: imageUrl });
  } catch (error) {
    console.error("🔥 [Tell Me Why] upload error:", error && (error.stack || error.message || error));
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// ---------- UPDATE ----------
/**
 * PUT /api/tell-me-why/:id
 * form-data: title?, question?, answer?, image?(file)
 */
exports.updateTellMeWhy = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await TellMeWhyContent.findById(id);
    if (!doc) return res.status(404).json({ error: "Tell Me Why item not found" });

    const { title, question, answer } = req.body;
    if (typeof title === "string" && title.trim()) doc.title = title.trim();
    if (typeof question === "string" && question.trim()) doc.question = question.trim();
    if (typeof answer === "string" && answer.trim()) doc.answer = answer.trim();

    if (req.file) {
      const optimized = await sharp(req.file.buffer)
        .resize(480, 270, { fit: "cover" })
        .webp({ quality: 80 })
        .toBuffer();

      const newUrl = await uploadBufferWebp(optimized, "tell-me-why");
      await tryDeleteS3ByUrl(doc.image); // best-effort cleanup
      doc.image = newUrl;
    }

    await doc.save();
    console.log("✅ [Tell Me Why] updated:", id);

    return res.json({
      ok: true,
      item: {
        _id: String(doc._id),
        title: doc.title,
        question: doc.question,
        answer: doc.answer,
        image: doc.image,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    });
  } catch (err) {
    console.error("🔥 [Tell Me Why] update error:", err.message || err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

// ---------- LIST ----------
/**
 * GET /api/tell-me-why/list?page=&limit=&q=
 */
exports.listTellMeWhy = async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = Math.min(100, parseInt(req.query.limit || "10", 10));
    const q = String(req.query.q || "").trim();

    const filter = {};
    if (q.length >= 2) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: regex }, { question: regex }, { answer: regex }];
    }

    const skip = (Math.max(1, page) - 1) * Math.max(1, limit);
    const [total, items] = await Promise.all([
      TellMeWhyContent.countDocuments(filter),
      TellMeWhyContent.find(filter)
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
        question: d.question,
        answer: d.answer,
        image: d.image,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      })),
    });
  } catch (err) {
    console.error("🔥 [Tell Me Why] list error:", err.message || err);
    res.status(500).json({ error: "Failed to fetch list" });
  }
};

// ---------- DELETE ----------
/**
 * DELETE /api/tell-me-why/:id
 */
exports.deleteTellMeWhy = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const doc = await TellMeWhyContent.findById(id);
    if (!doc) return res.status(404).json({ error: "Tell Me Why item not found" });

    await tryDeleteS3ByUrl(doc.image);
    await doc.deleteOne();

    res.json({ ok: true, id });
  } catch (err) {
    console.error("🔥 [Tell Me Why] delete error:", err.message || err);
    res.status(500).json({ error: "Failed to delete item" });
  }
};

// ---------- BULK DELETE ----------
/**
 * POST /api/tell-me-why/bulk-delete
 * body: { ids: string[] }
 */
exports.bulkDeleteTellMeWhy = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: "No ids provided" });

    const docs = await TellMeWhyContent.find({ _id: { $in: ids } }).lean();
    for (const d of docs) await tryDeleteS3ByUrl(d.image);

    const result = await TellMeWhyContent.deleteMany({ _id: { $in: ids } });
    res.json({ ok: true, deleted: result.deletedCount || 0 });
  } catch (err) {
    console.error("🔥 [Tell Me Why] bulk-delete error:", err.message || err);
    res.status(500).json({ error: "Bulk delete failed" });
  }
};
