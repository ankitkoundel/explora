const mongoose = require("mongoose");

const CategorySchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    unique: true,
  },
  image: {
    type: String, // S3 image URL
    required: false,
  },
});

console.log("📁 Category model loaded");
module.exports = mongoose.model("Category", CategorySchema);
