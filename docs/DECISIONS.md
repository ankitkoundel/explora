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

## ADR-009 (2026-08-25): loading is made unobservable, not better-decorated
- **Decision:** the mobile app pursues zero perceived loading via four layers: (1)
  stale-while-revalidate disk persistence of first pages; (2) boot warm-up of all visible
  segments' JSON; (3) never blanking on a filter change (queued); (4) tiny real-image
  placeholders (ADR-010, queued). Skeletons remain only for first-install and
  empty-database states.
- **Accepted trade-off (owner):** a cold-started reader briefly sees content up to a few
  hours old before the silent refresh swaps it. Instant-but-briefly-stale beats
  blank-but-fresh for a content app.
- **Bandwidth budget (owner asked; must hold on basic 3G):** preloading covers TEXT only.
  A first page is ~8–15KB raw, ~3–6KB compressed; all six segments cost 20–40KB — less
  than one photograph. Images stay visibility-driven under the existing priority ladder:
  current card, adjacent cards, current-segment warm batch, neighbour JSON, boot JSON
  sweep, disk (free). Prefetching images for all segments at boot is explicitly
  forbidden (~1.5MB+ would strangle 3G).
- **Storage:** `feedcache:v1:*` in AsyncStorage, pruned to the 12 most-recent keys
  (~100KB ceiling). Version prefix exists so an entry-shape change is a prefix bump, not
  a migration.

## ADR-010 (2026-08-25): image placeholders are micro-thumbnails, not blurhashes
- **Decision:** each processed image will get a second, tiny real rendition (~64px wide
  WebP, ~1–2KB) served as the expo-image placeholder, replaced by the full version.
  Supersedes the earlier blurhash proposal.
- **Why (owner's idea, adopted):** a 1–2KB real thumbnail arrives in tens of ms even on
  weak 3G and is RECOGNISABLY the picture — pixelated, ~20–30% clarity — where a
  30-byte hash decodes to an unrecognisable colour wash. The cost (a tiny request vs
  none) is invisible next to the 300–500ms the full hero takes on the same connection.
- **Scope when built:** imageService generates the tiny rendition wherever it already
  processes an image (admin form and bulk import inherit together); storage-vs-naming
  convention for the tiny URL is an open sub-decision; existing ~55 images need a one-off
  backfill, without which old content keeps current behaviour (no breakage, no preview).
- **IMPLEMENTED 2026-08-26.** Sub-decision resolved as STORED FIELDS (Option A), not URL
  convention — recoverability argument: an absent stored thumb costs nothing, a guessed
  URL for a missing file taxes every render forever, mostly on 3G readers. Naming rule
  lives once, in registry `thumbFields()` (`<imageField>Thumb`). Renditions: ~1/7.5
  scale, WebP q40, under `<prefix>/thumbs/<same filename>`. Phone transition: 300ms
  eased cross-dissolve — 150ms shipped first and read as a blink; under ~200ms a
  crossfade is perceived as a cut. Backfill (`scripts/backfill-thumbs.js`) is
  registry-driven and idempotent: 84 made, 0 errors, re-run reports 0 to make.

## ADR-011 (2026-08-26): perf dashboard — recorder banked now, UI deferred to launch prep
- **Decision:** Stage 1 (collector + exporter) is built and committed; the dashboard UI,
  cross-run trends and deviation engine are deferred until launch preparation. Deferred
  design recorded in tools/perf-dashboard/README.md.
- **Why:** the terminal p50/p95 summaries had just diagnosed and verified the windowing
  fix on their own, so the UI's immediate value had shrunk to convenience — while the
  queue held reader-facing work (micro-thumbnails, Layer 3, offline state, registry
  collapse). The recorder ships anyway because history only exists from the day
  recording starts, and Stage 1 was already written.
- **Zero-impact contract (owner requirement):** nothing in apps/ or packages/ imports
  from tools/; the exporter is dev-only, auto-detecting, silent on failure; deleting the
  folder must never require an app change. Enforced in code and tested by running the
  app with the collector absent.

## ADR-012 (2026-08-27): stale filter content is dimmed AND touch-blocked (Layer 3, option B)
- **Decision:** during a filter change, the previous filter's cards remain visible at
  60% opacity with pointer events disabled until the new set lands. Rejected: showing
  them untouched (option A — a reader could tap/bookmark a card believing it belongs to
  the new filter, a silent wrong action) and adding a spinner (option C — permanent
  chrome for a usually-invisible window).
- **Why:** the recoverability argument again — under B, acting on mislabeled content is
  impossible rather than unlikely, and the warm path never even paints the dim.
- **Survives remounts:** keep-previous is backed by a module-level last-shown-per-segment
  map, because the real filter flow (Categories page -> jump) remounts the target
  segment. A hook-instance-only version demonstrably failed the slow-motion test.
- **Verification tooling:** SLOW_API_MS in backend .env stretches transitions to
  observable speed on a physical device; the state must be verified with it, since fast
  networks render this entire feature invisible.

## ADR-013 (2026-08-30): packages/shared is generated from the registry, not served or maintained
- **Decision:** `packages/shared/src/index.js` is generated by
  `apps/backend/scripts/generate-shared.js` from `engine/registry.js`, regenerated
  automatically by the predev hooks. The registry gained client-only `ui` hints (labels,
  input widget, admin table columns) so the single source now includes presentation.
- **Rejected: serving the registry over an endpoint** — the option the old mirror's own
  header proposed. An endpoint makes the admin unable to render until the backend
  answers, breaks offline dev, and still requires designing a client shape; its failure
  mode is a blank admin at runtime, where generation's is a stale-but-working file. The
  recoverable failure wins, as it did for stored thumbs and strict top10.
- **Proof before overwrite:** the generator's `--check` mode deep-compares its output to
  the current file and reported MATCH against the hand-written mirror before the first
  write. It remains the drift/hand-edit detector.
- **Shape contract:** the collapse changed the file's authorship, not its shape. top10
  still lists only `title`; the array10 special case stands. Client-shape changes are
  separate, deliberate work.

## ADR-014 (2026-08-31): segment order on the phone is usage-first; admin order is the default and the tiebreaker
- **Decision (owner):** the tab strip sorts a reader's segments by their own usage
  counts, falling back to the admin's saved order for ties and for new readers. An
  admin reorder therefore sets the DEFAULT a new reader meets and never rearranges a
  UI an existing reader has grown into. Hiding a segment remains an admin call (it is
  content availability, not layout) and does propagate.
- **Why:** the admin reorder predates the usage system; the owner judged that a
  server-side change reshuffling a reader's screen without any action of theirs would
  be an unwanted change. Readers' favourites drift leftward on their own.
- **Consequence for verification:** reorders are verified via the `/api/v1/segments`
  JSON, not the tab strip on a heavily-used device — the strip is expected to differ.

## ADR-015 (2026-09-08): the diagonal-swipe steal is fixed in native code (patch-package on react-native-pager-view), not in JS
- **Decision (owner):** `apps/mobile/patches/react-native-pager-view+8.0.2.patch`
  changes `NestedScrollableHost.kt` so that, when a vertical pager sits inside a
  horizontal one, the horizontal parent may claim a gesture only if horizontal travel
  exceeds `HORIZONTAL_DOMINANCE_RATIO` (1.7 ≈ within 30° of flat) × vertical travel,
  judged once at the first slop crossing and latched for that gesture. Otherwise the
  parent stays blocked and the vertical pager keeps the touch. Android clears the
  block on finger-up. Flat swipes follow upstream's unchanged "parallel" path.
- **Why native:** upstream unblocks the parent after the first slop crossing in every
  case, and Android's paging list then claims on horizontal distance alone — no angle
  test. Five JS-side approaches (RNGH waitFor/blocksExternalGesture, one-sided
  simultaneousWithExternalGesture, manualActivation, PanResponder ownership,
  freeze-on-claim via setScrollEnabled) were measured dead on device: every one lost
  the arbitration by 1–26ms because the decision is made in native code before JS
  can act. Recorded permanently in CHANGELOG 2026-09-02; branch `gesture-experiments`
  holds the logs. Do not retry variants of these.
- **Rejected: Strategy B (harden the commit — fling velocity / snap distance).** Those
  constants live in androidx ViewPager2/RecyclerView, not in pager-view, so it is not a
  small patch; and it changes feel (stolen gestures would still start, then snap back).
- **Owner constraints honoured:** Instagram-grade feel, finger-follow on both axes, no
  snap-on-release recognition, no tab-tap-only navigation, no UI/UX change.
- **Consequences:** (1) the app needs an EAS development build; Expo Go cannot run it.
  (2) `patch-package` runs from `postinstall`; a pager-view or SDK bump can make the
  patch fail to apply — the install will error loudly, and the Kotlin file must be
  re-read and the patch re-derived. (3) k is a compiled constant: every change is a
  cloud rebuild, so it was chosen from measured thumb data (flat swipes 0–20°,
  complaint zone 30–45°) rather than tuned blind. (4) Verification was by feel plus
  the paging log (long vertical runs with zero stray segment changes; rapid horizontal
  hops all landing), not by an angle-count instrument — REGRESSION watch-item 10 is
  therefore "fixed, re-verify on every pager-view/SDK bump", not closed forever.

## ADR-016 (2026-10-15): News cards fit their whole summary; News text limits are refused, never cut
- **Decision (owner):** a News card shows its FULL summary on one screen on every phone.
  The card measures its text and adapts only when needed: shorter picture first, then
  slightly smaller text (two steps), then — last resort — the summary is cut with "…" and
  shown in full at the top of the Read More page. Phone text scaling is honoured up to
  1.3×. The title is at most 2 lines. The upload side backs it up: News title ≤ 70
  characters, summary ≤ 700 (rulebook: 60–100 words), and over-length text is REFUSED
  with a clear message (registry flag `strictLength`), never trimmed.
- **Why:** the summary is the news for most readers; the old 3-line cut hid most of it,
  and Read More never repeats the summary (2026-08-19 rule), so the rest was lost
  everywhere. A word limit alone cannot guarantee the fit — the space depends on the
  phone and the reader's text size — so the card adapts, and the limit keeps the
  adaptation small. Silent trimming was rejected for News: a summary chopped mid-word is
  worse than a refused save, which the editor can fix.
- **Rejected:** a fixed word limit with no fitting (fails on small phones / large text);
  a scrolling card (fights the vertical card swipe); hiding the image (the image is part
  of the card design, frozen).
- **Constraint learned:** a style-less wrapper `View` used only for measuring must carry
  `collapsable={false}` — Android's renderer otherwise folds it away and it never reports
  its size (the first build of this fitted nothing).
- **Scope:** News only. Other sections keep the 3-line cut and trimming until their own
  content round.

## ADR-017 (2026-10-16): one category list for every section; categories are edited by name, ordered by the admin
- **Decision (owner):** 12 single-word categories shared by ALL sections (Entertainment,
  Sports, Politics, Technology, Business, Health, Science, Travel, Food, History, Nature,
  Culture), in an order the admin sets by drag and "Save order". Category pictures are
  transparent illustrations, kept whole. Categories can be renamed and given a new
  picture without deleting them.
- **Why:** readers filter by topic, not by section, so one list serves every section
  (e.g. Top 10 Health). The order on the phone was never controlled (database order);
  the first four tiles are the only ones seen without scrolling, so the admin must
  decide them. Cropping to a 16:9 strip cut illustrations in half.
- **Rename moves the articles:** articles store the category's NAME (registry, since
  2026-08-13), not its id. A rename therefore updates every article with the old name,
  in all sections, in the same request. Switching articles to category ids was rejected
  for now: it touches every section's data, the bulk importer and the feed filter, for a
  rename that is rare.
- **Order lives in one function** (`Category.ordered()`), used by the admin and the
  phone, so the two can never disagree. Colour on the phone follows the position, so a
  reorder also changes colours — accepted.
- **Rejected:** per-section category lists (owner: categories are for all sections);
  ordering by name or by creation (no control over the first screen).

## ADR-018 (2026-10-16): launch creates the pager on the reader's section; the reader's section is built first
- **Decision (owner):** the swipe pager is created only once the app knows the reader's
  last section, already on that page. At launch the reader's section is built and shown
  first; its neighbours start building on the very next frame.
- **Why:** drawing the pager early showed Categories and then a slide on every launch,
  and the launch logs showed the "move to page N" command could be dropped when it
  arrived before the pages (wrong section opened). Creating the pager on the right page
  removes the command entirely. Building one section first cuts the white time at
  launch by roughly a third to a half on the test build.
- **Trade-off accepted:** for under a second after launch (test build; shorter on a
  release build) a swipe may meet a neighbour that is still being built — the
  REGRESSION 16 "sticky swipe", for that instant only. Owner's stress test: never seen.
  Revert with `LAUNCH_ONE_SECTION_FIRST = false` (all three built before the first
  screen, as from 2026-09-23).
- **Working rule recorded with it (owner):** a fix must not undo or weaken something
  built deliberately earlier; when it touches a past decision, name it and ask first.
  (A version that delayed neighbour building by 300 ms was withdrawn for this reason.)
- **Measured, not assumed:** `[BOOT]` timing lines (development builds only). The real
  launch time must be measured on a release build before further tuning.

## ADR-019 (2026-10-18): every article is a draft until switched on; pictures are needed to go live, not to save; the feed is ordered by go-live time
- **Decision (owner):** every new article, from the Add form or Bulk Upload, in every
  section, is saved as a draft (`published: false`) that readers never see. The admin
  puts it live with a switch (one article) or "Publish selected" (many), and can take it
  out the same way.
- **Pictures:** a picture is no longer needed to SAVE an article (stories are written
  first, pictures arranged after); it is needed to go LIVE. The publish switch refuses
  an article without its picture (Top 10: all ten) and says why. This replaces the
  registry's `image.required` (save-time) with `requiredToPublish` (publish-time) — the
  rule is kept, only the moment it is checked moved. Top 10's ten points stay strict on
  save (ADR-008 unchanged for points).
- **Order:** the reader feed is ordered by `liveAt`, the moment an article FIRST went
  live, not by upload time (owner). Switching an article off and on again keeps its first
  `liveAt`, so a correction does not bump it to the top as if it were new.
- **Why the check is on the server, not the phone:** the app has no design for a card
  without a picture and should never need one; refusing at the switch means a reader can
  never be shown one, whatever the admin does.
- **Readers:** list, search and single-article requests return live articles only. A
  notification may only point at a live article.

