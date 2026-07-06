// Backend/routes/readBitesRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");

const readBitesController = require("../controllers/readBitesController");
const checkSegmentEnabled = require("../middleware/checkSegmentEnabled");

// memory storage for images
const storage = multer.memoryStorage();
const upload = multer({ storage });

/**
 * CREATE (single upload)
 * fields: title, summary, affiliateLink, image1(file)
 */
router.post(
  "/upload",
  checkSegmentEnabled("read-bites"),
  upload.fields([{ name: "image1", maxCount: 1 }]),
  readBitesController.uploadReadBites
);

// UPDATE (optional image1)
router.put(
  "/:id",
  upload.single("image1"),
  readBitesController.updateReadBites
);

// LIST (for manager table)
router.get("/list", readBitesController.listReadBites);

// DELETE one
router.delete("/:id", readBitesController.deleteReadBite);

// BULK DELETE
router.post("/bulk-delete", readBitesController.bulkDeleteReadBites);

module.exports = router;
