// Backend/models/SegmentControl.js
const mongoose = require("mongoose");

const SegmentControlSchema = new mongoose.Schema(
  {
    // e.g., "tell-me-why", "top10", "read-bites"
    segment: { type: String, required: true, unique: true, index: true },

    // show/hide toggles you already use
    enabled: { type: Boolean, default: false },

    // optional “nice” label for UI
    label: { type: String, default: "" },

    // ✅ numeric order for drag-and-drop
    position: { type: Number, default: 0, index: true },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// 🔤 Default “nice” labels if none provided.
// These are READER-FACING: /api/v1/segments serves them to the phone's tab bar
// whenever a segment has no saved label. Keep them as section names — never
// admin menu wording such as "News Upload" (REGRESSION 4, fixed 2026-09-21).
const DEFAULT_LABELS = {
  news: "News",
  top10: "Top 10",
  "movie-minute": "Movie Minute",
  "read-bites": "Read Bites",
  believe: "Believe It or Not",
  "tell-me-why": "Tell Me Why?",
};

// 🧠 Virtual: effectiveLabel (label || default || title-cased key)
SegmentControlSchema.virtual("effectiveLabel").get(function () {
  if (this.label && this.label.trim()) return this.label.trim();
  if (DEFAULT_LABELS[this.segment]) return DEFAULT_LABELS[this.segment];
  return String(this.segment || "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
});

// Optional helper: initialize missing positions in ascending creation order
SegmentControlSchema.statics.ensurePositions = async function () {
  const docs = await this.find().sort({ createdAt: 1 }).lean();
  const ops = [];
  docs.forEach((d, idx) => {
    if (typeof d.position !== "number") {
      ops.push({
        updateOne: { filter: { _id: d._id }, update: { $set: { position: idx } } },
      });
    }
  });
  if (ops.length) await this.bulkWrite(ops);
};

module.exports = mongoose.models.SegmentControl || mongoose.model("SegmentControl", SegmentControlSchema);
