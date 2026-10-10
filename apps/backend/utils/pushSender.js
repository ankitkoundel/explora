// Backend/utils/pushSender.js
// Sends notifications through Expo's push service (feature/notifications,
// session 1). Expo hands each message to Google (FCM) for Android; the FCM
// credentials live in EAS (session 4), not here.
//
//   deliver(n)      send one notification to every enabled device now
//   tick()          send scheduled notifications that are due + check receipts
//   startScheduler  tick() every minute while the server is awake
//
// Render's free plan sleeps when idle, so a minute timer alone can miss a
// scheduled time; GET /api/v1/push/tick?key=PUSH_CRON_SECRET lets an outside
// cron (e.g. cron-job.org every 5 min) wake the server and run tick() — see
// RUNBOOK. A notification is "claimed" atomically (status scheduled → sending)
// so two ticks can never send it twice.
const PushDevice = require("../models/PushDevice");
const PushNotification = require("../models/PushNotification");
const PushTicket = require("../models/PushTicket");
const logger = require("./logger");

const RECEIPT_AFTER_MS = 15 * 60 * 1000; // Expo: receipts are ready within ~15 min
const TICKET_MAX_AGE_MS = 2 * 24 * 3600 * 1000; // give up on a receipt after 2 days

// expo-server-sdk is an ES module; a dynamic import works on every Node version.
let ExpoClass = null;
let clientOverride = null; // tests only
async function client() {
  if (clientOverride) return clientOverride;
  if (!ExpoClass) {
    const m = await import("expo-server-sdk");
    ExpoClass = m.Expo || (m.default && m.default.Expo) || m.default;
  }
  return new ExpoClass({ accessToken: process.env.EXPO_ACCESS_TOKEN || undefined });
}

const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]]{1,180}\]$/;
const isPushToken = (t) => TOKEN_RE.test(String(t || ""));

async function disableTokens(tokens, reason) {
  if (!tokens.length) return;
  await PushDevice.updateMany({ token: { $in: tokens } }, { $set: { enabled: false, disabledReason: reason } });
  logger.info({ n: tokens.length, reason }, "push: devices disabled");
}

/** Send one notification (already claimed: status "sending") to every enabled device. */
async function deliver(n) {
  const counts = { targeted: 0, accepted: 0, failed: 0, delivered: 0, opened: 0 };
  try {
    const expo = await client();
    const devices = await PushDevice.find({ enabled: true }, { token: 1 }).lean();
    counts.targeted = devices.length;
    const messages = devices.map((d) => ({
      to: d.token,
      title: n.title,
      body: n.body,
      sound: "default",
      channelId: "news",
      priority: "high",
      data: { notificationId: String(n._id), segment: n.segment, itemId: n.itemId || "", image: n.itemImage || "" },
    }));
    const tickets = [];
    const dead = [];
    for (const chunk of expo.chunkPushNotifications(messages)) {
      try {
        const res = await expo.sendPushNotificationsAsync(chunk);
        res.forEach((t, i) => {
          if (t.status === "ok") {
            counts.accepted += 1;
            tickets.push({ ticketId: t.id, token: chunk[i].to, notification: n._id });
          } else {
            counts.failed += 1;
            if (t.details && t.details.error === "DeviceNotRegistered") dead.push(chunk[i].to);
          }
        });
      } catch (err) {
        counts.failed += chunk.length;
        logger.error({ err: err.message }, "push: chunk send failed");
      }
    }
    if (tickets.length) await PushTicket.insertMany(tickets, { ordered: false });
    await disableTokens(dead, "DeviceNotRegistered");
    const status = counts.targeted > 0 && counts.accepted === 0 && counts.failed > 0 ? "failed" : "sent";
    await PushNotification.updateOne(
      { _id: n._id },
      { $set: { status, sentAt: new Date(), counts, error: status === "failed" ? "No phone accepted it" : "" } }
    );
    logger.info({ id: String(n._id), ...counts }, "push: sent");
  } catch (err) {
    await PushNotification.updateOne(
      { _id: n._id },
      { $set: { status: "failed", sentAt: new Date(), counts, error: err.message.slice(0, 300) } }
    );
    logger.error({ err: err.message, id: String(n._id) }, "push: send failed");
  }
}

/** Receipts for tickets older than ~15 min: delivered counts + dead tokens. */
async function checkReceipts() {
  const now = Date.now();
  const due = await PushTicket.find({ createdAt: { $lte: new Date(now - RECEIPT_AFTER_MS) } })
    .limit(3000)
    .lean();
  if (!due.length) return;
  const expo = await client();
  const byId = new Map(due.map((t) => [t.ticketId, t]));
  const delivered = new Map(); // notification id -> n
  const dead = [];
  const done = [];
  for (const ids of expo.chunkPushNotificationReceiptIds([...byId.keys()])) {
    try {
      const receipts = await expo.getPushNotificationReceiptsAsync(ids);
      for (const id of ids) {
        const r = receipts[id];
        const t = byId.get(id);
        if (!r) {
          if (now - new Date(t.createdAt).getTime() > TICKET_MAX_AGE_MS) done.push(id);
          continue;
        }
        done.push(id);
        if (r.status === "ok") {
          const k = String(t.notification);
          delivered.set(k, (delivered.get(k) || 0) + 1);
        } else if (r.details && r.details.error === "DeviceNotRegistered") {
          dead.push(t.token);
        }
      }
    } catch (err) {
      logger.error({ err: err.message }, "push: receipts failed");
    }
  }
  if (delivered.size) {
    await PushNotification.bulkWrite(
      [...delivered].map(([id, inc]) => ({ updateOne: { filter: { _id: id }, update: { $inc: { "counts.delivered": inc } } } }))
    );
  }
  await disableTokens(dead, "DeviceNotRegistered");
  if (done.length) await PushTicket.deleteMany({ ticketId: { $in: done } });
}

let ticking = false;
/** Send what is due, then check receipts. Safe to call at any time. */
async function tick() {
  if (ticking) return { skipped: true };
  ticking = true;
  let sent = 0;
  try {
    for (let i = 0; i < 5; i++) {
      const n = await PushNotification.findOneAndUpdate(
        { status: "scheduled", scheduledAt: { $ne: null, $lte: new Date() } },
        { $set: { status: "sending" } },
        { new: true, sort: { scheduledAt: 1 } }
      ).lean();
      if (!n) break;
      await deliver(n);
      sent += 1;
    }
    await checkReceipts();
  } catch (err) {
    logger.error({ err: err.message }, "push: tick failed");
  } finally {
    ticking = false;
  }
  return { sent };
}

let timer = null;
function startScheduler() {
  if (timer) return;
  timer = setInterval(() => tick().catch(() => {}), 60 * 1000);
  if (timer.unref) timer.unref();
  logger.info("push: scheduler started");
}

module.exports = {
  deliver,
  tick,
  startScheduler,
  isPushToken,
  _test: { checkReceipts, setClient: (c) => (clientOverride = c) },
};
