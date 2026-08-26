// tools/perf-dashboard/server.js
// ============================================================================
// PERF DASHBOARD — collector. Deliberately OUTSIDE every workspace: nothing in
// apps/ or packages/ imports anything from tools/, so deleting this folder
// changes nothing about the application (the in-app exporter health-checks
// this server once in dev and goes dormant if it is absent).
//
// Zero dependencies on purpose: plain node http, no install step, nothing to
// version-drift. Run with:  node tools/perf-dashboard/server.js
//
// Endpoints:
//   GET  /health           -> { ok: true }   (the exporter's auto-detect)
//   GET  /probe?bytes=N    -> N random-ish bytes (timed by the app to estimate
//                             connection speed; stamped onto the session)
//   POST /ingest           -> { session, samples[] } appended as one NDJSON
//                             line to data/<session>.ndjson
//
// Storage is one newline-delimited JSON file per session under data/, which is
// git-ignored. NDJSON append is crash-safe: a killed server loses at most the
// line being written, never the file.
// ============================================================================
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 5050);
const DATA_DIR = path.join(__dirname, "data");
const MAX_BODY = 1024 * 1024; // 1MB per ingest request is far beyond any batch
const MAX_PROBE = 1024 * 1024;

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const safeSession = (s) => String(s || "unknown").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const json = (res, status, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, { ok: true, service: "explora-perf-dashboard" });
  }

  if (req.method === "GET" && url.pathname === "/probe") {
    const bytes = Math.max(1, Math.min(MAX_PROBE, Number(url.searchParams.get("bytes")) || 25000));
    const buf = Buffer.alloc(bytes, 0xab);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": bytes,
      "Cache-Control": "no-store", // a cached probe would measure nothing
    });
    return res.end(buf);
  }

  if (req.method === "POST" && url.pathname === "/ingest") {
    try {
      const raw = await readBody(req);
      const payload = JSON.parse(raw);
      const session = safeSession(payload.session);
      const samples = Array.isArray(payload.samples) ? payload.samples : [];
      if (!samples.length) return json(res, 200, { ok: true, stored: 0 });
      const line = JSON.stringify({ receivedAt: Date.now(), session, samples }) + "\n";
      fs.appendFile(path.join(DATA_DIR, `${session}.ndjson`), line, (err) => {
        if (err) console.error("[perf-dashboard] write failed:", err.message);
      });
      console.log(`[perf-dashboard] ${session}  +${samples.length} sample(s)`);
      return json(res, 200, { ok: true, stored: samples.length });
    } catch (e) {
      return json(res, 400, { ok: false, error: e.message });
    }
  }

  return json(res, 404, { ok: false, error: "not found" });
});

server.listen(PORT, () => {
  console.log(`[perf-dashboard] collector listening on http://0.0.0.0:${PORT}`);
  console.log(`[perf-dashboard] sessions land in ${DATA_DIR}`);
  console.log(`[perf-dashboard] stop it any time — the app does not depend on it`);
});
