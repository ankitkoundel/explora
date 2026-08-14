# Explora API

**Status after Stage 2A (2026-08-13):** the `/api/v1` contract below is LIVE and is
the only API new code may target (RULES R8). Legacy endpoints remain mounted for
the current mobile app and admin panel until stages 2B/2C migrate them; legacy is
removed in stage 2D. Every endpoint change updates this file in the same commit.

## Envelope (every v1 response)

```jsonc
// success
{ "ok": true, "data": <payload>, "meta": { /* optional */ } }
// failure
{ "ok": false, "error": { "code": "STRING_CODE", "message": "Human readable" } }
```

Error codes in use: `UNKNOWN_SEGMENT`, `NOT_FOUND`, `BAD_ID`, `BAD_QUERY`,
`BAD_CURSOR`, `VALIDATION`, `UPLOAD` (bad/oversized image),
`INTERNAL`. Auth failures come from the global gate as
`{ error, code: NO_TOKEN | BAD_TOKEN | TOKEN_EXPIRED }` with HTTP 401.

## Segments

`:segment` = news | movie-minute | read-bites | believe | tell-me-why | top10
(defined in `engine/registry.js` — the single source of truth).

Per-segment content fields:
- news / movie-minute: `title, summary, image`
- read-bites: `title, summary, affiliateLink?, image`
- believe: `title, fact, image`
- tell-me-why: `question, answer, image`
- top10: `title, points[10], images[10], category (required)`
- ALL segments additionally carry `category` (optional string, "" = uncategorized),
  `createdAt`, `updatedAt`. Items are returned with `id` (string).

## Public endpoints (no auth — the mobile app's surface)

```
GET /api/v1/segments
  -> data: [{ key, label, position }]           (enabled, ordered)

GET /api/v1/categories
  -> data: [{ id, name, image, position }]

GET /api/v1/content/:segment
  ?limit=1..20 (default 20) &cursor=<opaque> &q=<search> &category=<name|ALL>
  -> data: { items: [...] }, meta: { nextCursor: string|null, hasMore: bool }
  Cursor pagination (createdAt+_id). NEVER counts documents. Search matches the
  segment's searchable fields (works for top10 too — legacy A11 bug absent here).

GET /api/v1/content/:segment/:id
  -> data: item

GET /health   -> { ok, db }   (outside /api/v1; unchanged)
```

## Admin endpoints (Bearer JWT — global gate requires token on all non-GET /api)

```
GET    /api/v1/admin/content/:segment
         ?page&limit(<=100)&q&category&sort(createdAt|updatedAt|title)&order
         -> data: { items }, meta: { page, limit, total, totalPages }
POST   /api/v1/admin/content/:segment            multipart: fields + image file
PUT    /api/v1/admin/content/:segment/:id        multipart: partial fields, optional new image
DELETE /api/v1/admin/content/:segment/:id        (deletes S3 images too, batched)
POST   /api/v1/admin/content/:segment/bulk-delete   { ids: [1..200] }
POST   /api/auth/login                           { username, password } -> { token }
```

top10 on v1 (since 2C): create/update use multipart fields `title`, `category`,
`points` (JSON array of 10 strings) and files `image0..image9` (all 10 required
on create; any subset replaces slots on update). `USE_LEGACY` no longer exists.

Also since 2C:
- `GET /api/v1/admin/stats` -> data: { total, perSegment, categories,
  uncategorizedPerSegment } (real dashboard numbers, audit A9)
- EVERYTHING under /api/v1/admin requires the Bearer token, GETs included.

## Legacy endpoints (deprecated — do not build against)

Per segment: `GET /api/<segment>/list`, `POST /upload`, `PUT /:id`, `DELETE /:id`,
`POST /bulk-delete`; plus `/api/segment/*`, `/api/category/*`, `/api/bulk-upload/*`.
Removal scheduled: stage 2D, after mobile (2B) and admin (2C) migrate.
