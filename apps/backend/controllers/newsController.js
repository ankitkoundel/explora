// Backend/controllers/newsController.js
const NewsContent = require("../models/NewsContent");
const { s3, S3_BUCKET } = require("../utils/s3");
const { Upload } = require("@aws-sdk/lib-storage");
const { DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { v4: uuidv4 } = require("uuid");
const sharp = require("sharp");
const mongoose = require("mongoose");

/**
 * POST /api/news/upload
 * Form-data: title, summary, image(file)
 */
exports.uploadNews = async (req, res) => {
  try {
    console.log("📰 [News] upload request received");
    const { title, summary } = req.body;

    if (!req.file) {
      return res.status(400).json({ error: "Image is required" });
    }

    // Resize and convert to webp (480x270)
    const optimizedBuffer = await sharp(req.file.buffer)
      .resize(480, 270, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();

    const Key = `news/${uuidv4()}.webp`;

    // AWS SDK v3 upload (no ACL; compatible with bucket-owner-enforced)
    const uploader = new Upload({
      client: s3,
      params: {
        Bucket: S3_BUCKET,
        Key,
        Body: optimizedBuffer,
        ContentType: "image/webp",
      },
    });

    const result = await uploader.done(); // {Bucket, Key, Location, ...}
    const Location =
      result.Location ||
      `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`;

    const newEntry = await NewsContent.create({
      title,
      summary,
      image: Location,
    });

    console.log("✅ Uploaded & saved:", Location);
    return res
      .status(201)
      .json({ ok: true, id: String(newEntry._id), image: Location });
  } catch (error) {
    console.error("🔥 [News] upload error:", error && (error.stack || error.message || error));
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

/**
 * PUT /api/news/:id
 * Multipart body may include: title, summary, image(file - optional)
 */
exports.updateNews = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: "Invalid id" });
    }
    console.log("✏️  [News] update request:", id);

    const doc = await NewsContent.findById(id);
    if (!doc) return res.status(404).json({ error: "News not found" });

    // Update text fields only if provided
    const { title, summary } = req.body;
    if (typeof title === "string" && title.trim().length) doc.title = title.trim();
    if (typeof summary === "string" && summary.trim().length) doc.summary = summary.trim();

    // If a new image is provided, optimize + upload, then delete old image from S3
    if (req.file) {
      const buffer = await sharp(req.file.buffer)
        .resize(480, 270, { fit: "cover" })
        .webp({ quality: 80 })
        .toBuffer();

      const Key = `news/${uuidv4()}.webp`;

      const uploader = new Upload({
        client: s3,
        params: {
          Bucket: S3_BUCKET,
          Key,
          Body: buffer,
          ContentType: "image/webp",
        },
      });

      const result = await uploader.done();
      const Location =
        result.Location ||
        `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`;

      // Clean old image (best-effort)
      await tryDeleteS3ByUrl(doc.image);

      doc.image = Location;
    }

    await doc.save();
    console.log("✅ [News] updated:", id);

    return res.json({
      ok: true,
      item: {
        _id: String(doc._id),
        title: doc.title,
        summary: doc.summary,
        image: doc.image,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    });
  } catch (error) {
    console.error("🔥 [News] update error:", error && (error.stack || error.message || error));
    return res.status(500).json({ error: "Internal Server Error" });
  }
};

/**
 * GET /api/news/list?page=1&limit=10&q=rocket&sort=createdAt&order=desc
 */
exports.listNews = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      q = "",
      sort = "createdAt",
      order = "desc",
    } = req.listQuery || {
      page: parseInt(req.query.page, 10) || 1,
      limit: parseInt(req.query.limit, 10) || 10,
      q: String(req.query.q || "").trim(),
      sort: String(req.query.sort || "createdAt").trim(),
      order:
        String(req.query.order || "desc").toLowerCase() === "asc" ? "asc" : "desc",
    };

    const filter = {};
    if (q && q.length >= 2) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: regex }, { summary: regex }];
    }

    const ALLOWED_SORT = new Set(["createdAt", "updatedAt", "title"]);
    const sortField = ALLOWED_SORT.has(sort) ? sort : "createdAt";
    const sortDir = order === "asc" ? 1 : -1;
    const sortObj = { [sortField]: sortDir };

    const pageNum = Math.max(1, page);
    const limitNum = Math.min(Math.max(1, limit), 100);
    const skip = (pageNum - 1) * limitNum;

    const [total, items] = await Promise.all([
      NewsContent.countDocuments(filter),
      NewsContent.find(filter).sort(sortObj).skip(skip).limit(limitNum).lean(),
    ]);

    const rows = items.map((doc) => ({
      id: String(doc._id),
      title: doc.title,
      summary: doc.summary,
      image: doc.image,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }));

    return res.json({
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
      count: rows.length,
      items: rows,
    });
  } catch (err) {
    console.error("🔥 [NewsController] /list error:", err.message);
    return res.status(500).json({ error: "Failed to fetch news list" });
  }
};

/* ------------------------- helpers for S3 cleanup ------------------------- */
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
    console.log("🧹 S3 object deleted:", Key);
  } catch (e) {
    console.warn("⚠️  S3 delete skipped/failed:", e.message);
  }
}

/**
 * DELETE /api/news/:id
 */
exports.deleteNews = async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await NewsContent.findById(id);
    if (!doc) return res.status(404).json({ error: "News not found" });

    await tryDeleteS3ByUrl(doc.image);
    await doc.deleteOne();

    res.json({ ok: true, id });
  } catch (err) {
    console.error("🔥 [NewsController] delete error:", err.message);
    res.status(500).json({ error: "Failed to delete news" });
  }
};

/**
 * POST /api/news/bulk-delete
 * Body: { ids: string[] }
 */
exports.bulkDeleteNews = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: "No ids provided" });

    // Fetch docs to clean up S3
    const docs = await NewsContent.find({ _id: { $in: ids } }).lean();
    for (const d of docs) {
      await tryDeleteS3ByUrl(d.image);
    }

    const result = await NewsContent.deleteMany({ _id: { $in: ids } });
    res.json({ ok: true, deleted: result.deletedCount || 0 });
  } catch (err) {
    console.error("🔥 [NewsController] bulk-delete error:", err.message);
    res.status(500).json({ error: "Bulk delete failed" });
  }
};
