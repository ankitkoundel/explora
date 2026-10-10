// Backend/scripts/push-smoke.js
// End-to-end check of the notification backend against a RUNNING server and
// the REAL Expo push service (feature/notifications, session 1). Registers a
// fake phone ("ZZTEST"), sends one notification to it — Expo answers that the
// phone does not exist, which proves the whole path — then cleans up.
//
//   cd apps/backend
//   node scripts/push-smoke.js                     (local server on :5000)
//
// SAFETY: it refuses to send if any real phone is registered, because "send
// now" goes to every registered phone. Run it only before launch.
require("dotenv").config();
const readline = require("readline");
const mongoose = require("mongoose");

const BASE = (process.argv[2] || "http://localhost:5000").replace(/\/$/, "");
const FAKE = "ExponentPushToken[ZZTEST-smoke-0000]";
let failed = 0;
const pass = (m) => console.log(`  ✅ ${m}`);
const bad = (m) => { failed++; console.log(`  ❌ ${m}`); };
const check = (c, m) => (c ? pass(m) : bad(m));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question(q, (a) => { rl.close(); r(a); }));
}
async function call(method, path, { token, json } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: json ? JSON.stringify(json) : undefined });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

(async () => {
  console.log(`\nNotification backend smoke test against ${BASE}\n`);
  const username = process.env.ADMIN_USERNAME;
  const password = await ask(`Admin password for "${username}": `);
  const login = await call("POST", "/api/auth/login", { json: { username, password } });
  if (!login.data?.token) { console.log("  ❌ login failed"); process.exit(1); }
  const token = login.data.token;
  pass("logged in");

  const cfg = (await call("GET", "/api/v1/push/config")).data?.data;
  check(cfg?.ask?.title && cfg?.askAfterSwipes >= 0, `app config readable ("${cfg?.ask?.title}", after ${cfg?.askAfterHours} h or ${cfg?.askAfterSwipes} swipes)`);
  check((await call("GET", "/api/v1/admin/push/summary")).status === 401, "admin summary refused without token");

  const before = (await call("GET", "/api/v1/admin/push/summary", { token })).data?.data;
  if (!before) { bad("summary unreadable"); process.exit(1); }
  if (before.reachable > 0) {
    console.log(`\n  ⛔ ${before.reachable} phone(s) already registered — not sending a test to real readers. Stopping.\n`);
    process.exit(1);
  }
  pass("no real phones registered — safe to send");

  let nid = null;
  try {
    check((await call("POST", "/api/v1/push/register", { json: { token: "nope" } })).status === 400, "invalid token refused");
    check((await call("POST", "/api/v1/push/register", { json: { token: FAKE, appVersion: "smoke" } })).status === 200, "fake phone registered (no login needed)");
    const s1 = (await call("GET", "/api/v1/admin/push/summary", { token })).data?.data;
    check(s1?.reachable === 1, "summary: 1 reachable phone");

    const created = await call("POST", "/api/v1/admin/push", { token, json: { title: "ZZTEST smoke", body: "Ignore — test", segment: "news" } });
    nid = created.data?.data?.id;
    check(created.status === 201 && nid, "notification created (send now)");
    let n = null;
    for (let i = 0; i < 20; i++) {
      await wait(500);
      n = (await call("GET", "/api/v1/admin/push", { token })).data?.data?.find((x) => x.id === nid);
      if (n && n.status !== "sending") break;
    }
    check(n && n.counts.targeted === 1, `sent to Expo: targeted ${n?.counts?.targeted}, accepted ${n?.counts?.accepted}, failed ${n?.counts?.failed}`);
    check(n && n.counts.accepted + n.counts.failed === 1, "Expo answered for the fake phone (it does not exist, as expected)");
    // The counter counts notifications that reached at least one phone. The fake
    // phone does not exist, so this one is "failed" and must NOT be counted.
    const s2 = (await call("GET", "/api/v1/admin/push/summary", { token })).data?.data;
    check(
      n?.status === "failed" && s2?.sentLast24h === before.sentLast24h,
      `24-hour counter unchanged (${s2?.sentLast24h}): nothing reached a phone, so nothing counts`
    );
    const op = await call("POST", "/api/v1/push/opened", { json: { notificationId: nid, token: FAKE } });
    check(op.status === 200, "open recorded");
  } catch (e) {
    bad(`unexpected error: ${e.message}`);
  } finally {
    try {
      await mongoose.connect(process.env.MONGO_URI);
      const db = mongoose.connection;
      await db.collection("pushdevices").deleteMany({ token: FAKE });
      await db.collection("pushopens").deleteMany({ token: FAKE });
      await db.collection("pushtickets").deleteMany({ token: FAKE });
      if (nid) await db.collection("pushnotifications").deleteOne({ _id: new mongoose.Types.ObjectId(nid) });
      pass("cleaned up (fake phone, test notification, its records)");
    } catch (e) {
      bad(`clean-up failed: ${e.message}`);
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  }
  console.log(failed ? `\n${failed} check(s) FAILED\n` : "\nAll checks passed\n");
  process.exit(failed ? 1 : 0);
})();
