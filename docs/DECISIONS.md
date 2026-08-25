# Architecture Decision Records

## ADR-001 (2026-07-06): Monorepo with npm workspaces; mobile app installs standalone
- **Decision:** One repo, npm workspaces for `apps/backend`, `apps/admin`,
  `packages/shared`. `apps/mobile` is inside the repo but NOT a workspace — it runs
  its own `npm install` in its folder.
- **Why:** React Native/Expo dependency hoisting in workspaces is a common source of
  hard-to-debug build errors. Keeping the mobile app's node_modules self-contained
  preserves the owner's known-working setup exactly. Expo has automatic monorepo
  support we can adopt later if sharing code with `packages/shared` demands it.
- **Alternatives:** full workspace (riskier now), separate repos (harder to keep in sync).

## ADR-002 (2026-07-06): Keep MongoDB collections and S3 layout unchanged through Phase 2
- The generic content engine maps onto the existing collection names; no data
  migration. Rollback = redeploy previous code.

## ADR-003 (2026-07-06): JavaScript, not TypeScript, for now
- Owner is non-technical; TS adds a build and learning barrier. Revisit after Phase 4.
  (Mobile keeps tsconfig.json because Expo tooling expects it; source stays JS.)

## ADR-004 (2026-08-13): Categories for ALL segments
- Owner decision. Category is a first-class optional field on every content
  type (required for top10), stored as the Category NAME string. Existing docs
  uncategorized until tagged via the admin. Alternative rejected: top10-only.

## ADR-005 (2026-08-14): Admin migrated CRA -> Vite during 2C
- react-scripts was unmaintained and slow (60s starts). Vite 6: ~0.5s dev start,
  ~10s prod build. Env var renamed REACT_APP_API_BASE -> VITE_API_BASE. JSX must
  live in .jsx files (SegmentsContext renamed).

## ADR-006 (2026-08-14): /api/v1/admin is fully private, GETs included
- The Phase 1 global gate protects writes only (correct for public reads).
  Found in 2C testing: admin GETs (stats, listings) were open. adminRouter now
  applies requireAuth to every method. Public reads remain public.

## ADR-007 (2026-08-25): `/api/bulk-upload` keeps its path; only its internals move
- **Decision:** bulk upload was rewritten onto the engine registry but stays mounted at
  `/api/bulk-upload/*`. It does NOT move to `/api/v1/admin/bulk-upload/:segment` as
  PLAN.md §6 originally sketched.
- **Why:** the R9 violation was business logic living in a route file, and that is fixed
  by moving it into `engine/bulkUploadService.js` regardless of the URL. Moving the URL
  additionally drags R8 with it — the response would have to become `{ ok, data }` — and
  `admin/src/pages/BulkUpload.jsx` reads six fields off a flat response and polls
  `/progress/:id`. That would have turned a backend migration into a simultaneous
  frontend rewrite, in the one file where a mistake corrupts content at scale.
- **Cost, accepted:** docs/API.md keeps a legacy-path section instead of closing it.
  A v1 move remains available later as a small, isolated, low-risk change.

## ADR-008 (2026-08-25): top10 bulk import is strict about missing points and images
- **Decision:** a top10 row missing any of its 10 points or 10 images is rejected and
  named in the error report. The legacy importer required only title + category and saved
  gaps as empty strings, reporting the row as a success.
- **Why (owner):** "at least we know at the time of upload whatever is missing and not at
  the users end." A partly-filled list is valid in the database and broken on a reader's
  phone, and because the import called it a success nothing surfaced it — it would be
  found by a reader, not by an admin. Strict also makes the two ways of adding content
  agree: the admin form already refuses partial lists.
- **Cost, accepted:** an existing spreadsheet with gaps will now have those rows rejected.
  Those rows were producing broken lists already, so this surfaces an existing problem
  rather than creating a new one.
- **Consequence:** error messages must be worth reading. They name positions
  (`missing points: 4`), never a guessed column name, since `point4` and `points4` are
  both accepted headings.
