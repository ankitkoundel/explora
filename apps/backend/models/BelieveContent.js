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

console.log("📘 BelieveContent model loaded");
module.exports = mongoose.model("BelieveContent", believeSchema);
