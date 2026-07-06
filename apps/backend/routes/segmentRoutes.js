// Backend/routes/segmentRoutes.js
const express = require("express");
const router = express.Router();
const SegmentControl = require("../models/SegmentControl");
const { listSegments, reorderSegments } = require("../controllers/segmentController");

// Small helper to log safe payloads
const safe = (obj) => JSON.stringify(obj);

// ✅ NEW: GET all segments sorted by position (stable by createdAt)
router.get("/list", listSegments);

// ✅ NEW: POST reorder segments using bulkWrite
// Body: { ids: ["segId1","segId2", ...] }  (must contain ALL segment ids in final order)
router.post("/reorder", reorderSegments);

// ✅ GET all segments (enabled + label info) — unchanged
router.get("/enabled", async (req, res) => {
  try {
    const segments = await SegmentControl.find({});
    console.log("🔎 [segments/enabled] fetched:", segments.length);
    res.json(segments);
  } catch (err) {
    console.error("🔥 [segments/enabled] Failed:", err.message);
    res.status(500).json({ error: "Failed to fetch segment controls" });
  }
});

// ✅ (Optional) GET only enabled segments — unchanged
router.get("/only-enabled", async (req, res) => {
  try {
    const segments = await SegmentControl.find({ enabled: true });
    console.log("🔎 [segments/only-enabled] fetched:", segments.length);
    res.json(segments);
  } catch (err) {
    console.error("🔥 [segments/only-enabled] Failed:", err.message);
    res.status(500).json({ error: "Failed to fetch enabled segments" });
  }
});

// ✅ PUT toggle a segment (enable/disable) — unchanged
router.put("/toggle/:segment", async (req, res) => {
  try {
    const { enabled } = req.body;
    if (typeof enabled !== "boolean") {
      console.warn("⚠️ [segments/toggle] invalid enabled:", safe(req.body));
      return res.status(400).json({ error: "'enabled' must be a boolean" });
    }

    const updated = await SegmentControl.findOneAndUpdate(
      { segment: req.params.segment },
      { enabled },
      { new: true, upsert: false }
    );

    if (!updated) {
      console.warn("⚠️ [segments/toggle] not found:", req.params.segment);
      return res.status(404).json({ error: "Segment not found" });
    }

    console.log("✅ [segments/toggle] updated:", safe({ segment: updated.segment, enabled: updated.enabled }));
    res.json({ message: "Segment updated", segment: updated });
  } catch (err) {
    console.error("🔥 [segments/toggle] Failed:", err.message);
    res.status(500).json({ error: "Failed to update segment" });
  }
});

// ✅ PUT update label only — unchanged
router.put("/label/:segment", async (req, res) => {
  try {
    const { label } = req.body;
    if (typeof label !== "string") {
      console.warn("⚠️ [segments/label] invalid label:", safe(req.body));
      return res.status(400).json({ error: "'label' must be a string" });
    }

    const updated = await SegmentControl.findOneAndUpdate(
      { segment: req.params.segment },
      { label: label.trim() },
      { new: true, upsert: false }
    );

    if (!updated) {
      console.warn("⚠️ [segments/label] not found:", req.params.segment);
      return res.status(404).json({ error: "Segment not found" });
    }

    console.log("✅ [segments/label] updated:", safe({ segment: updated.segment, label: updated.label, effectiveLabel: updated.effectiveLabel }));
    res.json({ message: "Label updated", segment: updated });
  } catch (err) {
    console.error("🔥 [segments/label] Failed:", err.message);
    res.status(500).json({ error: "Failed to update segment label" });
  }
});

// ✅ PUT update both enabled + label (atomic) — unchanged
router.put("/update/:segment", async (req, res) => {
  try {
    const payload = {};
    if ("enabled" in req.body) {
      if (typeof req.body.enabled !== "boolean") {
        console.warn("⚠️ [segments/update] invalid enabled:", safe(req.body.enabled));
        return res.status(400).json({ error: "'enabled' must be a boolean" });
      }
      payload.enabled = req.body.enabled;
    }
    if ("label" in req.body) {
      if (typeof req.body.label !== "string") {
        console.warn("⚠️ [segments/update] invalid label:", safe(req.body.label));
        return res.status(400).json({ error: "'label' must be a string" });
      }
      payload.label = req.body.label.trim();
    }

    if (!Object.keys(payload).length) {
      console.warn("⚠️ [segments/update] empty payload");
      return res.status(400).json({ error: "Provide 'enabled' and/or 'label' to update" });
    }

    const updated = await SegmentControl.findOneAndUpdate(
      { segment: req.params.segment },
      payload,
      { new: true, upsert: false }
    );

    if (!updated) {
      console.warn("⚠️ [segments/update] not found:", req.params.segment);
      return res.status(404).json({ error: "Segment not found" });
    }

    console.log("✅ [segments/update] updated:", safe({ segment: updated.segment, enabled: updated.enabled, label: updated.label, effectiveLabel: updated.effectiveLabel }));
    res.json({ message: "Segment updated", segment: updated });
  } catch (err) {
    console.error("🔥 [segments/update] Failed:", err.message);
    res.status(500).json({ error: "Failed to update segment" });
  }
});

// 🛠️ One-time helper: backfill labels for existing rows (idempotent) — unchanged
router.post("/backfill-labels", async (req, res) => {
  try {
    const segments = await SegmentControl.find({});
    let updated = 0;

    for (const doc of segments) {
      if (!doc.label || !doc.label.trim()) {
        const nice = doc.effectiveLabel;
        await SegmentControl.updateOne({ _id: doc._id }, { $set: { label: nice } });
        updated++;
        console.log("📝 [segments/backfill] set label:", safe({ segment: doc.segment, label: nice }));
      }
    }

    console.log("✅ [segments/backfill] done. Updated:", updated);
    res.json({ updated });
  } catch (err) {
    console.error("🔥 [segments/backfill] Failed:", err.message);
    res.status(500).json({ error: "Failed to backfill labels" });
  }
});

module.exports = router;
