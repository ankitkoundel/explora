// Backend/routes/pushRoutes.js
// Push notifications (feature/notifications, session 1). Two routers:
//
//   publicPushRouter -> /api/v1/push      the mobile app (no token)
//     GET  /config       prompt timing + wording for the permission cards
//     POST /register     { token, platform?, appVersion? }  phone allowed
//     POST /unregister   { token }  reader turned notifications off in the app
//     POST /opened       { notificationId, token }  reader tapped a notification
//     GET  /tick?key=…   run the scheduler now (outside cron; PUSH_CRON_SECRET)
//   The three POSTs are exempted from the admin-token gate in server.js and
//   rate-limited there. Nothing identifying is stored: an Expo push token only.
//
//   adminPushRouter  -> /api/v1/admin/push  (token required, reads included)
//     GET  /summary      reachable phones, sent in the last 24 h (notifications
//                        that reached at least one phone), scheduled
//     GET  /settings     PUT /settings
//     GET  /             notification history, newest first
//     POST /             { title, body, segment, itemId?, scheduledAt? }
//                        no scheduledAt = send now. An itemId must name a LIVE
//                        article (drafts, 2026-10-18): a draft would open
//                        nothing on the reader's phone.
//     POST /:id/cancel   a scheduled notification
//
// Envelope matches /api/v1: { ok, data } / { ok: false, error: { code, message } }.
const crypto = require("crypto");
const express = require("express");
const mongoose = require("mongoose");
const { z } = require("zod");

const PushDevice = require("../models/PushDevice");
const PushNotification = require("../models/PushNotification");
const PushOpen = require("../models/PushOpen");
const PushSettings = require("../models/PushSettings");
const { deliver, tick, isPushToken } = require("../utils/pushSender");
const { SEGMENT_KEYS } = require("../engine/registry");
const { getModel } = require("../engine/modelFactory");
const { requireAuth } = require("../middleware/auth");
const logger = require("../utils/logger");

const ok = (res, data) => res.json({ ok: true, data });
const fail = (res, status, code, message) =>
  res.status(status).json({ ok: false, error: { code, message } });
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

const settingsView = (s) => ({
  askAfterHours: s.askAfterHours,
  askAfterSwipes: s.askAfterSwipes,
  notNowDays: s.notNowDays,
  laterMinDays: s.laterMinDays,
  laterMaxDays: s.laterMaxDays,
  ask: s.ask,
  reminder: s.reminder,
});

/* ============================== PUBLIC ================================== */
const publicPushRouter = express.Router();

publicPushRouter.get("/config", async (_req, res) => {
  try {
    const s = await PushSettings.get();
    res.set("Cache-Control", "public, max-age=300");
    return ok(res, settingsView(s));
  } catch (err) {
    logger.error({ err: err.message }, "push: config failed");
    return fail(res, 500, "PUSH_CONFIG_FAILED", "Could not load notification settings");
  }
});

const RegisterBody = z.object({
  token: z.string().refine(isPushToken, "not an Expo push token"),
  platform: z.enum(["android", "ios"]).optional().default("android"),
  appVersion: z.string().max(40).optional().default(""),
});

publicPushRouter.post("/register", async (req, res) => {
  const parsed = RegisterBody.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "BAD_TOKEN", "A valid Expo push token is required");
  const { token, platform, appVersion } = parsed.data;
  try {
    await PushDevice.updateOne(
      { token },
      { $set: { platform, appVersion, enabled: true, disabledReason: "", lastSeenAt: new Date() } },
      { upsert: true }
    );
    return ok(res, { registered: true });
  } catch (err) {
    logger.error({ err: err.message }, "push: register failed");
    return fail(res, 500, "REGISTER_FAILED", "Could not register for notifications");
  }
});

publicPushRouter.post("/unregister", async (req, res) => {
  const token = String(req.body?.token || "");
  if (!isPushToken(token)) return fail(res, 400, "BAD_TOKEN", "A valid Expo push token is required");
  try {
    await PushDevice.updateOne({ token }, { $set: { enabled: false, disabledReason: "app" } });
    return ok(res, { unregistered: true });
  } catch (err) {
    logger.error({ err: err.message }, "push: unregister failed");
    return fail(res, 500, "UNREGISTER_FAILED", "Could not turn notifications off");
  }
});

publicPushRouter.post("/opened", async (req, res) => {
  const { notificationId, token } = req.body || {};
  if (!isId(notificationId) || !isPushToken(token)) return fail(res, 400, "BAD_OPEN", "notificationId and token are required");
  try {
    // Count once per phone: the unique index refuses a second row.
    await PushOpen.create({ notification: notificationId, token });
    await PushNotification.updateOne({ _id: notificationId }, { $inc: { "counts.opened": 1 } });
    return ok(res, { counted: true });
  } catch (err) {
    if (err && err.code === 11000) return ok(res, { counted: false });
    logger.error({ err: err.message }, "push: opened failed");
    return fail(res, 500, "OPEN_FAILED", "Could not record the open");
  }
});

// Lets an outside cron wake a sleeping server and send what is due. Only
// active when PUSH_CRON_SECRET is set; compared in constant time.
publicPushRouter.get("/tick", async (req, res) => {
  const secret = process.env.PUSH_CRON_SECRET || "";
  const key = String(req.query.key || "");
  const good =
    secret.length >= 16 &&
    key.length === secret.length &&
    crypto.timingSafeEqual(Buffer.from(key), Buffer.from(secret));
  if (!good) return fail(res, 404, "NOT_FOUND", "Not found");
  const result = await tick();
  return ok(res, result);
});

/* =============================== ADMIN ================================== */
const adminPushRouter = express.Router();
adminPushRouter.use(requireAuth);

adminPushRouter.get("/summary", async (_req, res) => {
  try {
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [reachable, sentLast24h, scheduled] = await Promise.all([
      PushDevice.countDocuments({ enabled: true }),
      // Only notifications that reached a phone: a send to zero phones, or one
      // no phone accepted, disturbed nobody and does not count.
      PushNotification.countDocuments({
        sentAt: { $gte: since },
        $or: [{ status: "sending" }, { status: "sent", "counts.accepted": { $gt: 0 } }],
      }),
      PushNotification.countDocuments({ status: "scheduled" }),
    ]);
    return ok(res, { reachable, sentLast24h, scheduled });
  } catch (err) {
    logger.error({ err: err.message }, "push: summary failed");
    return fail(res, 500, "SUMMARY_FAILED", "Could not load the summary");
  }
});

const Text = (max) => z.string().trim().min(1).max(max);
const SettingsBody = z
  .object({
    askAfterHours: z.number().int().min(0).max(24 * 30),
    askAfterSwipes: z.number().int().min(0).max(1000),
    notNowDays: z.number().int().min(1).max(90),
    laterMinDays: z.number().int().min(7).max(365),
    laterMaxDays: z.number().int().min(7).max(365),
    ask: z.object({ title: Text(80), body: Text(240), yes: Text(30), no: Text(30) }),
    reminder: z.object({ title: Text(80), body: Text(240), turnOn: Text(30), notNow: Text(30), later: Text(40) }),
  })
  .partial();

adminPushRouter.get("/settings", async (_req, res) => {
  try {
    return ok(res, settingsView(await PushSettings.get()));
  } catch (err) {
    logger.error({ err: err.message }, "push: settings read failed");
    return fail(res, 500, "SETTINGS_FAILED", "Could not read notification settings");
  }
});

adminPushRouter.put("/settings", async (req, res) => {
  const parsed = SettingsBody.safeParse(req.body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return fail(res, 400, "BAD_SETTINGS", `${first.path.join(".")}: ${first.message}`);
  }
  try {
    const cur = settingsView(await PushSettings.get());
    const next = { ...cur, ...parsed.data };
    if (next.laterMaxDays < next.laterMinDays) {
      return fail(res, 400, "BAD_SETTINGS", "laterMaxDays must be at least laterMinDays");
    }
    const s = await PushSettings.findOneAndUpdate({ key: "global" }, { $set: parsed.data }, { new: true }).lean();
    logger.info({ by: req.admin?.username }, "push: settings changed");
    return ok(res, settingsView(s));
  } catch (err) {
    logger.error({ err: err.message }, "push: settings write failed");
    return fail(res, 500, "SETTINGS_FAILED", "Could not save notification settings");
  }
});

adminPushRouter.get("/", async (_req, res) => {
  try {
    const list = await PushNotification.find().sort({ createdAt: -1 }).limit(200).lean();
    return ok(
      res,
      list.map((n) => ({
        id: String(n._id),
        title: n.title,
        body: n.body,
        segment: n.segment,
        itemId: n.itemId,
        itemTitle: n.itemTitle,
        status: n.status,
        scheduledAt: n.scheduledAt,
        sentAt: n.sentAt,
        createdAt: n.createdAt,
        error: n.error,
        counts: n.counts,
      }))
    );
  } catch (err) {
    logger.error({ err: err.message }, "push: list failed");
    return fail(res, 500, "LIST_FAILED", "Could not load notifications");
  }
});

const CreateBody = z.object({
  title: Text(65),
  body: Text(240),
  segment: z.string().refine((k) => SEGMENT_KEYS.includes(k), "unknown section"),
  itemId: z.string().optional().default(""),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
});

adminPushRouter.post("/", async (req, res) => {
  const parsed = CreateBody.safeParse(req.body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return fail(res, 400, "BAD_NOTIFICATION", `${first.path.join(".") || "body"}: ${first.message}`);
  }
  const { title, body, segment, itemId, scheduledAt } = parsed.data;
  let itemTitle = "";
  let itemImage = "";
  if (itemId) {
    if (!isId(itemId)) return fail(res, 400, "BAD_ITEM", "itemId is not a valid id");
    // .lean() without a projection list: sections name their fields differently
    // (title / question; image / images[]).
    const item = await getModel(segment).findById(itemId).lean();
    if (!item) return fail(res, 400, "BAD_ITEM", "That article is not in this section");
    // Drafts (2026-10-18): readers cannot open a draft, so a notification
    // pointing at one would land on nothing.
    if (!item.published) {
      return fail(res, 400, "NOT_LIVE", "That article is a draft. Publish it first, then send the notification.");
    }
    itemTitle = item.title || item.question || "";
    // The picture the card shows (full image), so the phone pre-loads exactly that.
    const img = item.image || (Array.isArray(item.images) ? item.images[0] : "") || item.imageThumb || "";
    itemImage = typeof img === "string" && /^https:\/\//.test(img) ? img : "";
  }
  const when = scheduledAt ? new Date(scheduledAt) : null;
  if (when && when.getTime() < Date.now() + 60 * 1000) {
    return fail(res, 400, "BAD_TIME", "A scheduled time must be at least a minute ahead");
  }
  try {
    const n = await PushNotification.create({
      title,
      body,
      segment,
      itemId,
      itemTitle,
      itemImage,
      scheduledAt: when,
      status: when ? "scheduled" : "sending",
    });
    logger.info({ id: String(n._id), when, by: req.admin?.username }, "push: created");
    if (!when) deliver(n.toObject()).catch(() => {}); // answer now; delivery runs on
    return res.status(201).json({ ok: true, data: { id: String(n._id), status: n.status } });
  } catch (err) {
    logger.error({ err: err.message }, "push: create failed");
    return fail(res, 500, "CREATE_FAILED", "Could not create the notification");
  }
});

adminPushRouter.post("/:id/cancel", async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "BAD_ID", "invalid id");
  try {
    const n = await PushNotification.findOneAndUpdate(
      { _id: req.params.id, status: "scheduled" },
      { $set: { status: "cancelled" } },
      { new: true }
    ).lean();
    if (!n) return fail(res, 409, "NOT_SCHEDULED", "Only a scheduled notification can be cancelled");
    return ok(res, { id: req.params.id, status: "cancelled" });
  } catch (err) {
    logger.error({ err: err.message }, "push: cancel failed");
    return fail(res, 500, "CANCEL_FAILED", "Could not cancel");
  }
});

module.exports = { publicPushRouter, adminPushRouter };
