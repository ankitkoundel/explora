// Backend/middleware/upload.js
const multer = require("multer");

// Store file in memory so controller can handle Sharp + S3 upload
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (file && /^image\//.test(file.mimetype)) {
    return cb(null, true);
  }
  console.warn("⚠️ [upload] Rejected non-image upload:", file && file.mimetype);
  cb(new Error("Only image uploads are allowed"));
};

const limits = { fileSize: 10 * 1024 * 1024 }; // 10 MB

const upload = multer({ storage, fileFilter, limits });

// Optional error handler for clean JSON
upload.handleMulterError = (err, req, res, next) => {
  if (!err) return next();
  console.error("🔥 [upload] Multer error:", err && (err.stack || err.message || err));
  const status =
    err.status || err.statusCode || (err.code === "LIMIT_FILE_SIZE" ? 413 : 400);
  res.status(status).json({
    ok: false,
    message: err.message || "Upload failed",
    code: err.code,
  });
};

module.exports = upload;
