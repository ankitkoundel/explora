const mongoose = require("mongoose");

const readBitesSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  summary: {
    type: String,
    required: true,
  },
  affiliateLink: {
    type: String,
    required: true,
  },
  image: {
    type: String, // S3 URL
    required: true,
  },
}, { timestamps: true });

module.exports = mongoose.models.ReadBitesContent || mongoose.model("ReadBitesContent", readBitesSchema);
