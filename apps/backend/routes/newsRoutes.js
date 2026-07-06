// Backend/routes/newsRoutes.js
const express = require("express");
const router = express.Router();

const newsController = require("../controllers/newsController");
const checkSegmentEnabled = require("../middleware/checkSegmentEnabled");
const upload = require("../middleware/upload"); // ✅ unified uploader (multer memory) + error handler

// CREATE (single upload)
router.post(
  "/upload",
  checkSegmentEnabled("news"),
  upload.single("image"),
  upload.handleMulterError, // nice JSON if multer throws
  newsController.uploadNews
);

// UPDATE (optional image)
router.put(
  "/:id",
  upload.single("image"),          // file is optional
  upload.handleMulterError,
  newsController.updateNews
);

// LIST (table view)
router.get("/list", newsController.listNews);

// DELETE one
router.delete("/:id", newsController.deleteNews);

// BULK DELETE
router.post("/bulk-delete", newsController.bulkDeleteNews);

module.exports = router;
