# Regression checklist

Run this after any stage that removes, moves, or rewires backend routes.
Last run: 2026-08-25 (bulk-upload registry migration) — all items passed.
Items noted under "Known gaps" were already broken before the stage began and
are not regressions.

**How to run:** start everything with `npm run dev` from the project root, then
work down the list. Watch the backend console throughout — an unexpected `404`
or `Cannot find module` is the signal that something still points at a route
that no longer exists.

---

## Backend boot

- [ ] `npm run dev` starts all three apps with no red text
- [ ] Backend logs `routes mounted`, `server listening`, `mongodb connected`
- [ ] `http://localhost:5000/health` returns `{"ok":true,"db":"connected"}`

## Admin panel (http://localhost:3000)

- [ ] Login succeeds; bad password is rejected
- [ ] Dashboard shows real per-segment counts (not zeros, not placeholders)
- [ ] Content Manager — list loads for each of the six segments
- [ ] Content Manager — category filter narrows the list
- [ ] Content Manager — search returns matches (check Top 10 specifically;
      it had its own search bug historically)
- [ ] Edit an item, save, reopen — the change persisted
- [ ] Content Upload — upload an item with an image; it appears in the list
      with a working thumbnail
- [ ] Delete that item; it disappears from both admin and phone
- [ ] Category Manager — list loads; add and delete a test category
- [ ] Segment Manager — list loads; reorder works; enable/disable toggle works
- [ ] Segment Manager — edit a segment label and save
- [ ] Bulk Upload — import `docs/fixtures/bulk-test-believe.csv` on Believe:
      2 processed, 2 success, images on S3 (baseline; plain columns only)
- [ ] Bulk Upload — import the SAME file again: 2 processed, 0 success, both
      skipped as duplicates (registry `dedupeOn`)
- [ ] Bulk Upload — import `docs/fixtures/bulk-test-believe-longform.csv` on
      Believe: 4 processed, 3 success, 1 error reading `image is required` on
      row 4. Then check `GET /api/v1/content/believe?limit=5` shows
      `hasFullArticle: true` on "Longform Import One", `false` on Two and Three,
      the article body absent from the list, and `category` populated on all
      three (long-form + category import, closes the 2026-08-19 PLAN note)
- [ ] Bulk Upload — import `docs/fixtures/bulk-test-top10.csv` on Top 10:
      2 processed, 1 success, 1 error reading `missing points: 4` (ADR-008
      strict validation; the file also mixes `point1` and `images1` spellings
      to prove both are accepted). Re-run: row 1 becomes a duplicate, proving
      top10's two-field title+category matching
- [ ] Bulk Upload — click "Download report" after a run with failures; the CSV
      has a `status` and `reason` column against every input row
- [ ] Bulk Upload — the "Required columns" hint matches the segment: Believe
      shows `fact` (NOT `summary`), Read Bites offers `affiliateLink` but no
      `readMoreUrl`, Top 10 lists both arrays plus `category`. The hint is
      derived from @explora/shared, so a wrong value here means the shared
      registry drifted from engine/registry.js
- [ ] Backend console shows structured pino lines for the import, not raw
      console.log output

## Mobile app (Expo)

- [ ] Home / categories screen loads
- [ ] All six segments show content
- [ ] Scrolling far enough loads the next page (cursor pagination)
- [ ] Search returns results
- [ ] A label renamed in Segment Manager shows the new name on the phone
- [ ] Category filter changes what the feed shows

## Cleanup after running

- [ ] Delete any test items created during the run so they don't reach readers
      (the fixtures all prefix titles with `ZZTEST`, so they sort together in
      Content Manager — search `ZZTEST` and bulk-delete)

---

## Known gaps (pre-existing — do not treat as regressions)

These were discovered during the Stage 2D audit. Each is a feature that was
built halfway and never connected end to end. None was caused by 2D.

1. **~~Read More / full article~~ — RESOLVED 2026-08-19.** `FullArticle.jsx` reads `article.fullArticle`
   and `article.source` — fields the news schema has never had — from
   `GET /api/news/:id`, an endpoint that was never written. `NewsUploadForm.jsx`
   has a "Read More URL" input whose submit handler only calls `console.log`.
   Restoring it means adding `fullArticle` and `readMoreUrl` to the news entry
   in `engine/registry.js`; the generic admin form then renders the inputs
   automatically.

2. **~~Bookmarks don't display~~ — RESOLVED 2026-08-20.** `utils/bookmarks.js` saves correctly to device
   storage, but the "Saved" panel in `TabPager.js` is hardcoded to render
   "It's Empty Here" and never calls `getBookmarks()`.

3. **Reorder Content is a mock.** The admin page drags four hardcoded fake
   headlines and shows a success toast without calling any API.

4. **Admin wording leaks to readers.** `models/SegmentControl.js` carries
   default labels such as `"News Upload"` and `"Top 10 Upload"` — admin menu
   names that `/api/v1/segments` serves straight to the phone whenever a
   segment has no saved label. A label set in Segment Manager overrides them,
   but the defaults themselves should be reworded.

5. **Login path drift.** `docs/API.md` documents `POST /api/auth/login`; PLAN.md
   §5 specifies `/api/v1/auth/login`. The live route is the former. Needs a
   decision, then one of the two documents corrected.

6. **~~Bulk Upload's "Expected columns" hint is wrong~~ — RESOLVED 2026-08-25.** Found
   and fixed the same day. `admin/src/pages/BulkUpload.jsx` builds that line from a
   hardcoded `expectedBySegment` switch — a seventh copy of segment knowledge.
   For Believe It or Not it says `title, summary, image`, but Believe has no
   `summary` field; it has `fact`. Anyone following the hint would build a
   spreadsheet that failed every row. It also cannot know about `fullArticle`,
   `readMoreUrl` or `category`, all of which now import. Fix: drive the line off
   `packages/shared` SEGMENTS instead of the switch.

7. **~~Duplicates are counted but never displayed~~ — RESOLVED 2026-08-25.** The import response carries a
   `duplicates` count and the report marks each such row, but `BulkUpload.jsx`
   renders only Processed / Success / Errors. A re-import therefore reads
   "Processed 2, Success 0, Errors 0", which is accurate and tells the admin
   nothing about why nothing imported.

8. **The admin API client gives up after 60 seconds.** `admin/src/api/client.js`
   sets `timeout: 60000`. A large import — roughly 40+ rows, each needing an
   image fetched — outruns that, so the browser reports a failure while the
   server carries on and completes the job correctly. Pre-existing; the real fix
   is the Phase 4 background-job move (F11), since the same limit also makes
   local disk temp files and reports unsuitable for more than one server.
