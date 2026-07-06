// Backend/models/TellMeWhyContent.js
const mongoose = require("mongoose");

const tellMeWhySchema = new mongoose.Schema(
  {
    question: { type: String, required: true },
    answer:   { type: String, required: true },
    image:    { type: String, required: true }, // S3 URL
  },
  { timestamps: true }
);

console.log("❓ TellMeWhyContent model loaded");
module.exports = mongoose.model("TellMeWhyContent", tellMeWhySchema);
