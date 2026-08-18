# Regression checklist

Run this after any stage that removes, moves, or rewires backend routes.
Last run: 2026-08-18 (Stage 2D) — all items passed except those noted under
"Known gaps", which were already broken before the stage began.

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
- [ ] Bulk Upload — import a small CSV; rows land in the right segment with
      images uploaded to S3 (`docs/fixtures/bulk-test-believe.csv` is a
      two-row Believe file kept for this purpose)

## Mobile app (Expo)

- [ ] Home / categories screen loads
- [ ] All six segments show content
- [ ] Scrolling far enough loads the next page (cursor pagination)
- [ ] Search returns results
- [ ] A label renamed in Segment Manager shows the new name on the phone
- [ ] Category filter changes what the feed shows

## Cleanup after running

- [ ] Delete any test items created during the run so they don't reach readers

---

## Known gaps (pre-existing — do not treat as regressions)

These were discovered during the Stage 2D audit. Each is a feature that was
built halfway and never connected end to end. None was caused by 2D.

1. **Read More / full article.** `FullArticle.jsx` reads `article.fullArticle`
   and `article.source` — fields the news schema has never had — from
   `GET /api/news/:id`, an endpoint that was never written. `NewsUploadForm.jsx`
   has a "Read More URL" input whose submit handler only calls `console.log`.
   Restoring it means adding `fullArticle` and `readMoreUrl` to the news entry
   in `engine/registry.js`; the generic admin form then renders the inputs
   automatically.

2. **Bookmarks don't display.** `utils/bookmarks.js` saves correctly to device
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
