// Backend/models/Ad.js
// A sold advertisement shown as a full-screen card in the mobile feed
// (feature/ads, session 1 — backend). Media lives in S3 like content images.
// Video is accepted by the schema now so session 4 needs no migration; the
// upload path for video arrives in session 4.
const mongoose = require("mongoose");

const isHttpUrl = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};

const AdSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 }, // admin label
    mediaType: { type: String, enum: ["image", "video"], default: "image" },
    mediaUrl: { type: String, required: true }, // full-screen image (or video file)
    thumbUrl: { type: String, default: "" }, // small preview / video poster
    linkUrl: {
      type: String,
      required: true,
      trim: true,
      validate: { validator: isHttpUrl, message: "linkUrl must be an http(s) URL" },
    },
    ctaText: { type: String, trim: true, maxlength: 30, default: "" }, // blue ribbon; empty = none
    active: { type: Boolean, default: true },
    startAt: { type: Date, default: null }, // null = no start limit
    endAt: { type: Date, default: null }, // null = no end limit
    segments: { type: [String], default: [] }, // empty = every section
    utmCampaign: { type: String, trim: true, maxlength: 60, default: "" }, // empty = slug of name
  },
  { timestamps: true }
);

AdSchema.index({ active: 1, startAt: 1, endAt: 1 });

module.exports = mongoose.models.Ad || mongoose.model("Ad", AdSchema);
