// One-time diagnostic: checks your intended login against what .env actually contains.
require("dotenv").config({ path: __dirname + "/../.env" });
const bcrypt = require("bcryptjs");

const user = process.argv[2];
const pass = process.argv[3];
if (!user || !pass) {
  console.log('Usage: node scripts/check-login.js yourusername yourpassword');
  process.exit(1);
}

const envUser = process.env.ADMIN_USERNAME;
const envHash = process.env.ADMIN_PASSWORD_HASH || "";

console.log("1. Username you typed :", JSON.stringify(user));
console.log("   Username in .env   :", JSON.stringify(envUser));
console.log("   Username match     :", user === envUser ? "YES ✅" : "NO ❌");
console.log("2. Hash present      :", envHash ? "yes" : "MISSING ❌");
console.log("   Hash length       :", envHash.length, "(should be ~60)");
console.log("   Hash starts with  :", JSON.stringify(envHash.slice(0, 7)), '(should be "$2a$10$" or "$2b$10$")');
console.log("3. Password vs hash  :", bcrypt.compareSync(pass, envHash) ? "MATCH ✅" : "NO MATCH ❌");