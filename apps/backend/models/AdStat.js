// Backend/models/AdStat.js
// Daily totals per ad per section. One document per (ad, day, segment); the
// events endpoint increments counters. Nothing stores individual events or
// any device/user identifier.
const mongoose = require("mongoose");

const AdStatSchema = new mongoose.Schema({
  ad: { type: mongoose.Schema.Types.ObjectId, ref: "Ad", required: true },
  day: { type: String, required: true }, // YYYY-MM-DD in India time (see adRoutes)
  segment: { type: String, default: "" },
  impressions: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
});

AdStatSchema.index({ ad: 1, day: 1, segment: 1 }, { unique: true });
AdStatSchema.index({ day: 1 });

module.exports = mongoose.models.AdStat || mongoose.model("AdStat", AdStatSchema);
