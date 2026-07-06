// Backend/routes/categoryRoutes.js
const express = require("express");
const router = express.Router();
const multer = require("multer");
const { v4: uuidv4 } = require("uuid");

const Category = require("../models/Category");
// ✅ FIX: destructure the named export
const { processImage } = require("../utils/processImage");

// ✅ v3 S3 client + Upload helper
const { s3, S3_BUCKET } = require("../utils/s3");
const { Upload } = require("@aws-sdk/lib-storage");

// Multer (memory)
const storage = multer.memoryStorage();
const upload = multer({ storage });

// POST /api/category/add-with-image
router.post("/add-with-image", upload.single("image"), async (req, res) => {
  console.log("📥 [Category] add-with-image");

  try {
    const { title } = req.body;
    const file = req.file;

    if (!title || !file) {
      console.log("⚠️ [Category] Missing title or image");
      return res.status(400).json({ message: "Title and image are required." });
    }

    // Resize + convert to webp for categories (480x270 via util)
    const processedImage = await processImage(file.buffer, "category");

    const Key = `categories/${uuidv4()}.webp`;

    // ✅ AWS SDK v3 upload (no ACL; bucket-owner-enforced safe)
    const uploader = new Upload({
      client: s3,
      params: {
        Bucket: S3_BUCKET,
        Key,
        Body: processedImage,
        ContentType: "image/webp",
      },
    });

    const result = await uploader.done();
    const imageUrl =
      result.Location ||
      `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`;

    const newCategory = await Category.create({ title, image: imageUrl });

    console.log("✅ [Category] created:", newCategory._id);
    return res
      .status(201)
      .json({ message: "Category created", category: newCategory });
  } catch (error) {
    console.error(
      "❌ [Category] upload error:",
      error && (error.stack || error.message || error)
    );
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

// GET /api/category/all
router.get("/all", async (req, res) => {
  console.log("📥 [Category] all");
  try {
    const categories = await Category.find().sort({ createdAt: -1 });
    return res.status(200).json(categories);
  } catch (error) {
    console.error("❌ [Category] fetch error:", error.message);
    return res.status(500).json({ message: "Failed to fetch categories" });
  }
});

// DELETE /api/category/:id
router.delete("/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const deleted = await Category.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ message: "Category not found" });
    console.log("🗑️ [Category] deleted:", id);
    return res
      .status(200)
      .json({ message: "Category deleted", category: deleted });
  } catch (error) {
    console.error("❌ [Category] delete error:", error.message);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

module.exports = router;
