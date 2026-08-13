// Backend/scripts/hash-password.js
// One-time helper: turns your chosen admin password into a bcrypt hash
// for the ADMIN_PASSWORD_HASH line in .env.
//
// Usage (from apps/backend):  node scripts/hash-password.js "your-password-here"
const bcrypt = require("bcryptjs");

const pw = process.argv[2];
if (!pw || pw.length < 8) {
  console.log("Usage: node scripts/hash-password.js \"your-password\"");
  console.log("Password must be at least 8 characters.");
  process.exit(1);
}

const hash = bcrypt.hashSync(pw, 10);
console.log("\nAdd this line to apps/backend/.env :\n");
console.log(`ADMIN_PASSWORD_HASH=${hash}\n`);
console.log("(Keep the real password in your head/password manager — never in any file.)");
