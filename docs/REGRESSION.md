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
- [ ] Sidebar has NO "Reorder Content" entry, and typing
      `http://localhost:3000/reorder` by hand lands on the Dashboard (the mock
      page was deleted 2026-09-21 — known gap 3)
- [ ] Content Manager — list loads for each of the six segments
- [ ] ~~Content Manager — category filter narrows the list~~ CORRECTED 2026-08-31:
      no such control exists in the rebuilt admin (category is a table column and
      an edit-form field only). Adding one is an optional post-merge feature.
- [ ] Content Manager — search returns matches (check Top 10 specifically;
      it had its own search bug historically)
- [ ] Edit an item, save, reopen — the change persisted
- [ ] Content Upload — upload an item with an image; it appears in the list
      with a working thumbnail
- [ ] Content Upload — SWITCHING sections: under Uploads click Tell Me Why?,
      then Top 10 (no refresh in between). The Top 10 form with its 10 point
      rows appears — not a blank page. Then click News: the News form appears
      and the browser console shows no red "uncontrolled input" warning
      (known gap 15, fixed 2026-09-21)
- [ ] Delete that item; it disappears from both admin and phone
- [ ] Category Manager — list loads; add and delete a test category; edit (rename and
      new picture) and drag-reorder + Save order work — REGRESSION 27
- [ ] Segment Manager — list loads; reorder works (press Save Order — the pale
      button means saved); enable/disable toggle works. VERIFY REORDER via
      `http://localhost:5000/api/v1/segments` (positions in the JSON), NOT the
      phone's tab strip: the phone sorts by the reader's own usage first and
      uses admin order only as the tiebreaker (ADR-014). Disabled segments DO
      disappear from the phone; labels DO propagate.
- [ ] Segment Manager — edit a segment label and save
- [ ] Segment names read as SECTION names everywhere (News, Top 10, Movie
      Minute, Read Bites, Believe It or Not, Tell Me Why?) — never "... Upload".
      Check three places: Segment Manager, `http://localhost:5000/api/v1/segments`
      (the `label` values), and the phone's tab bar. If one still says
      "... Upload", that is a label SAVED in the database (it wins over the
      default) — rename it in Segment Manager; the code default is not at fault
      (known gap 4)
- [ ] NOTE (2026-08-31): the fixtures download images from an external web host;
      when that host is down (522/503) rows fail honestly after 4 retries and
      the 46s of retrying used to trip the admin's 60s timeout (known gap 8 —
      raised to 5 min on 2026-09-21, so a slow host now shows honest row
      failures instead of a false "failed" for the whole import). A fixture
      pointing at our own S3 URLs would make this section outage-proof:
      DEFERRED to Session B — it needs images uploaded to the bucket first.
- [ ] Bulk Upload — import `docs/fixtures/bulk-test-believe.csv` on Believe:
      2 processed, 2 success, images on S3 (baseline; plain columns only)
- [ ] Bulk Upload — import the SAME file again: 2 processed, 0 success, both
      skipped as duplicates (registry `dedupeOn`)
- [ ] Bulk Upload — import `docs/fixtures/bulk-test-believe-longform.csv` on
      Believe. SINCE 2026-10-18 (drafts): 4 processed, 4 success, 0 errors; the
      report says row 4 "Saved as draft (picture still needed)" (it has no image).
      Before drafts the expectation was: 3 success, 1 error reading `image is required` on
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

## Mobile app (QuickRead development build — Expo Go cannot run the app since ADR-015)

- [ ] Home / categories screen loads
- [ ] All six segments show content
- [ ] Scrolling far enough loads the next page (cursor pagination)
- [ ] Search returns results
- [ ] A label renamed in Segment Manager shows the new name on the phone
- [ ] Category filter changes what the feed shows

## Mobile: loading & smoothness (added 2026-08-25)

- [ ] Cold start (second run onward): content visible in ~1s or less, straight from
      disk, no skeleton, then silently refreshes
- [ ] RELEASE BUILD ONLY — airplane mode + kill + reopen: last session's content
      shows from disk. IMPOSSIBLE in Expo Go: the app's code is downloaded from
      the PC at every open, so airplane mode yields Expo Go's own "failed to
      download remote update" screen before our app runs. Expo Go variant: the
      offline-state section (airplane mode WHILE the app is running).
- [ ] Pull-to-refresh: content stays visible throughout — NO white sheet (the old
      overlay is deleted; a white flash here is a regression)
- [ ] Swipe deep enough to trigger loadMore: no white flash mid-scroll (same overlay)
- [ ] One second after cold open, swipe across ALL segments including far ones: no
      skeleton anywhere (boot warm-up)
- [ ] With a category filter active, segment swipes stay instant after a beat
      (preloads must pass the filter — a miss here means the filter param
      regression returned)
- [ ] Saved mode shows CURRENT bookmarks (never a disk/memory copy); un-save an
      item, revisit, it is gone
- [ ] Genuinely empty filtered category still shows its empty message — and only
      after loading has actually settled
- [ ] Swipe deeply and quickly through News (20 items): every page arrives
      already filled — a blank page that pops in means the render window
      regressed
- [ ] Dev build: `[Perf] data <segment> memory-mount` for News/Tell Me Why stays
      well under ~200ms on a warm cache (was 447–539ms before windowing; a
      return to that range means every card is mounting again)

## Nested-pager gesture (ADR-015, added 2026-09-08)

- [ ] `npm install` in `apps/mobile` prints `patch-package … Applying patches …
      react-native-pager-view@8.0.2 ✔` (a failed apply is a hard error — stop)
- [ ] In News, 20 vertical swipes leaning 30–45° off straight-down: cards move,
      segment never changes (0 steals)
- [ ] 20 normal short fast horizontal flicks, both directions: every one changes
      segment (0 failures) — this is the "is k too strict" check
- [ ] Vertical swipes still follow the finger (no snap-on-release feel)
- [ ] Rapid horizontal hop across all six segments and back lands every time

## Cache headers (added 2026-08-30)

- [ ] Browser devtools on `GET /api/v1/content/believe?limit=3`: response
      carries `Cache-Control: public, max-age=30, stale-while-revalidate=60`
      and an `Etag`
- [ ] Any `/api/v1/admin/*` response carries NO Cache-Control header — a
      cached admin response means an edit could show stale truth

## Indexes (added 2026-08-30)

- [ ] `node apps/backend/scripts/sync-indexes.js --dry` reports 0 to drop and
      0 to create on every segment — anything else means the code's index
      declarations and the live database have drifted apart

## Shared registry generation (ADR-013, added 2026-08-30)

- [ ] `npm run dev` prints the two `[generate-shared]` lines BEFORE anything
      else boots (the predev hook fires)
- [ ] `node apps/backend/scripts/generate-shared.js --check` reports MATCH —
      a MISMATCH means someone hand-edited the generated file or the registry
      changed without a regeneration
- [ ] `packages/shared/src/index.js` begins with the GENERATED / DO NOT EDIT
      header

## Offline state (REGRESSION 9 fix, added 2026-08-29)

- [ ] Airplane mode + a never-visited filter key: "Can't connect" with Try
      again — NOT "No articles in this section" (the two empties must never
      swap costumes)
- [ ] Try again while offline fails honestly; after reconnecting it loads
- [ ] Airplane mode + already-viewed segments: disk content shows with NO
      error banner or interruption
- [ ] A genuinely empty filter (online) keeps its ordinary message, no retry
      button
- [ ] Saved mode offline: bookmarks render normally

## Filter changes — Layer 3 (ADR-012, added 2026-08-27)

Run these with SLOW_API_MS=1500 in apps/backend/.env (remove it afterwards) —
on a fast network this entire feature is invisible, which is its success state
but makes unthrottled verification meaningless.

- [ ] Browse a segment, go to Categories, apply a filter: the segment shows its
      PREVIOUS cards dimmed and touch-dead, then the filtered set — never a
      skeleton (a skeleton here means the last-shown map regressed)
- [ ] During the dim, taps do nothing (pointer events disabled)
- [ ] Rapid-fire two or three filters inside the delay window: what lands
      belongs to the LAST tap (late-response guard)
- [ ] A filter with no content in that segment: dim, then the empty message
- [ ] Clearing the filter via the pill's × behaves the same way
- [ ] Saved mode never shows stale/dimmed content — bookmarks re-read fresh
- [ ] The only remaining skeleton: a segment never viewed on this INSTALL —
      observable only after a fresh install or cleared storage; on a phone with
      any history the fallback ladder (disk, warm-up, last-shown) makes it
      unreachable, which is the success state
- [ ] SLOW_API_MS removed from .env afterwards; the startup warning is gone

## Micro-thumbnails (ADR-010, added 2026-08-26)

- [ ] Upload a new item with an image via admin: the API response for that item
      carries BOTH `image` and `imageThumb`, the thumb URL containing
      `/thumbs/` and sharing the full image's filename
- [ ] Bulk import a fixture: imported rows carry `imageThumb` (top10 rows carry
      an aligned `imagesThumb` array)
- [ ] Cold image cache on the phone: cards show the pixelated thumb, then a
      ~300ms cross-dissolve into the sharp version — a hard SWAP (blink) means
      the transition regressed; a blank-then-pop means the placeholder is not
      being passed
- [ ] Top 10 specifically: each of the ten slides does the fade (the array path)
- [ ] Delete an item with an image: BOTH its S3 files die — the full one and the
      thumbs/ one (paste both URLs; both must 403/404 after deletion)
- [ ] `node apps/backend/scripts/backfill-thumbs.js --dry` reports 0 to make on
      a fully-thumbed database; a nonzero count means some write path stopped
      generating thumbs

## Dev-environment notes (learned the hard way, 2026-08-31)

- Phone cannot reach the PC (Expo Go "failed to download remote update", phone
  browser says the PC address is unreachable): run `Get-NetConnectionProfile`.
  If NetworkCategory is **Public**, Windows is firewalling Node. Fix in an
  Administrator PowerShell:
  `Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private`.
  A Windows update or WiFi reconnect can flip this overnight. Check it FIRST.
- Expo Go stuck on a stale project after the PC side changed: reinstall Expo Go
  (the SDK-57 build is a direct APK from expo.dev; the Play Store listing may
  lag an SDK or more).
- `Web Bundling failed … react-native-web` in Metro is harmless noise caused by
  opening the :8081 address in a desktop browser; web is not a target.
- Under `concurrently`, Metro never prints a QR code — in the dev build tap
  "Enter URL manually" and use `http://<PC-IP>:8081`.
- **Development build (since 2026-09-08):** the phone runs the QuickRead dev
  build, not Expo Go. Build: `cd apps/mobile; npx eas build --profile development
  --platform android` (cloud, ~10–20 min, needs `eas login`); install the APK
  from the build page link on the phone. Rebuild ONLY when native code changes
  (a dependency with native code, the pager-view patch, app.config.js native
  fields); JS changes still hot-reload from `npm run dev`. Package name
  `com.quickread.app`, EAS project `@ankitkoundel/quickread`, keystore held by EAS.
- "Network Error" on every API call while the JS bundle loads fine = the
  backend is not running (dev server started from `apps/mobile` instead of the
  root). Start from the root; content always comes from the backend.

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

3. **~~Reorder Content is a mock~~ — DELETED 2026-09-21 (owner decision: delete,
   not build).** The admin page dragged four hardcoded fake headlines and showed a
   success toast without calling any API. Removed: `pages/ReorderContent.jsx`, its
   `/reorder` route in `App.jsx`, its `Sidebar.jsx` entry. Nothing else imported
   it. Segment ordering (Segment Manager) is a different, real feature and is
   untouched. Check: no sidebar entry; `/reorder` typed by hand falls back to the
   Dashboard; the admin starts with no "failed to resolve import" error.
   Recorded, not fixed: if `@hello-pangea/dnd` is listed in the admin's
   `package.json`, this page was its only user and it is now dead weight.

4. **~~Admin wording leaks to readers~~ — FIXED 2026-09-21.**
   `models/SegmentControl.js` carried default labels such as `"News Upload"` and
   `"Top 10 Upload"` — admin menu names that `/api/v1/segments` served straight
   to the phone whenever a segment had no saved label. The defaults are now
   section names: News / Top 10 / Movie Minute / Read Bites / Believe It or Not /
   Tell Me Why?. A label set in Segment Manager still overrides them. Check: the
   "Segment names read as SECTION names" item in the Admin panel block.
   Caveat: the old `POST /api/segment/backfill-labels` helper copies the default
   INTO the database; if it was ever run, the old "... Upload" text is a saved
   label now and must be renamed by hand in Segment Manager.

5. **~~Login path drift~~ — RESOLVED 2026-08-30.** `/api/auth/login` stays; PLAN
   §5 corrected to match reality. Owner: the admin login is personal-use, not
   worth renaming a security-sensitive path over. Revisit only if a public API
   or second client appears.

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

10. **Diagonal-swipe steal — MITIGATED 2026-08-26, effectiveness unconfirmed.**
   Vertical swipes at certain angles sometimes flipped segments (native
   nested-pager arbitration: first-past-the-slop, parent sees touches first,
   no angle test). Mitigation: gestureBus — vertical drags disable horizontal
   scrolling for their duration, making mid-gesture steals impossible. The
   FIRST-TOUCH race may remain; the symptom is intermittent and did not
   reproduce during testing. IF IT RECURS: the recorded next step is an
   angle-aware gesture recogniser on TabPager's horizontal pager — a
   structural change, scoped deliberately, not a threshold to tune blind.

9. **~~A failed feed request looks identical to an empty segment~~ — RESOLVED
   2026-08-29.** The empty-but-errored state now renders "Can't connect" with a
   retry; failed background refreshes over visible content stay silent; saved
   mode excluded. Checks live in the mobile section below. `SegmentPager`
   destructures `error` from the hook and never renders it, so a dead server or
   no signal shows "No articles in this section yet. Pull down to refresh" —
   exactly the wrong advice when the network is the problem. Pre-existing;
   found 2026-08-25 during the loading-path work. With disk hydration this now
   only bites users whose disk cache is also empty (first run offline), but it
   still deserves a real offline state.

14. **~~Pull-to-refresh remounts the pager (image blink)~~ — FIXED 2026-09-14.**
    No `key` bump; pager slots keyed by position, `ItemCard` keyed by article id.
    Refresh refetches in every section; outside News the fetched page is
    shuffled and that order is cached. Check: on card one pull in Tell Me Why →
    different first card, nothing above it, no white flash in the image area;
    swipe two sections away and back → same shuffled list; News pull → same
    list, no flash. One-time key-change check: 👍 on card 3 of Tell Me Why,
    swipe to 5 and back → still on card 3.

13. **~~Load-more stickiness hypothesis~~ — MEASURED 2026-09-15, NOT REPRODUCED,
    closed 2026-09-18 without code.** 35 steady swipes through the boundary in
    Tell Me Why: page-change dt 349–415 ms throughout, boundary swipes 382/373/386.
    SWIPE BASELINE (compare future logs against this): page change (finger-down →
    settled) ≈ 350–390 ms, tight spread; `Page N/M` → first `Image chosen` ≈
    40–60 ms; bounce with no page change (idx unchanged, no `settling`) ≈
    60–120 ms. Check: `dev:debug`, steady swipes 1 → 30 in Tell Me Why; reopen
    if any page-change dt exceeds ~500 ms or the spread widens.

12. **~~Stale dim never resolves offline + translucent pills~~ — FIXED 2026-09-09.**
    Fetch failure while stale drops the stale cards → offline state (verified on
    device). `needsOffscreenAlphaCompositing={stale}` on the dimmed container
    (applied; not visually confirmed — the dim is too brief on LAN). Check: clear
    the dev build's storage, pick filter A, airplane mode on, pick never-used
    filter B → "Can't connect / Try again", never a frozen dim; airplane off,
    Try again → B's cards. Pills-over-image check needs `SLOW_API_MS=1500` +
    backend restart + a never-used filter.

11. **~~Bottom bar does not close the profile sheet~~ — FIXED 2026-09-09.** `goHome`
    and the bottom-bar search handler (`goCategories`, replacing a bare `go(0)`)
    now clear `profileOpen`. Check: open the sheet, tap home → closes; open,
    tap search → closes on Categories; user toggle and back button unchanged.

10. **~~Diagonal-swipe steal~~ — FIXED 2026-09-08 (ADR-015, native patch).**
    Re-verify with the "Nested-pager gesture" checks on EVERY pager-view or
    Expo SDK bump: the fix is a patch-package patch on pager-view's
    `NestedScrollableHost.kt`, and a bump can silently change that file.
    History: gestureBus mitigation 2026-08-26 (could not win the first-touch
    race); recurred on SDK 57; five JS-side approaches measured dead
    (CHANGELOG 2026-09-02, branch `gesture-experiments`); fixed where the
    decision is made.

25. **Admin makeover (2026-10-12, feature/admin-ui).** Login: monkey on a deep-teal page;
    Enter signs in. Sidebar: groups fold and stay folded after a reload; the group of the
    open page never folds; the open page has a yellow marker; the foot names the server
    ("Live server (Render)" with `VITE_API_BASE` on Render, "This computer" on localhost)
    and Log out returns to the login page. Every page has a title and a one-line
    description; no capital-letter table headers or badges; no blue buttons. Dashboard:
    "Right now" numbers match the Notifications page (phones), the Ads page (on/off,
    running) and the old totals; Manage / Add links per section work. `/categories` and
    `/article/x` typed by hand land on the Dashboard. Manage page → "Add <section>" opens
    that section's form. Everything in the Admin panel block above still applies.

24. **Push registration survives a sleeping server (2026-10-12).** Setup: backend in its
    own terminal (`npm run backend`), phone bundler in another (`npm run dev:debug
    --prefix apps/mobile`), admin in a third; disabling the firewall rule does NOT block
    the phone. Checks: (a) server up — Profile → notifications off → `unregistered`; on
    → `registered`; admin count back to 1. (b) Stop the backend (Ctrl+C), then off and on
    once: `unregister failed — will retry next launch` appears BEFORE the `POST
    .../push/register` line (never both in the same second), then `registration failed
    — will retry` and `retry scheduled {"inSeconds": 60}`; start the backend → about a
    minute later `register -> 200` / `registered` with no tap; admin count 1. (c) Stop
    the backend, switch OFF only, start the backend, close and reopen the app →
    `unregistered {"reason": "retry of an earlier failed call"}`; admin count 0. If
    nothing prints at all, the dev build has lost Metro (screen lock / idle) — close and
    reopen the app.

23. **Push notifications (feature/notifications).** Fresh install: no card before 50 swipes
    or 24 hours; at the 50th swipe our card "Get breaking news first? 🐒" appears between
    cards. "Not now" → nothing for 7 days. "Yes, notify me" → Android's dialog → Allow →
    admin "Phones that will receive" goes up by one. Admin → send now landing on a News
    article → the notification arrives (app closed, in the background, and open); tapping
    it opens that article (full article page if it has one) and the admin's Opened count
    rises once. "Don't allow" → the reminder card at the next app open after 7 days; "Turn
    on" opens Android's dialog or the phone's settings; enabling there and returning
    registers the phone. Profile → Notifications off → admin count drops; never asked again.
    Scheduled notification arrives at its time (with the Render cron set, RUNBOOK).
    Landing (2026-10-10): a tap lands on the notified CARD with no first card shown and
    no sideways slide — app open in another section, in the background, closed (also
    when the target section was not open yet); never an old notification's target after
    a restart. Manage pages: 🔔 sends with pre-filled text and the live phone count.
    Normal start from the icon: no cover, usual first section. Status bar icons readable
    over the white header in phone light AND dark mode. Profile: the last section on
    cannot be switched off.

26. **News card fits its whole summary; Play links; News limits (2026-10-15,
    feature/play-compliance, ADR-016).** With `npm run dev:debug` and the admin's
    `VITE_API_BASE` on the backend being tested (sidebar foot says which). Checks:
    (a) an 80-word News summary shows in full, no "…"; title ≤ 2 lines; date line
    "15 Oct 2026, 11:07 AM · <source>" on one line, date first; (b) a ~160-word summary
    (only possible on data saved before the limit) → shorter picture and one text step
    smaller, everything inside the card above the bottom bar; (c) phone font size at
    the largest: summary complete, or cut with "…" and shown in full at the top of Read
    More — NOT YET SEEN ON A DEVICE, verify on the release build; (d) Tell Me Why and
    the other sections unchanged apart from the smaller Read More; (e) Profile → About
    QuickRead: About us, Privacy policy, Contact us open the browser, plus the "product
    of Ninja Innovations Private Limited" line; (f) admin News: a summary over 700
    characters → "summary is longer than 700 characters (it has N)", nothing saved; a
    title over 70 → same for title; within limits → saved; other sections still accept
    their long text; (g) Bulk Upload News row with a 71-character title fails that row.

27. **Categories (2026-10-16, feature/category-tiles, ADR-017).** Admin on the backend
    being tested (sidebar foot). (a) Add a category with a transparent PNG: admin and
    phone show the WHOLE picture, no crop, no grey box; it appears LAST in both.
    (b) Same name with other capitals ("politics") → refused, "already exists".
    (c) Edit → new picture only → old picture replaced on the phone within ~2 minutes
    (close and reopen the app). (d) Edit → rename a category that has articles →
    message "N articles moved"; the phone's filter with the new name shows them.
    (e) Drag a row, "Save order" turns pale; phone order matches the admin's numbers
    1–12; colours follow the new places. (f) Tap a tile: soft pastel of its colour,
    thin border, bold coloured name; All and Saved: grey. 12 categories, 12 different
    colours. (g) Delete a category → its articles appear under All.

28. **Launch opens on the reader's section (2026-10-16, ADR-018).** Close the app fully
    each time. (a) From News, Top 10, another section and with a category filter on:
    the app opens straight on that section (and filter) — never Categories first, never
    a slide; a short plain white page before it is expected. (b) Swipe the instant the
    section appears: no blank or half-built neighbour that bothers. (c) Metro window
    (development build): `[BOOT]` lines, ending `FIRST FRAME` then `NEIGHBOURS READY`;
    "last section/filter read" names the right section. (d) App closed, tap a
    notification for an article in a DIFFERENT section: lands on that card, no
    Categories, no slide (REGRESSION 23 landing) — NOT YET CHECKED with this change.
    (e) First-ever launch (app data cleared): "Connecting…" then the first section.

29. **Drafts and the publish switch (2026-10-18, ADR-019).** Admin on the backend being
    tested. (a) Bulk Upload News with a CSV that has NO image column: all rows succeed;
    Manage News shows them as "Draft" with a "no picture" badge; Dashboard: Live 0,
    Drafts N. (b) The phone (pull to refresh) shows NONE of them. (c) Switch one on
    without a picture: refused, message names it and "no picture yet"; it stays Draft.
    (d) Edit it, add a picture, save, switch on: "Live" + "since <time>"; the phone shows
    it after a pull; its date line shows the go-live time if "Published at" was empty,
    else the given time. (e) Tick several (some with, some without pictures) → "Publish
    selected": the ready ones go live, the message lists the others with reasons.
    (f) Switch a live one off: gone from the phone after a refresh; its Read More from a
    card already on screen says it can't load. Switch it on again: it returns to its OLD
    place in the feed, not the top. (g) Order: of two articles, the one put live LATER is
    first in the phone feed, whatever the upload order. (h) Bell on a draft row is
    disabled; Notifications page with a draft chosen → "Publish it first". (i) Top 10:
    Add with 3 pictures saves as draft; switch on → "pictures: 3 of 10". (j) Live/Drafts
    filter on Manage; select-all ticks the page.

31. **Pictures: drag and drop, and failed links (2026-10-24).** (a) Add a News draft with
    no picture; drag a picture file onto its row in Manage: the row turns teal, the
    picture appears in a few seconds, no confirmation. (b) Drag a photo from a news
    article in another browser tab onto the same row: the picture is replaced. (c) A site
    that refuses: short red message, old picture kept. (d) Drop beside the table: nothing
    happens, the admin stays open. (e) Top 10 draft: a drop fills the first empty slot;
    with all 10 filled, "All 10 pictures are filled". (f) Bulk Upload a CSV with one
    working and one blocked picture link: 2 success, 0 errors; the blocked one arrives
    as a draft with "no picture" and the report says "picture link failed".

30. **Dark mode: no black flash (2026-10-18).** Phone in dark mode. With a category
    filter on, swipe fast across all sections: white pages only, no black flash between
    them (the loading placeholder is light). Same without a filter. Notification tap
    with the app closed: the cover before the card is white, not black. Read More page
    still follows the phone's theme (dark in dark mode) — unchanged on purpose.

22. **News source and time (2026-10-07).** Admin → News → upload or edit: "Source" and
    "Published at" (date-time picker) appear only on News. A News card shows
    "<time> · <source>" under the summary (SINCE 2026-10-15 the time is always the exact
    date and time, e.g. "15 Oct 2026, 11:07 AM" — REGRESSION 26): an item with neither
    shows the upload time; a Published at in the past shows that
    time; editing and saving without touching the picker keeps the same time. Other
    sections show no such line. Bulk CSV on News with `source` and
    `publishedAt` (`2026-10-07 14:30`) imports both; `publishedAt` = `tomorrow` fails
    that row with "publishedAt is not a valid date and time".

21. **Read More by tapping the text area (2026-10-07).** On an item with a Full Article:
    tapping anywhere in the white area under the picture (title, summary or empty space)
    opens the full-article page, which starts with the article itself, not the summary;
    on an item with only a Read More URL the same tap opens the browser; on an item with
    neither, tapping does nothing; vertical swipes that start on the text still change
    card; the like / dislike / bookmark / share buttons still do only their own thing.

20. **Card stack motion (2026-10-07, native, extends ADR-015).** Checks, in every section:
    (a) drag a card half-way up and hold: the next card is behind it, slightly smaller and
    dimmer, not attached to its bottom edge; release: it grows to full size; (b) drag
    half-way down: the previous card comes down over the top and the current one sinks
    behind; (c) a card dragged up goes under the section tabs from its first pixel (no
    white strip moving first); (d) section swiping left/right is unchanged (no stack
    effect, no diagonal-swipe regressions — ADR-015 checks); (e) video ads play during and
    after the motion and follow the scale/dim; (f) swipe smoothness as in REGRESSION 16.

19. **Sold ads as cards (feature/ads, 2026-10-03).** Setup: admin → Ads, switch ON, one
    ad running. Checks: (a) after "first ad after" content cards, the NEXT swipe shows the
    ad as a clean image card (four rounded corners, tiny "Ad" mark) and the swipe after it
    continues the section; (b) swiping back up over the ad works both ways; (c) tap
    opens the link (UTM tags in the URL) and Ad Stats shows the click within a minute;
    (d) no second ad sooner than the gap; (e) the same ad not again within its cooldown,
    another ad may show; (f) an ad limited to one section never shows elsewhere; (g)
    switch OFF → no ads after the app reloads config (≤ 2 min, or reopen); (h) no ad in
    saved mode or on the caught-up toast arrival; (i) seen ordering, seen tail, toast,
    pull-to-refresh, section swipes and search jump unchanged with ads on — ad cards are
    never marked seen and never counted as content. Video (2026-10-06): (j) admin
    refuses a non-MP4, > 20 MB or > 30 s file before uploading, shows upload progress,
    and lists the ad with a "Video" badge and poster; (k) on the phone the video plays
    muted only while its card is on screen and pauses when swiped away, on a section
    change and with the app in the background; (l) the speaker button turns sound on
    and off without opening the link, and it is muted again after leaving the card; (m)
    tapping elsewhere on the video opens the link; (n) the ad card's four rounded corners
    and the whole speaker button are visible above the bottom bar; (o) in all six sections the
    card area is rounded at all four corners (white behind the top ones, black behind the
    bottom ones) and stays rounded while a card is dragged half-way up or down.

18. **Seen cards go to the back + caught-up toast — ADDED 2026-10-03 (owner decision).**
    Checks: (a) Tell Me Why — stay 2 s on cards 1–3, force-close, reopen: those three
    are no longer at the start; (b) Read Bites — swipe to card 2: "This one's finished!
    🐒"; back up and down again: it shows again; (c) reach the end of every section in
    one session: the last one shows "You've read everything! 🐒"; (d) Movie Minute —
    2 s on card 1, pull to refresh three times: that card stays last every time while the
    others shuffle; (e) a quick flick through cards marks nothing; (f) neighbouring
    sections never mark their card 0 (only the section on screen marks); (g) saved
    (bookmarks) mode is never reordered.

17. **~~App opened blank when the startup fetch failed~~ — FIXED 2026-10-02.** The
    section list was fetched once at startup with no retry, no error state and no
    saved copy, so a sleeping server or bad signal left a blank page until force-close.
    Now saved on the phone and read first; first launch retries with a Connecting…
    screen, then Can't reach QuickRead + Retry. Checks (fresh install, phone bundler
    only, backend OFF): Connecting… then Can't reach QuickRead; start the backend, tap
    Retry → loads; stop the backend, close and reopen → opens straight from the saved
    list with no Connecting screen. On a release/preview build the equivalent is: first
    open after a long idle on the free Render tier shows Connecting… and then loads,
    never a blank page.

16. **Section swipes feel sticky — MEASURED 2026-09-21, REAL; steps 1 and 2 of 3
    DONE (2026-09-23 / 2026-09-24).** Cause: only the active section was mounted
    (TabPager rendered blank neighbours), so every section swipe landed on a white
    page and rebuilt that section's cards; the wait scaled with card count. Not an
    owner decision. (1) DONE — cards rendered twice per visit (`ItemCard.js`); now
    once. (2) DONE — active section + immediate neighbours mounted
    (`TabPager.js`, `MOUNT_RADIUS = 1`; 0 = old behaviour); tab-bar highlight
    decoupled from the mount and sections memoised — highlight commits 45–75 ms
    after settle on the dev build (was 100–170). Do NOT retry
    `InteractionManager.runAfterInteractions` for the deferral: it does not defer
    around the native pager and is deprecated. (3) OPEN — re-measure on the release
    build in Session B; the release build is the judge of the remaining highlight
    delay. Checks: swipe News ↔ Tell Me Why five times — a swipe reveals a finished
    page, not white; each "Image chosen" line appears once per section visit
    (neighbour builds appear AFTER the landing); highlight moves with the page, not
    a second later; first section ↔ Search — strip does not jump or scroll on the way
    out, and the highlighted name is centred on return even if the strip was dragged
    aside; Search result in another section lands on the card, not re-selected after
    swiping away and back; vertical card swipes stay within the REGRESSION 13
    baseline. Measure with "Preload skipped" → "Page 1/…" (landing) or settle →
    highlight-commit spans, not `memory-mount` (now also fires for unseen neighbours).

15. **~~Upload form goes blank when switching to Top 10~~ — FIXED 2026-09-21.**
    Found during the Session A test pass; pre-existing. The six upload links share
    one `ContentUpload` component, and a section change kept the previous section's
    form for one render — Top 10 then had no `points` list to draw and crashed the
    whole admin to a blank page (F5 brought it back). Fixed by keying the form on
    the section (`key={segment}`), so each section starts with its own fresh form.
    Check: the "SWITCHING sections" item in the Admin panel block.

8. **The admin API client gives up before a big import finishes — STOPGAP
   2026-09-21, still open.** `admin/src/api/client.js` set `timeout: 60000`. A
   large import — roughly 40+ rows, each needing an image fetched — outran that,
   so the browser reported a failure while the server carried on and completed
   the job correctly. The timeout is now `300000` (5 minutes), which covers the
   case seen live (46 s of image retries) with room to spare. It is headroom,
   not a cure: an import longer than 5 minutes will show the same false failure.
   The real fix is the Phase 4 background-job move (F11), since the same limit
   also makes local disk temp files and reports unsuitable for more than one
   server. Check: a fixture import completes and shows its result; if an import
   ever "fails" at almost exactly 5 minutes, look at the backend log before
   believing it — the server probably finished.
