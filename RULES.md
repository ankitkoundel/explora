# RULES.md — Explora Engineering Constitution

> These rules are permanent and apply to every AI model and every human who works on this
> project, in every session. If a rule conflicts with a request, raise the conflict before
> proceeding. PLAN.md defines WHAT we build; this file defines HOW.

---

## A. Process rules

- **R1 — Read first.** Read PLAN.md and RULES.md fully before writing or editing any code.
  Check CHANGELOG.md for the latest state. Never rely on memory of a previous session.
- **R2 — One phase at a time.** Follow the phase order in PLAN.md §7. Do not jump ahead,
  even if asked casually, without explicitly flagging that it breaks the sequence.
- **R3 — Propose, confirm, execute.** For any change touching more than one file or any
  destructive action (delete, rename, migration), state the plan in plain language and get
  the owner's confirmation first.
- **R4 — Small steps, working state.** Every session must end with the project in a runnable
  state. Never leave the codebase half-migrated across a session boundary without a note in
  CHANGELOG.md describing exactly where it stands.
- **R5a — One step per message.** When guiding the owner through any hands-on
  procedure (installs, verification tours, migrations), give ONE step per
  message and wait for confirmation before the next. The owner has explicitly
  set this working style; multi-step walls of instructions are a rule violation.
- **R5 — Plain language.** The owner is not a programmer. Explain every change in
  non-technical terms: what it does, why it matters, how to verify it. Provide exact
  copy-paste commands for anything the owner must run.
- **R6 — Document as you go.** Every meaningful change gets a CHANGELOG.md entry
  (date, what, why, phase/finding IDs). Architecture choices get a short entry in
  docs/DECISIONS.md (what was decided, alternatives, why).

## B. Architecture rules

- **R7 — No duplication across segments.** Segments are configuration, not code. It is
  forbidden to create a segment-specific controller, model file, route file, admin manager
  page, or mobile screen. New segment = new registry entry. If a segment genuinely needs
  unique behavior, extend the engine with a config option or a renderer-map entry.
- **R8 — The API contract is law.** All endpoints follow PLAN.md §5: `/api/v1`, single
  response envelope, documented in docs/API.md. Any endpoint change updates docs/API.md in
  the same commit. Clients must never guess URLs, retry around server bugs, or parse
  multiple response shapes — if a client "needs" that, fix the backend instead.
- **R9 — Decoupled layers.** Backend, admin, and mobile communicate ONLY through the HTTP
  API. Shared constants (segment keys, endpoint paths) live in `packages/shared` — never
  copy-pasted. Route files contain routing only; business logic lives in
  controllers/services (no logic-in-routes like the old bulkUploadRoutes.js).
- **R10 — Configuration over hardcoding.** No URLs, ports, bucket names, credentials, or
  feature flags in source code. Everything comes from environment variables, with every
  variable listed in the relevant `.env.example` with a comment.

## C. Performance rules (the app's identity)

- **R11 — Speed is a feature; protect it.** Do not add a dependency, request, or render
  step to the mobile hot path (startup → first feed paint → scroll) without stating its
  cost. Prefer removing work over adding clever work.
- **R12 — Database discipline.** Every query pattern must be served by an index (verify
  with `.explain()` when adding one). Public list endpoints: `.lean()`, field projection,
  cursor pagination, no full counts. No regex search — text indexes only.
- **R13 — Payload discipline.** Images: WebP via the shared pipeline, served through the
  CDN, sized for the client. API responses: only fields the client uses; compression on;
  cache headers on public GETs. Lists capped (max limit 100 admin, 20 app).

## D. Git & safety rules

- **R14 — Commit and push every session.** Descriptive messages
  (`phase2: replace news manager with generic ContentManager (F3)`). Work directly on
  `main` is acceptable while the owner is the only user; switch to branches + PRs when
  anyone else joins.
- **R15 — Never commit secrets.** No `.env`, tokens, keys, or connection strings in git —
  ever, including in examples, comments, or CHANGELOG. `.gitignore` must always cover
  `.env*` (except `.env.example`), `node_modules/`, build output, and OS junk.
- **R16 — No destructive surprises.** Never delete data, drop collections, or remove S3
  objects outside the documented app flows. Any migration touching stored data requires:
  a written plan, owner confirmation, and a stated rollback path.
- **R17 — Security is non-negotiable.** All admin/mutating endpoints require auth. All
  input is validated (zod) before use. Rate limiting and helmet stay enabled. Dependencies:
  prefer well-maintained, mainstream packages; no unmaintained or obscure ones.

## E. Quality rules

- **R18 — Structured logging only.** Use the leveled logger (pino). No `console.log`, no
  emoji logs, no logging on module load. Log level from `LOG_LEVEL` env; production defaults
  to `info`; request bodies and secrets are never logged.
- **R19 — Errors are handled, not swallowed.** One central Express error handler produces
  the error envelope. No empty `catch {}`. Client-side: every fetch shows a user-visible
  failure state, not a silent blank screen.
- **R20 — Tests for the engine.** The generic content engine (registry validation, model
  factory, controller behaviors, auth middleware) must have automated tests. Bug fixes to
  the engine add a regression test in the same commit. UI test coverage is desirable, not
  mandatory, for now.
- **R21 — Consistency.** JavaScript (not TypeScript) until the owner decides otherwise —
  flag TypeScript as a recommended future decision, don't unilaterally convert. One
  formatting standard (Prettier defaults) across the repo. File names: camelCase for JS
  modules, PascalCase for React components.
- **R22 — Keep the good parts.** The audited codebase already does several things right
  (PLAN.md §4 "Already good"). Preserve those behaviors through every refactor; if a
  refactor would lose one, flag it.

---

*Last updated: 2026-07-06 (initial version, written from the full codebase audit).*
