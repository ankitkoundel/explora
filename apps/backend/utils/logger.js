// Backend/utils/logger.js
// Structured, leveled logging (pino). Replaces raw console.log in new code.
// LOG_LEVEL env controls verbosity: fatal|error|warn|info|debug (default: info).
// Legacy emoji console.logs in controllers remain until Phase 2 replaces them.
const pino = require("pino");

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: undefined, // omit pid/hostname noise
  timestamp: pino.stdTimeFunctions.isoTime,
});

module.exports = logger;
