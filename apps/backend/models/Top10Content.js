const mongoose = require("mongoose");

const top10Schema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    points: {
      type: [String],
      required: true,
    },
    images: {
      type: [String], // S3 URLs
      required: true,
    },
    category: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Top10Content || mongoose.model("Top10Content", top10Schema);
