const mongoose = require("mongoose");

const CategorySchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    unique: true,
  },
  image: {
    type: String, // S3 image URL
    required: false,
  },
  // Display order, 0 = first (2026-10-16). Set by Manage Categories' drag
  // and "Save order". Older categories had none; ordered() fills it in.
  position: {
    type: Number,
    required: false,
  },
});

/**
 * All categories in display order — the ONE place that order is decided, used
 * by the admin list and by the phone's /api/v1/categories alike.
 * Categories saved before ordering existed have no position: they are given
 * one here, following their creation order (_id), and that is saved once, so
 * every later read is a plain sort.
 */
CategorySchema.statics.ordered = async function ordered() {
  const rows = await this.find({}).lean();
  rows.sort((a, b) => {
    const pa = typeof a.position === "number" ? a.position : Infinity;
    const pb = typeof b.position === "number" ? b.position : Infinity;
    if (pa !== pb) return pa - pb;
    return String(a._id).localeCompare(String(b._id));
  });
  const needsFix = rows.some((c, i) => c.position !== i);
  if (needsFix) {
    await this.bulkWrite(
      rows.map((c, i) => ({
        updateOne: { filter: { _id: c._id }, update: { $set: { position: i } } },
      }))
    );
    rows.forEach((c, i) => {
      c.position = i;
    });
  }
  return rows;
};

module.exports = mongoose.models.Category || mongoose.model("Category", CategorySchema);
