// Backend/server.js
require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 5000;

/* ------------------------------- middleware ------------------------------- */
app.use(cors());
app.use(express.json()); // needed for bulk-delete body
app.use(express.urlencoded({ extended: true }));

/* --------------------------------- routes -------------------------------- */
const contentRoutes = require("./routes/contentRoutes");
const top10Routes = require("./routes/top10Routes");
const movieMinuteRoutes = require("./routes/movieMinuteRoutes");
const readBitesRoutes = require("./routes/readBitesRoutes");
const believeRoutes = require("./routes/believeRoutes");
const tellMeWhyRoutes = require("./routes/tellMeWhyRoutes");
const newsRoutes = require("./routes/newsRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const segmentRoutes = require("./routes/segmentRoutes");
const bulkUploadRoutes = require("./routes/bulkUploadRoutes");

app.use("/api/content", contentRoutes);
app.use("/api/top10", top10Routes);
console.log("📦 Route /api/top10 loaded");

app.use("/api/movie-minute", movieMinuteRoutes);
console.log("🎬 Route /api/movie-minute loaded");

app.use("/api/read-bites", readBitesRoutes);
console.log("📚 Route /api/read-bites loaded");

app.use("/api/believe", believeRoutes);
console.log("🧠 Route /api/believe loaded");

app.use("/api/tell-me-why", tellMeWhyRoutes);
console.log("❓ Route /api/tell-me-why loaded");

app.use("/api/news", newsRoutes);
console.log("📰 Route /api/news loaded");

app.use("/api/category", categoryRoutes);
console.log("📂 Route /api/category loaded");

app.use("/api/segment", segmentRoutes);
console.log("🧠 Route /api/segment loaded");

app.use("/api/bulk-upload", bulkUploadRoutes);
console.log("🚚 Route /api/bulk-upload loaded");

/* ------------------------------ health check ------------------------------ */
// Used by load balancers / uptime monitors. Reports DB connection state too.
app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1; // 1 = connected
  res.status(dbReady ? 200 : 503).json({ ok: dbReady, db: dbReady ? "connected" : "not-connected" });
});

/* ------------------------------- start db/app ----------------------------- */
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("✅ MongoDB connected");
    app.listen(PORT, () =>
      console.log(`🚀 Server running on http://localhost:${PORT}`)
    );
  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
  });
