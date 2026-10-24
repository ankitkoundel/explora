# Explora API

**Status after Read More (2026-08-19):** the `/api/v1` contract below is LIVE and is
the only content API (RULES R8). All six legacy per-segment content route families
were deleted in Stage 2D; both clients run entirely on v1. Three legacy admin-only
route families remain and are documented at the foot of this file. Every endpoint
change updates this file in the same commit.

## Envelope (every v1 response)

```jsonc
// success
{ "ok": true, "data": <payload>, "meta": { /* optional */ } }
// failure
{ "ok": false, "error": { "code": "STRING_CODE", "message": "Human readable" } }
```

Error codes in use: `UNKNOWN_SEGMENT`, `NOT_FOUND`, `BAD_ID`, `BAD_QUERY`,
`BAD_CURSOR`, `BAD_BODY`, `PICTURE_FETCH_FAILED`, `VALIDATION`, `UPLOAD` (bad/oversized image),
`INTERNAL`. Auth failures come from the global gate as
`{ error, code: NO_TOKEN | BAD_TOKEN | TOKEN_EXPIRED }` with HTTP 401.

## Segments

`:segment` = news | movie-minute | read-bites | believe | tell-me-why | top10
(defined in `engine/registry.js` — the single source of truth).

Per-segment content fields:
- news / movie-minute: `title, summary, image` + `fullArticle?, readMoreUrl?`
- news only (2026-10-07): `source?` (≤ 100 chars) and `publishedAt?` — any date-time;
  without a time zone it is read as India time (+05:30); stored and returned as ISO.
  Empty = the app shows the upload time (`createdAt`); since 2026-10-18 an empty value
  is filled with the go-live time when the article first goes live. Lists return both.
  The feed is ordered by `liveAt` (go-live time, see Drafts below). Bulk CSV columns: `source`, `publishedAt`
  (e.g. `2026-10-07 14:30`); an invalid date fails the row.
- read-bites: `title, summary, affiliateLink?, image` + `fullArticle?`
  (no `readMoreUrl` — `affiliateLink` is this segment's external link)
- believe: `title, fact, image` + `fullArticle?, readMoreUrl?`
- tell-me-why: `question, answer, image` + `fullArticle?, readMoreUrl?`
- top10: `title, points[10], images[10], category (required)` — no Read More
- ALL segments additionally carry `category` (optional string, "" = uncategorized),
  `createdAt`, `updatedAt`. Items are returned with `id` (string).

## Drafts and go-live (2026-10-18, ADR-019)

Every content item carries `published` (boolean, default false) and `liveAt` (date or
null). Everything created by the admin form or bulk import starts as a draft
(`published: false`). Public endpoints return LIVE items only (`published: true`); a
draft is `NOT_FOUND` to the app. `liveAt` is set the first time an item goes live and
kept after that; the public feed is ordered by it. Pictures are optional on create and
import, and required to go live (single image present; top10: all 10).

## Read More fields (2026-08-19)

`fullArticle` (max 50,000 chars) is **detailOnly**: it is NOT returned by any list
endpoint. A 20-item feed page carrying 20 article bodies would be ~300 KB instead of
~10 KB. It is returned only by the two single-item endpoints below.

Because the body is invisible to lists, every segment that has one also returns
`hasFullArticle` (boolean) in LIST responses. The controller maintains it on every
write; a feed card uses it to decide whether to show a Read More action. Never set it
directly — it is derived from `fullArticle`.

`readMoreUrl` (max 1,000 chars) is a plain field and IS returned by lists. Clients
prefer the in-app body when both exist.

`fullArticle` is deliberately NOT searchable: regex-matching 50k bodies would slow
`?q=` noticeably.

Optional fields can now be CLEARED: an optional field submitted explicitly empty on
update is written as empty rather than skipped. Required fields still reject blanks.

## Public endpoints (no auth — the mobile app's surface)

```
GET /api/v1/segments
  -> data: [{ key, label, position }]           (enabled, ordered)

GET /api/v1/categories
  -> data: [{ id, name, image, position }]
  In the admin's order (Category.ordered(), since 2026-10-16) — the same
  order as GET /api/category/all. position = place in that list, 0 first.

GET /api/v1/content/:segment
  ?limit=1..20 (default 20) &cursor=<opaque> &q=<search> &category=<name|ALL>
  -> data: { items: [...] }, meta: { nextCursor: string|null, hasMore: bool }
  LIVE items only (2026-10-18). Newest go-live first.
  Cursor pagination (liveAt+_id; createdAt+_id before 2026-10-18). NEVER counts documents. Search matches the
  segment's searchable fields (works for top10 too — legacy A11 bug absent here).

GET /api/v1/content/:segment/:id
  -> data: item  (INCLUDES detailOnly fields, i.e. fullArticle)
  LIVE items only (2026-10-18): a draft or switched-off item is NOT_FOUND.
  This is how Read More works: the body is fetched when a reader opens an
  article, never shipped with the feed.

GET /health   -> { ok, db }   (outside /api/v1; unchanged)
```

`label` is `effectiveLabel`: the label saved in Segment Manager if one exists,
otherwise the default in `models/SegmentControl.js`, otherwise the prettified key.
Renaming a segment for readers is therefore a data change from the admin panel,
not a code change.

## Admin endpoints (Bearer JWT — global gate requires token on all non-GET /api)

```
GET    /api/v1/admin/content/:segment
         ?page&limit(<=100)&q&category&sort(createdAt|updatedAt|title)&order
         &status(all|live|draft, default all — 2026-10-18)
         -> data: { items }, meta: { page, limit, total, totalPages }
         Items include `published` and `liveAt`.
         PROJECTED since 2026-08-19 — no detailOnly fields. 100 rows x 50k
         chars was a multi-megabyte response for a table showing a title and
         a snippet.
GET    /api/v1/admin/content/:segment/:id
         -> data: item (everything, detailOnly included)
         The edit modal MUST call this before editing: the list above omits
         fullArticle, so a form built from a list row cannot show or preserve
         an existing body.
POST   /api/v1/admin/content/:segment            multipart: fields + image file
PUT    /api/v1/admin/content/:segment/:id        multipart: partial fields, optional new image
DELETE /api/v1/admin/content/:segment/:id        (deletes S3 images too, batched)
POST   /api/v1/admin/content/:segment/bulk-delete   { ids: [1..200] }
POST   /api/v1/admin/content/:segment/publish       { ids: [1..200], published: bool }
         (2026-10-18) -> data: { changed, refused: [{ id, title, reasons: [..] }] }
         published:true puts ready items live (liveAt set on first go-live;
         an empty News publishedAt filled with the same time) and REFUSES items
         that are not ready, naming the reasons ("no picture yet",
         "pictures: 7 of 10", "points: 9 of 10 filled"). published:false always
         works. Items already in the requested state are left alone.
PUT    /api/v1/admin/content/:segment/:id  (2026-10-24, drag and drop)
         may carry `imageUrl` (an https picture link) instead of an image file;
         the server fetches it (same pipeline as bulk import). top10: `imageUrl`
         + `imageSlot` (0-9) fills that slot. A refused download -> 400
         PICTURE_FETCH_FAILED, nothing changed.
POST   /api/auth/login                           { username, password } -> { token }
```

top10 on v1 (since 2C): create/update use multipart fields `title`, `category`,
`points` (JSON array of 10 strings) and files `image0..image9` (any number on
create since 2026-10-18 — missing slots stay "" and must be filled before the item
can go live; any subset replaces slots on update). Single-image segments: the image
is optional on create since 2026-10-18 (needed to go live). `USE_LEGACY` no longer exists.

Also since 2C:
- `GET /api/v1/admin/stats` -> data: { total, drafts, perSegment, draftsPerSegment,
  categories, uncategorizedPerSegment } (real dashboard numbers, audit A9). Since
  2026-10-18 `total`/`perSegment` count LIVE items; drafts are counted separately.
- EVERYTHING under /api/v1/admin requires the Bearer token, GETs included.

Since 2D: uploads are no longer blocked when a segment is disabled. Disabling a
segment hides it from readers (`/api/v1/segments` serves only enabled segments)
but no longer prevents an admin from staging content for it.

## Admin-only legacy routes (still live — not for new work)

Three route families were kept because they serve admin pages the engine does not
yet cover. New code must not target them.

- `/api/segment/*` — Segment Manager (list, reorder, enable/disable, edit label)
- `/api/category/*` — Category Manager
- `/api/bulk-upload/*` — Bulk Upload (CSV/JSON import, with progress polling)

`bulk-upload` is registry-driven since 2026-08-25 — only its PATH is legacy. Its
internals live in `engine/bulkUploadService.js` and read every per-segment detail
from `engine/registry.js`, so it is not "not for new work" in the way the other
two are. The path was kept deliberately (ADR-007) because moving it under
`/api/v1` would force the `{ ok, data }` envelope and break the admin page, which
reads a flat response. The six `models/` wrapper files it used to import were
deleted the same day; `models/Category.js` and `models/SegmentControl.js` remain
in use.

Category Manager routes (flat responses, writes need the token; 2026-10-16:
edit and reorder added, ADR-017):

```
GET    /api/category/all                  -> [ { _id, title, image, position } ] in display order
POST   /api/category/add-with-image       multipart `title`, `image` -> 201 { category }
                                          new category goes to the END of the order;
                                          409 if the name exists (capitals ignored)
PUT    /api/category/:id                  multipart `title?`, `image?` (either or both)
                                          -> { category, movedArticles }
                                          A rename ALSO renames `category` on every
                                          article in all six sections (articles store
                                          the name); a new picture replaces the old one
                                          and the old file is deleted from S3.
                                          409 if the new name exists.
POST   /api/category/reorder              { ids: [every category id, in the new order] }
                                          -> { categories }; 409 if the list does not
                                          match the categories that exist (stale page)
DELETE /api/category/:id                  (articles keep the name; they show under All)
```

Category pictures (`processImage` kind `category`, 2026-10-15): kept whole, never
cropped, transparency kept, at most 512 px on the long side, WebP.

```
POST   /api/bulk-upload/init                  -> { uploadId }
POST   /api/bulk-upload/:segment?uploadId=…   multipart `file` (.csv or .json)
GET    /api/bulk-upload/progress/:id          -> live counts (auth required)
GET    /api/bulk-upload/report/:id            -> CSV, one row per input row (auth required)
```

Import response (flat, NOT the v1 envelope — see ADR-007):
`{ uploadId, processed, success, duplicates, errorCount, errors: [{ index, reason, raw }], reportUrl }`

Import rules, all derived from the registry:
- **Columns** match case-insensitively, ignoring spaces and underscores, so
  `fullArticle`, `Full Article` and `full_article` all reach the same field. Any
  registry field is importable, including `fullArticle` and `readMoreUrl`;
  `hasFullArticle` is set exactly as it is on a normal write.
- **Array columns** accept singular or plural: `point1..point10` or
  `points1..points10`, `image1..image10` or `images1..images10`.
- **`category`** is importable on all six segments (required for top10).
- **Duplicates** are skipped, matched on the segment's `dedupeOn` fields — title,
  `question` for tell-me-why, title + category for top10.
- **top10 is strict** (ADR-008): a row missing any point or any image is rejected,
  not saved with blanks.
- **Over-length values** are rejected rather than truncated.
- One bad row never aborts the file; every row's outcome appears in the report.

**Deleted in Stage 2D:** `GET /api/<segment>/list`, `POST /upload`, `PUT /:id`,
`DELETE /:id` and `POST /bulk-delete` for all six segments, plus a dead seventh
duplicate at `POST /api/content/top10` that had no callers. Use `/api/v1/*`.

## Ads (feature/ads, 2026-10-03)

Full-screen sold ads in the mobile feed. Ads are **off** until switched on in the
admin panel (global kill switch). Days in stats are India time (UTC+5:30).

**Public (mobile app)**

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/ads` | `{ enabled, firstAfter, every, minGapSec, sameAdCooldownMin, ads: [{ id, mediaType, mediaUrl, thumbUrl, link, ctaText, segments }] }`. `ads` is empty while switched off. Only ads that are active and inside their optional date window. `link` has UTM tags added (`utm_source=quickread`, `utm_medium=app`, `utm_campaign=<utmCampaign or slug of name>`) unless the advertiser set their own. `segments` empty = every section. Cached 60 s. |
| POST | `/api/v1/ads/events` | Body `{ events: [{ adId, type: "impression"\|"click", segment?, ts? }] }`, 1–200 items. **No token** — the only public write; exempted from the admin gate in `server.js`, rate-limited to 60 requests/min per IP. Counted as daily totals per ad per section; no device or user identifier is stored. `ts` (ms) is used for the day if within the last 3 days. |

**Admin (Bearer token required on every route, reads included)**

| Method | Path | Notes |
|---|---|---|
| GET / PUT | `/api/v1/admin/ads/settings` | `{ enabled, firstAfter (1–50, default 4), every (2–100, default 8), minGapSec (0–3600, default 120), sameAdCooldownMin (0–1440, default 180) }`. Pacing is enforced on the phone: an ad slot shows nothing unless all rules are met; the same ad is not repeated to a phone within the cooldown. |
| GET | `/api/v1/admin/ads` | All ads, newest first, with lifetime `impressions`, `clicks`, `ctr`. |
| POST | `/api/v1/admin/ads` | multipart: `media` (image ≤10 MB → 1080×1920 webp + 270×480 thumb in S3 `ads/`), `name`, `linkUrl` (required), `ctaText` (≤30, empty = no ribbon), `active`, `startAt`, `endAt` (ISO date/time or empty), `segments` (comma-separated keys), `utmCampaign`. Video files are not accepted here — videos use upload-url + JSON (below). `ctaText` is accepted but unused since 2026-10-06 (ribbon removed). |
| PUT | `/api/v1/admin/ads/:id` | Same fields, all optional; a new `media` replaces the image. |
| POST | `/api/v1/admin/ads/upload-url` | `{ kind: "video"\|"poster", size }` → `{ uploadUrl, key, contentType, fileUrl }`: 10-minute signed S3 PUT. Video: `video/mp4` ≤ 20 MB; poster: `image/jpeg` ≤ 2 MB. The browser PUTs the file with that Content-Type (and exact size). |
| POST / PUT | `/api/v1/admin/ads[/:id]` (JSON) | Video ads: JSON body with the usual fields plus `videoKey` and `posterKey` from upload-url. Both objects are verified in S3 (type, size) before the ad is saved; `mediaType` becomes `video`, `thumbUrl` the poster. |
| DELETE | `/api/v1/admin/ads/:id` | Removes the ad; its stats are kept (history/billing); S3 files stay. |
| GET | `/api/v1/admin/ads/stats` | `?from=&to=` (YYYY-MM-DD, default last 30 days) `&ad=<id>` optional. Returns `daily` (per ad per day), `byAd`, `bySegment`, each with impressions, clicks, CTR. |

Models: `Ad`, `AdSettings` (one document, key `global`), `AdStat` (unique per ad + day +
segment). Smoke test: `node scripts/ads-smoke.js` from `apps/backend` with the server
running — creates, reads, counts and then removes a ZZTEST ad, restoring settings.

## Push notifications (feature/notifications, 2026-10-08)

Sent through Expo's push service (Google FCM for Android). Phones are anonymous: only an
Expo push token is stored. Every notification goes to every enabled phone and lands on a
section, optionally one article in it.

**Public (mobile app)**

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/push/config` | `{ askAfterHours, askAfterSwipes, notNowDays, laterMinDays, laterMaxDays, ask: { title, body, yes, no }, reminder: { title, body, turnOn, notNow, later } }` — when and how the app asks. Cached 5 min. |
| POST | `/api/v1/push/register` | `{ token, platform?, appVersion? }` — token must look like `ExponentPushToken[…]`. Upsert; re-enables a disabled phone. |
| POST | `/api/v1/push/unregister` | `{ token }` — reader turned notifications off in the app. |
| POST | `/api/v1/push/opened` | `{ notificationId, token }` — counted once per phone. |
| GET | `/api/v1/push/tick?key=…` | Runs the scheduler (due sends + receipts). Only when `PUSH_CRON_SECRET` (≥ 16 chars) is set and matches; otherwise 404. For an outside cron while the server sleeps. |

The three POSTs need **no token** (exempted from the admin gate in `server.js`) and are
limited to 30 requests/min per IP.

**Admin (Bearer token required on every route)**

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/admin/push/summary` | `{ reachable, sentLast24h, scheduled }` — `sentLast24h` counts notifications that reached at least one phone (status `sent`/`sending`); a `failed` one (no phone accepted it) is not counted. |
| GET / PUT | `/api/v1/admin/push/settings` | Fields as in `/config`; any subset on PUT. `askAfterHours` 0–720, `askAfterSwipes` 0–1000, `notNowDays` 1–90, `laterMinDays`/`laterMaxDays` 7–365 (max ≥ min). |
| GET | `/api/v1/admin/push` | History, newest first (200): title, body, segment, itemId, itemTitle, status (`scheduled`/`sending`/`sent`/`failed`/`cancelled`), scheduledAt, sentAt, counts `{ targeted, accepted, failed, delivered, opened }`. |
| POST | `/api/v1/admin/push` | `{ title ≤ 65, body ≤ 240, segment, itemId?, scheduledAt? (ISO with zone, ≥ 1 min ahead) }`. No `scheduledAt` = send now (201 at once; delivery continues). `itemId` must exist in that section. |
| POST | `/api/v1/admin/push/:id/cancel` | Scheduled only (409 otherwise). |

Counts: *accepted* = Expo took it; *delivered* = Expo's receipt (checked ~15 min later)
confirms hand-over to Google; *opened* = readers who tapped it. Phones Expo reports as
`DeviceNotRegistered` are disabled automatically. Smoke test: `node scripts/push-smoke.js`
(refuses to send if real phones are registered).

## Known drift

`POST /api/auth/login` is the live route, documented above, and DECIDED
(2026-08-30): it stays outside `/api/v1`. PLAN §5 has been corrected to match.
