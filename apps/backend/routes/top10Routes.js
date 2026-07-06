// Backend/routes/top10Routes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");

const top10Controller = require("../controllers/top10Controller");
// If you use segment gating elsewhere and have it, keep this import. Otherwise it’s fine if unused.
// const checkSegmentEnabled = require("../middleware/checkSegmentEnabled");

// Multer in-memory (Sharp -> WebP before S3)
const upload = multer({ storage: multer.memoryStorage() });

/**
 * Accept both images1..images10 (current)
 * and image1..image10 (older/alias) so older forms still work.
 */
const imageFields = [
  // preferred names
  ...Array.from({ length: 10 }, (_, i) => ({ name: `images${i + 1}`, maxCount: 1 })),
  // aliases
  ...Array.from({ length: 10 }, (_, i) => ({ name: `image${i + 1}`, maxCount: 1 })),
];

/* ------------------------------- utilities ------------------------------- */
// quick health check so we know the router is mounted
router.get("/health", (_req, res) => res.json({ ok: true, scope: "top10" }));

// raw doc for debugging the stored shape (helps normalize list output)
// Guard so app won’t crash if controller doesn’t have rawTop10 yet.
if (typeof top10Controller.rawTop10 === "function") {
  router.get("/raw/:id", top10Controller.rawTop10);
} else {
  router.get("/raw/:id", (_req, res) =>
    res.status(501).json({ ok: false, error: "rawTop10 not implemented" })
  );
}

/* --------------------------------- create -------------------------------- */
/**
 * CREATE
 * form-data: title, category, points1..points10, images1..images10 (or image1..image10)
 */
router.post(
  "/upload",
  // If you use a “segment enabled” guard, re-enable this line and import the middleware:
  // checkSegmentEnabled("top10"),
  upload.fields(imageFields),
  top10Controller.uploadTop10
);

/* --------------------------------- update -------------------------------- */
/**
 * UPDATE (partial allowed)
 * form-data: title?, category?, points1?..points10?, images1?..images10? (or image1..image10)
 */
router.put("/:id", upload.fields(imageFields), top10Controller.updateTop10);

/* ---------------------------------- list --------------------------------- */
// LIST for manager table (controller should normalize images[]/points[])
router.get("/list", top10Controller.listTop10);

/* -------------------------------- delete --------------------------------- */
// DELETE one
router.delete("/:id", top10Controller.deleteTop10);

/* ------------------------------ bulk delete ------------------------------ */
// BULK DELETE
router.post("/bulk-delete", top10Controller.bulkDeleteTop10);

module.exports = router;
