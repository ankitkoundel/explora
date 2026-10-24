# PLAN.md — Explora Master Plan

> **STATUS (2026-08-25):** Phase 0 ✅ · Phase 1 ✅ · Phase 2 ✅ (2A–2D ✅) · Navigation audit ✅ · Read More ✅ · Preload loop ✅ · Filter indicator ✅ · Bookmarks ✅ · Bulk upload on the registry ✅ · Admin bulk page on shared registry ✅ · Mobile zero-loading Layers 1–2 ✅ (ADR-009: disk hydration + boot warm-up; empty-flash, dead skeleton, white overlay and filter-blind preloads all fixed). Perf instrumentation ✅ + windowed pager rendering ✅ (20-item segment mounts 447–539ms → 129–161ms, measured). Perf dashboard Stage 1 ✅ (recorder banked; UI deferred to launch prep, ADR-011). Zero-loading Layer 4 ✅ — micro-thumbnails shipped end to end (ADR-010 implemented, 86/86 images thumbed, backfill idempotent). Diagonal-swipe steal mitigated via gestureBus (watch-item: REGRESSION 10 — escalation path recorded if it recurs). Zero-loading Layer 3 ✅ (ADR-012: dim + touch-block, survives remounts, late-response race fixed, SLOW_API_MS dev tool added) — THE ZERO-LOADING PLAN (ADR-009) IS COMPLETE, all four layers shipped. Offline state ✅ (REGRESSION 9 resolved 2026-08-29). Shared-registry collapse ✅ (ADR-013: generated from engine/registry.js, predev hooks, --check proof — the 2026-08-19 known-duplication note is retired). Indexes ✅ (filtered-feed tiebreaker + registry-driven dedupe index; sync-indexes.js reconciles and detects drift). Login-path drift decided ✅ · Cache headers ✅ (30s lists / 120s details / 60s meta, SWR windows, admin never cached) — **PHASE 3 COMPLETE. SDK 57 MERGED 2026-08-31. DIAGONAL-SWIPE STEAL FIXED 2026-09-08 (ADR-015; the phone now runs the QuickRead EAS development build — Expo Go cannot run the app).** Launch prep, in this order:
  1. ✅ **Expo SDK 53 → 57 upgrade — MERGED 2026-08-31** (branch `sdk-57-upgrade`,
     rollback anchor tag `pre-sdk57`). Full regression sweep passed; perf comparison on
     the same device: every metric improved (heavy-segment mounts −33% to −52%, cold
     start −12% and now served from disk) on a slower connection than the baseline.
     Original scheduling note kept below for the record.
  1a. (record) **Expo SDK 53 → 57 upgrade** — scheduled verbally on 2026-08-14 (day one: the
     SDK-53 Expo Go bridge was installed precisely because the project had fallen four
     versions behind) and OMITTED from this document until 2026-08-30, caught by the
     owner's memory, not the docs. Why it is necessary, verified 2026-08-30: Expo Go
     only supports the latest SDK — the SDK-53 download the dev workflow depends on is
     a courtesy artifact that can disappear; EAS's backward compatibility for old SDKs
     is "longer, but not forever", with public reports (May 2026) of even SDK 54 being
     refused in places; and Google Play's target-API requirements will age SDK 53 out
     regardless. Goes FIRST because release-build measurements must measure the stack
     that ships. Sizing: a real multi-session job — four majors, and expo-image /
     pager-view / AsyncStorage all move underneath — but the regression checklist and
     perf instruments make it verifiable end to end.
  2. Perf dashboard UI (ADR-011, design in tools/perf-dashboard/README.md) — owner
     decision 2026-09-18: build it ONLY IF the measurement in 3 needs it
  3. Release-build measurement runs on real connections (on SDK 57) — also the only
     place the airplane-mode cold start can be verified (impossible in Expo Go)
  4. Full regression sweep, days before readers arrive
  5. ~~Watch-item 10 only if the diagonal swipe recurs~~ → it recurred; see the
     post-merge queue

**WHAT IS LEFT BEFORE LAUNCH = SESSION B (owner decision 2026-09-18).** The post-merge
queue A–F is finished. Launch prep is now one session: release build → measurement on
real connections → full regression sweep. The perf dashboard UI is built only if that
measurement needs it. Google sign-in / reader accounts are NOT on the pre-launch path
(moved to after launch — see the decisions below). Also carried into Session B: the
bulk-fixture image move to our own S3 bucket (it needs images uploaded first).
Also before Session B: section-swipe stickiness (REGRESSION 16) — step 1 (cards built
once) DONE 2026-09-23; step 2 (neighbour sections mounted, tab-bar highlight decoupled)
DONE 2026-09-24; step 3 (re-measure on the release build) is part of Session B.

**PLAY COMPLIANCE + NEWS CONTENT (owner, 2026-10-14/15, branch `feature/play-compliance`).**
The app is FROZEN for content planning (owner): content ideas work inside the existing
fields and card design. One exception, approved by the owner: what Google Play's news
rules and the News format need — exact date on every News card, full summary on the card
(fit-to-card), smaller Read More, About / Privacy / Contact links in the profile sheet,
News upload limits (title 70, summary 700 characters). Built 2026-10-15 (CHANGELOG, ADR-016).
Still to do before the Play submission:
  - ~~Write and publish the About, Privacy policy and Contact pages~~ — DONE 2026-10-16:
    live at https://ninjainnovators.com/quickread/{about,privacy,contact} (the addresses in
    `apps/mobile/src/config/links.js`), opened from the app's About QuickRead links on the
    phone. QuickRead stays "a product of Ninja Innovations Private Limited" (owner
    decision, after weighing an unbranded GitHub-hosted option). Contact
    info@ninjainnovators.com; the Gurugram address is shown on Privacy and Contact. Keep
    the Privacy Policy in step with the app: any change to what the app collects or
    sends updates that page in the same round.
  - Play Console news-app declaration (same contact URL as in the app).
  - News must be refreshed at least every 30 days once published (Play rule).
  - Editorial rulebook (one document, runs in one go with any AI; writer, independent
    checker and an automatic check; owner approves). Sections planned one per round,
    News first.

**CATEGORIES + LAUNCH (owner, 2026-10-15/16, branch `feature/category-tiles`).** Second
approved app exception: 12 categories for all sections with whole pictures, admin edit +
reorder, pastel selected tile (ADR-017); launch opens straight on the reader's section,
reader's section built first (ADR-018). Built 2026-10-16. Still to do:
  - Check a notification tap with the new launch (REGRESSION 28 d) before merging.
  - Measure the launch on a release build (`[BOOT]` lines are development-only; use the
    perf recorder or a stopwatch) before any further launch tuning.
  - Update the editorial rulebook's category list to the 12 (project doc).
  - Later: reorder categories from real filter usage.

**DRAFTS + GO-LIVE ORDER (owner, 2026-10-18; ADR-019).** Every article is saved as a
draft and goes live only when switched on in Manage; pictures optional on save, required
to go live; the reader feed is ordered by go-live time. Backend + admin only, no app
change. Same commit: dark-mode black flash fixed (loading placeholder + notification
cover always light). Built 2026-10-18. Still to do:
  - Notifications page article search: show live articles only (today it lists drafts;
    the server refuses one with a clear message).
  - Rulebook / starter prompt: the import CSV may leave the picture column empty;
    pictures are added in Manage before publishing. Base-set order: articles put live
    together ("Publish selected") share one go-live time and keep their upload order
    (CSV oldest first = newest story on top); one by one, put them live oldest first.
  - Later idea (not decided): scheduled go-live (a time on a draft).
  - DONE 2026-10-24: drag-and-drop pictures in Manage (file or another tab); a failed
    picture link in bulk import no longer fails the row (REGRESSION 31).
  - DONE 2026-10-24: editorial process v3.3 (frozen) + HOW-TO-RUN in docs/editorial;
    pictures stay manual (the CSV's image column is empty).
  - NEXT: "Check file" in Bulk Upload (code checks every countable rule before upload;
    rulebook section 11C), before the backlog runs at full speed.
  - Open question (owner): should News keep "seen cards go to the back" on refresh, or
    always show newest first?

**POST-MERGE QUEUE (from the 2026-08-31 sweep), in suggested order:**
  A. ~~**Diagonal-swipe steal**~~ — DONE 2026-09-08 (ADR-015). Native patch-package
     patch on pager-view's `NestedScrollableHost.kt`: horizontal parent may claim only
     when |dx| > 1.7·|dy| at the first slop crossing, latched per gesture. Verified by
     feel + paging log on the first EAS development build. Standing rule: re-run the
     REGRESSION "Nested-pager gesture" block on every pager-view/SDK bump.
  B. ~~**Layer 3 follow-up pair**~~ — DONE 2026-09-09. Stale + failed fetch now
     drops the stale cards → offline state (verified); `needsOffscreenAlphaCompositing`
     on the dimmed container (applied, not visually confirmed — see CHANGELOG).
     REGRESSION 12.
  C. ~~**Bottom bar closes the profile sheet**~~ — DONE 2026-09-09. `goHome` and the
     bottom-bar search handler (`goCategories`) clear `profileOpen`. REGRESSION 11.
  D. ~~**Pull-to-refresh without remounting the pager**~~ — DONE 2026-09-14. Slots
     keyed by position, cards by article id; no `key` bump, no blink. Refresh now
     refetches everywhere; outside News the fetched page is shuffled and the shuffled
     order is cached (fresh list that sticks). REGRESSION 14.
  E. ~~**Load-more stickiness**~~ — CLOSED 2026-09-18, no code. Measured on device:
     no dt spike at the load-more boundary (baseline in REGRESSION 13). Reopen only
     if a fresh log shows one.
  F. ~~**Admin 60s timeout (gap 8)**~~ — STOPGAP DONE 2026-09-21: the admin client's
     timeout is raised from 60 s to 5 min (`admin/src/api/client.js`). Seen live during
     the sweep: 46s of legitimate image retries tripped it while the server finished
     correctly. This buys headroom only; the real fix stays the Phase 4 background-job
     move (F11). REGRESSION 8.

**PRODUCT DECISIONS — ALL DECIDED BY THE OWNER (recorded 2026-09-18; nothing pending).
Analysis on record in CHANGELOG 2026-08-31. Do not reopen these without the owner asking:**
  - Pull-to-refresh on non-news segments — DECIDED and DONE 2026-09-14: re-fetch THEN
    shuffle, and the shuffled order is the one cached (queue item D). News stays
    newest-first.
  - Push notifications — DECIDED 2026-10-08, built on branch feature/notifications
    (4 sessions: backend, admin, app, Firebase + build):
    - Who: everyone who allows notifications. Version 1 is manual only.
    - Where: each notification lands on a section, optionally a specific article.
    - When: send now, or schedule for a date and time.
    - Limits: none automatic; the admin shows "sent in the last 24 hours" (owner keeps
      it minimal); a warning, not a block, for sends between 10 pm and 8 am IST.
    - Permission flow (owner's chronology): (1) after install nothing can be sent;
      (2) at 24 h with the app OR 50 swipes, whichever first, our card "Get breaking
      news first? 🐒 / Allow notifications and we'll tell you when a big story breaks.
      Only the big ones, never the noise." [Yes, notify me] [Not now]; (3) "Yes" →
      Android's own dialog; (4) "Allow" → anonymous token registered; (5) every
      notification reaches the phone, tap lands where chosen — on the article's CARD
      (owner, 2026-10-10: not the full-article page). "Not now" → asked again in
      7 days. Readers who block (Android "Don't allow", or later in phone settings) get
      "Notifications are off 🐒 / Turn them on and we'll tell you when a big story
      breaks. Only the big ones, never the noise." [Turn on → phone settings] [Not now
      = 7 days] [Ask me in a few months = random 90–180 days]. No "Don't ask again"
      label (it would not be true). All wording and intervals editable in the admin.
    - Counts per notification: targeted, accepted, delivered, opened.
    - MERGED to `main` (d56ee53); preview build verified on mobile data
      against Render 2026-10-12. Registration and switch-off now retry by themselves
      when the server is asleep or the phone is offline (branch
      `fix/push-register-retry`, 2026-10-12, REGRESSION 24). Still recommended: the
      paid Render plan (no sleep — scheduled notifications on time, first calls never
      lost).
  - Hide-seen system — SUPERSEDED 2026-10-02 by the owner: not hidden but "seen goes to
    the back", with a caught-up toast; built and verified 2026-10-03 (CHANGELOG,
    REGRESSION 18). Original note kept below for history.
  - (2026-09-18) Hide-seen system — DECIDED: stays OFF at launch. (The storage utility and
    SEEN_ENABLED switch exist but nothing consumes them since the v1 rebuild — a light
    switch wired to no bulb. Rewiring needs the exhaustion case designed — recycle
    oldest-seen, never blank — and content volume to justify it.)
  - Reader accounts / Google sign-in — DECIDED: AFTER launch. The development build it
    needed now exists; the remaining cost is Play paperwork (privacy policy + in-app
    account deletion). Removed from the pre-launch path. Phone/OTP still later and only
    if demand shows (per-SMS cost, India DLT registration, SMS-pumping abuse defence).
  - Admin Content Manager category filter — DECIDED: LATER, once content is past a few
    hundred items.
  - Reorder Content admin page — DECIDED: DELETE the mock, do not build it. An honest
    absence beats a fake button. DONE 2026-09-21 (REGRESSION 3).
  - Admin 60 s timeout — DECIDED: stopgap raise to 5 min now, real fix in Phase 4
    (F11). DONE 2026-09-21 (queue item F above).
  - Refresh-freshness for bulk fixtures: point the fixtures at our own S3 URLs to make
    the bulk section outage-proof. DEFERRED to Session B (2026-09-21): all three
    fixture files use picsum.photos addresses, and no suitable images sit in our
    bucket yet under known addresses — so it needs uploads first, not just URL edits. (keep-content-on-filter-change; micro-thumbnail placeholders per ADR-010), then indexes/caching and the shared-registry duplication.
> Project path: C:\Users\ankit\Desktop\Explora · App name: QuickRead (owner-confirmed).
> Companion docs: CHANGELOG.md (session log), docs/API.md (live v1 contract),
> docs/AUDIT-2026-08.md (deep audit + speed plan + capacity targets 10k/1L).
>
> **Read this first.** This document is the single source of truth for the Explora project.
> It is written so that ANY AI model or human developer can continue the work without prior
> context. If you are an AI assistant reading this: read PLAN.md and RULES.md completely
> before writing or changing any code. Follow RULES.md at all times.

---

## 1. What Explora is

Explora is a **fast, lightweight content-discovery mobile app**. Users swipe through short,
snackable content organized into "segments":

| Segment key    | Content type                          |
|----------------|---------------------------------------|
| `news`         | Short news cards (title, summary, image) |
| `top10`        | Top-10 lists (10 items, each with image) |
| `movie-minute` | One-minute movie summaries            |
| `read-bites`   | Bite-sized book summaries             |
| `believe`      | "Believe It or Not" facts             |
| `tell-me-why`  | Explainers ("why does X happen")      |

Segments can be enabled/disabled and reordered from the admin panel without an app update
(driven by the `SegmentControl` collection).

**Product priorities (in order, from the owner):**
1. **Speed and lightness** — instant startup, no lag, small payloads. This is the identity of the app.
2. **Easy navigation** — swipe between segments, minimal taps.
3. **Scalability** — must eventually serve millions of users without degradation.
4. New features come only after the foundation is solid.

**Owner context:** The project owner is not a programmer. Explanations must be plain-language.
Every deliverable must include exact copy-paste commands. Never assume the owner can
"just fix" something in code.

---

## 2. System components

```
┌─────────────┐     HTTPS/JSON      ┌──────────────┐      ┌──────────┐
│  Mobile App │ ──────────────────▶ │   Backend    │ ───▶ │ MongoDB  │
│ (Expo / RN) │                     │ (Node/Express)│      └──────────┘
└─────────────┘                     │              │      ┌──────────┐
┌─────────────┐                     │              │ ───▶ │  AWS S3  │
│ Admin Panel │ ──────────────────▶ │              │      │ (images) │
│  (React)    │     HTTPS/JSON      └──────────────┘      └──────────┘
└─────────────┘
```

- **Backend**: Node.js + Express + Mongoose (MongoDB). Images resized with Sharp to WebP
  (480×270, q80) and uploaded to S3.
- **Admin**: React (react-router) single-page app for content CRUD, bulk upload (CSV/JSON),
  segment toggles and reordering, category management.
- **App**: Expo / React Native. Horizontal pager across segments, infinite lists per segment,
  search, bookmarks, "seen" tracking, image CDN URL rewriting, performance HUD in dev.

---

## 3. Target repository structure (monorepo)

Everything lives in ONE repository named `explora`, subdivided as follows.
This is the structure all future work must converge to:

```
explora/
├── PLAN.md                  ← this file
├── RULES.md                 ← engineering constitution (read before coding)
├── README.md                ← quickstart for humans
├── CHANGELOG.md             ← human-readable log of every meaningful change
├── .gitignore
├── package.json             ← workspace root (npm workspaces)
├── docs/
│   ├── API.md               ← the API contract (section 5 below seeds it)
│   ├── DECISIONS.md         ← architecture decision records (ADRs)
│   └── RUNBOOK.md           ← how to deploy, roll back, debug production
├── apps/
│   ├── backend/             ← Express API      (was "Explora backend")
│   │   ├── src/
│   │   │   ├── config/      ← env loading, db connection
│   │   │   ├── content/     ← THE generic content engine (see section 6)
│   │   │   ├── segments/    ← segment registry: one small config file per segment
│   │   │   ├── middleware/  ← auth, validation, upload, rate limit, errors
│   │   │   ├── services/    ← s3.js, imagePipeline.js, cache.js
│   │   │   └── server.js
│   │   ├── tests/
│   │   ├── .env.example
│   │   └── package.json
│   ├── admin/               ← React admin panel (was "Explora Admin", WITHOUT its stray server/)
│   │   ├── src/
│   │   │   ├── api/         ← single API client (no hardcoded URLs anywhere else)
│   │   │   ├── components/
│   │   │   ├── features/    ← generic ContentManager + generic UploadForm
│   │   │   └── pages/
│   │   ├── .env.example
│   │   └── package.json
│   └── mobile/              ← Expo app         (was "Explora App", WITHOUT the unused app/ template)
│       ├── src/
│       │   ├── api/
│       │   ├── components/
│       │   ├── screens/
│       │   ├── hooks/
│       │   ├── theme/
│       │   └── utils/
│       ├── assets/
│       ├── App.js
│       ├── app.config.js
│       └── package.json
└── packages/
    └── shared/              ← constants shared by all three (segment keys, API paths, types)
        └── package.json
```

**Deletions confirmed during the 2026-07 audit (do these during migration):**
- `Explora Admin/server/` — obsolete duplicate backend. Delete entirely.
- `Explora Admin/src/components/NewsEditModal.jsx` — empty file. Delete.
- `Explora backend/config/db.js` — empty file. Delete (connection lives in config/).
- `Explora App/app/` — unused expo-router template ("Welcome!" demo screens). Delete.
- `Explora Admin/src/logo.png.png` — rename to `logo.png`, move to assets.
- `Explora Admin/src/App.test.js`, `setupTests.js`, `reportWebVitals.js` — CRA leftovers; delete or replace with real tests.

---

## 4. Full audit findings (2026-07-06)

These are the problems that exist in the codebase as uploaded. Each phase in section 7
resolves specific findings. IDs are referenced throughout.

### Critical
- **F1 (resolved with owner's real manifests, not reconstruction) — No dependency manifests.** Zero `package.json` files anywhere. Project cannot be
  installed or run. Dependencies must be reconstructed (list in section 8).
- **F2 — No authentication.** Every admin endpoint (upload, edit, delete, bulk-delete) is
  publicly callable. Anyone with the server URL can wipe all content.
- **F3 — Six-way code duplication.** Controllers, models, routes, admin managers, admin
  upload forms, and mobile screens are each duplicated ~6× per segment with tiny variations.
  Bug fixes don't propagate. This is the main decoupling target.
- **F4 — No API contract.** Response shapes differ per endpoint. The mobile app compensates
  with defensive hacks: races 3 guessed category URLs (`useSegments.js: fetchCategories`),
  retries on HTTP 500 when a search param is present, and parses 4 possible response shapes.
  These hacks cost time on every request and hide real bugs.

### Scalability blockers
- **F5 — Regex search** (`title`/`summary` regex in list endpoints) cannot use indexes;
  full collection scan per search. Replace with MongoDB text index (or Atlas Search later).
- **F6 — Offset pagination** (`skip`) degrades linearly with collection size. Replace with
  cursor (`createdAt`/`_id`-based) pagination for the mobile feed; offset is acceptable for
  the admin panel short-term.
- **F7 — `countDocuments` on every list call** — expensive full count per request. Only the
  admin needs totals; the app needs `hasMore` only.
- **F8 — In-memory progress store** (`utils/progressStore.js`) breaks with >1 server
  instance. Move to Redis (or MongoDB TTL collection) when scaling out.
- **F9 — No caching, no compression.** Add `compression` middleware, `Cache-Control`/ETag
  headers on list endpoints, CDN (CloudFront) in front of S3 images, Redis for hot lists later.
- **F10 — Sequential S3 deletes in loops** (bulk delete) — slow; batch with
  `DeleteObjectsCommand`.
- **F11 — Bulk upload writes temp files to local disk** — breaks on read-only/ephemeral
  hosts; stream instead.

### Bugs and hygiene
- **F12 — Deprecated Mongoose options** (`useNewUrlParser`, `useUnifiedTopology`) — remove.
- **F13 — Hardcoded `http://localhost:5000`** in ~18 admin files. Centralize into one API
  client reading `VITE_API_BASE` (or equivalent) env var.
- **F14 — Empty `config/db.js`** yet may be imported; dead file.
- **F15 — Duplicate backend inside admin** (`Explora Admin/server/`) with conflicting
  `/api/news` implementation (local-disk uploads vs S3). Confusing and dangerous. Delete.
- **F16 — Unused expo-router template** (`app/(tabs)/…`) conflicts conceptually with the
  real `App.js` entry. Delete.
- **F17 — Console noise**: emoji `console.log` on module load and per request throughout the
  backend. Replace with a leveled logger (pino) gated by `LOG_LEVEL`.
- **F18 — No input validation** on request bodies/params. Add `zod` validation middleware.
- **F19 — CORS wide open** (`app.use(cors())`). Restrict to admin origin; app traffic doesn't
  need CORS (native).
- **F20 — Identity mismatch**: mobile `app.config.js` says name/slug `QuickRead`, project is
  Explora. Owner must decide the public app name; config updated accordingly.
- **F21 — No health endpoint** at the server level (`/health`) for load balancers.
- **F22 — Top10 search excluded client-side** (`withoutSearch` for top10) — a patch around a
  backend bug; fix the backend, remove the patch.
- **F23 — `limit=100` cap on lists but no global rate limit** — add `express-rate-limit`.
- **F24 — Multer 10 MB image limit but no dimension/type sanity checks beyond mimetype** —
  Sharp already normalizes; keep, but reject absurd dimensions early.

### Already good (preserve these)
- WebP conversion at 480×270 q80 via Sharp — keep.
- `.lean()` on read queries — keep.
- Escaped regex input (no ReDoS via user input) — keep the escaping pattern.
- Sort field allowlist — keep.
- Mobile: font preloading, skeleton loaders, image CDN rewriting (`imageUrl.js`),
  perf HUD, offscreen page limit tuning — keep all.

---

## 5. The API contract (v1)

All endpoints live under `/api/v1`. Every response uses ONE envelope:

```jsonc
// Success
{ "ok": true, "data": <payload>, "meta": { /* pagination etc, optional */ } }
// Failure
{ "ok": false, "error": { "code": "STRING_CODE", "message": "Human readable" } }
```

### Public (mobile app) endpoints — no auth, cacheable
```
GET /api/v1/segments                     → enabled segments, ordered
GET /api/v1/categories                   → ordered category list
GET /api/v1/content/:segment             → cursor-paginated list
      ?limit=20&cursor=<opaque>&q=<search>&category=<key>
      meta: { nextCursor: string|null, hasMore: boolean }
GET /api/v1/content/:segment/:id         → single item
GET /health                              → { ok: true } (for load balancers)
```

### Admin endpoints — require auth (Bearer JWT)
```
POST   /api/auth/login                   → { token }   (decided 2026-08-30: stays OUTSIDE /api/v1 — see below)
POST   /api/v1/admin/content/:segment            (multipart) create
PUT    /api/v1/admin/content/:segment/:id        (multipart) update
DELETE /api/v1/admin/content/:segment/:id
POST   /api/v1/admin/content/:segment/bulk-delete   { ids: [] }
POST   /api/bulk-upload/:segment                    CSV/JSON import (path kept — ADR-007)
GET    /api/v1/admin/content/:segment            offset-paginated with total
PUT    /api/v1/admin/segments/:key/toggle        { enabled }
POST   /api/v1/admin/segments/reorder            { keys: [] }
CRUD   /api/v1/admin/categories
```

`:segment` is validated against the segment registry; unknown segments → 404
`{ code: "UNKNOWN_SEGMENT" }`.

**Rule:** the mobile app and admin must contain ZERO endpoint guessing, retry-on-500 hacks,
or multi-shape response parsing. If a client needs a workaround, the backend contract is
broken — fix the backend.

---

## 6. The generic content engine (decoupling design)

The heart of the refactor. Instead of 6 copies of everything, ONE engine + per-segment config.

```js
// apps/backend/src/segments/registry.js  (shape, illustrative)
module.exports = {
  news: {
    label: "News",
    fields: {
      title:   { type: "string", required: true, maxLength: 200, searchable: true },
      summary: { type: "string", required: true, maxLength: 1000, searchable: true },
    },
    images: { image: { width: 480, height: 270 } },
  },
  top10: {
    label: "Top 10",
    fields: { title: { type: "string", required: true, searchable: true } },
    items:  { count: 10, fields: { name: {...}, blurb: {...} }, image: { width: 480, height: 270 } },
  },
  // ... believe, tell-me-why, read-bites, movie-minute
};
```

From the registry, the engine derives:
- **One Mongoose model factory** → collection per segment, schema from `fields`,
  text index on `searchable` fields, index on `createdAt`.
- **One controller** implementing list (cursor + offset), get, create, update, delete,
  bulk-delete — behavior driven by config.
- **One router** mounted as `/api/v1/content/:segment` and `/api/v1/admin/content/:segment`.
- **One image pipeline** (Sharp → WebP → S3, batched deletes).
- **Admin:** one `<ContentManager segment="news"/>` and one `<UploadForm segment="news"/>`
  that render columns/fields from a shared registry mirror in `packages/shared`.
- **Mobile:** one `<SegmentScreen segmentKey="news"/>`; per-segment card variations live in
  a card-renderer map, not separate screens.

Adding a future segment = adding one registry entry (+ optional custom card renderer).
No new controllers, routes, models, managers, or screens.

Migration note: existing MongoDB collections and S3 objects are kept as-is; the model
factory maps to the existing collection names so **no data migration is required** for
phase 2.

---

## 7. Roadmap — phases with acceptance criteria

Work strictly in order. Do not start a phase until the previous one's acceptance criteria
pass. One phase ≈ one or a few focused sessions.

### ✅ Phase 0 — Resurrect & baseline (fixes F1, F12, F14, F21) — DONE 2026-08-11
- Create monorepo structure (section 3), move code, delete dead files (section 3 deletions).
- Write all `package.json` files with pinned dependencies (section 8).
- `.env.example` for backend + admin + mobile; `.gitignore`; README quickstart.
- Backend boots against a MongoDB connection string; `/health` returns ok.
- Initialize git, first commit, push to GitHub (section 9).
- **Accept when:** a fresh clone + `npm install` + documented commands start all three apps.

### ✅ Phase 1 — Security & contract foundation — DONE 2026-08-13 (see CHANGELOG)
- Add auth: single admin user (env-configured credentials → bcrypt hash), JWT login,
  auth middleware on all `/admin` routes.
- Introduce `/api/v1` envelope + central error handler + zod validation + rate limiting +
  helmet + compression + pino logger. Restrict CORS to the admin origin.
- Admin: one API client module with env-based base URL and token handling; remove all 18
  hardcoded URLs.
- **Accept when:** unauthenticated admin calls return 401; all responses use the envelope;
  admin works end-to-end via the single client.

### Phase 2 — Decouple: the content engine (fixes F3, F4, F22)
**COMPLETE. Executed as four stages: 2A backend engine ✅ · 2B mobile→v1 ✅ · 2C admin
rebuild (Vite + generic manager) ✅ · 2D legacy-route removal ✅ (2026-08-18).**
Owner decision implemented: categories for ALL segments. Extra scope delivered
early: cursor pagination + batched S3 deletes (originally Phase 3 items).
- Build registry + model factory + generic controller/router per section 6.
- Keep legacy routes mounted temporarily, marked deprecated, until clients migrate.
- Migrate admin to generic `ContentManager`/`UploadForm`.
- Migrate mobile to `/api/v1`; DELETE the endpoint-race, retry-on-500, multi-shape parsing,
  and top10 `withoutSearch` hacks.
- Remove legacy routes.
- **Accepted 2026-08-18:** all 6 segments CRUD + display correctly through the generic
  engine; `grep` finds no per-segment controller/manager/screen duplicates; mobile API
  layer has zero fallback hacks. 15 legacy backend files deleted in 2D (42 → 27 JS files).
  Three admin-only legacy route families survive by design (`/api/segment`, `/api/category`,
  `/api/bulk-upload`). The six guarded `models/` wrappers were deleted on 2026-08-25 once
  bulk upload — their last importer — moved onto the registry. `/api/bulk-upload` keeps
  its path deliberately (ADR-007); only its internals were legacy, and they no longer are.

### Phase 3 — Speed & scale, round 1 (fixes F5, F6, F7, F9-partial, F10)
- Text indexes on searchable fields; `createdAt` indexes; switch app feed to cursor
  pagination; drop `countDocuments` from public lists.
- `Cache-Control` + ETag on public GETs. Batched S3 deletes.
- Mobile polish: verify FlatList tuning (`getItemLayout`, `windowSize`,
  `removeClippedSubviews`), expo-image caching, prefetch next page at 60% scroll.
- Measure and record in CHANGELOG: cold start, first-feed-paint, search latency.
- **DONE 2026-08-25 — bulk upload moved onto the engine registry.** Logic now lives in
  `engine/bulkUploadService.js`; the route file is routing only. The six `models/`
  wrappers are deleted. The 2026-08-19 note below is closed: `fullArticle` and
  `readMoreUrl` import correctly and `hasFullArticle` is set by the same `applyFlags` the
  admin write path uses, because both now share `engine/docBuilder.js`. The enabling fix
  was case-insensitive column matching — the CSV parser lowercases headers, so a literal
  match against camelCase registry names would have silently imported nothing while
  reporting success. `/api/bulk-upload` keeps its path by decision (ADR-007), so the
  "legacy family" half of this item is deliberately NOT done.
  Side effect worth knowing: `category` now imports on all six segments. The legacy
  builders copied it for top10 only, so every previous bulk import on the other five
  landed uncategorised even when the spreadsheet had the column.
- Three follow-ups this work surfaced (detail in docs/REGRESSION.md "Known gaps" 6–8).
  Two are DONE 2026-08-25: the admin's "Expected columns" hint (hardcoded AND wrong for
  Believe — it offered `summary` for a segment whose field is `fact`) and the invisible
  `duplicates` count are both fixed, the hint now derived from @explora/shared. A third
  bug was found while fixing them and is also done: the progress counter printed the total
  twice, so it read "2/2" from the first poll regardless of progress.
  STILL OPEN (stopgap applied 2026-09-21: timeout raised 60 s → 5 min): the admin API
  client's timeout can still be outrun by a large enough import even though the server
  completes it. Belongs with the Phase 4 background-job move (F11), since the
  same constraint makes local-disk temp files and reports unsuitable for more than one
  server instance.
- **Collapse the field-definition duplication.** Field shapes now live in BOTH
  `engine/registry.js` and `packages/shared`, and adding a field means editing both —
  this bit during Read More. Options: serve the registry from an endpoint the admin
  reads at boot, or generate the shared file from the registry at build time.
- **Half-built features found during the 2D audit** (full detail in `docs/REGRESSION.md`
  "Known gaps" — each has one working half and one missing half, none caused by 2D):
  - ~~**Read More / full article**~~ ✅ **DONE 2026-08-19** (see CHANGELOG). Both an
    in-app body and an external link, on all segments except top10. Introduced three
    general mechanisms in the registry — `detailOnly` (keeps long bodies out of feed
    lists), derived boolean `flag`s (lets a list report that a body exists without
    carrying it), and per-segment `readerShowsSummary`. New `ArticleReader` overlay on
    mobile; admin edit modal hydrates via a new `adminGetOne` endpoint.
    Leftover: `readerShowsSummary` is registry-only. The owner wants it controllable
    from Segment Manager — that needs the field on `SegmentControl`, exposure in
    `/api/v1/segments`, and a segment-settings cache on mobile, since `ArticleReader`
    sits three layers below where segments are fetched. Same plumbing would serve any
    future per-segment reader setting.
  - ~~**`FullArticle.jsx` / `NewsUploadForm.jsx` are now dead**~~ — DELETED 2026-10-12
    with the admin makeover (`feature/admin-ui`), together with the mock
    `pages/Categories.jsx` and the `/categories` and `/article/:id` routes.
  - ~~**Bookmarks don't display**~~ ✅ **DONE 2026-08-20** (see CHANGELOG). Owner's
    design: saved articles are a browsable MODE, not a list — a "Saved" tile on the
    Categories page switches every segment to bookmarks-only, same cards and swipe.
    `savedMode` is a separate flag stripped from all API calls by `apiParams()` (never a
    `category` sentinel), read via the new, deliberately tiny `FeedModeContext` — which is
    also the plumbing the admin-controlled `readerShowsSummary` needs when that gets
    built. Not persisted across restarts, by design. Fixed on the way: `SegmentPager` had
    no empty state, so ANY zero-result feed showed a loading skeleton forever.
    Known caveat, recorded: bookmarks are snapshots — an article edited or deleted in the
    admin still shows its saved version. Expect this to be reported as a bug one day.
  - **~~Reorder Content is a mock~~ — DELETED 2026-09-21 (owner decision).** Page, route
    and sidebar entry removed. Segment ORDER is unaffected — that lives in Segment
    Manager and is real.
  - **~~Admin wording reaches readers~~ — FIXED 2026-09-21.** The `"...Upload"` defaults
    in `models/SegmentControl.js` are now plain section names.
  - **~~Login path drift~~ — DECIDED 2026-08-30: `/api/auth/login` stays.** This
    document originally specified `/api/v1/auth/login` as part of the everything-to-v1
    vision; the route was never moved and the owner declined to move it — the admin
    login is personal-use, and renaming the app's most security-sensitive path (rate
    limiter attached, sole door to the admin) to improve a label nobody sees is the
    ADR-007 argument again. §5 above now shows the real path. Revisit only if a public
    API or second client ever appears.
    Decide, then correct whichever document is wrong.
- ~~**Navigation audit**~~ ✅ **DONE 2026-08-19** (see CHANGELOG). Back button now walks a
  ladder and exits only from the first segment; segment and filter persist across restarts
  (`last:segment` stores the KEY, not a page number — usage reordering made the old index
  unsafe); the conflicting swipe responder on Categories is gone; "All" is a real control
  with a visible active state. Two items remain, below.
- ~~**Filter indicator on the feed**~~ ✅ **DONE 2026-08-20** (see CHANGELOG). A coloured
  pill above the home button, shown only while filtering, with a tappable × to clear. Also
  fixed a regression found while building it: the home button had never actually cleared
  the filter despite that being decided during the audit — it was only implemented in the
  back ladder. A filter is now visible while reading and escapable three ways (×, home,
  back).
  Colours are derived from a category's POSITION in the admin-ordered list, not stored.
  If categories are ever reordered, pill colours shift with them — acceptable, but worth
  knowing before anyone reports it as a bug.
- ~~**Preload render loop**~~ ✅ **DONE 2026-08-20** (see CHANGELOG). Cause was
  `onPageScroll` firing `preloadSegment` on every animation frame of a swipe; now guarded
  by a ref to once per neighbour per gesture. Fixing it exposed a cold-start race that had
  been present since 2B: `preloadSegment` and `fetchFirstPage` share a dedupe key but
  returned different shapes, so whichever lost the race got `undefined`. Both now return
  the same shape, with a guard and a written contract.
- **Card list renders twice per segment mount** — `Image chosen` prints for every card
  twice, ~100 ms apart. Harmless today (images are cached, so the second pass is
  near-instant) but it means something upstream changes identity right after mount. Same
  family as the preload loop; likely an unstable prop or dependency in `SegmentPager` →
  screen → `ItemCard`. Worth a look while the logs are still readable.
- **Accept when:** search uses an index (verified with `.explain()`), feed p95 < 150 ms at
  10k docs/segment (local benchmark), no client-visible regressions.

### Phase 4 — Production deployment (fixes F8, F11, F20; enables real users)
- **KEEP-AWAKE (2026-10-13):** cron-job.org pings `/health` every 10 min so the free
  Render server never sleeps (CHANGELOG 2026-10-12 admin makeover entry). A bridge, not
  the fix: paid plan before real readers.
- **STARTED 2026-09-25:** backend live on Render (free tier) at
  https://explora-backend-qqhu.onrender.com; Atlas + S3 unchanged; release build
  profiles point at it; `docs/RUNBOOK.md` is real. Still open in this phase: Render paid
  plan (owner decision pending, Render vs AWS Lightsail), admin hosting, Sentry, uptime,
  Atlas backups, Node version pin, Redis/TTL progress store, streaming bulk upload.
- **Store-ready sequence (owner decision 2026-09-24, everything else in reserve):**
  release build → Session B measurement + sweep → Play Console paperwork → internal
  track → production. Pre-launch content cleanup: delete ZZTEST/sample/numeric test items.
- Owner decision: final app name (Explora vs QuickRead) → configs updated.
- Deploy backend (Render/Railway/Fly.io to start), MongoDB Atlas, S3 + CloudFront CDN for
  images; admin to Vercel/Netlify; mobile via EAS builds.
- Progress store → Redis or Mongo TTL collection. Bulk upload streams (no local temp files).
- Uptime monitoring + error tracking (Sentry) + `docs/RUNBOOK.md`.
- **Accept when:** app on a real phone loads production content over the internet; a
  deliberate error appears in Sentry; runbook covers deploy + rollback.

### Phase 5 — Scale hardening (for the "millions" goal — do when traffic justifies)
- Redis cache for hot lists; horizontal scaling (2+ instances behind a load balancer,
  stateless verified); Atlas Search if search demand grows; load test (k6) to a stated
  target (e.g., 2,000 RPS on feed endpoints); autoscaling.
- **Accept when:** load-test report checked into `docs/` meets the stated target.

### Phase 6 — New features (only after 0–4 complete)
Backlog (owner to prioritize later): push notifications, user accounts/sync for bookmarks,
offline reading, analytics dashboard in admin, scheduled publishing, dark mode polish,
localization.

---

## 8. Dependency reconstruction (for Phase 0)

Derived from imports found in the audit. Pin exact versions at install time and commit
lockfiles.

- **backend**: express, mongoose, cors, dotenv, multer, sharp, uuid,
  @aws-sdk/client-s3, @aws-sdk/lib-storage, csv-parser, axios;
  add in Phase 1: helmet, compression, express-rate-limit, zod, jsonwebtoken, bcryptjs, pino.
  Dev: nodemon, vitest or jest, supertest.
- **admin**: react, react-dom, react-router-dom, axios. Recommend migrating the CRA-era
  setup to **Vite** in Phase 0 (faster, modern, simpler env handling).
- **mobile**: expo (SDK — use latest stable at execution time), react-native, axios,
  expo-constants, expo-font, @expo/vector-icons, expo-image, react-native-pager-view,
  @react-native-async-storage/async-storage (bookmarks/seen/usage utils imply it —
  verify imports during migration).

---

## 9. GitHub setup (Phase 0, owner + AI together)

1. Owner creates a free account at github.com (if none) and creates a **private** repository
   named `explora` (no README/gitignore — we push ours).
2. Owner creates a Personal Access Token: GitHub → Settings → Developer settings →
   Personal access tokens → Fine-grained → repo access to `explora` → contents: read/write.
3. In the project root:
   ```bash
   git init
   git add .
   git commit -m "Phase 0: monorepo baseline"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/explora.git
   git push -u origin main   # paste the token when asked for a password
   ```
4. From then on, every session ends with a commit + push (see RULES.md R14).
5. Never commit `.env` files or the token. `.gitignore` enforces this.

---

## 10. How to run a work session with any AI model

Copy-paste this to start any future session:

> You are working on the Explora project. Read PLAN.md and RULES.md in the repository root
> completely before doing anything. We are currently on Phase <N>. The last completed step
> is recorded in CHANGELOG.md. Follow RULES.md strictly. Propose the next concrete step,
> wait for my confirmation, then execute it. I am not a programmer — give me exact commands
> and explain in plain language.

Session end checklist (the AI must do this):
1. Update CHANGELOG.md (what changed, why, which findings/phase items it resolves).
2. Update PLAN.md if the plan itself changed (mark items ✅ done).
3. Commit and push.
4. Tell the owner, in plain language: what was done, how to verify it, and what's next.
