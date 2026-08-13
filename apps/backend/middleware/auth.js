// Backend/middleware/auth.js
// Verifies the admin JWT on protected (non-GET) API routes.
// Tokens are issued by POST /api/auth/login and carried as:
//   Authorization: Bearer <token>
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

  if (!token) {
    return res
      .status(401)
      .json({ error: "Authentication required", code: "NO_TOKEN" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.admin = { username: payload.sub };
    return next();
  } catch (e) {
    const code = e.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "BAD_TOKEN";
    return res.status(401).json({ error: "Invalid or expired session", code });
  }
}

module.exports = { requireAuth };
