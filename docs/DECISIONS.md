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
