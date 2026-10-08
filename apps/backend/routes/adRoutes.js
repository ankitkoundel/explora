// Backend/routes/adRoutes.js
// Advertisements (feature/ads, session 1 — backend). Two routers:
//
//   publicAdsRouter  -> /api/v1/ads         the mobile app's surface
//     GET  /           pacing settings + ads currently running (empty while off)
//     POST /events     batched impressions/clicks — the ONE public write in the
//                      API, exempted from the admin-token gate in server.js and
//                      given its own rate limit there
//
//   adminAdsRouter   -> /api/v1/admin/ads   admin panel (token required on every
//                      route, READS INCLUDED — ad stats are advertiser data and
//                      must not be public like content reads are)
//     GET    /settings   PUT /settings
//     GET    /stats      ?from=YYYY-MM-DD&to=YYYY-MM-DD&ad=<id>
//     GET    /           all ads with lifetime totals
//     POST   /upload-url presigned S3 PUT for a video or its poster (session 4)
//     POST   /           multipart: media (image) + fields, OR JSON with
//                        videoKey + posterKey (already uploaded) + fields
//     PUT    /:id        same two shapes; media optional
//     DELETE /:id        removes the ad; its stats are kept
//
// Envelope matches /api/v1: { ok, data } / { ok: false, error: { code, message } }.
const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const sharp = require("sharp");
const { z } = require("zod");
const { v4: uuidv4 } = require("uuid");
const { Upload } = require("@aws-sdk/lib-storage");
const { PutObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const Ad = require("../models/Ad");
const AdSettings = require("../models/AdSettings");
const AdStat = require("../models/AdStat");
const { s3, S3_BUCKET } = require("../utils/s3");
const { requireAuth } = require("../middleware/auth");
const logger = require("../utils/logger");

/* ------------------------------- helpers -------------------------------- */
const ok = (res, data) => res.json({ ok: true, data });
const fail = (res, status, code, message) =>
  res.status(status).json({ ok: false, error: { code, message } });

// Stats days are counted in India time (UTC+5:30), where the readers are, so
// "today" in the admin matches the owner's calendar.
const DAY_OFFSET_MIN = 330;
const dayKey = (d = new Date()) =>
  new Date(d.getTime() + DAY_OFFSET_MIN * 60 * 1000).toISOString().slice(0, 10);

const slug = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "ad";

// UTM tags so the advertiser sees QuickRead traffic in their own analytics.
// Tags the advertiser already put on the link are left alone.
function withUtm(linkUrl, campaign) {
  try {
    const u = new URL(linkUrl);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "quickread");
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "app");
    if (!u.searchParams.has("utm_campaign")) u.searchParams.set("utm_campaign", campaign);
    return u.toString();
  } catch {
    return linkUrl;
  }
}

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

// Running = switched on AND inside its optional date window.
function runningFilter(now = new Date()) {
  return {
    active: true,
    $and: [
      { $or: [{ startAt: null }, { startAt: { $lte: now } }] },
      { $or: [{ endAt: null }, { endAt: { $gt: now } }] },
    ],
  };
}

/* ---------------------------- media upload ------------------------------ */
// Full-screen portrait image (9:16) plus a small preview for the admin list.
// Video arrives in session 4; until then a video file is refused clearly.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

async function putS3(Key, Body, ContentType) {
  const res = await new Upload({
    client: s3,
    params: { Bucket: S3_BUCKET, Key, Body, ContentType },
  }).done();
  return res.Location || `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`;
}

async function storeImage(file) {
  const id = uuidv4();
  const full = await sharp(file.buffer)
    .rotate()
    .resize(1080, 1920, { fit: "cover" })
    .webp({ quality: 82 })
    .toBuffer();
  const thumb = await sharp(file.buffer)
    .rotate()
    .resize(270, 480, { fit: "cover" })
    .webp({ quality: 70 })
    .toBuffer();
  const [mediaUrl, thumbUrl] = await Promise.all([
    putS3(`ads/${id}.webp`, full, "image/webp"),
    putS3(`ads/thumbs/${id}.webp`, thumb, "image/webp"),
  ]);
  return { mediaType: "image", mediaUrl, thumbUrl };
}

/* ------------------------------ video ads ------------------------------ */
// Videos go from the admin's browser STRAIGHT to S3 with a short-lived signed
// URL (session 4): a 20 MB file through Render's small instance would be
// fragile. The admin checks type, size and length (≤ 30 s) before uploading
// and makes the poster from the first frame; the server signs exactly the
// declared size, then — before saving the ad — checks both objects really
// exist in S3 with the right type and size. Duration cannot be checked here
// (no video tooling on the server); the admin page enforces it.
const VIDEO_MAX = 20 * 1024 * 1024;
const POSTER_MAX = 2 * 1024 * 1024;
const VIDEO_KEY = /^ads\/videos\/[0-9a-f-]{36}\.mp4$/;
const POSTER_KEY = /^ads\/thumbs\/[0-9a-f-]{36}\.jpg$/;
const publicUrl = (Key) => `https://${S3_BUCKET}.s3.${process.env.AWS_REGION}.amazonaws.com/${Key}`;

async function checkObject(Key, type, max) {
  try {
    const h = await s3.send(new HeadObjectCommand({ Bucket: S3_BUCKET, Key }));
    if (String(h.ContentType || "") !== type) return `${Key}: wrong type ${h.ContentType}`;
    if (!(h.ContentLength > 0 && h.ContentLength <= max)) return `${Key}: size ${h.ContentLength} not allowed`;
    return null;
  } catch {
    return `${Key}: not found in storage — upload it first`;
  }
}

// { videoKey, posterKey } in a JSON body -> media fields, or an error message.
async function videoMedia(body) {
  const videoKey = String(body?.videoKey || "");
  const posterKey = String(body?.posterKey || "");
  if (!VIDEO_KEY.test(videoKey) || !POSTER_KEY.test(posterKey)) return { error: "videoKey/posterKey are not valid upload keys" };
  const errs = (await Promise.all([checkObject(videoKey, "video/mp4", VIDEO_MAX), checkObject(posterKey, "image/jpeg", POSTER_MAX)])).filter(Boolean);
  if (errs.length) return { error: errs.join("; ") };
  return { data: { mediaType: "video", mediaUrl: publicUrl(videoKey), thumbUrl: publicUrl(posterKey) } };
}

/* ---------------------------- field parsing ----------------------------- */
// Multipart sends everything as strings; turn them into a clean update.
const optDate = z
  .union([z.literal(""), z.literal("null"), z.string().datetime({ offset: true }), z.string().date()])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === "" || v === "null" ? null : new Date(v)));

const AdFields = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  linkUrl: z.string().trim().url().optional(),
  ctaText: z.string().trim().max(30).optional(),
  active: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === true || v === "true")),
  startAt: optDate,
  endAt: optDate,
  // comma-separated in multipart ("news,top10"), or a JSON array
  segments: z
    .union([z.array(z.string()), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      const arr = Array.isArray(v) ? v : String(v).split(",");
      return [...new Set(arr.map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 20);
    }),
  utmCampaign: z.string().trim().max(60).optional(),
});

function parseFields(body) {
  const parsed = AdFields.safeParse(body || {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { error: `${first.path.join(".") || "body"}: ${first.message}` };
  }
  const out = {};
  for (const [k, v] of Object.entries(parsed.data)) if (v !== undefined) out[k] = v;
  if (out.startAt && out.endAt && out.endAt <= out.startAt) {
    return { error: "endAt must be after startAt" };
  }
  return { data: out };
}

function adminView(ad, totals) {
  const t = totals || { impressions: 0, clicks: 0 };
  return {
    id: String(ad._id),
    name: ad.name,
    mediaType: ad.mediaType,
    mediaUrl: ad.mediaUrl,
    thumbUrl: ad.thumbUrl,
    linkUrl: ad.linkUrl,
    ctaText: ad.ctaText,
    active: ad.active,
    startAt: ad.startAt,
    endAt: ad.endAt,
    segments: ad.segments,
    utmCampaign: ad.utmCampaign,
    createdAt: ad.createdAt,
    updatedAt: ad.updatedAt,
    impressions: t.impressions,
    clicks: t.clicks,
    ctr: t.impressions ? +(t.clicks / t.impressions).toFixed(4) : 0,
  };
}

/* ============================== PUBLIC ================================== */
const publicAdsRouter = express.Router();

publicAdsRouter.get("/", async (_req, res) => {
  try {
    const settings = await AdSettings.get();
    res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
    if (!settings.enabled) return ok(res, { ...settingsView(settings), ads: [] });
    const ads = await Ad.find(runningFilter()).sort({ createdAt: 1 }).lean();
    return ok(res, {
      ...settingsView(settings),
      ads: ads.map((a) => ({
        id: String(a._id),
        mediaType: a.mediaType,
        mediaUrl: a.mediaUrl,
        thumbUrl: a.thumbUrl,
        link: withUtm(a.linkUrl, a.utmCampaign || slug(a.name)),
        ctaText: a.ctaText,
        segments: a.segments,
      })),
    });
  } catch (err) {
    logger.error({ err: err.message }, "ads: public list failed");
    return fail(res, 500, "ADS_LIST_FAILED", "Could not load ads");
  }
});

const EventsBody = z.object({
  events: z
    .array(
      z.object({
        adId: z.string().refine(isId, "invalid adId"),
        type: z.enum(["impression", "click"]),
        segment: z.string().trim().max(40).optional().default(""),
        ts: z.number().optional(), // when it happened on the phone (ms); for the day bucket
      })
    )
    .min(1)
    .max(200),
});

publicAdsRouter.post("/events", async (req, res) => {
  const parsed = EventsBody.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "BAD_EVENTS", "events must be 1–200 valid items");
  // Collapse the batch into one increment per (ad, day, segment).
  const now = Date.now();
  const buckets = new Map();
  for (const e of parsed.data.events) {
    // Trust the phone's timestamp only within the last 3 days (queued offline);
    // anything else is counted now.
    const ts = e.ts && e.ts <= now && now - e.ts < 3 * 24 * 3600 * 1000 ? e.ts : now;
    const key = `${e.adId}|${dayKey(new Date(ts))}|${e.segment}`;
    const b = buckets.get(key) || { impressions: 0, clicks: 0 };
    if (e.type === "impression") b.impressions += 1;
    else b.clicks += 1;
    buckets.set(key, b);
  }
  try {
    const ops = [...buckets.entries()].map(([key, b]) => {
      const [ad, day, segment] = key.split("|");
      return {
        updateOne: {
          filter: { ad: new mongoose.Types.ObjectId(ad), day, segment },
          update: { $inc: { impressions: b.impressions, clicks: b.clicks } },
          upsert: true,
        },
      };
    });
    await AdStat.bulkWrite(ops, { ordered: false });
    return ok(res, { accepted: parsed.data.events.length });
  } catch (err) {
    logger.error({ err: err.message }, "ads: events write failed");
    return fail(res, 500, "EVENTS_FAILED", "Could not record events");
  }
});

/* =============================== ADMIN ================================== */
const adminAdsRouter = express.Router();
adminAdsRouter.use(requireAuth); // reads included — see header

const SettingsBody = z.object({
  enabled: z.boolean().optional(),
  firstAfter: z.number().int().min(1).max(50).optional(),
  every: z.number().int().min(2).max(100).optional(),
  minGapSec: z.number().int().min(0).max(3600).optional(),
  sameAdCooldownMin: z.number().int().min(0).max(1440).optional(),
});

// Settings as the admin and the app see them (defaults fill documents created
// before a field existed).
const settingsView = (s) => ({
  enabled: !!s.enabled,
  firstAfter: s.firstAfter ?? 4,
  every: s.every ?? 8,
  minGapSec: s.minGapSec ?? 120,
  sameAdCooldownMin: s.sameAdCooldownMin ?? 180,
});

adminAdsRouter.get("/settings", async (_req, res) => {
  try {
    const s = await AdSettings.get();
    return ok(res, settingsView(s));
  } catch (err) {
    logger.error({ err: err.message }, "ads: settings read failed");
    return fail(res, 500, "SETTINGS_FAILED", "Could not read ad settings");
  }
});

adminAdsRouter.put("/settings", async (req, res) => {
  const parsed = SettingsBody.safeParse(req.body);
  if (!parsed.success) {
    return fail(res, 400, "BAD_SETTINGS", "enabled (bool), firstAfter 1–50, every 2–100, minGapSec 0–3600, sameAdCooldownMin 0–1440");
  }
  try {
    await AdSettings.get(); // make sure the document exists
    const s = await AdSettings.findOneAndUpdate({ key: "global" }, { $set: parsed.data }, { new: true }).lean();
    logger.info({ settings: parsed.data, by: req.admin?.username }, "ads: settings changed");
    return ok(res, settingsView(s));
  } catch (err) {
    logger.error({ err: err.message }, "ads: settings write failed");
    return fail(res, 500, "SETTINGS_FAILED", "Could not save ad settings");
  }
});

// Daily rows (summed over sections) + per-ad totals + per-section totals.
adminAdsRouter.get("/stats", async (req, res) => {
  const today = dayKey();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || "") ? req.query.from : dayKey(new Date(Date.now() - 29 * 864e5));
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || "") ? req.query.to : today;
  const match = { day: { $gte: from, $lte: to } };
  if (req.query.ad) {
    if (!isId(req.query.ad)) return fail(res, 400, "BAD_AD", "invalid ad id");
    match.ad = new mongoose.Types.ObjectId(String(req.query.ad));
  }
  try {
    const [daily, byAd, bySegment] = await Promise.all([
      AdStat.aggregate([
        { $match: match },
        { $group: { _id: { ad: "$ad", day: "$day" }, impressions: { $sum: "$impressions" }, clicks: { $sum: "$clicks" } } },
        { $sort: { "_id.day": 1 } },
      ]),
      AdStat.aggregate([
        { $match: match },
        { $group: { _id: "$ad", impressions: { $sum: "$impressions" }, clicks: { $sum: "$clicks" } } },
      ]),
      AdStat.aggregate([
        { $match: match },
        { $group: { _id: "$segment", impressions: { $sum: "$impressions" }, clicks: { $sum: "$clicks" } } },
        { $sort: { impressions: -1 } },
      ]),
    ]);
    const ctr = (i, c) => (i ? +(c / i).toFixed(4) : 0);
    return ok(res, {
      from,
      to,
      daily: daily.map((r) => ({ ad: String(r._id.ad), day: r._id.day, impressions: r.impressions, clicks: r.clicks, ctr: ctr(r.impressions, r.clicks) })),
      byAd: byAd.map((r) => ({ ad: String(r._id), impressions: r.impressions, clicks: r.clicks, ctr: ctr(r.impressions, r.clicks) })),
      bySegment: bySegment.map((r) => ({ segment: r._id || "", impressions: r.impressions, clicks: r.clicks, ctr: ctr(r.impressions, r.clicks) })),
    });
  } catch (err) {
    logger.error({ err: err.message }, "ads: stats failed");
    return fail(res, 500, "STATS_FAILED", "Could not load ad stats");
  }
});

adminAdsRouter.get("/", async (_req, res) => {
  try {
    const [ads, totals] = await Promise.all([
      Ad.find().sort({ createdAt: -1 }).lean(),
      AdStat.aggregate([{ $group: { _id: "$ad", impressions: { $sum: "$impressions" }, clicks: { $sum: "$clicks" } } }]),
    ]);
    const t = new Map(totals.map((r) => [String(r._id), r]));
    return ok(res, ads.map((a) => adminView(a, t.get(String(a._id)))));
  } catch (err) {
    logger.error({ err: err.message }, "ads: admin list failed");
    return fail(res, 500, "ADS_LIST_FAILED", "Could not load ads");
  }
});

// multer errors (file too large etc.) as a clean 400 instead of a 500
const withMedia = (req, res, next) =>
  upload.single("media")(req, res, (err) => {
    if (err) return fail(res, 400, "BAD_MEDIA", err.code === "LIMIT_FILE_SIZE" ? "Image is larger than 10 MB" : err.message);
    return next();
  });

// Video files never come through multer (they go straight to S3).
const refuseVideo = (file) =>
  file && !String(file.mimetype || "").startsWith("image/")
    ? "Videos are uploaded straight to storage from the admin page — refresh the page and try again"
    : null;

const UploadUrlBody = z.object({
  kind: z.enum(["video", "poster"]),
  size: z.number().int().positive(),
});

adminAdsRouter.post("/upload-url", async (req, res) => {
  const parsed = UploadUrlBody.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "BAD_UPLOAD", "kind (video|poster) and size are required");
  const { kind, size } = parsed.data;
  const video = kind === "video";
  if (size > (video ? VIDEO_MAX : POSTER_MAX)) {
    return fail(res, 400, "TOO_LARGE", video ? "Video is larger than 20 MB" : "Poster is larger than 2 MB");
  }
  const contentType = video ? "video/mp4" : "image/jpeg";
  const key = video ? `ads/videos/${uuidv4()}.mp4` : `ads/thumbs/${uuidv4()}.jpg`;
  try {
    const uploadUrl = await getSignedUrl(
      s3,
      new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, ContentType: contentType, ContentLength: size }),
      { expiresIn: 600 }
    );
    return ok(res, { uploadUrl, key, contentType, fileUrl: publicUrl(key) });
  } catch (err) {
    logger.error({ err: err.message }, "ads: signing upload failed");
    return fail(res, 500, "SIGN_FAILED", "Could not prepare the upload");
  }
});

adminAdsRouter.post("/", withMedia, async (req, res) => {
  const { data, error } = parseFields(req.body);
  if (error) return fail(res, 400, "BAD_FIELDS", error);
  if (!data.name || !data.linkUrl) return fail(res, 400, "BAD_FIELDS", "name and linkUrl are required");
  const videoErr = refuseVideo(req.file);
  if (videoErr) return fail(res, 400, "BAD_MEDIA", videoErr);
  const isVideo = !req.file && req.body?.videoKey;
  if (!req.file && !isVideo) return fail(res, 400, "BAD_MEDIA", "An image or a video is required");
  try {
    let media;
    if (isVideo) {
      const v = await videoMedia(req.body);
      if (v.error) return fail(res, 400, "BAD_MEDIA", v.error);
      media = v.data;
    } else {
      media = await storeImage(req.file);
    }
    const ad = await Ad.create({ ...data, ...media });
    logger.info({ id: String(ad._id), by: req.admin?.username }, "ads: created");
    return res.status(201).json({ ok: true, data: adminView(ad.toObject()) });
  } catch (err) {
    if (err.name === "ValidationError") return fail(res, 400, "BAD_FIELDS", err.message);
    logger.error({ err: err.message }, "ads: create failed");
    return fail(res, 500, "CREATE_FAILED", "Could not create the ad");
  }
});

adminAdsRouter.put("/:id", withMedia, async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "BAD_AD", "invalid ad id");
  const { data, error } = parseFields(req.body);
  if (error) return fail(res, 400, "BAD_FIELDS", error);
  const videoErr = refuseVideo(req.file);
  if (videoErr) return fail(res, 400, "BAD_MEDIA", videoErr);
  try {
    const ad = await Ad.findById(req.params.id);
    if (!ad) return fail(res, 404, "NOT_FOUND", "Ad not found");
    if (req.file) Object.assign(data, await storeImage(req.file));
    else if (req.body?.videoKey) {
      const v = await videoMedia(req.body);
      if (v.error) return fail(res, 400, "BAD_MEDIA", v.error);
      Object.assign(data, v.data);
    }
    Object.assign(ad, data);
    if (ad.startAt && ad.endAt && ad.endAt <= ad.startAt) return fail(res, 400, "BAD_FIELDS", "endAt must be after startAt");
    await ad.save();
    logger.info({ id: String(ad._id), by: req.admin?.username }, "ads: updated");
    return ok(res, adminView(ad.toObject()));
  } catch (err) {
    if (err.name === "ValidationError") return fail(res, 400, "BAD_FIELDS", err.message);
    logger.error({ err: err.message }, "ads: update failed");
    return fail(res, 500, "UPDATE_FAILED", "Could not update the ad");
  }
});

adminAdsRouter.delete("/:id", async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, "BAD_AD", "invalid ad id");
  try {
    const ad = await Ad.findByIdAndDelete(req.params.id).lean();
    if (!ad) return fail(res, 404, "NOT_FOUND", "Ad not found");
    // Stats are kept: they are history (and billing evidence). Media files stay
    // in S3, as for deleted content.
    logger.info({ id: req.params.id, by: req.admin?.username }, "ads: deleted");
    return ok(res, { id: req.params.id });
  } catch (err) {
    logger.error({ err: err.message }, "ads: delete failed");
    return fail(res, 500, "DELETE_FAILED", "Could not delete the ad");
  }
});

module.exports = { publicAdsRouter, adminAdsRouter, _test: { withUtm, dayKey, slug, parseFields, runningFilter, videoMedia } };
