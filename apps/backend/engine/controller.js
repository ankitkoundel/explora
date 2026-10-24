// Backend/engine/controller.js
// ONE controller for all segments (replaces six near-identical copies, F3/A3).
// Public reads use cursor pagination (scale-safe, audit A13) and never count
// documents (A14). Search covers every segment's searchable fields — including
// top10, whose legacy search crashed (A11: root cause was searching a field
// that didn't exist on its schema; the registry makes that impossible).
//
// DRAFTS (owner decision 2026-10-18). Every article is saved as a draft
// (`published: false`) and readers never see it: the public list, search and
// single-article reads all ask for `published: true` only. The admin turns an
// article on with the publish switch (setPublished below), which refuses an
// article that is not ready (no picture yet; Top 10: fewer than ten). The
// reader feed is ordered by `liveAt` — when the article FIRST went live — not
// by when it was uploaded.
const { z } = require("zod");
const {
  getSegment,
  searchableFields,
  publicProjection,
  detailProjection,
  thumbFields,
} = require("./registry");
const { getModel } = require("./modelFactory");
const { processAndUpload, processUrlAndUpload, deleteByUrls } = require("./imageService");
// pickBody/applyFlags moved to docBuilder.js (Phase 3) so the bulk CSV importer
// can use the SAME rules rather than a second copy that drifts. Behaviour here
// is unchanged.
const { pickBody, applyFlags, publishProblems } = require("./docBuilder");

/* ------------------------------ http cache ----------------------------- */
/**
 * Cache policy for public reads (2026-08-30). Express already ETags every JSON
 * response; this header is the missing half — the PERMISSION for phones (and
 * any future CDN) to reuse an answer briefly and to revalidate cheaply instead
 * of re-downloading. `maxAge` seconds of free reuse, then `swr` seconds where
 * the cached copy may be shown while a background revalidation runs — the HTTP
 * layer's own stale-while-revalidate, mirroring the app's ADR-009 behaviour.
 * Admin and auth'd routes get no header and stay uncacheable, as they must.
 */
const cachePublic = (maxAge, swr) => (_req, res, next) => {
  res.set("Cache-Control", `public, max-age=${maxAge}, stale-while-revalidate=${swr}`);
  next();
};

/* ------------------------------ envelope ------------------------------ */
const ok = (res, data, meta) =>
  res.json(meta ? { ok: true, data, meta } : { ok: true, data });
const fail = (res, status, code, message) =>
  res.status(status).json({ ok: false, error: { code, message } });

/* ------------------------------ helpers ------------------------------- */
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// The reader feed is ordered by liveAt (2026-10-18), so the cursor carries it.
// createdAt is only a fallback for a row that somehow has no liveAt.
const encodeCursor = (doc) =>
  Buffer.from(`${new Date(doc.liveAt || doc.createdAt).toISOString()}|${doc._id}`).toString("base64url");

function decodeCursor(cursor) {
  try {
    const [iso, id] = Buffer.from(String(cursor), "base64url").toString().split("|");
    const d = new Date(iso);
    if (isNaN(d.getTime()) || !/^[0-9a-f]{24}$/.test(id || "")) return null;
    return { at: d, id };
  } catch {
    return null;
  }
}

function buildQuery(cfg, { q, category }) {
  const query = {};
  if (category && category !== "ALL") query.category = String(category);
  if (q && String(q).trim()) {
    const rx = new RegExp(escapeRegex(String(q).trim()), "i");
    query.$or = searchableFields(cfg).map((f) => ({ [f]: rx }));
  }
  return query;
}

// Thumb field names from the registry's single naming source (ADR-010).
const singleThumbName = (cfg) => thumbFields(cfg).find((t) => !t.array)?.name;
const arrayThumbName = (cfg) => thumbFields(cfg).find((t) => t.array)?.name;

// The admin also needs to see each article's draft/live state.
const adminProjection = (cfg) => `${publicProjection(cfg)} published liveAt`;
const adminDetailProjection = (cfg) => `${detailProjection(cfg)} published liveAt`;

const serialize = (doc) => {
  const { _id, __v, ...rest } = doc;
  return { id: String(_id), ...rest };
};

const isId = (v) => /^[0-9a-f]{24}$/.test(String(v || ""));

// Drag and drop from another browser tab (admin, 2026-10-24): the browser hands
// over only the picture's LINK, so an update may carry `imageUrl` instead of a
// file, and the server fetches it with the same pipeline bulk import uses
// (retries, size cap, resize, thumb, S3). Only https links; a site that refuses
// the download gives PICTURE_FETCH_FAILED and nothing is changed.
function pictureUrlFrom(body) {
  const u = String(body?.imageUrl || "").trim();
  return /^https:\/\/\S+$/i.test(u) ? u : "";
}
async function fetchPicture(url, keyPrefix, size, nameHint) {
  try {
    return await processUrlAndUpload({ url, keyPrefix, size, nameHint, label: "admin drop" });
  } catch (e) {
    const err = new Error(e.message || "download failed");
    err.pictureFetch = true;
    throw err;
  }
}

/* ------------------------------ PUBLIC -------------------------------- */
const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(20),
  cursor: z.string().max(200).optional(),
  q: z.string().max(200).optional(),
  category: z.string().max(100).optional(),
});

async function listPublic(req, res) {
  const cfg = getSegment(req.params.segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  const parsed = ListQuery.safeParse(req.query);
  if (!parsed.success) return fail(res, 400, "BAD_QUERY", "Invalid list parameters");
  const { limit, cursor, q, category } = parsed.data;

  const query = buildQuery(cfg, { q, category });
  query.published = true; // drafts never reach a reader (2026-10-18)
  if (cursor) {
    const c = decodeCursor(cursor);
    if (!c) return fail(res, 400, "BAD_CURSOR", "Invalid cursor");
    query.$and = (query.$and || []).concat([
      {
        $or: [
          { liveAt: { $lt: c.at } },
          { liveAt: c.at, _id: { $lt: c.id } },
        ],
      },
    ]);
  }

  const rows = await getModel(req.params.segment)
    .find(query)
    .sort({ liveAt: -1, _id: -1 })
    .limit(limit + 1) // one extra to know hasMore without counting
    .select(`${publicProjection(cfg)} liveAt`)
    .lean();

  const hasMore = rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map(serialize);
  const nextCursor = hasMore ? encodeCursor(rows[limit - 1]) : null;
  return ok(res, { items }, { nextCursor, hasMore });
}

async function getOne(req, res) {
  const cfg = getSegment(req.params.segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  if (!isId(req.params.id)) return fail(res, 400, "BAD_ID", "Invalid id");
  // detailProjection, not publicProjection: this is the ONLY endpoint that
  // returns detailOnly fields (e.g. fullArticle). Read More works by fetching
  // one item on demand rather than shipping every body in the feed.
  // Live articles only: a draft, or an article switched off, is "not found".
  const doc = await getModel(req.params.segment)
    .findOne({ _id: req.params.id, published: true })
    .select(detailProjection(cfg))
    .lean();
  if (!doc) return fail(res, 404, "NOT_FOUND", "Item not found");
  return ok(res, serialize(doc));
}

/* ------------------------------- ADMIN -------------------------------- */
const AdminListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  q: z.string().max(200).optional(),
  category: z.string().max(100).optional(),
  sort: z.enum(["createdAt", "updatedAt", "title"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  // Drafts (2026-10-18): all | live | draft.
  status: z.enum(["all", "live", "draft"]).default("all"),
});

async function listAdmin(req, res) {
  const cfg = getSegment(req.params.segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  const parsed = AdminListQuery.safeParse(req.query);
  if (!parsed.success) return fail(res, 400, "BAD_QUERY", "Invalid list parameters");
  const { page, limit, q, category, sort, order, status } = parsed.data;

  const sortField = sort === "title" && !cfg.fields.title ? "createdAt" : sort;
  const query = buildQuery(cfg, { q, category });
  if (status === "live") query.published = true;
  if (status === "draft") query.published = { $ne: true };
  const Model = getModel(req.params.segment);
  const [total, rows] = await Promise.all([
    Model.countDocuments(query),
    Model.find(query)
      .sort({ [sortField]: order === "asc" ? 1 : -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      // Was unprojected. With fullArticle in play, 100 rows x 50k chars is a
      // multi-megabyte response for a table that shows a title and a snippet.
      // The edit modal fetches the full document via adminGetOne instead.
      .select(adminProjection(cfg))
      .lean(),
  ]);
  return ok(
    res,
    { items: rows.map(serialize) },
    { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
  );
}

async function createItem(req, res) {
  const segment = req.params.segment;
  const cfg = getSegment(segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  if (cfg.imageArray) return createArrayItem(req, res, cfg); // top10 (2C)

  // No picture needed to SAVE since 2026-10-18 (drafts): the article is a
  // draft until it is switched on, and the switch checks for the picture.
  const { out, errors } = pickBody(cfg, req.body);
  if (errors.length) return fail(res, 400, "VALIDATION", errors.join("; "));

  if (req.file) {
    const { url, thumb } = await processAndUpload(req.file.buffer, cfg.keyPrefix, cfg.image);
    out[cfg.image.field] = url;
    out[singleThumbName(cfg)] = thumb;
  }
  applyFlags(cfg, out);
  out.published = false;
  const doc = await getModel(segment).create(out);
  return ok(res, serialize(doc.toObject()));
}

async function updateItem(req, res) {
  const segment = req.params.segment;
  const cfg = getSegment(segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  if (cfg.imageArray) return updateArrayItem(req, res, cfg); // top10 (2C)
  if (!isId(req.params.id)) return fail(res, 400, "BAD_ID", "Invalid id");

  const Model = getModel(segment);
  const existing = await Model.findById(req.params.id);
  if (!existing) return fail(res, 404, "NOT_FOUND", "Item not found");

  const { out, errors } = pickBody(cfg, req.body, { partial: true });
  if (errors.length) return fail(res, 400, "VALIDATION", errors.join("; "));
  applyFlags(cfg, out);

  const oldUrls = [];
  const dropUrl = req.file ? "" : pictureUrlFrom(req.body);
  if (req.file || dropUrl) {
    const tf = singleThumbName(cfg);
    let pic;
    try {
      pic = req.file
        ? await processAndUpload(req.file.buffer, cfg.keyPrefix, cfg.image)
        : await fetchPicture(dropUrl, cfg.keyPrefix, cfg.image, existing.title || existing.question || "");
    } catch (e) {
      if (e.pictureFetch) return fail(res, 400, "PICTURE_FETCH_FAILED", `Couldn't get that picture (${e.message}). Download it and drop the file instead.`);
      throw e;
    }
    if (existing[cfg.image.field]) oldUrls.push(existing[cfg.image.field]);
    if (existing[tf]) oldUrls.push(existing[tf]);
    out[cfg.image.field] = pic.url;
    out[tf] = pic.thumb;
  }
  Object.assign(existing, out);
  await existing.save();
  if (oldUrls.length) deleteByUrls(oldUrls); // fire-and-forget cleanup
  return ok(res, serialize(existing.toObject()));
}

function collectImageUrls(cfg, doc) {
  const urls = [];
  if (cfg.image && doc[cfg.image.field]) urls.push(doc[cfg.image.field]);
  if (cfg.imageArray && Array.isArray(doc[cfg.imageArray.field]))
    urls.push(...doc[cfg.imageArray.field].filter(Boolean));
  // Thumbs die with their full images: deleting content must not strand
  // orphan tiny files in S3.
  for (const t of thumbFields(cfg)) {
    const v = doc[t.name];
    if (t.array && Array.isArray(v)) urls.push(...v.filter(Boolean));
    else if (!t.array && v) urls.push(v);
  }
  return urls;
}

async function deleteItem(req, res) {
  const segment = req.params.segment;
  const cfg = getSegment(segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  if (!isId(req.params.id)) return fail(res, 400, "BAD_ID", "Invalid id");
  const doc = await getModel(segment).findByIdAndDelete(req.params.id).lean();
  if (!doc) return fail(res, 404, "NOT_FOUND", "Item not found");
  deleteByUrls(collectImageUrls(cfg, doc));
  return ok(res, { deleted: 1 });
}

async function bulkDelete(req, res) {
  const segment = req.params.segment;
  const cfg = getSegment(segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  // body.ids already validated+capped at 200 by the Phase 1 global middleware
  const ids = (req.body.ids || []).filter(isId);
  const Model = getModel(segment);
  const docs = await Model.find({ _id: { $in: ids } }).lean();
  await Model.deleteMany({ _id: { $in: ids } });
  const urls = docs.flatMap((d) => collectImageUrls(cfg, d));
  deleteByUrls(urls);
  return ok(res, { deleted: docs.length });
}

/* ------------------------- publish switch (drafts) ------------------------- */
// POST /api/v1/admin/content/:segment/publish  { ids: [..], published: bool }
// One route for the switch beside an article (one id) and for "Publish
// selected" / "Unpublish selected" (many). Turning ON checks every article
// with docBuilder.publishProblems and REFUSES the ones that are not ready,
// naming why; the ready ones still go live. Turning OFF always works.
// First time live: liveAt = now (the feed's order), and an empty News
// "Published at" is filled with the same moment so the card's date line
// shows when it went live, not when it was uploaded. Switching an article off
// and on again keeps its first liveAt.
const PublishBody = z.object({
  ids: z.array(z.string()).min(1).max(200),
  published: z.boolean(),
});

async function setPublished(req, res) {
  const segment = req.params.segment;
  const cfg = getSegment(segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  const parsed = PublishBody.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "BAD_BODY", "ids (1-200) and published (true/false) are required");
  const ids = parsed.data.ids.filter(isId);
  const Model = getModel(segment);

  if (!parsed.data.published) {
    const r = await Model.updateMany({ _id: { $in: ids }, published: true }, { $set: { published: false } });
    return ok(res, { changed: r.modifiedCount || 0, refused: [] });
  }

  const docs = await Model.find({ _id: { $in: ids } }).lean();
  const now = new Date();
  const ops = [];
  const refused = [];
  for (const d of docs) {
    if (d.published) continue;
    const problems = publishProblems(cfg, d);
    if (problems.length) {
      refused.push({ id: String(d._id), title: d.title || d.question || "", reasons: problems });
      continue;
    }
    const set = { published: true };
    if (!d.liveAt) set.liveAt = now;
    if (cfg.fields.publishedAt && !String(d.publishedAt || "").trim()) set.publishedAt = now.toISOString();
    ops.push({ updateOne: { filter: { _id: d._id }, update: { $set: set } } });
  }
  if (ops.length) await Model.bulkWrite(ops, { ordered: false });
  return ok(res, { changed: ops.length, refused });
}


/* ------------------- top10 (image-array) create/update ------------------- */
// Multipart contract (2C): text fields title, category, points (JSON array of
// 10 strings); files named image0..image9. Update: only provided files replace
// their slot; old slot images are cleaned up.
// Since 2026-10-18 (drafts) a new Top 10 may arrive with any number of its ten
// pictures, including none: the empty slots stay "" and are filled in Edit.
// The ten POINTS are still required on save; all ten pictures are required to
// go live (publish switch).
function filesByIndex(req, count) {
  const out = new Array(count).fill(null);
  for (const f of req.files || []) {
    const m = /^image(\d+)$/.exec(f.fieldname);
    if (m) {
      const i = Number(m[1]);
      if (i >= 0 && i < count) out[i] = f;
    }
  }
  return out;
}

async function createArrayItem(req, res, cfg) {
  const { out, errors } = pickBody(cfg, req.body);
  const count = cfg.imageArray.count;
  const files = filesByIndex(req, count);
  const points = out.points || [];
  if (points.length !== count) errors.push(`points must have exactly ${count} entries`);
  if (errors.length) return fail(res, 400, "VALIDATION", errors.join("; "));

  const urls = new Array(count).fill("");
  const thumbs = new Array(count).fill("");
  for (let i = 0; i < count; i++) {
    if (!files[i]) continue;
    const { url, thumb } = await processAndUpload(files[i].buffer, cfg.keyPrefix, cfg.imageArray);
    urls[i] = url;
    thumbs[i] = thumb;
  }
  out[cfg.imageArray.field] = urls;
  out[arrayThumbName(cfg)] = thumbs;
  out.published = false;
  const doc = await getModel(req.params.segment).create(out);
  return ok(res, serialize(doc.toObject()));
}

async function updateArrayItem(req, res, cfg) {
  if (!isId(req.params.id)) return fail(res, 400, "BAD_ID", "Invalid id");
  const Model = getModel(req.params.segment);
  const existing = await Model.findById(req.params.id);
  if (!existing) return fail(res, 404, "NOT_FOUND", "Item not found");

  const { out, errors } = pickBody(cfg, req.body, { partial: true });
  if (out.points && out.points.length !== cfg.imageArray.count)
    errors.push(`points must have exactly ${cfg.imageArray.count} entries`);
  if (errors.length) return fail(res, 400, "VALIDATION", errors.join("; "));

  const count = cfg.imageArray.count;
  const files = filesByIndex(req, count);
  const tf = arrayThumbName(cfg);
  const oldUrls = [];
  const arr = [...(existing[cfg.imageArray.field] || [])];
  const thumbArr = [...(existing[tf] || [])];
  // A draft saved with fewer than ten pictures has short or ""-filled arrays.
  while (arr.length < count) arr.push("");
  while (thumbArr.length < count) thumbArr.push("");
  for (let i = 0; i < count; i++) {
    if (files[i]) {
      if (arr[i]) oldUrls.push(arr[i]);
      if (thumbArr[i]) oldUrls.push(thumbArr[i]);
      const { url, thumb } = await processAndUpload(files[i].buffer, cfg.keyPrefix, cfg.imageArray);
      arr[i] = url;
      thumbArr[i] = thumb;
    }
  }
  // Drag and drop from another tab: `imageUrl` + `imageSlot` (0-9) fills that slot.
  const dropUrl = pictureUrlFrom(req.body);
  const slot = Number(req.body?.imageSlot);
  if (dropUrl && Number.isInteger(slot) && slot >= 0 && slot < count && !files[slot]) {
    let pic;
    try {
      pic = await fetchPicture(dropUrl, cfg.keyPrefix, cfg.imageArray, `${existing.title || ""}-${slot + 1}`);
    } catch (e) {
      if (e.pictureFetch) return fail(res, 400, "PICTURE_FETCH_FAILED", `Couldn't get that picture (${e.message}). Download it and drop the file instead.`);
      throw e;
    }
    if (arr[slot]) oldUrls.push(arr[slot]);
    if (thumbArr[slot]) oldUrls.push(thumbArr[slot]);
    arr[slot] = pic.url;
    thumbArr[slot] = pic.thumb;
  }
  Object.assign(existing, out);
  existing[cfg.imageArray.field] = arr;
  existing[tf] = thumbArr;
  await existing.save();
  if (oldUrls.length) deleteByUrls(oldUrls);
  return ok(res, serialize(existing.toObject()));
}

/* ------------------------------ admin stats ------------------------------ */
// Real dashboard numbers (audit A9: the old dashboard showed fabricated ones).
/**
 * Single item for the admin edit modal — everything, detailOnly included.
 * Needed because the admin list is now projected: without this the edit form
 * would silently blank fullArticle on save.
 */
async function adminGetOne(req, res) {
  const cfg = getSegment(req.params.segment);
  if (!cfg) return fail(res, 404, "UNKNOWN_SEGMENT", "No such segment");
  if (!isId(req.params.id)) return fail(res, 400, "BAD_ID", "Invalid id");
  const doc = await getModel(req.params.segment)
    .findById(req.params.id)
    .select(adminDetailProjection(cfg))
    .lean();
  if (!doc) return fail(res, 404, "NOT_FOUND", "Item not found");
  return ok(res, serialize(doc));
}

// Since 2026-10-18 (drafts): `perSegment` and `total` count LIVE articles —
// what readers actually get — and `draftsPerSegment` / `drafts` the rest.
async function adminStats(_req, res) {
  const mongoose = require("mongoose");
  const { REGISTRY } = require("./registry");
  const perSegment = {};
  const draftsPerSegment = {};
  let total = 0;
  let drafts = 0;
  for (const [key] of Object.entries(REGISTRY)) {
    const Model = getModel(key);
    const [live, draft] = await Promise.all([
      Model.countDocuments({ published: true }),
      Model.countDocuments({ published: { $ne: true } }),
    ]);
    perSegment[key] = live;
    draftsPerSegment[key] = draft;
    total += live;
    drafts += draft;
  }
  const categories = await mongoose.model("Category").estimatedDocumentCount();
  const uncategorizedPerSegment = {};
  for (const [key] of Object.entries(REGISTRY)) {
    uncategorizedPerSegment[key] = await getModel(key).countDocuments({
      $or: [{ category: "" }, { category: null }, { category: { $exists: false } }],
    });
  }
  return ok(res, { total, drafts, perSegment, draftsPerSegment, categories, uncategorizedPerSegment });
}

module.exports = {
  ok, fail, cachePublic,
  listPublic, getOne,
  listAdmin, adminGetOne, createItem, updateItem, deleteItem, bulkDelete, setPublished, adminStats,
};
