// backend/routes/movieMinuteRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");

const movieMinuteController = require("../controllers/movieMinuteController");
const checkSegmentEnabled = require("../middleware/checkSegmentEnabled");

// In-memory storage so we can Sharp -> WebP before uploading to S3
const upload = multer({ storage: multer.memoryStorage() });

/**
 * CREATE
 * form-data: title, summary, image1(file)
 */
router.post(
  "/upload",
  checkSegmentEnabled("movie-minute"),
  upload.fields([{ name: "image1", maxCount: 1 }]),
  movieMinuteController.uploadMovieMinute
);

/**
 * UPDATE (optional new image1)
 * form-data: title?, summary?, image1?(file)
 */
router.put(
  "/:id",
  upload.single("image1"),
  movieMinuteController.updateMovieMinute
);

/** LIST (for manager table) */
router.get("/list", movieMinuteController.listMovieMinute);

/** DELETE one */
router.delete("/:id", movieMinuteController.deleteMovieMinute);

/** BULK DELETE */
router.post("/bulk-delete", movieMinuteController.bulkDeleteMovieMinute);

module.exports = router;
