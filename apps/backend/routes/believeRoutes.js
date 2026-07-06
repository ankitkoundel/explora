// backend/routes/believeRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");

const believeController = require("../controllers/believeController");
const checkSegmentEnabled = require("../middleware/checkSegmentEnabled");

// In-memory storage so we can Sharp -> WebP before uploading to S3
const upload = multer({ storage: multer.memoryStorage() });

/**
 * CREATE (single upload)
 * fields: title, fact, image(file)
 */
router.post(
  "/upload",
  checkSegmentEnabled("believe"),
  upload.single("image"),
  believeController.uploadBelieve
);

/**
 * UPDATE (optional new image)
 * fields: title?, fact?, image?(file)
 */
router.put(
  "/:id",
  upload.single("image"),
  believeController.updateBelieve
);

/** LIST (for manager table) */
router.get("/list", believeController.listBelieve);

/** DELETE one */
router.delete("/:id", believeController.deleteBelieve);

/** BULK DELETE */
router.post("/bulk-delete", believeController.bulkDeleteBelieve);

module.exports = router;
