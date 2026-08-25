// Backend/routes/bulkUploadRoutes.js
// ============================================================================
// Bulk import endpoints. ROUTING ONLY (RULES.md R9).
//
// Until 2026-08-25 this file held ~450 lines: CSV/JSON parsing, a private
// SEGMENT_CONFIG duplicating the registry, an image downloader, a Sharp/S3
// pipeline and per-segment document builders. All of that moved to
// engine/bulkUploadService.js, which builds documents with the same docBuilder
// the admin write path uses and uploads images through the same imageService.
// Adding a field to the registry now makes it importable with no change here.
//
// The /api/bulk-upload path is DELIBERATELY unchanged (see docs/DECISIONS.md):
// admin/src/pages/BulkUpload.jsx reads a flat response and polls
// /progress/:id, and moving under /api/v1 would force the { ok, data }
// envelope and a simultaneous frontend rewrite. The R9 violation was logic in
// a route file, not the URL.
// ============================================================================
const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const progress = require("../utils/progressStore");
const { requireAuth } = require("../middleware/auth");
const {
  importFile,
  resolveSegment,
  isSupportedFile,
  reportPathFor,
} = require("../engine/bulkUploadService");
const logger = require("../utils/logger");

const router = express.Router();

// Temp storage for the uploaded spreadsheet itself. Note this is local disk —
// already logged as F11 (a second server instance cannot read another's temp
// files or reports). Unchanged by this migration; Phase 4 moves it.
const upload = multer({
  dest: path.join(process.cwd(), "uploads"),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (isSupportedFile(file.originalname)) return cb(null, true);
    cb(new Error("Unsupported file type. Please upload .csv or .json"));
  },
});

/* --------------------------------- init ---------------------------------- */
// The admin calls this first so it has an id to poll while the file uploads.
router.post("/init", (_req, res) => {
  const uploadId = uuidv4();
  progress.create(uploadId);
  res.json({ uploadId });
});

/* ------------------------------- progress -------------------------------- */
// Polled once a second by the admin. requireAuth added 2026-08-25: the global
// gate leaves every GET public for the mobile app, which meant a guessed id
// exposed import progress and, below, the report rows themselves.
router.get("/progress/:id", requireAuth, (req, res) => {
  const entry = progress.get(req.params.id);
  if (!entry) return res.status(404).json({ error: "Unknown upload id" });
  res.json(entry);
});

/* -------------------------------- report --------------------------------- */
// Row-by-row outcome of a run, as CSV. Written by the service; the id is
// sanitised there before it ever touches a path.
router.get("/report/:id", requireAuth, (req, res) => {
  const file = reportPathFor(req.params.id);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Report not found" });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="bulk-report-${req.params.id}.csv"`);
  fs.createReadStream(file).pipe(res);
});

/* -------------------------------- import --------------------------------- */
router.post("/:segment", upload.single("file"), async (req, res) => {
  const segmentKey = resolveSegment(req.params.segment);
  const uploadId = String(req.query.uploadId || uuidv4());
  const tempPath = req.file?.path;

  try {
    if (!segmentKey) return res.status(400).json({ error: `Unsupported segment "${req.params.segment}"` });
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    if (!progress.get(uploadId)) progress.create(uploadId);
    progress.update(uploadId, { status: "upload_received" });

    const result = await importFile({
      segmentKey,
      filePath: tempPath,
      originalName: req.file.originalname,
      uploadId,
      // The service reports counts; publishing them is this layer's job, so
      // swapping the in-memory store for Redis (F8) touches only this line.
      onProgress: (patch) => progress.update(uploadId, patch),
    });

    progress.finish(uploadId, {
      status: "done",
      total: result.processed,
      current: result.processed,
      success: result.success,
      errorCount: result.errorCount,
    });

    res.json({
      uploadId,
      processed: result.processed,
      success: result.success,
      duplicates: result.duplicates,
      errorCount: result.errorCount,
      errors: result.errors,
      reportUrl: result.reportWritten ? `/api/bulk-upload/report/${uploadId}` : "",
    });
  } catch (err) {
    logger.error({ segment: req.params.segment, uploadId, err: err.message }, "bulk import failed");
    progress.finish(uploadId, { status: "failed", error: err.message });
    res.status(400).json({ error: err.message });
  } finally {
    // Always remove the uploaded spreadsheet, success or failure.
    if (tempPath) fs.promises.unlink(tempPath).catch(() => {});
  }
});

module.exports = router;
