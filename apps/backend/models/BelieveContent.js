const mongoose = require("mongoose");

const believeSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },
    fact: {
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

module.exports = mongoose.models.BelieveContent || mongoose.model("BelieveContent", believeSchema);
