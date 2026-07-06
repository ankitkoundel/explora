const express = require("express");
const router = express.Router();
const { uploadTop10Content } = require("../controllers/contentController");
const upload = require("../middleware/upload");

// POST /api/content/top10
router.post("/top10", upload.array("images", 10), uploadTop10Content);

module.exports = router;
