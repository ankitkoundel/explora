// Backend/server.js
require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const logger = require("./utils/logger");
const { requireAuth } = require("./middleware/auth");

const app = express();
const PORT = process.env.PORT || 5000;

/* ------------------------- fail fast on missing config ------------------------- */
const required = ["MONGO_URI", "JWT_SECRET", "ADMIN_USERNAME", "ADMIN_PASSWORD_HASH"];
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  logger.error({ missing }, "Missing required .env values — server will not start");
  console.error(`\n❌ Missing in apps/backend/.env: ${missing.join(", ")}`);
  console.error("   JWT_SECRET: any long random string (64+ chars).");
  console.error('   ADMIN_PASSWORD_HASH: run  node scripts/hash-password.js "your-password"\n');
  process.exit(1);
}

/* ------------------------------- middleware ------------------------------- */
app.use(helmet());
app.use(compression());

// CORS: only the admin panel's origin(s) may make browser calls.
// The mobile app is native (no Origin header) and is always allowed.
const ADMIN_ORIGINS = (process.env.ADMIN_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || ADMIN_ORIGINS.includes(origin)) return cb(null, true);
      return cb(new Error("Not allowed by CORS"));
    },
  })
);

app.use(express.json({ limit: "1mb" })); // needed for bulk-delete body
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Rate limits: generous global cap; strict cap on login attempts.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Try again in 15 minutes." },
});
app.use("/api", apiLimiter);
app.use("/api/auth/login", loginLimiter);

/* ------------------------------- auth gate -------------------------------- */
// Rule: all READS (GET) are public — the mobile app needs them.
//       all WRITES (POST/PUT/PATCH/DELETE) require a valid admin token,
//       except the login endpoint itself.
app.use((req, res, next) => {
  if (!req.path.startsWith("/api")) return next();
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  if (req.path === "/api/auth/login") return next();
  return requireAuth(req, res, next);
});

/* ----------------------- targeted input validation ------------------------ */
// Phase 1 covers the dangerous shapes; full per-route validation arrives with
// the Phase 2 content engine.
const BulkDeleteBody = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(200),
});
app.use((req, res, next) => {
  if (req.method === "POST" && /\/bulk-delete$/.test(req.path)) {
    const parsed = BulkDeleteBody.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "ids must be an array of 1–200 id strings" });
    }
    req.body.ids = parsed.data.ids;
  }
  next();
});

/* --------------------------------- routes -------------------------------- */
// ENGINE FIRST: registering the registry-built models before any legacy route
// loads means the richer schemas (with category + indexes) win, and the
// guarded legacy model files simply reuse them.
require("./engine/modelFactory");
const { publicRouter: v1Public, adminRouter: v1Admin } = require("./engine/routes");

const authRoutes = require("./routes/authRoutes");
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

app.use("/api/auth", authRoutes);
app.use("/api/v1", v1Public);
app.use("/api/v1/admin", v1Admin);
app.use("/api/content", contentRoutes);
app.use("/api/top10", top10Routes);
app.use("/api/movie-minute", movieMinuteRoutes);
app.use("/api/read-bites", readBitesRoutes);
app.use("/api/believe", believeRoutes);
app.use("/api/tell-me-why", tellMeWhyRoutes);
app.use("/api/news", newsRoutes);
app.use("/api/category", categoryRoutes);
app.use("/api/segment", segmentRoutes);
app.use("/api/bulk-upload", bulkUploadRoutes);
logger.info("routes mounted");

/* ------------------------------ health check ------------------------------ */
app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1; // 1 = connected
  res
    .status(dbReady ? 200 : 503)
    .json({ ok: dbReady, db: dbReady ? "connected" : "not-connected" });
});

/* --------------------------- central error handler ------------------------ */
// Catches CORS rejections, JSON parse errors, and anything unhandled.
app.use((err, _req, res, _next) => {
  if (err && err.message === "Not allowed by CORS") {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  logger.error({ err: err && (err.stack || err.message) }, "unhandled error");
  return res.status(500).json({ error: "Internal Server Error" });
});

/* ------------------------------- start app -------------------------------- */
// Listen immediately; connect to MongoDB with retry. /health reports DB state,
// so load balancers (Phase 4) can hold traffic until the DB is ready.
app.listen(PORT, () => {
  logger.info({ port: PORT }, "server listening");
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});

async function connectWithRetry() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    logger.info("mongodb connected");
    console.log("✅ MongoDB connected");
  } catch (err) {
    logger.error({ err: err.message }, "mongodb connection failed — retrying in 10s");
    console.error("❌ MongoDB connection error:", err.message, "(retrying in 10s)");
    setTimeout(connectWithRetry, 10_000);
  }
}
connectWithRetry();
