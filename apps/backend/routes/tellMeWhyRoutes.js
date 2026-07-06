// backend/routes/tellMeWhyRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");

const tellMeWhyController = require("../controllers/tellMeWhyController");
const checkSegmentEnabled = require("../middleware/checkSegmentEnabled");

// In-memory storage so we can Sharp -> WebP before uploading to S3
const upload = multer({ storage: multer.memoryStorage() });

/**
 * CREATE (single upload)
 * fields: title, question, answer, image(file)
 */
router.post(
  "/upload",
  checkSegmentEnabled("tell-me-why"),
  upload.single("image"),
  tellMeWhyController.uploadTellMeWhy
);

/**
 * UPDATE (optional new image)
 * fields: title?, question?, answer?, image?(file)
 */
router.put(
  "/:id",
  upload.single("image"),
  tellMeWhyController.updateTellMeWhy
);

/** LIST (for manager table) */
router.get("/list", tellMeWhyController.listTellMeWhy);

/** DELETE one */
router.delete("/:id", tellMeWhyController.deleteTellMeWhy);

/** BULK DELETE */
router.post("/bulk-delete", tellMeWhyController.bulkDeleteTellMeWhy);

module.exports = router;
