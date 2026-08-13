// Backend/routes/authRoutes.js
// POST /api/auth/login  { username, password } -> { ok, token, expiresIn }
// Credentials come from env: ADMIN_USERNAME + ADMIN_PASSWORD_HASH (bcrypt).
// Generate a hash with: node scripts/hash-password.js "your-password"
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const logger = require("../utils/logger");

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
const TOKEN_TTL = process.env.AUTH_TOKEN_TTL || "12h";

const LoginBody = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(200),
});

router.post("/login", async (req, res) => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "username and password are required" });
  }
  const { username, password } = parsed.data;

  // Constant-shape failure: never reveal WHICH part was wrong.
  const fail = () => {
    logger.warn({ ip: req.ip }, "auth: failed login attempt");
    return res.status(401).json({ error: "Invalid credentials" });
  };

  if (!ADMIN_USERNAME || !ADMIN_PASSWORD_HASH) {
    logger.error("auth: ADMIN_USERNAME / ADMIN_PASSWORD_HASH not configured");
    return res.status(500).json({ error: "Auth is not configured on the server" });
  }

  if (username !== ADMIN_USERNAME) {
    // Still burn a bcrypt compare so timing doesn't leak username validity.
    await bcrypt.compare(password, "$2a$10$invalidinvalidinvalidinvalidinvalid1234567890123456");
    return fail();
  }

  const ok = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
  if (!ok) return fail();

  const token = jwt.sign({ sub: username }, JWT_SECRET, { expiresIn: TOKEN_TTL });
  logger.info({ username }, "auth: login success");
  return res.json({ ok: true, token, expiresIn: TOKEN_TTL });
});

module.exports = router;
