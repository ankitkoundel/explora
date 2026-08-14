const mongoose = require("mongoose");

const newsContentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    summary: {
      type: String,
      required: true,
    },
    image: {
      type: String, // S3 URL
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.models.NewsContent || mongoose.model("NewsContent", newsContentSchema);
