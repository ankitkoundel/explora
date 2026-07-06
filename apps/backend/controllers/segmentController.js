// Backend/controllers/segmentController.js
const mongoose = require("mongoose");
const SegmentControl = require("../models/SegmentControl");

const safe = (o) => {
  try { return JSON.stringify(o); } catch { return String(o); }
};

/**
 * GET /api/segment/list
 * Returns all segments sorted by position (asc), stable by createdAt.
 */
exports.listSegments = async (req, res) => {
  try {
    // Make sure every doc has a numeric position (idempotent)
    try { await SegmentControl.ensurePositions(); } catch (e) {
      console.warn("⚠️ [segment/list] ensurePositions skipped:", e.message);
    }

    const segments = await SegmentControl.find({})
      .sort({ position: 1, createdAt: 1 });

    console.log("🔎 [segment/list] count:", segments.length);
    return res.json(segments);
  } catch (err) {
    console.error("🔥 [segment/list] failed:", err.message);
    return res.status(500).json({ error: "Failed to list segments" });
  }
};

/**
 * POST /api/segment/reorder
 * Body: { ids: ["segId1","segId2", ...] }
 * Reassigns `position` = index for each provided id using bulkWrite.
 * Requires a full ordering (all existing segments).
 */
exports.reorderSegments = async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: "'ids' must be a non-empty array" });
    }

    // Validate ObjectId shape
    for (const id of ids) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ error: `Invalid ObjectId: ${id}` });
      }
    }

    const total = await SegmentControl.countDocuments({});
    if (ids.length !== total) {
      return res.status(400).json({
        error: `Provide a full ordering of all segments. Expected ${total}, got ${ids.length}`,
      });
    }

    // Ensure all ids exist
    const existing = await SegmentControl.find({ _id: { $in: ids } }).select("_id").lean();
    if (existing.length !== ids.length) {
      return res.status(400).json({ error: "One or more ids do not exist in SegmentControl" });
    }

    // Build bulk ops: position = index
    const ops = ids.map((id, idx) => ({
      updateOne: {
        filter: { _id: id },
        update: { $set: { position: idx } },
      },
    }));

    const result = await SegmentControl.bulkWrite(ops, { ordered: true });
    console.log("✅ [segment/reorder] bulkWrite result:", safe(result));

    // Return the new sorted list
    const segments = await SegmentControl.find({}).sort({ position: 1, createdAt: 1 });
    return res.json({ message: "Reordered successfully", count: segments.length, segments });
  } catch (err) {
    console.error("🔥 [segment/reorder] failed:", err.message);
    return res.status(500).json({ error: "Failed to reorder segments" });
  }
};
