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

console.log("📰 NewsContent model loaded");
module.exports = mongoose.model("NewsContent", newsContentSchema);
