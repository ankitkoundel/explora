# CHANGELOG

## 2026-07-06 — Phase 0: monorepo baseline (in progress → completed this session)

**Context:** Full codebase audit performed; findings recorded as F1–F24 in PLAN.md §4.
Owner supplied the real package.json manifests, .gitignore, and env variable names
(F1 resolved with real data instead of reconstruction). Only the backend's
package-lock.json survived upload; admin/mobile lockfiles will regenerate on first
`npm install` and must then be committed.

**Done:**
- Created monorepo structure per PLAN.md §3 (apps/backend, apps/admin, apps/mobile,
  packages/shared, docs/).
- Migrated all source code from the three original folders.
- Deleted dead files: `Explora Admin/server/` (obsolete duplicate backend, F15),
  empty `NewsEditModal.jsx` and `config/db.js` (F14), unused expo-router template
  `app/` folder and its conflicting `app.json` config (F16), CRA leftovers
  (App.test.js, setupTests.js, reportWebVitals.js). Renamed `logo.png.png` →
  `src/assets/logo.png`.
- Backend fixes: added missing `uuid` dependency (was working only via transitive
  hoisting — latent bug), removed deprecated Mongoose options (F12), added `/health`
  endpoint (F21), added `npm run dev` watch script.
- Admin: removed dead server-side deps (express/cors/multer) from package.json;
  created the missing `public/index.html` (CRA requires it; wasn't in shared files).
- Created: root workspace package.json, merged .gitignore, README, .env.example ×3,
  seeded packages/shared with segment keys, docs/API.md, docs/DECISIONS.md,
  docs/RUNBOOK.md.
- Initialized git repository with initial commit.

**Owner action items:**
- Rotate AWS keys before public launch (the old .env briefly left the owner's machine).
- After first `npm install`, commit the regenerated package-lock.json files.
- Create GitHub repo + push (PLAN.md §9).
- Decide final public app name: Explora vs QuickRead (F20) — mobile app.config.js
  still says QuickRead.

**Next:** Phase 1 — auth, /api/v1 envelope, validation, single admin API client.

## 2026-08-12 — Phase 1: Security & foundations (resolves A1–A3, A8, A20 partial, A21, A23 / F2, F13, F17 partial, F18 partial, F19, F23)

**Backend:**
- Admin authentication: POST /api/auth/login (bcrypt-checked env credentials -> 12h JWT).
  ALL non-GET /api routes now require a valid token; all GET reads stay public for the app.
- helmet, compression, CORS restricted to ADMIN_ORIGINS, 1MB body limit,
  rate limiting (600/15min global, 10/15min on login), zod validation on login and
  bulk-delete (ids capped at 200 — closes a DoS vector).
- Central error handler; pino structured logger (LOG_LEVEL) used by all new code
  (legacy emoji controller logs remain until Phase 2 engine replaces them).
- Boot order: server now listens immediately and connects to MongoDB with 10s retry;
  /health reports DB state (load-balancer ready). Server fails fast with a plain
  message if JWT_SECRET / ADMIN_USERNAME / ADMIN_PASSWORD_HASH are missing.
- New deps: bcryptjs, jsonwebtoken, zod, helmet, compression, express-rate-limit, pino.
- scripts/hash-password.js added for owner password setup.
- Verified in-container: 9-case security test suite (401 paths, token issue/verify,
  oversized bulk-delete rejection, CORS allow/deny) — all passing.

**Admin panel:**
- New single API client (src/api/client.js): env-based base URL, attaches token,
  auto-redirects to /login on 401. ALL 20 hardcoded localhost:5000 call sites across
  17 files replaced; no file other than the client knows the server address (R10).
- New Login page; App.jsx gates every route behind login; Logout in sidebar.
- FullArticle fixed to use the stored S3 image URL (dead legacy /uploads path removed).
- Verified: CI-strict production build compiles clean.

**Mobile:** fallback image is now a bundled data URI (A8) — external placeholder
service dependency removed.

**Repo:** .gitattributes added (A23) — ends CRLF warning noise.

**Owner setup required (one-time):** add JWT_SECRET, ADMIN_USERNAME,
ADMIN_PASSWORD_HASH, ADMIN_ORIGINS to apps/backend/.env — see .env.example and
INSTALL-PHASE1 instructions.
