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
