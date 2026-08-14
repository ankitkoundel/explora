const mongoose = require("mongoose");

const movieMinuteSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },
  summary: {
    type: String,
    required: true,
  },
  image: {
    type: String, // S3 URL
    required: true,
  },
}, { timestamps: true });

module.exports = mongoose.models.MovieMinuteContent || mongoose.model("MovieMinuteContent", movieMinuteSchema);
