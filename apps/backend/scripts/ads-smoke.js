// Backend/scripts/ads-smoke.js
// End-to-end check of the ad backend against a RUNNING server (feature/ads,
// session 1). Creates a throwaway "ZZTEST" ad, switches ads on, reads them as
// the app would, sends events, reads stats — then puts everything back:
// settings restored, test ad deleted, its stats removed.
//
//   cd apps/backend
//   node scripts/ads-smoke.js                     (local server on :5000)
//   node scripts/ads-smoke.js http://host:port    (another server)
//
// Asks for the admin password; the username comes from .env (ADMIN_USERNAME).
// Uses the real S3 bucket for the test image (deleted ads leave their files,
// like deleted content — a few KB).
require("dotenv").config();
const readline = require("readline");
const mongoose = require("mongoose");
const sharp = require("sharp");

const BASE = (process.argv[2] || "http://localhost:5000").replace(/\/$/, "");
let failed = 0;
const pass = (m) => console.log(`  ✅ ${m}`);
const bad = (m) => { failed++; console.log(`  ❌ ${m}`); };
const check = (cond, m) => (cond ? pass(m) : bad(m));

function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question(q, (a) => { rl.close(); r(a); }));
}

async function call(method, path, { token, json, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  if (form) body = form;
  const res = await fetch(`${BASE}${path}`, { method, headers, body });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

(async () => {
  console.log(`\nAd backend smoke test against ${BASE}\n`);
  const username = process.env.ADMIN_USERNAME;
  const password = await ask(`Admin password for "${username}": `);

  const login = await call("POST", "/api/auth/login", { json: { username, password } });
  if (!login.data?.token) { console.log("  ❌ login failed — wrong password or server not running"); process.exit(1); }
  const token = login.data.token;
  pass("logged in");

  // 1. admin routes need a token, reads included
  check((await call("GET", "/api/v1/admin/ads/settings")).status === 401, "admin settings refused without token");

  const before = (await call("GET", "/api/v1/admin/ads/settings", { token })).data?.data;
  check(before && typeof before.enabled === "boolean", `settings readable (enabled=${before?.enabled}, firstAfter=${before?.firstAfter}, every=${before?.every})`);

  let adId = null;
  try {
    // 2. create a test ad with a generated portrait image
    const png = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#12B5C2" } }).png().toBuffer();
    const form = new FormData();
    form.append("name", "ZZTEST Smoke Ad");
    form.append("linkUrl", "https://example.com/offer");
    form.append("ctaText", "Shop now");
    form.append("media", new Blob([png], { type: "image/png" }), "smoke.png");
    const created = await call("POST", "/api/v1/admin/ads", { token, form });
    adId = created.data?.data?.id;
    check(created.status === 201 && adId, `ad created (${created.status})`);
    check(String(created.data?.data?.mediaUrl || "").includes("/ads/"), "image stored in S3 under ads/");

    // 3. switched off -> the app sees no ads
    await call("PUT", "/api/v1/admin/ads/settings", { token, json: { enabled: false } });
    const off = (await call("GET", "/api/v1/ads")).data?.data;
    check(off && off.enabled === false && off.ads.length === 0, "kill switch off: app receives no ads");

    // 4. switched on -> the app sees it, with UTM tags
    await call("PUT", "/api/v1/admin/ads/settings", { token, json: { enabled: true } });
    const on = (await call("GET", "/api/v1/ads")).data?.data;
    const mine = on?.ads?.find((a) => a.id === adId);
    check(on?.enabled === true && mine, "kill switch on: app receives the test ad");
    check(mine && mine.link.includes("utm_source=quickread") && mine.link.includes("utm_campaign=zztest-smoke-ad"), "link carries UTM tags");

    // 5. events from the app (no token) are accepted and counted
    const ev = await call("POST", "/api/v1/ads/events", {
      json: { events: [
        { adId, type: "impression", segment: "news" },
        { adId, type: "impression", segment: "news" },
        { adId, type: "impression", segment: "top10" },
        { adId, type: "click", segment: "news" },
      ] },
    });
    check(ev.status === 200 && ev.data?.data?.accepted === 4, "events accepted without a token");
    check((await call("POST", "/api/v1/ads/events", { json: { events: [{ adId: "nope", type: "click" }] } })).status === 400, "malformed events refused");

    // 6. stats
    const st = (await call("GET", `/api/v1/admin/ads/stats?ad=${adId}`, { token })).data?.data;
    const row = st?.byAd?.find((r) => r.ad === adId);
    check(row && row.impressions === 3 && row.clicks === 1, `stats: ${row?.impressions} impressions, ${row?.clicks} click, CTR ${row?.ctr}`);
    check(st?.bySegment?.some((r) => r.segment === "news" && r.impressions === 2), "stats split by section");
  } catch (e) {
    bad(`unexpected error: ${e.message}`);
  } finally {
    // 7. put everything back
    await call("PUT", "/api/v1/admin/ads/settings", {
      token,
      json: { enabled: !!before?.enabled, firstAfter: before?.firstAfter || 4, every: before?.every || 8 },
    });
    pass(`settings restored (enabled=${!!before?.enabled})`);
    if (adId) {
      const del = await call("DELETE", `/api/v1/admin/ads/${adId}`, { token });
      check(del.status === 200, "test ad deleted");
      try {
        await mongoose.connect(process.env.MONGO_URI);
        const r = await mongoose.connection.collection("adstats").deleteMany({ ad: new mongoose.Types.ObjectId(adId) });
        pass(`test stats removed (${r.deletedCount})`);
      } catch (e) {
        bad(`could not remove test stats: ${e.message}`);
      } finally {
        await mongoose.disconnect().catch(() => {});
      }
    }
  }

  console.log(failed ? `\n${failed} check(s) FAILED\n` : "\nAll checks passed\n");
  process.exit(failed ? 1 : 0);
})();
