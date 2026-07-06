const Top10Content = require("../models/Top10Content");

// POST /api/content/top10
const uploadTop10Content = async (req, res) => {
  try {
    const { title, category } = req.body;
    const points = JSON.parse(req.body.points); // From frontend

    if (!title || !category || !points || points.length !== 10) {
      return res.status(400).json({ message: "All 10 points, title, and category are required." });
    }

    if (!req.files || req.files.length !== 10) {
      return res.status(400).json({ message: "Exactly 10 images are required." });
    }

    const imageUrls = req.files.map((file) => file.location);

    const newTop10 = new Top10Content({
      title,
      category,
      points,
      images: imageUrls,
    });

    await newTop10.save();

    console.log("✅ Top 10 content uploaded:", newTop10._id);
    res.status(201).json({ message: "Top 10 content uploaded successfully!", data: newTop10 });
  } catch (error) {
    console.error("❌ Error uploading Top 10 content:", error.message);
    res.status(500).json({ message: "Server error", error: error.message });
  }
};

module.exports = {
  uploadTop10Content,
};
