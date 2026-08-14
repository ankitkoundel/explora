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

// Enabled segments, ordered — same data as legacy /api/segment/list, v1 envelope.
publicRouter.get("/segments", async (_req, res) => {
  const SegmentControl = mongoose.model("SegmentControl");
  const rows = await SegmentControl.find({ enabled: true }).sort({ position: 1 }); // documents (not lean) so the effectiveLabel virtual works
  const data = rows.map((s) => ({
    key: s.segment,
    label: s.effectiveLabel || s.label || s.segment,
    position: s.position ?? 0,
  }));
  return ctrl.ok(res, data);
});

// Ordered categories — same data as legacy /api/category/all, v1 envelope.
publicRouter.get("/categories", async (_req, res) => {
  const Category = mongoose.model("Category");
  const rows = await Category.find({}).lean();
  const data = rows.map((c, i) => ({
    id: String(c._id),
    name: c.title,
    image: c.image || null,
    position: i,
  }));
  return ctrl.ok(res, data);
});

publicRouter.get("/content/:segment", ctrl.listPublic);
publicRouter.get("/content/:segment/:id", ctrl.getOne);

/* -------------------------------- admin -------------------------------- */
const adminRouter = express.Router();

adminRouter.get("/content/:segment", ctrl.listAdmin);
adminRouter.post("/content/:segment", upload.single("image"), ctrl.createItem);
adminRouter.put("/content/:segment/:id", upload.single("image"), ctrl.updateItem);
adminRouter.delete("/content/:segment/:id", ctrl.deleteItem);
adminRouter.post("/content/:segment/bulk-delete", ctrl.bulkDelete);
adminRouter.use(upload.handleMulterError);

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
