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
// DEV TOOL: artificial API latency for testing slow-network behaviour on a
// physical device (fast WiFi makes stale-content dims, thumb fades and
// skeletons literally unobservable — working perfectly and not existing look
// identical). Set SLOW_API_MS=1500 in .env, restart, observe; remove the line
// to disable. Zero code runs when unset. Never set this in production.
const SLOW_API_MS = Number(process.env.SLOW_API_MS || 0);
if (SLOW_API_MS > 0) {
  console.warn(`⚠️  SLOW_API_MS=${SLOW_API_MS} — every /api response is artificially delayed`);
  app.use("/api", (_req, _res, next) => setTimeout(next, SLOW_API_MS));
}

// Ad events (impressions/clicks) are the one public write: a phone posts a
// small batch every few seconds while ads are on screen. Its own cap keeps a
// misbehaving client from inflating stats or flooding the database.
const adEventsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many ad events" } },
});

app.use("/api", apiLimiter);
app.use("/api/auth/login", loginLimiter);
app.use("/api/v1/ads/events", adEventsLimiter);

// Push (feature/notifications): the app's three small writes — register,
// unregister, opened. A phone makes a handful a day; 30 a minute per IP is
// generous for that and stops floods.
const pushWritesLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many requests" } },
});
app.use(["/api/v1/push/register", "/api/v1/push/unregister", "/api/v1/push/opened"], pushWritesLimiter);

/* ------------------------------- auth gate -------------------------------- */
// Rule: all READS (GET) are public — the mobile app needs them.
//       all WRITES (POST/PUT/PATCH/DELETE) require a valid admin token,
//       except the login endpoint itself.
const PUBLIC_PUSH_WRITES = new Set(["/api/v1/push/register", "/api/v1/push/unregister", "/api/v1/push/opened"]);
app.use((req, res, next) => {
  if (!req.path.startsWith("/api")) return next();
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  if (req.path === "/api/auth/login") return next();
  // The mobile app has no admin token; ad events are its only write
  // (feature/ads). Validated and rate-limited in routes/adRoutes.js + above.
  if (req.method === "POST" && req.path === "/api/v1/ads/events") return next();
  // Push (feature/notifications): the app registers its anonymous push token
  // and reports opens; validated in routes/pushRoutes.js, rate-limited above.
  if (req.method === "POST" && PUBLIC_PUSH_WRITES.has(req.path)) return next();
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
// The engine builds every content model from engine/registry.js. This used to
// carry an "ENGINE FIRST" warning: the six models/ wrapper files declared their
// own thinner schemas, guarded with `mongoose.models.X ||`, so whichever loaded
// first won the registration. Those wrappers were deleted on 2026-08-25 once
// bulk upload — their last importer — moved onto the registry, so the load
// order no longer decides anything. Kept explicit rather than implicit because
// the models must be registered before any router that resolves them.
require("./engine/modelFactory");
const { publicRouter: v1Public, adminRouter: v1Admin } = require("./engine/routes");

const authRoutes = require("./routes/authRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const segmentRoutes = require("./routes/segmentRoutes");
const bulkUploadRoutes = require("./routes/bulkUploadRoutes");
const { publicAdsRouter, adminAdsRouter } = require("./routes/adRoutes");
const { publicPushRouter, adminPushRouter } = require("./routes/pushRoutes");
const { startScheduler: startPushScheduler } = require("./utils/pushSender");


app.use("/api/auth", authRoutes);
// Ads (feature/ads): mounted before the engine routers. The admin router
// requires a token on reads as well — ad stats are advertiser data.
app.use("/api/v1/ads", publicAdsRouter);
app.use("/api/v1/admin/ads", adminAdsRouter);
// Push notifications (feature/notifications): same pattern as ads.
app.use("/api/v1/push", publicPushRouter);
app.use("/api/v1/admin/push", adminPushRouter);
app.use("/api/v1", v1Public);
app.use("/api/v1/admin", v1Admin);

// Kept legacy routes: these serve admin-only pages not yet migrated to the
// engine — Category Manager, Segment Manager, Bulk Upload. The six per-segment
// content route families were deleted in Stage 2D.
// /api/bulk-upload keeps its path deliberately (docs/DECISIONS.md, 2026-08-25):
// its internals are now registry-driven, but moving the URL under /api/v1 would
// force the { ok, data } envelope and break admin/src/pages/BulkUpload.jsx,
// which reads a flat response and polls /progress/:id.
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
    startPushScheduler(); // scheduled notifications + delivery receipts, every minute
  } catch (err) {
    logger.error({ err: err.message }, "mongodb connection failed — retrying in 10s");
    console.error("❌ MongoDB connection error:", err.message, "(retrying in 10s)");
    setTimeout(connectWithRetry, 10_000);
  }
}
connectWithRetry();
