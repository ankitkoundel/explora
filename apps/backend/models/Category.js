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

module.exports = mongoose.models.Category || mongoose.model("Category", CategorySchema);
