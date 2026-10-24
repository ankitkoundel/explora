// Backend/engine/routes.js
// /api/v1 routers. Public reads for the app; admin CRUD (auth enforced by the
// Phase 1 global gate: every non-GET under /api requires a valid token).
const express = require("express");
const mongoose = require("mongoose");
const upload = require("../middleware/upload");
const ctrl = require("./controller");
const { SEGMENT_KEYS, REGISTRY } = require("./registry");

/* ------------------------------- public -------------------------------- */
const publicRouter = express.Router();

// Cache policy (2026-08-30), declared per route below via ctrl.cachePublic:
// feed lists reuse for 30s (inside the app's own 60s memory-fresh window, so
// the wire never lags the app's own idea of fresh), single articles for 120s
// (bodies change far more rarely than feed ordering), segments/categories for
// 60s. Tunable one-liners; admin routes below carry NO cache header ever.

// Enabled segments, ordered — same data as legacy /api/segment/list, v1 envelope.
publicRouter.get("/segments", ctrl.cachePublic(60, 120), async (_req, res) => {
  const SegmentControl = mongoose.model("SegmentControl");
  const rows = await SegmentControl.find({ enabled: true }).sort({ position: 1 }); // documents (not lean) so the effectiveLabel virtual works
  const data = rows.map((s) => ({
    key: s.segment,
    label: s.effectiveLabel || s.label || s.segment,
    position: s.position ?? 0,
  }));
  return ctrl.ok(res, data);
});

// Ordered categories — same data and SAME ORDER as legacy /api/category/all,
// v1 envelope. Order comes from Category.ordered() (models/Category.js), set by
// the admin's drag-and-save since 2026-10-16; before that it was simply the
// database's natural order.
publicRouter.get("/categories", ctrl.cachePublic(60, 120), async (_req, res) => {
  const Category = mongoose.model("Category");
  const rows = await Category.ordered();
  const data = rows.map((c, i) => ({
    id: String(c._id),
    name: c.title,
    image: c.image || null,
    position: i,
  }));
  return ctrl.ok(res, data);
});

publicRouter.get("/content/:segment", ctrl.cachePublic(30, 60), ctrl.listPublic);
publicRouter.get("/content/:segment/:id", ctrl.cachePublic(120, 240), ctrl.getOne);

/* -------------------------------- admin -------------------------------- */
// upload.any() accepts both the single "image" field and top10's image0..image9;
// this shim restores req.file for the single-image path.
function normalizeSingleImage(req, _res, next) {
  if (!req.file && Array.isArray(req.files)) {
    req.file = req.files.find((f) => f.fieldname === "image") || null;
  }
  next();
}
const adminRouter = express.Router();
// v1/admin is fully private — GETs included (stats, listings). The Phase 1
// global gate only covers writes; this covers the rest.
const { requireAuth } = require("../middleware/auth");
adminRouter.use(requireAuth);

adminRouter.get("/stats", ctrl.adminStats);
adminRouter.get("/content/:segment", ctrl.listAdmin);
// Single item WITH detailOnly fields (e.g. fullArticle). The admin list is
// projected for weight, so the edit modal must load the full document from
// here — otherwise saving an edit would blank the article body.
adminRouter.get("/content/:segment/:id", ctrl.adminGetOne);
adminRouter.post("/content/:segment", upload.any(), normalizeSingleImage, ctrl.createItem);
adminRouter.put("/content/:segment/:id", upload.any(), normalizeSingleImage, ctrl.updateItem);
adminRouter.delete("/content/:segment/:id", ctrl.deleteItem);
adminRouter.post("/content/:segment/bulk-delete", ctrl.bulkDelete);
// Drafts (2026-10-18): the publish switch and "Publish / Unpublish selected".
// { ids: [..], published: true|false }. Turning on refuses articles that are
// not ready (no picture yet) and names them; see controller.setPublished.
adminRouter.post("/content/:segment/publish", ctrl.setPublished);
adminRouter.use((err, _req, res, next) => {
  // Only translate genuine upload errors here; everything else falls through
  // to the v1 envelope handler.
  if (err && (err.name === "MulterError" || /image uploads/.test(err.message || ""))) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return ctrl.fail(res, status, "UPLOAD", err.message || "Upload failed");
  }
  return next(err);
});

/* --------------------------- error wrapping ---------------------------- */
// Any uncaught error inside v1 becomes a clean envelope (not an HTML page).
function v1ErrorHandler(err, _req, res, _next) {
  const logger = require("../utils/logger");
  logger.error({ err: err && (err.stack || err.message) }, "v1 error");
  if (res.headersSent) return;
  return ctrl.fail(res, 500, "INTERNAL", "Internal error");
}
publicRouter.use(v1ErrorHandler);
adminRouter.use(v1ErrorHandler);

module.exports = { publicRouter, adminRouter, SEGMENT_KEYS, REGISTRY };
