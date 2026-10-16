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

// Shared by add and edit: resize/convert, put in S3, return the public URL.
async function uploadCategoryImage(buffer) {
  // Whole picture kept, transparency kept (processImage kind "category").
  const processedImage = await processImage(buffer, "category");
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
  return (
    result.Location ||
    `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`
  );
}

// Same name ignoring capitals ("science" vs "Science"), any other category.
function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
async function nameTaken(title, exceptId) {
  const q = { title: new RegExp(`^${escapeRegex(title)}$`, "i") };
  if (exceptId) q._id = { $ne: exceptId };
  return !!(await Category.findOne(q).lean());
}

// POST /api/category/add-with-image
router.post("/add-with-image", upload.single("image"), async (req, res) => {
  console.log("📥 [Category] add-with-image");

  try {
    const title = String(req.body.title || "").trim();
    const file = req.file;

    if (!title || !file) {
      console.log("⚠️ [Category] Missing title or image");
      return res.status(400).json({ message: "Title and image are required." });
    }
    if (await nameTaken(title)) {
      return res.status(409).json({ message: `A category named "${title}" already exists.` });
    }

    const imageUrl = await uploadCategoryImage(file.buffer);
    // A new category goes to the END of the list (reorder it afterwards).
    const existing = await Category.ordered();
    const newCategory = await Category.create({
      title,
      image: imageUrl,
      position: existing.length,
    });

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

// POST /api/category/reorder  (2026-10-16)
// Body: { ids: [id, id, ...] } — EVERY category, in the new order.
// position = index. A partial list is refused, so a stale admin page can never
// leave two categories sharing a place. Defined before "/:id" on purpose.
// On the phone, order AND each category's colour follow this list.
router.post("/reorder", async (req, res) => {
  console.log("📥 [Category] reorder");
  try {
    const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids.map(String) : null;
    if (!ids || !ids.length) {
      return res.status(400).json({ message: "'ids' must be a non-empty list." });
    }
    if (ids.some((id) => !/^[0-9a-f]{24}$/i.test(id)) || new Set(ids).size !== ids.length) {
      return res.status(400).json({ message: "The list has an invalid or repeated id." });
    }
    const all = await Category.find({}).select("_id").lean();
    const known = new Set(all.map((c) => String(c._id)));
    if (ids.length !== all.length || ids.some((id) => !known.has(id))) {
      return res.status(409).json({
        message: "The category list changed since this page loaded. Refresh and try again.",
      });
    }
    await Category.bulkWrite(
      ids.map((id, i) => ({
        updateOne: { filter: { _id: id }, update: { $set: { position: i } } },
      }))
    );
    const categories = await Category.ordered();
    console.log("✅ [Category] reordered:", ids.length);
    return res.status(200).json({ message: "Order saved", categories });
  } catch (error) {
    console.error("❌ [Category] reorder error:", error && (error.stack || error.message));
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

// PUT /api/category/:id  (2026-10-16)
// Multipart: optional `title`, optional `image`. Either or both.
//
// RENAME MOVES THE ARTICLES WITH IT. Articles store the category by its NAME
// (registry.js: "Stored as the Category title string"), so renaming only the
// category would leave every article under the old name: they would vanish
// from the new filter. This route therefore renames the category AND every
// article in every section that carried the old name, in the same request.
//
// A new picture replaces the old one; the old file is removed from S3 after
// the save succeeds (best effort, never fails the edit).
// Position and colour on the phone do not change: they come from the
// category's place in the list, which an edit does not touch.
router.put("/:id", upload.single("image"), async (req, res) => {
  const { id } = req.params;
  console.log("📥 [Category] edit", id);
  try {
    if (!/^[0-9a-f]{24}$/i.test(id)) {
      return res.status(400).json({ message: "Invalid category id." });
    }
    const category = await Category.findById(id);
    if (!category) return res.status(404).json({ message: "Category not found" });

    const oldTitle = category.title;
    const newTitle =
      req.body.title === undefined ? oldTitle : String(req.body.title).trim();
    const file = req.file;

    if (!newTitle) {
      return res.status(400).json({ message: "Name cannot be empty." });
    }
    const renamed = newTitle !== oldTitle;
    if (!renamed && !file) {
      return res.status(400).json({ message: "Nothing to change." });
    }
    if (renamed && (await nameTaken(newTitle, category._id))) {
      return res.status(409).json({ message: `A category named "${newTitle}" already exists.` });
    }

    const oldImage = category.image;
    if (file) category.image = await uploadCategoryImage(file.buffer);
    category.title = newTitle;
    await category.save();

    // Move the articles to the new name, section by section.
    let movedArticles = 0;
    if (renamed) {
      const { models } = require("../engine/modelFactory");
      for (const Model of Object.values(models)) {
        const r = await Model.updateMany(
          { category: oldTitle },
          { $set: { category: newTitle } }
        );
        movedArticles += r.modifiedCount || 0;
      }
    }

    if (file && oldImage && oldImage !== category.image) {
      const { deleteByUrls } = require("../engine/imageService");
      deleteByUrls([oldImage]).catch(() => {});
    }

    console.log("✅ [Category] edited:", id, { renamed, newImage: !!file, movedArticles });
    return res
      .status(200)
      .json({ message: "Category updated", category, movedArticles });
  } catch (error) {
    console.error(
      "❌ [Category] edit error:",
      error && (error.stack || error.message || error)
    );
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

// GET /api/category/all — in display order, the same order the phone shows.
// (Was sorted by a createdAt field categories never had, so the admin's order
// was whatever the database returned.)
router.get("/all", async (req, res) => {
  console.log("📥 [Category] all");
  try {
    const categories = await Category.ordered();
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
