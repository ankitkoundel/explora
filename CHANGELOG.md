# CHANGELOG

## 2026-10-18 to 10-24 — Drafts: every article goes live only when switched on; feed ordered by go-live time; dark-mode black flash fixed; drag-and-drop pictures; editorial process v3.3

**Drafts (owner decision 2026-10-18; ADR-019).** Every new article — Add form or Bulk
Upload, all six sections — is saved as a DRAFT that readers never see. It goes live when
the admin switches it on.
- **Pictures optional on save, required to go live.** CSV rows and the Add form may come
  without a picture (Top 10: with any number of its ten); the picture is added later in
  Edit. The registry's `image.required` became `requiredToPublish`; the check moved from
  the save to the publish switch (`docBuilder.publishProblems`). A picture LINK that is
  given but cannot be downloaded still fails the row, as before. Top 10's ten POINTS stay
  strict (ADR-008), only its pictures moved.
- **Publish switch** (admin Manage pages): a "Live" switch on every row, "Publish
  selected" / "Unpublish selected" for ticked rows, a select-all box, an All / Live /
  Drafts filter, "Draft"/"Live" badges, "no picture" badge, "since <time>" under a live
  switch. Turning on refuses articles that are not ready and names each with the reason
  (e.g. "no picture yet", "pictures: 7 of 10"); the ready ones still go live. New route
  `POST /api/v1/admin/content/:segment/publish { ids, published }`.
- **Readers get live articles only**: the feed, search and the single-article (Read More)
  request all ask for `published: true`; a draft or switched-off article is "not found".
  No app change: the phone simply never receives drafts.
- **Feed ordered by go-live time** (owner): new `liveAt`, set the FIRST time an article
  goes live and kept after that (switching off to fix and on again does not move it to
  the top). The reader feed and its cursor use `liveAt`; the admin lists still sort by
  upload time. If a News article's "Published at" is empty when it first goes live, it is
  filled with the go-live time, so the card's date line shows when it went live, not when
  it was uploaded.
- **Notifications**: an article named in a notification must be live (server refuses a
  draft: "Publish it first"); the bell on a draft row is disabled.
- **Dashboard**: "Articles in the app (live)" counts live articles; drafts counted
  beside it and per section (Live / Drafts / Without a category).
- **Add form** says "Save as draft"; **Bulk Upload** lists picture columns as optional and
  its report says "Saved as draft (picture still needed)" where it applies.
- **Data**: the database was emptied the same morning (all test content deleted), so no
  existing article needed converting. New indexes (`published, liveAt`; with category)
  are built by MongoDB on the next server start.
- **Files**: backend `engine/registry.js`, `engine/modelFactory.js`, `engine/docBuilder.js`,
  `engine/controller.js`, `engine/routes.js`, `engine/bulkUploadService.js`,
  `routes/pushRoutes.js`; admin `ContentManager.jsx`, `ContentUpload.jsx`,
  `Dashboard.jsx`, `BulkUpload.jsx`. Known gap: the Notifications page's article search
  still lists drafts (choosing one is refused with a clear message).

**Pictures (owner, 2026-10-24).**
- **Drag and drop in Manage** (`ContentManager.jsx`): drop a picture on any row and it is
  saved to that article at once, no confirmation. A file from the computer, or a picture
  dragged straight from another browser tab: the browser hands over the picture's link
  and the server fetches it (`controller.js`: updates accept `imageUrl`, plus `imageSlot`
  for Top 10, through the same fetch/resize/thumb/S3 pipeline as bulk import). A site
  that refuses the download gives "Couldn't get that picture… download it and drop the
  file instead" and nothing changes. Top 10 fills its first empty slot. The row turns
  teal while a picture hovers over it; a drop beside a row is ignored (the browser no
  longer opens the file and leaves the admin).
- **Bulk import: a picture link that cannot be downloaded no longer fails the row**
  (`bulkUploadService.js`). The story is saved as a draft without that picture, and the
  report says "picture link failed… add the picture in Manage". Tested with one working
  and one blocked news-site link: 2 success, 0 errors.

**Editorial process** (`docs/editorial/`): rulebook **v3.3 (frozen)** and the one-page
`HOW-TO-RUN.md`. Two chats per run, each in one go after one settings card (write, then
an independent check of the CSV alone); category definitions and a blind category check
(the pilot's Gaza → Science mistake); a claim table behind every fact; the CSV checked
against the finished stories; archive editions frozen at the day before the paper's date
(no later facts, `publishedAt` = the paper's date 06:00 IST); only blocking errors stop a
story, one fix round, rules frozen with a parking list. The CSV's `image` column stays
empty: pictures are added in Manage (drag and drop). Replaces the earlier v1.1 rulebook
and the starter/selection/verifier prompts.

**Dark-mode black flash (owner test 2026-10-18).** With a category filter on and the
phone in dark mode, fast section swipes flashed black between white screens. Cause: the
loading placeholder (`SkeletonList.js`) took the PHONE's theme colours (near-black)
while the feed is light-only; with a filter, every section shows it for a moment on
arrival. It now always uses the light palette. The notification-tap cover in
`TabPager.js` had the same flaw and is now always white. The Read More page still
follows the phone's theme on purpose (unchanged).

## 2026-10-16 — QuickRead web pages live; editorial rulebook in the repo

- **About, Privacy Policy and Contact pages are live** on the company website:
  https://ninjainnovators.com/quickread/about, /privacy, /contact — the addresses the app
  already opens from Profile → About QuickRead (no app change). Written from what the app
  really does (no accounts; bookmarks, likes, seen cards, section usage and settings stay
  on the phone; servers see normal requests incl. IP; notification token only when
  notifications are on; ad views/taps as totals with no identifier; providers Render,
  MongoDB Atlas, AWS S3, Expo + Firebase Cloud Messaging). Meets Google Play's rules: plain
  public pages, no login or bot challenge, titled "Privacy Policy", naming QuickRead and
  Ninja Innovations Private Limited. Checked from outside and from the app on the phone.
  Published through the website project, not this repo.
- **Editorial rulebook** added at `docs/editorial/QuickRead-Editorial-Rulebook.md`
  (the one-document process any AI runs for News, with the 12 categories), so its changes
  are tracked with the code. A working copy also lives in the Claude project.

## 2026-10-16 — Categories: 12 for every section, whole pictures, edit + reorder; launch opens straight on the reader's section (branch `feature/category-tiles`)

**Categories (owner, 2026-10-15/16; ADR-017).** One list of 12 single-word categories for
ALL sections, in this order (by general reader interest, owner-approved; reorder later from
real usage): Entertainment · Sports · Politics · Technology · Business · Health · Science ·
Travel · Food · History · Nature · Culture. Loaded through the admin; the test categories
(Art) removed.
- **Pictures kept whole** (`utils/processImage.js`, kind `category`): the server used to
  crop every category picture to a 480×270 strip ("cover"); it now keeps the whole
  picture and its transparency, at most 512 px on the long side, WebP. Pictures uploaded
  before this keep their old crop until replaced.
- **Phone tiles** (`TabPager.js`, Categories page): whole picture ("contain"), no grey box
  behind it. Selected tile: soft pastel of the category's own colour + thin border in that
  colour + bold label in that colour (replaces the 3 px blue box); All and Saved use a
  neutral grey. 12 filter colours (was 8); All and Saved no longer take a colour slot, so
  the 12 categories get 12 different colours, by position.
- **Edit** (admin + `PUT /api/category/:id`): rename, replace the picture, or both. A
  rename also renames the category on every article in all six sections — articles store
  the category NAME, so renaming only the category would have dropped them out of its
  filter. The admin message says how many articles moved. The replaced picture is deleted
  from S3. Category editing never existed before (checked in git history: no update route
  since the 2026-07-06 baseline).
- **Reorder** (admin drag + "Save order", `POST /api/category/reorder`): new `position`
  on `models/Category.js`; `Category.ordered()` is the one place the order is decided,
  used by the admin list AND `/api/v1/categories`. Categories saved before have no
  position; they get one from their creation order on the first read. New categories go
  to the end. The phone's colour follows the place in the list. Before this, the admin
  sorted by a `createdAt` field categories never had (random order) and the phone used
  the database's natural order.
- **Names are unique ignoring capitals** ("science" = "Science"), on add and rename (409).
- Admin list shows category pictures whole ("contain") like the phone.

**Launch (owner, 2026-10-16; ADR-018).** Owner report: every launch showed the Categories
page first, then slid across to the last section — ugly — and sometimes opened on the
wrong section. Measured with new launch timing lines before changing anything else.
- **Cause.** The swipe pager was drawn before the section list had loaded, when
  Categories was its only page, so it sat on Categories; when the list arrived the app
  told it to move. The logs showed that command sometimes reached the pager before its
  new pages did and was dropped (e.g. Top 10 saved → page 4 decided → never arrived).
- **Fix.** The pager is not drawn until the app knows the reader's section; it is then
  created already on that page (`initialPage`), pages present. No move command, nothing
  to lose. A plain white page shows meanwhile. (An interim "white cover + jump" version
  was built and rejected after the logs showed the lost jump.)
- **One section first, neighbours on the next frame** (owner decision, trade-off
  accepted): the reader's section is built and shown first; the sections either side
  (the 2026-09-23 neighbour mounting, REGRESSION 16) start building on the very next
  frame. Same work, reordered. Switch: `LAUNCH_ONE_SECTION_FIRST` in `TabPager.js`.
  An earlier attempt that delayed the neighbours by 300 ms was withdrawn — it weakened
  the September decision without asking (owner: fixes must not undo earlier decisions).
- **Launch work trimmed, same results:** the saved settings are read in two batches
  (`multiGet`) instead of ~15 reads one after another; everything the first screen needs
  is applied in one render (before, the FIRST section was always built at launch even
  when the reader's last section was another one); ads and notifications start right
  after the first screen is decided. Data preloading (boot warm-up) unchanged.
- **Launch timing lines** (`[BOOT] +ms step (ms)` in the Metro window, development builds
  only, never in the Play build). Measured on the owner's phone, test build, 5 launches:
  app code start ~0.6–0.7 s (test build loading itself) · saved settings ~0.06–0.08 s ·
  drawing the reader's section ~1.0–1.2 s (was ~1.6–1.9 s with three sections first) ·
  neighbours ready 0.6–1.3 s after the first frame. Every launch decided the right
  section; owner confirmed on screen; stress test (swipe the instant the section appears)
  never met a blank or half-built page.
- Still to check before merge: opening the app by tapping a notification (REGRESSION
  28 d); the real launch time on a release build.

## 2026-10-15 — Play compliance + News cards fit their whole summary (branch `feature/play-compliance`)

**Why.** Content planning for News (owner, 2026-10-14) ran into the app in three places,
so the app freeze got ONE exception, for Google Play's news-app rules and the new News
format: (1) Play wants a clear published date on every article and the contact details
and privacy policy reachable inside the app; (2) the card cut every summary at 3 lines
(`numberOfLines={3}`) and the Read More page never shows the summary, so everything after
line 3 was invisible anywhere; (3) the admin silently cut over-length text mid-word.

**News card (`ItemCard.js`).**
- **Full summary, fitted to the phone.** The card measures its own text block and, only
  when it would not fit in the part of the card the reader can see (above the app's bottom
  bar and the phone's navigation bar — the `bottomGap` SegmentPager already measured for
  ads), steps in order: (1) shorter picture, down to a minimum; (2) slightly smaller text,
  two steps (title 16→15→14, summary 14→13→12); (3) last resort, the summary is cut with
  "…" and the Read More page shows it in full above the article (`ArticleReader`
  `showSummary`). Phone text-size settings are respected up to 1.3×. Title at most 2 lines.
  Other sections are unchanged (3-line cut stays there until their own content round).
- **Date line:** exact date and time, date first, one line —
  "15 Oct 2026, 11:07 AM · QuickRead via IIFL" (was "3 hours ago" up to a week). A long
  source name is what gets cut, never the date.
- **Read More link** smaller and lighter everywhere (12, semi-bold): tapping anywhere on
  the text already opens it.
- **Found in the owner's test and fixed before commit:** the first version never fitted
  anything — a 160-word summary ran off the bottom of the card, untouched (the 80-word
  test had passed only because it happened to fit). Cause: the measured wrapper was a
  style-less `View`, which Android's renderer folds away, so it never reported its size.
  `collapsable={false}` on that wrapper; retest: picture shorter, text one step smaller,
  160 words + date line + Read More all inside the card. Step 3 (cut + summary on Read
  More) has not yet been seen on a device — REGRESSION 26.

**Profile sheet (`TabPager.js`):** new "About QuickRead" — About us, Privacy policy,
Contact us (open in the browser) and "QuickRead is a product of Ninja Innovations Private
Limited." Addresses in the new `config/links.js`:
`https://ninjainnovators.com/quickread/{about,privacy,contact}` — the pages themselves are
written and published on the company website before the Play submission (owner decision).

**Upload limits, News only (`registry.js`, `docBuilder.js`; owner 2026-10-15):** title
≤ 70 characters (2 card lines), summary ≤ 700 characters (the rulebook's 60–100 words plus
margin). New registry field flag `strictLength`: over-length text is REFUSED with the
count ("summary is longer than 700 characters (it has 6170)") instead of silently cut;
every other field keeps the old trim. Bulk Upload already refused over-length rows. Admin
labels say the limits (generated `packages/shared`). Existing News items longer than the
limits are refused when edited until shortened (all current News items are test content).

**Test note:** the admin talks to whatever `apps/admin/.env` `VITE_API_BASE` names. With
it on Render, a backend change on a branch is invisible (the first limit test "passed" a
6170-character summary for that reason). Point it at `http://localhost:5000` to test a
branch; the sidebar foot shows which ("This computer").

**Verified on the phone (dev build) and in the admin against the local backend:** full
80-word summary on the card; 160 words fitted by steps 1–2; date line format; small Read
More; other sections unchanged; About QuickRead links open the browser (pages not yet
live — expected); 6170-character summary refused, shortened version saved.

## 2026-10-12 — Admin makeover (branch `feature/admin-ui`)

**Look:** one theme for the whole admin (`src/theme.js`): colours from the app — the
icon's teal, a deep-teal sidebar, cool off-white page, and the banana yellow used only as
the marker on the page you are on. Fonts Nunito (headings, rounded like the wordmark) and
Nunito Sans (text), from Google Fonts. Chakra's `teal` is remapped to the brand scale, so
every existing teal button/switch/badge follows without page edits; the solid-button shade
keeps white text readable. No all-caps anywhere: table headers and status badges are now
sentence case. The three blue buttons (Save Order, Upload, Add category) are teal.

**Shell:** new sidebar with the monkey, groups that fold (Overview / Manage content / Add
content / Readers / Setup); the group holding the open page never folds; folding is
remembered in the browser; "Add content" starts folded so the sidebar fits a laptop
screen. Foot: which server this admin talks to ("Live server (Render)" or "This
computer") and Log out. Monkey favicon. When the menu is taller than the window (browser zoom) it
scrolls with a thin see-through bar in the sidebar's colours, no arrow buttons (owner:
the grey Windows bar looked out of place). Groups and pages look different (owner, 2026-10-13): each
group heading is light teal with its own small icon (Overview, Manage content, Add
content, Readers, Setup); its pages are indented under a thin guide line in softer text;
the yellow marker sits on that line beside the open page.

**Sleeping server (found in the owner's look-through, 2026-10-13):** the Dashboard stayed
on "Loading…" for over ten minutes. Cause: the free Render server was asleep, and while it
sleeps Render answers with its own "Application loading" WEB PAGE instead of our data —
the admin waited for numbers that never came. Opening `/health` in a browser woke it.
Fix in `api/client.js` (every page): a web page where data was expected counts as "server
waking up"; reads are retried every 10 s for up to 2 minutes (each retry also nudges the
server), anything else fails at once with "The server is waking up — try again in a
minute." Dashboard: after 8 s a yellow "Waking up the server…" note explains the wait,
numbers fill in by themselves, each part gives up after 3 minutes with a reason. Checked
against a stand-in that answers the first requests with such a page. OPEN QUESTION,
recorded: whether the phone app's own requests wake a sleeping Render (Render may now
answer apps with the same page); the paid plan removes the question.

**Keep-awake job (owner's idea, 2026-10-13):** cron-job.org (free account, owner's) visits
`https://explora-backend-qqhu.onrender.com/health` every 10 minutes ("QuickRead keep
awake"), so the free server never reaches Render's 15-minute sleep. Side effect: the
in-process scheduler keeps running, so scheduled notifications go out on time. Email alert
after 3 failures in a row, and on recovery. First two runs (10:10, 10:20) failed "output
too large" — they caught the server asleep and received Render's loading page, which is
over cron-job.org's free reply limit; 10:30 onwards 200 OK. Limits: one free service uses
at most 744 of the 750 monthly hours, so no second free web service on this Render
account; Render says the free plan is not for production — paid plan before real readers.
If the alert emails arrive: open `/health` in a browser (wakes it), then check Render.

**Pages:** every page opens with the same header (`components/ui.jsx` PageHeader): title,
one plain line on what the page is for, main buttons on the right. Manage pages gain an
"Add <section>" button; upload pages are titled "Add <section>". Login: deep-teal page with
the monkey; Enter submits; the "can't reach" message mentions the free Render server's
wake-up. Dashboard rebuilt: "Right now" (phones that get notifications, ads on/off and how
many running, articles and categories) and a Sections table with Manage / Add per section;
each part loads on its own so one failed call never blanks the page. Settings shows the
server address and how to change it. Page logic is unchanged everywhere else.

**Removed (dead code, owner decision 2026-10-10):** `pages/Categories.jsx` (a mock that kept
its list in the browser only — the real page is Manage Categories), `pages/FullArticle.jsx`
(read `/api/news/:id`, which never existed), `components/NewsUploadForm.jsx/.css` (used
nowhere). Their routes `/categories` and `/article/:id` are gone; typed by hand they land on
the Dashboard. Not removed (recorded): `assets/logo.png` (old "Explora" wordmark, unused);
`@hello-pangea/dnd` in `package.json` (unused — pre-launch clean-up); the Bulk Upload page's
"[BulkUpload:UI] Console logs are enabled…" footnote.

**Checked here before delivery** (copy of the admin built and run against a stand-in
server, Chromium): build passes; every page renders with no console errors; 14 click-through
checks pass — login with Enter, sidebar fold + remembered after reload, Dashboard → Manage
Top 10 → Add Top 10 → Add News (known gap 15 stays fixed), edit dialog, 🔔 Notify dialog,
notification prompts and history "Show more", New ad dialog, Save Order disabled until a
change, server address in Settings, Log out clears the session; `/categories` and
`/article/x` land on the Dashboard.

## 2026-10-12 — Preview build verified; push registration survives a sleeping server (branch `fix/push-register-retry`)

**Preview build test (from `main` d56ee53, Render backend, mobile data) — PASSED:** phone
counted in the admin; notification with the app closed → tap landed on the card in about a
second; app in the background on another section → tap landed on the card in News; monkey
icon shown; status bar icons dark and readable over the white header.

**Bug found by that test:** the first "Phones that will receive" read 0. Notifications had
been switched on at 5:38 am while the free Render server was asleep; the registration call
was lost and the phone never tried again — it re-sends its token only when the token
changes or is a week old, and an off/on in the profile keeps the same token. A real
reader would silently never get notifications. Same gap in reverse: a "switch off" lost
to a sleeping server left the phone counted and receiving.

**Fix — `apps/mobile/src/utils/pushStore.js` only (no backend, no native change):**
- A failed registration marks the server copy "not confirmed" (`tokenAt = 0`) and retries
  after 1 minute, then 5 minutes, then at every app open until the server confirms it. The
  1-minute first retry matches how long a sleeping free Render server takes to wake.
- A failed "forget me" (unregister) is remembered (`unregisterToken`) and retried at every
  app open until it goes through.
- A registration always waits for a "forget me" call still on its way. Found in the test:
  off then on sent both calls in the same second; against a slow-waking server they could
  land in the wrong order and the server would forget a phone whose switch is on.
- A "forget me" stops any pending registration retry, so a retry can never undo it.

**Verified on the dev build (backend stopped to stand in for a sleeping server):** off →
unregister failed and remembered; only then on → register failed → `retry scheduled
{"inSeconds": 60}`; backend restarted → about a minute later `register -> 200`,
`registered`, with no tap; admin count 1. Normal path (server up): off → unregistered,
on → registered.

**Test-method note:** disabling the "QuickRead backend 5000" firewall rule does NOT block
the phone (another Windows rule allows Node); to fake a sleeping server run the backend
alone (`npm run backend`) next to the phone bundler (`npm run dev:debug --prefix
apps/mobile`) and stop it with Ctrl+C. Also seen: the dev build silently stops sending
logs after the screen locks or sits idle — if nothing prints, close and reopen the app.

## 2026-10-10 — Notifications, session 4 of 4: Firebase, phone test, fixes (branch `feature/notifications`)

**Setup (owner):** Firebase project "QuickRead" (Analytics off), Android app
`com.quickread.app`, `apps/mobile/google-services.json` committed (identifies the
project; not a secret); FCM V1 service-account key uploaded to EAS credentials (the
secret — never in the repo); new development build. Notification icon: the monkey as a
white silhouette with its outlines cut out (`src/assets/notification-icon.png`; Android
draws only the shape), tinted teal.

**Proven on the phone:** permission card at the configured swipe count → Yes → Android's
dialog → registered; notifications arrive with the app closed, in the background and
open; opened counts; reminder card; Turn on → phone settings → re-registered; profile
switch off → unregistered; normal start from the icon unchanged.

**Changed after the owner's tests:**
- A tap lands on the article's CARD, no longer the full-article page (owner decision;
  PLAN updated). The section switch is instant and a plain cover hides the feed until the
  card is in place — the first thing seen is the notified card.
- Landing fixes: the jump-to-card ran only when a list changed (notification targets in
  an already-loaded section stayed on card 1) — it now runs when a target arrives; a
  section created by the jump reported its native first page after the jump and undid it
  — a 2.5 s guard now re-applies the jump to any page change the reader did not swipe;
  a launch tap waits until sections are known; old taps are never replayed after a
  restart (handled ids kept on the phone, Android's "last tap" cleared).
- Speed: the launch tap is read before the sections load (cover at once, no search page
  first); the notification carries the article's picture (`itemImage`, backend), which
  the phone downloads on arrival (app open/in background) or first thing on tap.
- Counts: the confirmation's phone count refreshes before every send (it showed a
  page-load "0"); registration runs once (it ran twice after "Allow"); a phone that
  switches notifications off in the phone's settings is unregistered the next time the
  app opens (Android tells nobody earlier — explained under the admin's count) and is NOT
  greeted with the reminder at once (it waits `notNowDays`); the profile-switch
  unregister logs its result.
- Admin: 🔔 **Notify** button on every article row in the Manage pages — dialog pre-filled
  with the article's title and text (editable), lands on that card, "Send to N phones".
- Profile sheet: at least one section always stays on (owner request).
- Status bar: dark icons over the always-white header (Android had followed the phone's
  dark theme → white icons on white); the article page uses theme-matched icons; re-
  applied when the app returns to the foreground.

## 2026-10-09 — Notifications, session 3 of 4: the app (branch `feature/notifications`)

**`utils/pushStore.js` (new)** — the owner's permission chronology on the phone: asked
after `askAfterHours` with the app OR `askAfterSwipes` swipes (whichever first; the
swipe count is real swipes in the section on screen, never mount/search selections);
our card first, Android's dialog only after "Yes" (Android 12 and older have no dialog —
their "Yes" is the consent, so nobody is registered before saying yes); "Not now" → again
after `notNowDays`; blocked (Android "Don't allow", or switched off later in phone
settings — noticed at every app open) → the reminder card at app open only: "Turn on"
(Android's dialog while Android still allows it, otherwise the phone's settings; the
result is picked up on return), "Not now" (`notNowDays`), "Ask me in a few months"
(random `laterMinDays`–`laterMaxDays`). Switched off in the app → never asked. Timing
and wording from `GET /api/v1/push/config` (saved on the phone). The anonymous Expo
token is registered after consent and refreshed weekly. Android channel "news";
notifications show even while the app is open.

**Taps** — app open, in the background, or started by the tap: reported once (open
count) and handed to TabPager, which lands on the section, jumps to the article's card
(as a search result does) and, if it has a full article, opens it on top
(`ArticleReader`). A section hidden in the profile sheet lands on the first visible one.

**`components/PushPrompt.js` (new)** — the two cards, styled like the admin preview;
back button / tap outside = "Not now".

**Profile sheet** — new "Notifications · Breaking news notifications" switch (off =
unregister and never ask; on = Android's dialog or the phone's settings).

Also: `api/v1.js` (four push calls), `SegmentPager.js` (counts swipes),
`app.config.js` (`expo-notifications` plugin: teal colour, channel "news"). New native
dependency `expo-notifications` — the phone test happens in session 4, because Android
needs Google's Firebase files before a phone can get a push token.

**Tests.** The whole flow offline with a simulated clock and phone: 49 vs 50 swipes, Not
now → 7 days, Yes + denied → blocked → reminder after 7 days, "few months" between 90 and
180 days, Turn on → settings → allowed on return (registered), revoked in settings →
reminder, profile off → unregistered and never asked, on again, a tap → one open report +
the landing intent (duplicates ignored).

## 2026-10-08 — Notifications, session 2 of 4: admin (branch `feature/notifications`)

New sidebar section **Notifications** (`pages/Notifications.jsx`):
- **Counters:** "Sent in the last 24 hours" (highlighted — the owner's tool for keeping
  notifications minimal; counts only notifications that reached a phone), phones that will
  receive, scheduled.
- **New notification:** title (≤ 65) and text (≤ 240) with counters and phone-length hints;
  **Lands on** a section, plus an optional article picked by searching that section; **Send
  now** or **Schedule** (India-time picker); an Android-style preview; a confirmation
  showing how many phones it goes to. Night warning (10 pm – 8 am India time) — a warning,
  never a block. "No phones yet" note while nobody has allowed notifications.
- **History:** title/text, where it lands, status, time (India), sent to, delivered,
  opened, open rate; Cancel on scheduled ones; refreshes itself while one is sending.
- **Permission prompts** (bottom, collapsed, like the ad specs): the timing (hours /
  swipes / "Not now" days / few-months range) and both cards' wording with live previews
  — the owner's defaults from session 1.

`pages/Settings.jsx`: the two dead placeholder switches ("Enable Notifications", "Enable
Data Saver Mode" — they only showed a message) are gone; Notifications links to the new
page, Data Saver is shown as "not built yet". Routes in `App.jsx`, link in `Sidebar.jsx`.

Backend fix: the 24-hour counter ignored failed sends but still counted a send to zero
phones; it now counts only notifications at least one phone accepted (or still sending).

Tests: page rendered against a fake API — counters, open rate, landing article, Cancel on
scheduled, compose → article pick → confirm → correct request body, prompts collapsed then
editable with previews.

## 2026-10-08 — Notifications, session 1 of 4: backend (branch `feature/notifications`)

Owner decisions (recorded in full in PLAN.md): everyone who allows notifications
receives them; each notification lands on a section, optionally a specific article;
send now or schedule; no automatic cap, a "sent in the last 24 hours" counter instead;
the permission flow is the owner's five-step chronology (ask after 24 h with the app OR
50 swipes, our card first, Android's dialog only on "Yes", "Not now" = 7 days, blocked
readers get a reminder card with "Ask me in a few months" = 3–6 months), with all
wording editable in the admin. Stable point before this work: `main` at `3bc8750`.

**Added.** Models `PushDevice` (anonymous Expo token, enabled flag), `PushNotification`
(title, body, landing section + optional article, status, schedule, counts),
`PushTicket` (receipt ids awaiting check), `PushOpen` (one open per phone),
`PushSettings` (ask timing + the two cards' wording, owner defaults). Routes in
`routes/pushRoutes.js`; sending in `utils/pushSender.js` through Expo's push service
(`expo-server-sdk` 7.2.0, loaded with a dynamic import — it is an ES module): chunks of
100, tickets stored, receipts checked ~15 min later (delivered count), tokens Expo calls
`DeviceNotRegistered` disabled. A one-minute scheduler starts once MongoDB is connected;
a scheduled notification is claimed atomically so it can never go out twice. Because
Render's free plan sleeps, `GET /api/v1/push/tick?key=PUSH_CRON_SECRET` lets an outside
cron wake the server (RUNBOOK).

**`server.js`.** Routers mounted beside the ad routers; the admin-token gate exempts
exactly the app's three push writes (register, unregister, opened), limited to 30/min
per IP; scheduler started after the database connects.

**Tests.** Offline against simulated storage and a simulated Expo service: config
defaults (owner's wording), token validation, register/unregister, admin token on reads,
section/article/time validation, send-now counts (targeted, accepted, failed), dead
token disabled, receipts → delivered, opens once per phone, schedule → cancel → due send
via tick, cron key, settings validation, 24-hour counter. `scripts/push-smoke.js` runs
the same path against the real server and Expo (refuses if real phones are registered).

## 2026-10-08 — Admin: Ad specifications collapsed, at the bottom of the Ads page

Owner request: the specifications table is reference material, not the first thing on the
page. It is now collapsed until clicked ("Ad specifications — design every ad to these ▸")
and is always the last element on the Ads page, below the ad list; anything added to the
page later goes above it. `pages/AdsManager.jsx` only.

## 2026-10-07 — News: source and published time on the card (branch `feature/ads`)

Owner decision: News only (the other sections are timeless); relative time; the source
is plain text (Read More already opens the link).

- **Registry** (`engine/registry.js`): News gains optional `source` (text, ≤ 100) and
  `publishedAt` (`format: "datetime"`, `ui.input: "datetime"`). Admin forms and bulk
  upload pick both up from the registry; the generated `packages/shared` file changes
  with it (ADR-013).
- **Validation** (`engine/docBuilder.js`): `format: "datetime"` values are checked and
  stored as ISO on every write path (admin and CSV). A value without a time zone is
  India time — the server runs in UTC, the admin's picker and a person typing a CSV mean
  IST. Invalid → the write (or CSV row) fails with "publishedAt is not a valid date and
  time". Empty → the card uses the upload time. Feed order stays upload time.
- **Admin** (`ContentUpload.jsx`, `ContentManager.jsx`, new `dateTimeField.js`): a
  date-and-time picker for "Published at" in upload and edit; India time.
- **App** (`ItemCard.js`): under the News summary a small grey line,
  "3 hours ago · The Hindu" — "just now", "N min ago", "N hours ago", "yesterday",
  "N days ago", then "7 Oct 2026" after a week; the source part only when set.

Tests: date parsing (India-time default, zoned values kept, invalid refused), registry
validation incl. clearing on edit, the relative-time wording, the admin picker's
India-time conversion — all offline. Public list projection confirmed to carry
`source`, `publishedAt`, `createdAt`.

## 2026-10-07 — Read More: tap anywhere on the card's text area (branch `feature/ads`)

Owner check of Read More (built 2026-08-19, overlay + "no repeated summary" rule): it was
working but only the small blue "Read More ›" / "Open full story ↗" link opened it, and
most current items have neither a Full Article nor a Read More URL, so the link was rarely
seen. Owner decision: the whole white area under the picture is the tap target. In
`ItemCard` the text block is now one `Pressable` stretching to the bottom of the card; it
opens the full-article page (or the link) exactly like the blue link, which stays as the
visible hint. Cards with nothing to open are not tappable. Applies to every section that
has Read More (all but Top 10). Swipes that start on the text still page the feed.

## 2026-10-07 — Card "stack" motion; cards slide under the tabs from the first pixel (branch `feature/ads`)

Owner request after the rounded-window change, with Inshorts as the reference: the next
card looked glued to the bottom of the current one; it should already be waiting
BEHIND and be uncovered. Kept as its own commit so it can be reverted alone.

**Native (patch-package, `react-native-pager-view` 8.0.2 — extends the ADR-015 patch).**
`PagerViewViewManagerImpl.kt` gets a page transformer for VERTICAL pagers only, modelled on
Android's DepthPageTransformer: the card being swiped away moves normally, on top; the
card it uncovers is held in place behind it (counter-translated, `translationZ -1`) at 92%
size and 55% opacity, growing to full size and brightness as the swipe completes. Swiping
back reverses it. It runs natively on every scroll frame — no per-frame JavaScript
(REGRESSION 16). Horizontal pagers (section swiping) keep upstream behaviour; the
page-margin and orientation setters now share one `applyPageTransformer` so prop order
cannot clear the effect. Needs a new development build.

**App.** The 8 px white strip at the top of every card (inside `ItemCard`/`AdCard`) moved
out of the cards into the header (`SegmentPager` `cardWindow` `marginTop`), so a card
dragged up slides under the tabs from its first pixel. The card window is black inside,
so the uncovered card sits in a dark frame while it grows. Video ads use a TextureView
(`surfaceType="textureView"`): a SurfaceView ignores view transforms and rounded clipping.

**Revert:** `git revert` this commit, then a new development build (the native part).

## 2026-10-06 — Ads, session 4 of 4: video ads; ribbon removed (branch `feature/ads`)

Owner decisions for this session: video plays muted with a **small speaker button**;
the **ribbon is removed** everywhere; MP4 up to 30 s and 20 MB; videos go straight
from the admin's browser to S3; the poster is taken from the video automatically.

**Backend** (`routes/adRoutes.js`). `POST /api/v1/admin/ads/upload-url` returns a
10-minute signed S3 PUT for `kind: "video"` (video/mp4, ≤ 20 MB, key
`ads/videos/<uuid>.mp4`) or `"poster"` (image/jpeg, ≤ 2 MB, `ads/thumbs/<uuid>.jpg`);
the exact size is part of the signature. Create/update accept a JSON body with
`videoKey` + `posterKey` (strict key patterns) besides the existing multipart image;
before saving, both objects are checked in S3 (exist, right type, within size). Video
length cannot be checked server-side (no video tooling); the admin enforces 30 s. New
dependency `@aws-sdk/s3-request-presigner`.

**Admin** (`pages/AdsManager.jsx`, new `pages/adsUpload.js`). One media picker for image
or MP4. A picked video is checked in the browser (type, size, length), its poster drawn
from an early frame, then video and poster upload straight to S3 with a progress label
("Uploading video 45%") before the ad is saved. Ribbon field, list badge and preview
ribbon removed; list shows a "Video" badge; the preview is the clean card (four rounded
corners, tiny "Ad", muted video with a speaker mark). The old `ctaText` stays in the
database but nothing reads or writes it.

**App** (`components/AdCard.js`). Video ads use `expo-video`: muted, looping, playing
only while the card is on screen in the section on screen with the app in front; paused
otherwise; poster shown until the first frame. Speaker button bottom-right toggles sound
and resets to muted when the reader leaves the card. `utils/adStore.js` no longer skips
video ads and pre-caches video posters. `SegmentPager` tells the ad card whether it is
the current page. New dependency `expo-video` (native: new development build required).

**Found in the owner's phone test and fixed before commit.** (1) The ad card's bottom
corners were hidden and the speaker button half cut: the card is laid out at the page
height, which runs under the app's bottom bar AND the phone's navigation bar; a fixed
68 px clearance was too little. `SegmentPager` now measures the height it is actually
given and tells the ad card how much to keep clear (`bottomGap`). (2) The video took time
to start: the ad was placed only one card ahead. It is now placed up to two cards ahead
(`requestAd(…, { lookahead })`), so the player has two swipes to load; the ad still
appears after the same number of cards. The admin suggests ~5 MB, 720×1280 videos for a
quick start on mobile data. All other video checks passed on the phone (muted autoplay
and loop, speaker on/off without opening the link, pause on swipe-away, muted again on
return, tap opens the link, stops in the background).

**Second phone check (owner):** corners and speaker now visible; the 8 px strip left
between the card and the bottom bar was removed — the ad card now sits flush on the bar.

**Card corners, every section (owner, 2026-10-07).** The space behind the rounded
bottom corners showed white against the black bottom bar. A first fix rounded each
card's own bottom (black behind); at rest it looked right, but mid-drag the owner saw
square edges meeting rounded corners at the top (card sliding under the square tab bar)
and the bottom. Final version: cards move inside ONE window rounded at all four corners
(`SegmentPager` `cardWindow`, 12 px) — white behind the top corners, black (bar colour)
behind the bottom ones — so a card always slides under a rounded edge. Applies to all six
sections and ads; `ItemCard` unchanged. The "stack" motion (next card waiting behind
instead of attached below) is a separate, native change — next commit.

**Ad specifications — fixed reference (owner, 2026-10-07).** A first version measured each
uploaded file and stored its size/resolution/length; the owner wanted a fixed design
reference instead, so that was removed before commit. The Ads page now has a static
**Ad specifications** table and an ffmpeg export recipe. Choices and reasons:
- 9:16 portrait: the card fills a portrait phone screen (about 9:16.5 on the test phone);
  9:16 is what advertisers already make for Reels/Shorts/Stories. Up to ~6% is trimmed at
  the edges depending on the phone — hence a safe zone (100 px sides, 160 px top/bottom on
  the 1080×1920 grid) and clear corners for the "Ad" mark (top-right) and speaker
  (bottom-right).
- Image 1080×1920, JPG q80 or WebP, under 400 KB: matches the stored 1080×1920 WebP; phone
  screens are ~1080 px wide, so more pixels add bytes, not sharpness.
- Video 720×1280, H.264 High yuv420p, ~2 Mbps (CRF 23, capped 2.5 Mbps), 30 fps or source
  rate, keyframe every 2 s, AAC 128 kbps 48 kHz, +faststart: on a ~6" card 720p is visually
  indistinguishable from 1080p at about half the data; yuv420p 8-bit plays on every
  Android device; faststart lets playback begin before the file finishes downloading; a
  2 s keyframe interval keeps the start and loop quick. 6–15 s best (≈2–4 MB), 30 s max.
- Starts muted: captions/on-screen text for anything spoken.

**AWS (one-time, owner):** a CORS rule on the `explora-content` bucket allowing PUT from
the admin's origin — see RUNBOOK.

**Tests.** Backend: signed URL shape and size refusal, token required, ad creation
refused until both objects exist with the right type, bad keys refused, video listed
publicly — all offline with simulated S3. Admin: page renders with a video ad, no ribbon
anywhere, video preview present. The owner's pass on the phone is the real test.

## 2026-10-03 — Ads, session 3 of 4: the app — ads as cards (branch `feature/ads`)

**Owner decision during this session:** ads should flow like content — no overlay, no
close button — "as smooth as possible". A first version drew the ad as a full-screen
overlay (safest for the list logic); it was replaced before commit. The owner also
wanted some readers not to notice they had seen an ad; that part was declined and
recorded: ads must stay identifiable (Google Play ads policy, ASCI code, India's 2023
dark-pattern guidelines name "disguised advertisement"). Agreed compromise then: the word
**"Sponsored"** in small type; reduced on 2026-10-06 to a 10 px "Ad" mark (see below).

**How it works.** When the reader arrives on a content card and an ad is due, the ad is
placed directly after that card; the next swipe reveals it and the one after continues
the section. `SegmentPager` draws `rows` = content cards + ad cards, but everything that
counts positions in the content — seen marking, seen tail, caught-up toast, load-more,
search jump-to-card, prefetch — works on the content index of each row, so ads cannot
disturb them. Rows are only ever added AFTER the reader; placed-but-unseen ads are
withdrawn when the section goes off screen or its list is re-laid from the top; seen
ad cards stay where they are until the next re-layout.

**Card look** (`components/AdCard.js`, owner 2026-10-06 after the first phone test): a
clean image page — the ad image alone in a card with all four corners rounded (12 px),
8 px top inset, bottom kept clear of the app's bottom bar so the lower corners show. The
blue ribbon is not drawn in the app (owner decision; the admin's ribbon field is now
unused — to be removed or repurposed in session 4). The owner also asked to drop the
"Sponsored" label; kept instead as the smallest compliant mark: "Ad", 10 px, top-right,
75 % white. Tap anywhere: opens the UTM-tagged link and records a click. Impression
after 1 s on the ad card.

**Pacing** (`utils/adStore.js`, on the phone, nothing identifying leaves it): every
card the reader SWIPES onto in the section on screen counts — PagerView's own selections
when a section mounts or a search jumps do not (first phone test: mount events of
neighbour sections placed an ad in News that then appeared after one swipe; fixed before
commit); first ad after `firstAfter` arrivals per app session, then at most
every `every`; at least `minGapSec` between ads; the same ad not again within
`sameAdCooldownMin` (survives restarts); the ad shown longest ago wins; section targeting;
video skipped until session 4; at most one placed-but-unseen ad app-wide. Pacing is
charged when an ad is SEEN, not when placed. No ads in saved mode, over a stale list, or
on the toast arrival.

**Config and events.** `GET /api/v1/ads` after startup (never delays it), every 2 minutes
while open, on return to the foreground; last copy kept on the phone; ad images
pre-cached. Events queued on the phone, sent every 15 s / at 20 / on backgrounding;
failed sends stay queued (max 500).

**Files.** New `utils/adStore.js`, `components/AdCard.js`; `api/v1.js` (`getAds`,
`postAdEvents`); `components/TabPager.js` (starts the store after boot);
`components/SegmentPager.js` (rows layer, place/reveal/withdraw, impressions; `maybeToast`
returns whether it fired). `ItemCard.js` untouched.

**Tests.** Pacing exercised offline with a simulated clock: first-after, every-N, gap,
cooldown, rotation, section targeting, withdraw costs nothing, single pending, kill
switch, event batching. The owner's pass on the phone is the real test.

**Dev environment fix in the same commit.** First phone test showed no ads because every
API call failed: the phone could reach the bundler (8081) but not the backend (5000).
Two causes, neither in the app: Windows had no inbound allowance for port 5000 on the
current network (fixed with a firewall rule, see RUNBOOK), and the PC's address had moved
from `.195` back to `.194` while `package.json` still hard-coded `.195`. `dev` / `dev:debug`
now use `API_BASE=auto`; `app.config.js` picks the PC's current LAN address at bundler
start (virtual adapters skipped). Release builds are unaffected (`eas.json` sets Render).

## 2026-10-03 — Ads, session 2 of 4: admin panel (branch `feature/ads`)

New sidebar section **Ads** with two pages:

- **Ads** (`/ads`, `pages/AdsManager.jsx`): the global switch (ON/OFF, default OFF), "first
  ad after N cards" and "one ad every N cards"; a warning when ads are on but none is
  running. Ad list with thumbnail, link, ribbon text, status (Running / Scheduled /
  Ended / Off), dates, sections, lifetime impressions, clicks, CTR, an on/off toggle,
  edit and delete (statistics are kept). Create/edit dialog with a phone-shaped preview
  showing the reader's view: full-screen image, small "Ad" label top-left, and the blue
  half-width ribbon when ribbon text is set. Dates are picked as days in India time
  (start 00:00, end day included).
- **Ad stats** (`/ads/stats`, `pages/AdStats.jsx`): date range (default last 30 days),
  optional single ad; totals (impressions, clicks, CTR), per-ad and per-section tables,
  a per-day table with bars, CSV download. Deleted ads show as "(deleted ad)".

`pages/adsShared.js` holds date (India time), status and formatting helpers. No new
admin dependencies — Chakra only, no chart library. Routes in `App.jsx`, links in
`components/Sidebar.jsx`.

**Tests.** Both pages rendered in a simulated browser against a fake API (list, status,
CTR, switch label, empty-form guard, stats with a deleted ad); date helpers checked for
India-time day boundaries. The real test is the owner's pass in the browser.

**Pacing (owner, 2026-10-03, during this session's test).** Card counts alone are not
enough: a reader should not see the same ad again for 3–4 hours, and two ads should
never come close together. Two settings added to `AdSettings` (backend) and the settings
card (admin): **gap between any two ads** (`minGapSec`, default 120 s, 0–3600) and **same
ad again after** (`sameAdCooldownMin`, default 180 min, 0–1440). Both are returned by
`GET /api/v1/ads`; enforcement happens on the phone in session 3 (per device, nothing
identifying leaves it): an ad slot shows nothing unless the card rule, the time gap and
the per-ad cooldown all allow it, and other ads remain eligible during one ad's cooldown.
Backend route test and admin render test re-run with the new fields.

**Reader-facing look agreed for session 3:** "Ad" label top-left (ads must be
recognisable as ads), blue `#2563EB` ribbon, half width, bottom-left — a rectangle with
only its right-hand corners rounded (8 px), not a pill (owner, 2026-10-03).

**Owner test (local backend, admin pointed at `localhost:5000`):** ad created with image,
ribbon and section; listed as Running; edit and on/off toggle work; Ad Stats loads.

## 2026-10-03 — Ads, session 1 of 4: backend (branch `feature/ads`)

Owner decision 2026-10-03: sold, full-screen ads in the feed, controlled from the admin
panel, with stats; four one-go sessions — backend, admin panel, app, video — on branch
`feature/ads`. Stable point tagged `v1.0-rc1` (= `main` at c7a0f41); Render deploys only
`main`, so the hosted backend is untouched until the branch is merged.

**Added.** Models `Ad` (name, media image/video, link, ribbon text, active, optional
start/end, target sections, UTM campaign), `AdSettings` (kill switch — **off by default** —
first ad after 4 cards, then every 8), `AdStat` (daily impressions/clicks per ad per
section, India-time days, no device identifiers). Routes in `routes/adRoutes.js`: public
`GET /api/v1/ads` and `POST /api/v1/ads/events`; admin `/api/v1/admin/ads` CRUD, settings,
stats. Images become 1080×1920 webp + 270×480 thumbs in S3 `ads/`. Links get UTM tags at
serve time. Video files are refused until session 4.

**`server.js`.** Ad routers mounted before the engine routers; the admin-token gate
exempts exactly `POST /api/v1/ads/events` (the app has no token); that path gets its own
limit of 60 requests/min per IP. The admin ads router requires a token on READS too,
unlike content reads — ad stats are advertiser data.

**Tests.** Route logic exercised offline against in-memory models (UTM, India-time day
rollover, multipart field parsing, kill switch, auth on reads, video refusal, event
bucketing, stats shape). `scripts/ads-smoke.js` runs the same path against the real
server, Mongo and S3, and cleans up after itself. Docs: API.md "Ads" section.

## 2026-10-03 — Seen cards go to the back; caught-up toast (owner decision 2026-10-02)

Replaces the never-wired hide-seen idea, recorded as "OFF at launch" on 2026-09-18 and
reversed by the owner on 2026-10-02. With 2–30 items per section, hiding seen cards would
empty sections within a visit or two; moving them behind the unseen ones never does.

**Behaviour.**
- A card counts as seen after 1.5 s on screen in the section the reader is looking at
  (a quick flick does not count). Per segment, per phone, kept until uninstall; capped
  at 500 per segment.
- Whenever a list is laid out — first open, return to a section, disk hydration,
  pull-to-refresh — unseen cards come first and seen ones form a tail; each group keeps
  its own order (stable split). News stays newest-first inside both groups.
- Pull-to-refresh shuffles (outside News) BEFORE the split, so each group is shuffled
  separately and a seen card never returns to the top (owner condition).
- The order never changes while the reader is in a list — only at those layout moments —
  so no card moves under a finger.
- Load-more is also triggered three cards before the seen tail; new unseen cards are
  inserted before it (or appended, if the reader is already in the tail).
- Toast, every time the reader arrives at the end of a section moving forward (the first
  seen card, or the last card when nothing is seen) — owner chose "every time" after
  testing once-per-session:
  "This one's finished! 🐒 / Swipe sideways for more to explore. Stay curious."
  When no other section has anything new (reached its end this session, or fully loaded
  and all seen): "You've read everything! 🐒 / Time to rest your eyes. We'll have more
  soon."
- Saved (bookmarks) mode is never reordered and never marks cards.

**Files.** `apps/mobile/src/utils/seen.js` (rewritten: in-memory sets primed from disk,
debounced persist that merges with the disk copy, old API kept);
`apps/mobile/src/utils/activeSegment.js` (new: which section is on screen — neighbours
are mounted since REGRESSION 16 step 2 and must not mark their card 0; a module store,
not a context, so a section swipe re-renders nothing); `apps/mobile/src/hooks/useSegments.js`
(`orderForReader`, `tailStart`, tail-aware `loadMore`, `hasUnseenElsewhere`,
`markSectionFinished`, known segment keys); `apps/mobile/src/components/TabPager.js`
(primes seen sets before sections mount; reports the active section);
`apps/mobile/src/components/SegmentPager.js` (dwell timer, toast, load-more before tail).

**Found and fixed during testing.** The "read everything" check first looked at each
section's cached first page; long sections (News 27, Tell Me Why 30) always report more
pages, so the toast could never appear. Now a section also counts as done once the reader
reached its end in this session.

**Verified on the development build (owner):** seen cards move to the back after a full
restart; the section toast appears on reaching the end, every time; the
"read everything" toast appears in the last section finished; pull-to-refresh (Movie
Minute, three pulls) keeps the seen card last while the others shuffle.

**Not changed:** `SEEN_ENABLED` in `app.config.js` is still not read by anything — the
feature is always on. Remove the flag in a later tidy-up.

**Dev environment, for the record:** the phone could not reach the PC's bundler
(`ERR_ADDRESS_UNREACHABLE`) after a router restart; the Windows Wi-Fi profile needed to be
**Private**. A fresh development build was made (`eas build --profile development`) because
the earlier one had expired on EAS. Both noted in RUNBOOK.

## 2026-10-02 — Startup no longer blank when the server is slow or unreachable; icon crop fix

**Found on the first preview APK (2026-09-25), on mobile data with no PC involved.** Warm
open ≈ 3 s, swipes smooth. But after 20 minutes idle (Render's free instance asleep) the
app opened to a blank page with only the search bar and never recovered; a force-close
worked only because Render had woken by then. Same cause as the "transient" Network Error
seen the same morning on `dev:hosted` — that earlier diagnosis was wrong.

**Cause.** Content was cached on the phone, but the SECTION LIST was not, and the startup
fetch ran once with no retry and no error state (`Promise.all` in TabPager's boot effect;
the rejection went unhandled — the "Uncaught (in promise)" in the log). No list → no tabs
→ blank.

**Fix — `apps/mobile/src/hooks/useSegments.js`, `apps/mobile/src/components/TabPager.js`:**
- Section and category lists are saved on the phone after every successful fetch
  (`meta:v1:segments`, `meta:v1:categories`; outside the feed-cache prefix so the pruner
  never drops them) and read back at startup — a returning reader opens instantly even
  with the server asleep or no signal.
- When opened from the saved list, the app refreshes it in the background for the NEXT
  launch only; the tab bar is not reshuffled mid-session (ADR-014). Cost: an admin change
  to sections or categories reaches a returning reader one launch later.
- First launch ever (nothing saved): `fetchSegmentsPatiently` retries on a 0/3/6/10/15/20 s
  schedule (covers a free-tier Render wake-up), with a "Connecting…" screen; if every
  attempt fails, "Can't reach QuickRead" with a Retry button that re-runs startup.

**Verified on a fresh development build** (fresh install = true first launch): server
off → Connecting… → Can't reach QuickRead; Retry starts a new round of attempts (log);
with the server reachable the app loads and the list is saved; server off again → app
opens straight from the saved list, cached sections browsable. Testing hit one snag: the
PC's LAN address had moved from .194 to .195 (router lease), so the dev scripts pointed
at nothing — `apps/mobile/package.json` `dev`/`dev:debug` updated to `192.168.31.195`.
A router DHCP reservation for the PC would stop this recurring (optional).

**Icon crop.** The first preview APK showed the monkey clipped by the launcher's mask.
`adaptive-icon.png` regenerated with the monkey at 50% of the canvas (was 62%), inside
Android's safe zone. Visible from the next native build.

**Also:** the old development build had expired on EAS; a new one was built
(`eas build --profile development`) and carries the teal icon and splash.

## 2026-09-25 — Card pills follow the theme (dark-mode fix)

`apps/mobile/src/components/ItemCard.js`: the two split capsules (logo pill, action
pill) were hard-coded white. In light mode they matched the card and read as notches cut
into the image edge — the intended look; in dark mode the same white floated as capsules
on the dark card. Both now take `colors.surface`, the card's own colour, so they are
notches in both themes. Owner confirmed dark and light. Note for the record: the first
version of this change was mistakenly built on a stale project-folder copy of the file
(pre step-1), briefly re-introducing the double render; caught from the log, rebuilt on
the committed copy before commit.

## 2026-09-25 — App icon: teal adaptive icon and matching splash (owner decision)

Owner decision: display name stays **QuickRead**, Android package stays
`com.quickread.app` (permanent once published). Icon background chosen after several
preview rounds: **teal `#12B5C2`** — complement of the banana, keeps the monkey's brown
outline crisp, and rare among common app colours (greens, reds/pinks/oranges, blues), so
it is found quickly on a home screen. "For now; revisit if issues come up."

`apps/mobile/app.config.js`: `icon` stays `logo_icon.png`, now a 1024 px teal square;
new `android.adaptiveIcon` (foreground `adaptive-icon.png`, transparent monkey in the
safe zone, background `#12B5C2`); new `splash` on the same teal. `logo_icon_source.png`
is the original transparent 389 px monkey, kept as source. Known softness: all icons are
upscaled from that 389 px source; a larger original later replaces them in one commit.
A 512 px Play-listing icon was generated for the store form (kept outside the repo).
Icon and splash change only in a new native build.

## 2026-09-25 — Phase 4 begins: backend hosted on Render; clients pointed at it

The Node backend now runs on the internet instead of the owner's PC. This was the one
item blocking a store release: `app.config.js` defaulted to `localhost`, so a release
build made before today would only have worked on the owner's home Wi-Fi.

**Hosting.** Render web service `explora-backend` (root `apps/backend`, `npm install`,
`npm start`, free tier for now) at https://explora-backend-qqhu.onrender.com, connected
to the existing MongoDB Atlas cluster (free tier, Mumbai; network access already allowed
`0.0.0.0/0`) and the existing `explora-content` S3 bucket. No code change was needed:
`server.js` already read `PORT`, CORS from `ADMIN_ORIGINS`, and every secret from the
environment. Environment variables were imported from `apps/backend/.env`; a duplicate
`MONGO_URI` and the fixed `PORT` were removed before deploy. Auto-deploys on push to
`main`.

**Verified end to end.** Reads from a browser outside the LAN (`/api/v1/segments`,
`/api/v1/content/believe`). Admin panel pointed at Render via `apps/admin/.env`
(`VITE_API_BASE`): login, dashboard stats (66 items), and a single-image upload
(`ZZTEST Render upload`) whose image and thumbnail landed in S3 through Render. Phone
dev build via the new `npm run dev:hosted`: sections, content and images all from the
hosted stack; API requests 340–740 ms over Wi-Fi. One transient "Network Error" on the
first attempt, not reproduced — most likely the free instance waking.

**Repo changes (this commit):** `apps/mobile/eas.json` — `preview` and `production`
profiles set `API_BASE` to the Render URL, so release builds are hosted-by-default;
`apps/mobile/package.json` — `dev:hosted` script; `docs/RUNBOOK.md` — first real version
(where things run, deploy, rollback, env var names, client pointing, TODOs for Sentry,
uptime, backups, Node pinning); PLAN status.

**Decisions and open items.** Owner is weighing Render Starter ($7/month, always-on)
against self-managed AWS (Lightsail); the free tier stays until Play submission, and the
decision is deferred. Not moving AWS resources to another account (2026-09-25). Noticed:
Believe It or Not carries test items (`1222222222222`, "Sample Believe It or Not",
`ZZTEST Render upload`) — a content-cleanup pass goes on the pre-launch checklist.
Node version on Render (24.x default) differs from local; pin via `engines` before launch.

**Store-ready path from here:** release build (EAS `production`) → real-connection
measurement + regression sweep (Session B, includes REGRESSION 16 step 3) → Play Console
(developer account, listing, content rating, data safety, hosted privacy policy) →
internal test track → production. Deferred to after launch by owner decision 2026-09-24:
multi-language + TTS, Google sign-in, auto-advance.

## 2026-09-24 — Section swipes: neighbour sections stay mounted; tab-bar highlight decoupled from the mount (REGRESSION 16, step 2 of 3)

`apps/mobile/src/components/TabPager.js` only. JS-only, no native rebuild. Measured on
the development build with `dev:debug` logs; owner confirmed by feel at each step.

**The change.** Only the active section used to be mounted — every neighbour was a
blank View — so each section swipe landed on a white page and built that section's
cards from scratch (≈ 430–475 ms even with data cached, after step 1). Now the active
section and its immediate neighbours are mounted (`MOUNT_RADIUS = 1`, matching the
pager's `offscreenPageLimit={1}`); a swipe reveals a finished page and the new far-side
neighbour is built after landing, out of sight. `MOUNT_RADIUS = 0` restores the old
behaviour. Checked safe against: usage-based ordering (ADR-014 — usage counts only when a
vertical swipe finishes IN a section), the gesture bus (ADR-015 — set only by the
section actually being dragged), and memory (~4 cards per mounted section).

**What the measurement then exposed, and the fixes that followed.** With the page
arriving instantly, the tab-bar highlight visibly lagged it. Traced with temporary
commit-time logs (removed before this commit):
1. The settle render both recoloured the highlight and built the new neighbour in one
   pass — highlight committed 100–170 ms after settle. Split into `stripeIndex`
   (highlight) and `mountCenter` (mounting, set on a 32 ms timer after the settle).
   `InteractionManager.runAfterInteractions` was tried first and did NOT defer — the
   native pager is not an interaction it tracks — and it is deprecated; recorded so it
   is not tried again.
2. Every `TabPager` re-render re-rendered all mounted sections (fresh inline callback
   per section). Sections are now rendered through a `memo`'d `SegmentPage` with a
   stable `consumeFocus(segKey)` callback. Highlight commit dropped to 45–75 ms after
   settle on every swipe (≈ 20 ms of that is the pager's event delivery).
3. Following-the-finger highlight (from `onPageScroll`) was added but is inert on this
   device: the scroll-position events arrive in a burst at the settle. Kept because it
   is correct where events stream; not counted on.
4. Two Search-page regressions from the split, both fixed the same day: the highlight
   targeted the hidden Search page mid-swipe (strip jumped and scrolled while still
   visible) — target now clamped to page ≥ 1; and after that clamp a strip the reader
   had dragged aside no longer re-centred on return from Search — the centring effect
   now also runs on the settled page.

**Owner checks passed:** section swipes (News ↔ Tell Me Why, full run across all
sections), vertical card swipes (12 page changes at 346–380 ms, within the REGRESSION 13
baseline; diagonal stayed vertical), category filter applied/cleared across mounted
sections, Search → other-section result lands on the card and is not re-selected on
return, back button, Search ↔ first section. Owner's verdict: swipes no longer sticky;
tab-bar highlight "a little laggy" at 45–75 ms on the dev build — accepted; the release
build (step 3, Session B) is the judge of the final feel. The owner also noted a tab-bar
behaviour around Search they chose to leave as is; not recorded in detail at their
request.

**Measurement note.** For section swipes use the span from the swipe's "Preload skipped"
line to the section's "Page 1/…" line, or the settle → highlight-commit span; the
`[Perf] data … memory-mount` number now also fires for neighbours the reader cannot see
and is no longer a swipe measure.

## 2026-09-23 — Section swipes: cards no longer built twice (REGRESSION 16, step 1 of 3)

Measured 2026-09-21 on the development build, `dev:debug`, steady swipes between
neighbouring sections. Finding: only the ACTIVE section is mounted (TabPager renders a
blank page for every non-active neighbour), so every section swipe lands on a white
page and rebuilds that section's cards from scratch — even a section left one second
earlier. Data is never the wait (always "Preload skipped (cached)"); the wait is screen
building. It scales with card count: Believe / Read Bites (2 cards) felt fine, News /
Tell Me Why (5) and Top 10 (2 × 10 images) felt sticky. Not an owner decision — the app
was tuned for fast prefetch/preload, and this mounting gap undercut it. Owner's chosen
order: (1) stop building each card twice, (2) keep neighbour sections mounted,
(3) re-measure on the release build in Session B.

**Step 1, this commit — `apps/mobile/src/components/ItemCard.js`.** The effect that
resets a card's images when it is handed a different item also ran on first mount,
re-setting the list the initialiser had just produced as a new array, so React
re-rendered every card a second time on every section visit (each "Image chosen" line
appeared twice in the log). The first run is now skipped via a mount ref; later runs are
unchanged. Top 10 also recomputed its 10-image list on every render; it is now computed
once in the initialiser.

**Measured (swipe landing "Preload skipped" → "Page 1/…"), before → after:**
Top 10 ≈ 690 ms → ≈ 430 ms · Tell Me Why ≈ 620 → ≈ 475 · News ≈ 580 → ≈ 475 ·
Believe ≈ 330 → ≈ 300. Every "Image chosen" line now appears once. Owner check: card
images normal, Top 10 in-card image swipe normal, Tell Me Why cards each show their own
picture. Owner still feels the stickiness: the remaining wait is the blank-neighbour
mount itself, which is step 2.

**Correction on record:** the `[Perf] data … memory-mount` number stops at the first
draw, so it cannot see the second render this removed; the landing-to-"Page 1" span is
the measure to use for section swipes.

## 2026-09-21 — Cleanup batch (Session A): reader-safe section names, admin timeout stopgap (queue item F), mock Reorder page deleted, upload-form blank page fixed, owner decisions recorded

One commit, five small code changes, no native rebuild. Decisions were taken by the
owner on 2026-09-18; the work landed 2026-09-21.

**1. Section names are reader-safe (REGRESSION 4).** `apps/backend/models/SegmentControl.js`:
the fallback labels were admin menu wording — "News Upload", "Top 10 Upload", "Movie
Minute Upload", "Read Bites Upload" — and `/api/v1/segments` serves the fallback to the
phone's tab bar whenever a segment has no saved label. They are now News / Top 10 /
Movie Minute / Read Bites / Believe It or Not / Tell Me Why?. A label saved in Segment
Manager still wins. Caveat recorded: the old `backfill-labels` helper writes the
fallback INTO the database, so if it was ever run, an "... Upload" name is a saved label
and has to be renamed by hand in Segment Manager — the code cannot reach it.

**2. Admin timeout 60 s → 5 min (queue item F, REGRESSION 8).**
`apps/admin/src/api/client.js`: `timeout: 300000`, with a comment pointing at
REGRESSION 8 and Phase 4 F11. Stopgap by owner decision: it stops the false "failed"
the browser showed when 46 s of honest image retries outran the old limit. The real
fix — imports as background jobs — stays in Phase 4.

**3. Mock Reorder Content page deleted (REGRESSION 3).** Owner decision: delete, not
build — an honest absence beats a fake button. Removed
`apps/admin/src/pages/ReorderContent.jsx`, its `/reorder` route in `App.jsx` and its
`Sidebar.jsx` entry. Checked: nothing else imports it. An old `/reorder` bookmark falls
through to the Dashboard. Segment ordering in Segment Manager is a separate, real
feature and is untouched. Recorded, not fixed: the page was the only user of
`@hello-pangea/dnd`; if the admin's `package.json` still lists it, it is unused now.

**4. Bulk fixtures on our own S3 — DEFERRED to Session B.** The handoff allowed this
only if it was URL edits. It is not: all three fixtures (`bulk-test-believe.csv`,
`bulk-test-believe-longform.csv`, `bulk-test-top10.csv`) point at `picsum.photos`, and
there are no images at known addresses in `explora-content` to point them at (stored
image names are generated). It needs a small set of test images uploaded first — about
25 addresses across the three files. Fixtures unchanged in this commit.

**5. Upload form went blank when switching to Top 10 (found during this batch's test
pass, REGRESSION 15).** Pre-existing, not caused by the batch; the owner chose to fix it
here rather than only record it. All six upload links share one route and one
`ContentUpload` component, so clicking from, say, Tell Me Why's upload page to Top 10's
kept the old section's form for one render. Top 10 draws its ten rows from
`form.points`, which that old form does not have → "cannot read properties of undefined
(reading 'map')" at `ContentUpload.jsx:89` → the whole admin blank until F5. Switches
between other sections survived but logged React's "uncontrolled input" warning — same
cause. Fix in `apps/admin/src/pages/ContentUpload.jsx`: a thin wrapper renders the form
with `key={segment}`, so a section change builds a new form with the right fields from
its first render; the after-the-fact reset effect it replaces is removed. Confirmed
before the fix by the owner: a fresh load (F5) of `/upload/top10` always worked.

**Owner decisions recorded in PLAN (no longer "pending"):** hide-seen stays OFF at
launch · reader accounts / Google sign-in AFTER launch, off the pre-launch path · admin
category filter LATER (past a few hundred items) · pull-to-refresh outside News DONE
2026-09-14 · Reorder page DELETED · admin timeout STOPGAP now, real fix Phase 4.
Launch prep is reduced to Session B: release build + real-connection measurement +
regression sweep; perf dashboard UI only if the measurement needs it.

**Observed, not measured, not fixed (REGRESSION 16):** during the phone check the owner
noticed that swiping between News and Tell Me Why? — neighbours in the tab bar — feels
slow and sticky in both directions, unlike other pairs. This batch changed no mobile
file, so it is not caused here. Recorded as its own next item, measurement first.

**Noticed, not fixed:** the end of PLAN's decisions block carries a stray half-sentence
("(keep-content-on-filter-change; micro-thumbnail placeholders …") from an older edit.
Left as found.

**Docs in this commit:** CHANGELOG, PLAN, docs/REGRESSION (3, 4, 8, new 15 and 16 +
three new admin check items). docs/API.md and docs/DECISIONS.md unchanged — no route or architecture
change.


## 2026-09-18 — Load-more stickiness: measured, not reproduced, closed without code (queue item E)

**Measurement (owner's device, 2026-09-15, `dev:debug`, Tell Me Why, steady pace, cards
1 → 30 and five back).** Every page-change `dt` (finger-down → card settled), in order:
362 351 362 363 374 368 369 382 367 381 349 374 365 362 387 382 · 382 (load-more request
fired here; list grew 20 → 30 while the next swipe was in flight) · 373 386 356 370 352
401 415 379 365 358 351 349 — back up: 408 365 366 383 373. The swipes across the
boundary (382 → 373 → 386) are indistinguishable from the rest; the only slightly higher
values (401, 415) are six cards past it and inside the normal spread. No spike, nothing
felt. The suspected cause (windowing `renderedRef` resetting on the append) does not
produce a measurable effect, so the planned fix (reset only when the SET changes) is not
written. Per the plan: measure first — and the measurement says no.

**Baseline recorded in REGRESSION for future comparison:** page change ≈ 350–390 ms,
tight spread, no outliers; card content after page-select (`Page N/M` → first
`Image chosen`) ≈ 40–60 ms; bounce without a page change ≈ 60–120 ms. Unchanged since the
windowing work (2026-08-24 CHANGELOG: "swipe momentum dt unchanged at ~330–360 ms").

**Open recollection, recorded not disputed.** The owner recalls an earlier session (in
another tool) that optimised a swipe-related figure to 40–60 ms. The repo docs and both
perf instruments hold no such target for `dt`, whose definition (dragging → idle) has
not changed; the closest match in today's logs is the 40–60 ms page-select → card-content
gap above, which still holds. Two August screenshots the owner supplied show `dt`
50–575 ms with `idx` fixed at 0 throughout — bounces, not page changes — so they do not
compare to page-change figures. Neither side could produce the original transcript;
left here so the next person has the numbers instead of the argument.


## 2026-09-14 — Pull-to-refresh without remounting the pager; refresh = refetch + fresh order outside News (queue item D)

**The blink (REGRESSION 14).** `handleRefresh` bumped a `key` on the PagerView, rebuilding
the whole pager on every pull: every card remounted, every image detached and
re-attached. Removed. Two things replace it:

1. **Pager slots keyed by position, cards keyed by article.** The slots were keyed by
   article id, so a refresh that reorders the list physically MOVED the native page
   views — and the native pager followed the view it was showing to its new position
   (observed: "Page 20/20" right after a pull on card one; an interim ref-based
   "go to page 0" lost that race by ~160 ms). With `key="slot-<i>"` nothing moves and
   the pager stays on page 0 by itself. The `ItemCard` inside each slot keeps an
   article-id key, so it renews when its article changes (it holds per-article local
   state such as the vote) and is left alone when it doesn't. Windowing (`renderedRef`)
   was position-based already. Pull-to-refresh exists only on card one, so the reader
   is always on page 0 when it fires; no reposition call is needed.
2. **Refresh semantics, restated by the owner.** News: refetch, newest first. Every
   other section is timeless, so a pull means a FRESH LIST, not "newest first": the
   hook now refetches and shuffles the fetched page (`reload({ shuffle: true })`),
   and the shuffled order is what gets written to the memory and disk caches — so it
   survives leaving the section far enough for it to unmount. The old per-screen
   `localItems` shuffle fetched nothing and lived only in the screen, which is why the
   "default" first card came back after a section change (owner report, 2026-09-09).
   `useSegments.js`: module-level `shuffleArray`; `fetchFirstPage(opts)` /
   `reload(opts)` accept `{ shuffle }` and apply it before `setItems` and before caching.

**Verified on device (log 2026-09-14):** each pull in Tell Me Why / Movie Minute /
Believe / Read Bites hits the server and re-renders a different order; a News pull
hits the server and re-renders nothing (same list, no image lines, no blink); leaving
Tell Me Why two sections away and returning shows the shuffled first card, not the
default.

**Wrong turns, recorded.** (a) The first replacement was a synchronous ref-based
"go to page 0" — it lost to the native pager following the moved view. (b) Claude then
proposed "refetch, server order, for every section" and pitched the shuffle as a
placeholder; the owner had already decided non-News refresh gives a fresh list. One
round lost to each. Lesson for the record: the shuffle was a product decision, not
scaffolding — check DECISIONS/PLAN before calling existing behaviour a placeholder.


## 2026-09-09 — Layer 3 follow-up pair: stale + failed fetch → offline state; pills mask the image (queue item B)

**B1 — `useSegments.js`.** In `fetchFirstPage`'s error path: if the cards on screen are
STALE (they belong to the filter the reader just left) and the fetch for the new filter
failed, drop them and clear `stale` so SegmentPager's existing empty-with-error branch
shows "Can't connect / Try again" — instead of holding another filter's cards dimmed
and touch-dead forever. The late-response guard from the success path now covers the
error path too (a failure from an abandoned key cannot touch the newer key's screen).
Non-stale content is untouched: a failed background refresh of the reader's own cards
still never interrupts them. Verified on device: filter switch offline → offline state
with Try again.

**B2 — `SegmentPager.js`.** `needsOffscreenAlphaCompositing={stale}` on the dimmed
container. Android applies a parent's opacity per child, which made the pills over the
image see-through at 60%; flattening the subtree dims it as one layer. Only while stale
(offscreen buffer cost). Recorded as applied, not visually confirmed: on the LAN backend
the dim lasts too few frames to inspect, and with a disk-cached filter it never paints
at all. Owner closed the item on B1's evidence.

**Test note for the record.** The stale dim appears only for a filter the phone has
never fetched — the per-filter disk cache survives restarts, so any previously used
filter swaps in same-frame. To see it: clear the dev build's storage, or pick a
never-used filter. `SLOW_API_MS` is real (`apps/backend/server.js`) but needs a backend
restart after editing `.env`. JS-only — no rebuild.


## 2026-09-09 — Bottom bar closes the profile sheet (queue item C)

`TabPager.js`: `goHome` now also calls `setProfileOpen(false)`, and the bottom bar's
search button calls a new `goCategories` (close sheet, `go(0)`) instead of a bare
`go(0)`. Before, tapping home or search with the sheet open navigated underneath it and
left the user looking at a covered screen. The user button's toggle and the back-ladder
rung that closes the sheet are unchanged. Note for the record: the handoff named
`openSearch` as the second handler, but that is the Categories-page overlay opener; the
bottom-bar search button is `go(0)`, so that is what changed. Tested on device: home
and search each close the sheet and land where expected; user toggle and back button
behave as before. JS-only — no rebuild.


## 2026-09-08 — Diagonal-swipe steal FIXED: native patch to react-native-pager-view (ADR-015)

**The patch.** `apps/mobile/patches/react-native-pager-view+8.0.2.patch` (patch-package,
applied by the `postinstall` hook locally and inside EAS builds) rewrites the decision
in `NestedScrollableHost.kt`: when the vertical SegmentPager sits inside the horizontal
TabPager, the horizontal parent may claim a gesture only if horizontal travel exceeds
`HORIZONTAL_DOMINANCE_RATIO` (1.7 ≈ within 30° of flat) × vertical travel, judged ONCE
at the first slop crossing and latched for that gesture; otherwise the parent stays
blocked and the vertical pager keeps the touch. Upstream unblocked the parent in every
case and Android then claimed on sideways distance alone. Flat swipes take upstream's
unchanged path; vertical-parent behaviour untouched. ~48 changed lines, one tuning
constant. Full reasoning and the five permanently-dead JS approaches: ADR-015.

**Verification (owner's device, first EAS development build, k = 1.7).** Compiled
first try. Owner verdict: "looked and felt fine" — finger-follow intact on both axes.
Paging log: a 7-page vertical run inside News and back with zero stray segment
changes; a rapid horizontal hop across all six segments and back with every flick
landing. No angle-count instrument was used, so REGRESSION watch-item 10 is marked
FIXED with a standing re-verify on every pager-view/SDK bump (the patch targets a
third-party file), and a new "Nested-pager gesture" check block was added.

**Workflow change.** The phone now runs the QuickRead development build; Expo Go cannot
run patched native code. Rebuild only when native code changes; JS still hot-reloads.
README run step, REGRESSION dev-environment notes updated. First-run trap recorded: a
dev server started from `apps/mobile` leaves the backend down and every API call fails
with "Network Error" while the bundle loads fine — start from the root.

**Follow-up (same day, second commit):** `.gitattributes` pins `*.patch` to LF. Git had
warned it would convert the patch file to CRLF on the next checkout; a CRLF patch no
longer matches the LF Kotlin source and `patch-package` fails with "hunk failed" —
which would break `npm install` on any fresh clone, including a clean EAS build.

**Queue:** post-merge item A done. Next: B (failed-fetch-while-stale → offline state;
`needsOffscreenAlphaCompositing` on the dimmed card) and C (bottom bar closes the
profile sheet), then the product decisions pending in PLAN.


## 2026-09-02 — Diagonal-swipe steal: JS-side fixes proven dead, native patch chosen, development-build setup (checkpoint)

**Where the day started.** Post-merge queue item A. One full day of JS-side
gesture work is parked on branch `gesture-experiments` (d5371ab) and was reverted from
`main` by owner decision. Five approaches were measured on device (New Arch, Expo Go 57)
and every one lost the same race — nothing running in JavaScript can win or veto the
touch arbitration between the two nested pagers:

1. RNGH `waitFor` / `blocksExternalGesture` on pager-view — not honoured (child or
   ancestor geometry; extreme thresholds changed nothing, twice).
2. RNGH one-sided `simultaneousWithExternalGesture` — the vertical pager's native
   handler cancelled the pan at touch-down (began→died ≤1ms, 16/16).
3. RNGH `manualActivation` — `onTouchesMove` never delivered on this stack.
4. PanResponder ownership — capture claims succeed, but `onShouldBlockNativeResponder`
   is a no-op on Fabric; the vertical pager hijacked 1–26ms after every claim (15/15).
5. JS freeze-on-claim via `setScrollEnabled` — loses the race by 2–19ms.

Owner constraints, unchanged: Instagram-grade feel, finger-follow on both axes, no
snap-on-release recognition, no tab-tap-only navigation, no UI/UX change.

**Reconnaissance: where the decision is actually made.** Fetched and read pager-view
8.0.2's Android source (nine files). The steal is decided in ONE file,
`NestedScrollableHost.kt`, lines 70–97: the wrapper around the vertical SegmentPager
finds the horizontal TabPager as its parent, blocks the parent on finger-down, then on
the first movement past the slop distance decides direction (horizontal counted at half
weight, so "vertical-ish" ≈ |dy| > 0.5·|dx|). If vertical-ish, it UNBLOCKS the parent
on the assumption that a perpendicular gesture is of no interest to it — but the parent
(Android's paging list) claims any touch that travels far enough sideways, with no angle
test. That mismatch is the bug the experiments predicted.

**Decision (owner): Strategy A — angle test at the claim, as a native patch.** In the
"perpendicular" branch, when the parent is horizontal and vertical travel dominates by a
ratio k (measured comfort zone 1.7–2.0 ≈ 30° boundary), KEEP the parent blocked. The
block flag is native and synchronous and Android resets it when the finger lifts; no
`setUserInputEnabled` trick needed. Flat swipes (0–20°) take the existing "parallel"
path untouched. Planned refinement: latch the decision at the first slop crossing so a
gesture is judged once (a steep start that bends flat cannot hand off mid-gesture).
Strategy B (harden the commit: fling velocity / travel) was found NOT to live in
pager-view — those constants are inside Android's ViewPager2/RecyclerView library — so
it is no longer a two-liner and is dropped as the fallback of first resort.

**Development-build setup (this commit).** Patched native code cannot run in Expo Go,
so the app moves to an EAS development build — already on the roadmap because Google
sign-in needs one too. Done today, in `apps/mobile`: `expo-dev-client` installed
(`~57.0.18`); Android package name set to `com.quickread.app` (owner choice; permanent
once published); EAS project created and linked (`extra.eas.projectId` in
app.config.js — the CLI cannot write into a `.js` config, so it was added by hand);
`eas.json` generated with the default profiles (development = dev client, internal
distribution → installable APK); `patch-package` added with a `postinstall` hook so the
coming patch re-applies after every `npm install`, locally and inside the EAS build
(verified: hook runs, "No patch files found" as expected for now).

**Recorded, not fixed:** `npm audit` reports 10 moderate vulnerabilities in the mobile
tree; pre-existing, unchanged by today's installs, do not run `audit fix --force`.

Next: write the patch (Stage 3), first EAS development build, on-device test with the
DEBUG_LOGS angle logging, tune k, then ADR + REGRESSION watch-item 10 closure.


## 2026-08-31 — SDK 57 merged to main: full regression sweep passed, every perf metric improved

**The gate.** docs/REGRESSION.md, top to bottom, on the SDK-57 build — ~50 checks across
ten sections, one at a time on device. The migration produced ZERO open defects. Every
failure encountered had another owner:

- **Environment:** Windows silently reclassified the office WiFi as *Public* overnight,
  firewalling Node — the phone reported the PC "unreachable" for an hour. Fix:
  `Set-NetConnectionProfile … -NetworkCategory Private`. Now a dev-environment note that
  should be the FIRST check whenever the phone cannot reach the PC. Also: a stale Expo
  Go cured by reinstall; a transient Atlas DNS blip that healed itself.
- **Checklist ghosts:** the admin "category filter" never existed in the rebuilt admin;
  "reorder shows on the phone" was wrong because the phone sorts by the reader's usage
  first (ADR-014, decided today); "airplane-mode cold start" is impossible in Expo Go
  (the app's code is downloaded at every open) and is now marked release-build only;
  the last honest skeleton is unreachable on any phone with history. All corrected.
- **External outage:** the bulk fixtures' image host answered 522/503, so one row failed
  honestly after four retries while the other was correctly skipped as a duplicate —
  the pipeline behaving exactly right, and known gap 8 (admin 60s timeout) seen live.
- **Pre-existing, now recorded (REGRESSION 10–14, PLAN post-merge queue):** the diagonal
  swipe steal RECURRED on SDK 57 and is escalated to the angle-aware recogniser; the
  bottom bar does not close the profile sheet; Layer 3's dim never resolves when a
  fetch fails offline and Android renders the pills translucent during the dim (owner:
  must fix); pull-to-refresh rebuilds the pager (image blink); a load-more stickiness
  hypothesis pointing at the windowing reset.

**Perf verdict, same device (OnePlus CPH2487), SDK 53 baseline vs SDK 57:**
cold start → first content 1551ms from network → **1366ms from disk**; News warm mount
145 → **97ms** (−33%); Tell Me Why 151 → **73ms** (−52%); all mounts p50 91 → 73ms,
p95 188 → 159ms; server fetch p50 135 → 86ms — measured on a connection at 111 KB/s
against the baseline's 277 KB/s. Every metric improved on a slower network. Disk
hydration now wins in dev, retiring the dev-mode measurement caveat for good.

**Decisions today (owner):** ADR-014 — usage-first segment order; admin order is the
default for new readers and the tiebreaker, never a reshuffle of an existing reader's
UI. Product decisions recorded for later: refresh-then-shuffle vs shuffle-only on
non-news pull-to-refresh; rewiring the hide-seen system (currently a switch wired to
no bulb); reader accounts (Google first, phone/OTP only on demand — cost and
technicality analysed in PLAN).

**Also learned:** the app's ordering workflow, confirmed from code — the server is always
newest-first; News pull-to-refresh re-fetches; every other segment's pull-to-refresh
SHUFFLES locally without contacting the server, and the shuffle dies on restart.

Merge: `sdk-57-upgrade` → `main`. `main` had not moved since the branch was cut, so the
merge is a fast-forward; `pre-sdk57` remains the rollback tag for the SDK-53 world.


## 2026-08-30 — SDK-57 migration, Move 2: the jump. Expo 53 → 57, RN 0.79 → 0.86, doctor 21/21

One `expo install expo@^57.0.0`, one `--fix` alignment pass, two loose ends the tools
named (babel-preset-expo stranded in devDependencies at 13 — fixed with an explicit
`npm i -D babel-preset-expo@~57.0.0` after `expo install` claimed "up to date" while
having accidentally double-listed it; and the expo-image plugin added by hand to
app.config.js, which the tool cannot edit because it is dynamic). Doctor verdict:
21/21. React 19.2.3, react-native-pager-view 6 → 8 (two majors), TypeScript 6.

**What the jump exposed, found by on-device sweep:**
1. `cachePolicy="immutable"` was NEVER a real expo-image value — v2 silently ignored
   the unknown word (cards ran on the default policy all along), v3's stricter native
   enum threw a console error on every card render. Now "memory-disk", which is the
   behaviour "immutable" always intended; this is the first time it is actually in
   force.
2. Category tile images vanished — first the tapped tile, then (after moving tiles to
   expo-image) every tile EXCEPT the active one. Root cause was the tile frame's
   rounded-corner `overflow:"hidden"` child clipping, which misdraws on the new
   architecture until a style change forces a redraw (the active border being exactly
   such a change). Tiles now render via expo-image rounding their OWN corners; nothing
   depends on parent clipping. The logo stays on core Image (static asset, no symptom)
   with a move-it-if-it-blinks note.
3. SearchScreen used two newly deprecated APIs: SafeAreaView (replaced by a plain View
   — TOP_SAFE_PAD already padded past the status bar, as every other screen does) and
   InteractionManager for input focus (replaced by a frame callback + the same platform
   delay, timer cleaned up on close).

**First honest disk win in dev:** `ttfc/disk 835ms` on the first SDK-57 boot — on SDK
53 the dev bridge made AsyncStorage lose every hydration race, a recorded measurement
caveat. The new architecture retires that caveat: Layer 1 now works in development the
way it was designed to work in production.

**Recorded, not fixed on this branch:**
- Watch-item 10 RECURRED (diagonal swipe steal) — formally escalated per its recorded
  path: angle-aware gesture layer on the horizontal pager, FIRST task after the merge.
  Not mixed into the migration; a gesture rework inside an SDK jump gives every
  regression two suspects.
- Pre-existing: the bottom bar does not close the profile sheet — goHome/openSearch
  never touch profileOpen, so their effects happen underneath the open sheet. Two-line
  fix, queued after the merge.
- Vertical swipes felt sticky on first run, improved after warm-up — likely engine
  warm-up + cleared caches; re-judge at next session start, measure with the HUD if it
  persists.
- Expo Go on the Play Store currently serves SDK 54; the SDK-57 Expo Go came as a
  direct APK from expo.dev — dev-workflow note.

Remaining before merge: the FULL regression sweep (docs/REGRESSION.md top to bottom) on
SDK 57, then a fresh perf session for before/after comparison against the SDK-53
baselines.

## 2026-08-30 — SDK-57 migration, Move 1: five never-imported packages deleted (on SDK 53)

Branch `sdk-57-upgrade`; `main` frozen at tag `pre-sdk57`. Reconnaissance against actual
imports found five of the mobile app's seventeen dependencies referenced NOWHERE in app
code — `@react-navigation/native`, `react-native-screens`,
`react-native-safe-area-context`, `react-native-gesture-handler`, and
`react-native-reanimated` (only its babel plugin line existed, serving nothing) — all
leftovers from the original template; the app's navigation is entirely the custom
pager. reanimated is also the single most notorious breaker of the SDK 54 upgrade, so
for this project it became a deletion instead of a migration.

Removed the five from package.json and the reanimated plugin from babel.config.js (with
a note: if reanimated is ever added FOR REAL, its plugin returns, last in the list).
Verified on device, on SDK 53, full stack running: all segments, deep swipes, Read
More, filter apply/clear, Search, Saved — identical behaviour. The upgrade surface
shrank while standing on known ground.

A verification detour worth recording: the first sweep ran with the backend OFF (bad
instruction, owner caught the symptoms), and accidentally demonstrated the resilience
stack — feeds served from disk (Layer 1), Read More honestly failing (no disk copy of
bodies), and Layer 3's dim holding indefinitely because the new set never arrived.
Watch-note for after the migration: a dim that never resolves is only escapable via the
filter pill's ×; consider whether the offline state should also cover that path.

## 2026-08-30 — Correcting an omission: the Expo SDK 53→57 upgrade is now on PLAN

Scheduled verbally on 2026-08-14 — day one of the resurrection, when the SDK-53 Expo Go
bridge was installed precisely because the project had fallen four versions behind —
with a written promise to add it to the docs "at the next commit". The entry was never
written. Sixteen days of governance carried exactly one undocumented commitment, and it
was the owner's memory that caught it, not the docs. Recorded here as the failure it
was: the system works only when promises to it are kept.

Necessity, verified against current sources on 2026-08-30: Expo Go supports only the
latest SDK (the SDK-53 download the dev workflow depends on is a courtesy artifact that
can vanish); EAS backward compatibility for old SDKs runs out — public reports from May
2026 show even SDK 54 refused in places; and Google Play's target-API requirements age
old SDKs out of store eligibility regardless. Not necessary for today's development;
non-negotiable before launch.

Placed as launch-prep item ONE, ahead of the release-build measurement runs, because
measurements must measure the stack that ships. Docs-only commit.


## 2026-08-30 — Cache headers on public reads. Phase 3 is complete.

Express has ETagged every JSON response all along — the fingerprint half of HTTP
caching existed unused, because no header ever granted PERMISSION to reuse an answer.
`ctrl.cachePublic(maxAge, swr)` now grants it, declared per route: feed lists reuse for
30s (deliberately inside the app's own 60s memory-fresh window, so the wire never lags
the app's idea of fresh), single articles for 120s (bodies change far more rarely than
feed ordering), segments/categories for 60s — each with a stale-while-revalidate
window, the HTTP layer's mirror of ADR-009. Verified in the browser: the header on the
list endpoint, the ETag beside it, and revalidations transferring almost nothing.

Admin and authenticated routes carry NO cache header, deliberately and forever: the
admin must always see the truth immediately after an edit.

For one reader this is invisible; at the concurrent audience the project is built for,
it is the server doing each piece of work once instead of thousands of times — and it
is what makes a CDN a drop-in later rather than a redesign.

**With this, Phase 3 is complete.** Indexes (with their reconcile/drift script), the
shared-registry collapse, the login-path decision, and cache headers — everything the
phase held. What remains in the project is launch preparation: the perf dashboard UI
(ADR-011, design on file), release-build measurement runs, and watch-item 10 if the
diagonal swipe ever recurs.


## 2026-08-30 — Login-path drift resolved: `/api/auth/login` stays

Open since 2026-08-19: docs/API.md documented `/api/auth/login` (the live route, the
rate-limited one, the one the admin calls) while PLAN §5 specified `/api/v1/auth/login`
(the everything-to-v1 intention, never built). Decided: reality wins. The admin login is
personal-use (owner), and renaming the app's most security-sensitive path to improve a
label nobody sees is the ADR-007 argument again — a URL is a label, and you don't churn
a rate-limited sole-door route for one. PLAN §5 corrected; API.md's pending-decision
note replaced; REGRESSION gap 5 struck through. Zero code changed. Revisit only if a
public API or a second client ever appears.


## 2026-08-30 — Indexes completed: the filtered-feed tiebreaker and the duplicate check

An honest correction first: the feed's core indexes have existed since Stage 2A —
`{ createdAt, _id }` and `{ category, createdAt }` were declared in modelFactory all
along, and a fresh proposal to "add indexes" nearly re-did built work before checking.
What the check found instead were two real gaps:

**1. The category index lacked the `_id` tiebreaker.** The feed sorts newest-first with
`_id` breaking timestamp ties, and bulk import routinely creates several rows inside one
second — so a filtered feed over imported content forced a hand-sort on those ties. The
index is now `{ category, createdAt, _id }`, matching the sort exactly.

**2. The duplicate check had no index at all.** Every bulk-import row asks "does this
already exist?", matched on the segment's `dedupeOn` fields — a full collection scan per
row, invisible at 86 documents and a real cost at five thousand. Each collection now
indexes its own dedupe fields, read from the registry (so tell-me-why indexes
`question` and top10 indexes title+category with nothing hand-listed).

**The leftover, and its tool:** changing an index definition makes MongoDB build the new
one but never delete the old, so the boot left six obsolete `category_1_createdAt_-1`
indexes behind. `scripts/sync-indexes.js` (dry mode first, same pattern as the thumbs
backfill) reconciles the database to the code: the dry run predicted exactly six drops
and zero creates, the real run dropped exactly those six, and the re-run reports
0/0 — the script now stands as the index drift detector alongside the bulk-hint,
backfill and generate-shared checks. Scope deliberately narrow: only the six
registry-built content models; Category and SegmentControl are untouched.


## 2026-08-30 — The shared registry is now GENERATED. The last duplication is gone.

Since 2026-08-19 the project carried a "known duplication" note: segment definitions
lived in `engine/registry.js` AND in `packages/shared/src/index.js`, so adding a field
meant editing both, and drift bit twice (the wrong "Expected columns" hint; the mirror
not knowing top10 has a points array). That note is retired.

**How (ADR-013, option B — generation, not an endpoint):**
- The engine registry gained `ui` hints — display labels, text-vs-textarea, and which
  fields the admin table shows. This knowledge lived only in the mirror and no rule can
  derive it (readMoreUrl is 1000 characters and still a one-line box), so it moved into
  the single source. The backend ignores these hints entirely.
- `scripts/generate-shared.js` reads the registry and writes the shared file, with a
  loud DO-NOT-EDIT header. Its `--check` mode proved the output identical to the
  hand-written mirror BEFORE the first overwrite — the collapse changed nothing, and
  that was demonstrated, not assumed.
- `npm run dev` (and dev:debug) now regenerate the file automatically before anything
  starts, so under normal use drift is mechanically impossible. A hand edit to the
  generated file is overwritten on the next start, which is the point.

**Shape contract, deliberate:** the generated file is identical in shape to the old
one — top10 still lists only `title`, and the admin's array10 special case stands.
Collapsing a duplication and redesigning the client shape are different jobs; doing
both at once would give a regression two possible causes.

**Supersedes** the 2026-08-19 suggestion (in the old mirror's own header) to serve the
registry over an endpoint. That was written before the admin had five files importing
static shapes; an endpoint would make the admin unable to render until the backend
answers, and its failure is a blank screen at runtime where generation's failure is a
stale-but-working file caught by --check. Same principle as ever: pick the failure you
can recover from.

**Verified:** --check reported MATCH in two independent environments before the
overwrite; the full admin sweep (sidebar, dashboard, manager tables and edit forms,
upload forms, bulk-upload hints) behaves identically; the predev hook fires first on
every start.


## 2026-08-29 — Offline state: a dead network stops masquerading as an empty segment

REGRESSION gap 9, resolved. `error` had been exposed by the hook since the loading-path
work and rendered by nothing, so an unreachable server produced "No articles in this
section yet. Pull down to refresh" — precisely the wrong advice when the network is the
problem. An empty screen EXPLAINED BY A FAILURE now says "Can't connect" with a working
Try again button (disabled + "Trying…" while a retry is in flight).

Three boundaries, deliberate: content-on-screen with a failed background refresh stays
SILENT — a reader is never interrupted over machinery, and disk hydration means this is
most offline moments; saved mode is excluded — bookmarks are local, so a network error
there is a different bug that must stay visible as one; and the copy admits both
dead-WiFi and dead-server, because from the phone they are indistinguishable and the
honest claim is "couldn't reach", not a diagnosis.

Verified on device, five for five: airplane-mode cold key shows the offline screen;
retry fails honestly offline and succeeds after reconnecting; already-viewed segments
serve disk content offline with zero interruption; a genuinely empty filter keeps its
ordinary message with no retry button (the two empties never swap costumes); saved mode
works offline untouched.


## 2026-08-27 — Layer 3 shipped: a filter change is never a blank. Zero-loading plan COMPLETE.

**Option B (ADR-012, owner decision):** when the category filter changes, the previous
cards stay on screen — dimmed to 60% and touch-dead — until the new set lands. The dim
is the signal; the touch-block is the load-bearing part: a reader can never act on
content belonging to the filter they just left. On the warm path the swap is same-frame
and the stale state never gets a frame to paint.

**Three defects fixed on the way, each caught by verification rather than luck:**

1. **The in-place version wasn't the real flow.** Keep-previous originally lived inside
   the hook instance, which only works if the component survives the transition. The
   actual flow — pick a filter on the Categories page while the target segment sits
   beyond the horizontal pager's offscreen window — REMOUNTS the segment cold, with
   nothing to keep. Caught by the slow-motion test (owner screenshot: 1.5s of skeleton).
   Fix: a module-level lastShownPerSegment map (six entries, a few KB) so a cold
   filtered mount shows what that segment last displayed, dimmed, instead of a
   skeleton. The only skeleton left is a segment never viewed this session.
2. **A late-response race, pre-existing.** Each first-page fetch closes over its key,
   and nothing stopped an abandoned filter's slow response from overwriting the screen
   after the reader had switched again — masked before Layer 3 because blank-and-refill
   usually outran it. Every response now checks its key is still current; stale answers
   are dropped. Pagination is likewise blocked while stale cards are displayed, so two
   filters' content can never interleave.
3. **Fast networks make this work unobservable** — working perfectly and not existing
   look identical on office WiFi. Added SLOW_API_MS (env-gated, dev-only, loud warning
   when active, zero code when unset): artificial API latency that stretches every
   transition to legible speed on a physical device. Permanent dev tool; the perf
   protocol's answer to "physical devices cannot throttle".

**Deliberately NOT built, reasoning recorded:** preloading the filtered key from the
Categories page at tap time. Traced through: landing on the segment changes the page
index, which already fires the filtered neighbour-preload, and the landing segment's own
fetch starts at mount — which the dim now covers. The refinement buys ~100ms of fetch
head-start for real complexity. Withdrawn; do not resurrect without re-examining.

**The zero-loading plan (ADR-009) is complete.** Layer 1 disk hydration, Layer 2 boot
warm-up + mount hydration, Layer 3 never-blank filter changes, Layer 4 micro-thumbnails.
The skeleton survives only for first-install, never-viewed-this-session, and
empty-database states — which is where it was always supposed to live.


## 2026-08-26 — Diagonal-swipe mitigation: vertical drags now silence the horizontal pager

**The symptom (owner):** a top-to-bottom swipe at certain angles sometimes flipped
segments instead of scrolling cards. **The cause:** both pagers are native, and their
arbitration is first-past-the-touch-slop with no angle test — and Android hands the
touch stream to the horizontal PARENT first, so a diagonal drag can be claimed
horizontally before the vertical child ever sees it (nested ViewPager2's known
weakness).

**The mitigation:** a perfBus-style module bus (`src/utils/gestureBus.js`, deliberately
not a context — a context would re-render the tree on every drag). SegmentPager
announces "vertical drag in progress" from its existing state callback; TabPager drops
`scrollEnabled` for exactly that window, restoring it the instant the finger lifts. A
safety valve releases the lock if a dragging pager unmounts, so the horizontal axis can
never stay frozen.

**Verification status, honestly:** mid-gesture steals are now impossible by
construction, and nothing legitimate regressed (horizontal swipes, post-flick swipes,
Categories page all normal). Whether the FIRST-TOUCH race — parent claiming before the
child speaks — still bites is unconfirmed: the symptom was always intermittent and did
not reproduce during testing. Recorded as REGRESSION watch-item 10 with the escalation
path (an angle-aware recogniser on the horizontal pager) named, so a recurrence is a
lookup, not an investigation.

Also confirmed this session: the thumb fade appearing on horizontal entry but rarely
vertically is the designed interlock, not a gap — vertical prefetch usually wins the
race, and the thumb covers exactly the cases prefetch deliberately doesn't reach
(segment entry, and any card on a connection slow enough that prefetch lags).


## 2026-08-26 — Micro-thumbnails shipped end to end (ADR-010, zero-loading Layer 4)

**The owner's idea, implemented:** every image now has a ~1–2KB pixelated twin —
recognisably the picture at roughly 20–30% clarity — that appears essentially instantly
and cross-dissolves into the full version as it arrives. On weak connections the reader
sees a low-res photo sharpening; on fast ones the phases compress and it simply feels
seamless. All 86 images in the system are covered.

**Storage decision (Option A of ADR-010):** thumb URLs are STORED FIELDS, not derived by
URL convention. The registry's `thumbFields()` is the single naming source — any `image`
field implies `<field>Thumb` (String), any `imageArray` implies `<field>Thumb`
([String]) — consumed by the schema factory, both projections, both write paths, the
delete path and the backfill. Deciding argument, same as strict top10: recoverability. A
stored-but-absent thumb costs nothing at runtime; a guessed URL for a missing file would
fire a doomed request on every render forever, billed mostly to the 3G readers this
protects.

**Pipeline:** `processAndUpload` and `processUrlAndUpload` now return `{ url, thumb }`
(breaking change; both consumers updated in the same commit). Thumbs are ~1/7.5 scale at
quality 40 — 480×270 heroes become 64×36 (~1KB), 720×1080 top10 portraits become 96×144
(~2KB) — stored under `<prefix>/thumbs/<same filename>` so the pair is visibly a pair in
the S3 console. Deletion collects thumb fields alongside image fields, so removing
content can't strand orphan tiny files (verified live: both URLs died together).

**Phone:** both ItemCard image paths (single hero and each top10 slide) pass the thumb as
expo-image's placeholder with a 300ms eased cross-dissolve. First shipped at 150ms, which
the owner correctly called out as a blink — under ~200ms a crossfade reads as a cut, not
a fade. Thumbs deliberately bypass buildSizedUrl (a CDN transform of a 1KB file is pure
waste). Where no thumb exists every prop resolves to exactly the old behaviour.

**Backfill:** `scripts/backfill-thumbs.js`, registry-driven and idempotent, reads
originals via S3 GetObject and produces thumbs with the identical pipeline functions, so
a backfilled thumb is indistinguishable from a born-with-one. Dry run predicted 84; real
run made 84 with 0 errors (27 news, 3 movie-minute, 2 read-bites, 2 believe,
30 tell-me-why, 20 top10 slots); second dry run reported 0 to make, 86 already had one —
idempotency demonstrated, not assumed.

**Bandwidth honesty (ADR-009 budget holds):** thumbs ride in list responses as URLs
(bytes); the tiny files themselves load with the same visibility rules as their full
versions, just ~20× sooner. ~30KB per fully-browsed 20-item segment, spread across
actual browsing, never front-loaded.


## 2026-08-26 — Perf dashboard Stage 1 banked; UI deferred to launch prep (ADR-011)

**What's built:** `tools/perf-dashboard/` — a zero-dependency collector (plain node
http: /health, /probe, /ingest, one NDJSON file per session under git-ignored data/) and
an in-app exporter (`src/utils/perfExport.js`) wired by one guarded call in App.js. The
exporter needs no configuration: it derives the collector's address from API_BASE,
health-checks it once in dev (1.5s timeout) and goes dormant if absent; in release builds
it does nothing at all. Every session opens with a meta sample — platform, device, app
version, and a measured connection speed from a timed 25KB probe — so historical runs can
be compared with their network context attached.

**Verified on device:** samples flowed phone → collector → `data/<session>.ndjson`
(first session: OnePlus CPH2487, 277 KB/s, 19 batches), and the app behaves identically
with the collector stopped — the zero-impact contract demonstrated, not assumed.

**What's deferred, and why (ADR-011):** the dashboard UI, trend charts and deviation
engine wait until launch prep. The terminal p50/p95 summaries solved the active problem
(the windowing fix was diagnosed and verified with them alone); the UI earns its keep
when release-build baselines across real connection types matter. The full deferred
design lives in tools/perf-dashboard/README.md so any future session builds it without
re-deriving tonight's thinking. Banking the recorder now is the point: history only
exists from the day recording starts.

**Also observed this session:** Layer 1's first hydration win in the wild —
`data news disk 5ms`, twenty articles on screen from device storage before the network
answered, on a filter-clear with a cold memory cache. Dev-bridge AsyncStorage had lost
every previous race; the mechanism is confirmed real.


## 2026-08-26 — Perf instrumentation, and the windowed-rendering fix it pointed at

**The instruments.** New `src/utils/perf.js` (same capped-buffer style as perfBus, which
keeps answering "how do swipes feel" while this answers "where did content come from and
how long did it take"). Three sample kinds — `ttfc` (cold start to first content),
`data` per segment+filter tagged with source (memory-mount / memory / disk / network /
saved), `fetch` (raw request durations) — wired into every content-arrival path in
useSegments, with p50/p95 summaries printed every 20 samples in dev. Recording is always
on and costs a few hundred small objects; printing is dev-only.

**What the first session showed.** Data was never the problem: warm-cache mounts carried
zero network wait, yet 20-item segments (news, tell-me-why) took 447–539ms to appear
while 1–3-item segments took 11–46ms. The log showed why in plain sight: PagerView is not
virtualized, so `data.map` mounted EVERY card — all 20, and each twice — before first
interaction. Half a second of pure render on the main thread WAS the "better but not
perfect" horizontal feel.

**The fix: windowed rendering in SegmentPager.** Pages within offscreenLimit+1 of the
current position render their ItemCard; the rest are empty shells of the right height
that fill in as the reader approaches. One page per swipe + a 3–4 page window means a
shell cannot reach the screen unfilled. Once rendered a card stays rendered, so
back-swipes never regress and memory never exceeds the old render-everything behaviour;
the rendered set resets when the data array is replaced.

**Measured before → after, same device, warm cache:** news 447–533ms → 142–150ms;
tell-me-why 483–539ms → 129–161ms; render wall per arrival ~40 card renders → 10 (the
5-card window, twice — see below); swipe momentum dt unchanged at ~330–360ms; deep
vertical swiping fills exactly one new card per page with no blanks. The heavy-segment
mount penalty is gone.

**Recorded, not chased:**
- Every ItemCard still renders twice (two identical log waves ~100ms apart) — a
  memoization gap, now costing 10 renders instead of 40. Worth a look with the profiler
  in a future session.
- `data/disk` never won a race in these dev sessions: AsyncStorage over the dev bridge is
  slower than a 130ms same-WiFi API. Disk-hydration numbers are only meaningful from a
  release build on a real connection — a measurement-protocol caveat for docs/PERF.md
  when the dashboard lands.
- ttfc (JS start → first content) baseline: ~1360–1391ms across sessions.


## 2026-08-25 — Mobile: the zero-loading work (Layers 1–2), and three dead-code bugs it exposed

**Context:** the reader saw "Nothing to show" flash before every segment loaded, then a
white page, then content. Investigating that one symptom uncovered a chain of defects in
the loading path, all invisible for the same reason — the path never actually ran — and
led to a deliberate plan (docs/DECISIONS.md ADR-009) to make loading unobservable rather
than better-decorated.

**The original bug:** `loading` starts false and the fetch starts in an effect, which
React runs after paint, so there was always one painted frame where nothing had loaded
and nothing was loading. `isEmpty = !loading && items.length === 0` read that frame as
"this segment is empty". Fixed with a `settled` flag — has THIS segment+category answered
at least once — kept deliberately separate from `loading`, the same instinct as the
savedMode/category separation.

**What fixing it exposed, in order of discovery:**
- The skeleton guard was dead code: `loading && !items`, where items is always an array.
  The skeleton had never rendered once.
- The skeleton itself was invisible: painted with `colors.skeletonBase`/`skeletonHi`,
  neither of which existed in palette.js, so every block rendered transparent. Colours
  added to both themes; the component rewritten from six list rows (wrong shape) to a
  full-card placeholder mirroring ItemCard's geometry.
- A full-screen WHITE OVERLAY in SegmentPager — the loading indicator from before the
  skeleton — appeared whenever `loading` was true for ANY reason, including
  pull-to-refresh and every loadMore near a segment's end. Readers got a white sheet over
  content mid-scroll. Removed: nothing may cover content that exists.

**Layer 1 — disk hydration (stale-while-revalidate).** Every first page is persisted to
AsyncStorage (`feedcache:v1:*`, 12 most-recent keys, ~100KB cap). A cold start hydrates
from disk in one frame and refreshes silently behind it; the disk entry keeps its
original timestamp so hydration can never masquerade as fresh, and a guard stops a slow
disk read from overwriting a faster network response. Saved mode never touches disk, for
the same reason it never touched the memory cache. Airplane-mode cold start now shows the
last session's content instead of a blank screen.

**Layer 2 — boot warm-up + mount hydration.** All visible segments preload at boot
(current + neighbours immediately, the rest after 600ms so nothing competes with first
paint; the whole sweep is a few KB per segment, less than one hero image). And the hook
now reads the memory cache synchronously in its state initializers — state that fills in
an effect always costs one painted skeleton frame even when the answer is already cached,
because effects run after paint.

**A preloader bug found on the way:** every preload call ignored the active category
filter, so with a filter restored at boot the preloader warmed the unfiltered cache keys
while every screen asked for filtered ones — a silent 100% miss rate since the day the
preloader was written. All three preload paths (boot, settle, mid-swipe) now pass the
live filter.

**Verified on device:** vertical scrolling "almost perfect and unrecognizable" (owner);
horizontal improved, not yet perfect — instrumentation next (Phase 3 measurements) to
determine whether the residue is data or image decode before tuning further. Layers 3
(never blank on filter change) and 4 (micro-thumbnail image placeholders, ADR-010)
remain queued.


## 2026-08-25 — Bulk Upload page: registry-derived column hints, duplicates shown

**Context:** immediately after the bulk-upload backend migration, three problems in
`admin/src/pages/BulkUpload.jsx` — two found during that session's verification, one
found while reading the file to fix them.

**The "Expected columns" hint was wrong, not merely stale.** It came from a hardcoded
`switch` that grouped Believe It or Not with news/movie-minute/read-bites and returned
`title, summary, image`. Believe has no `summary` field; it has `fact`. Anyone building a
spreadsheet from that hint would have had every row rejected, and the hint had no way to
know that `fullArticle`, `readMoreUrl` and `category` now import. It is now derived from
`@explora/shared` SEGMENTS, split into required and optional, with a note that column
matching ignores capitals and that numbered columns accept either spelling. The segment
dropdown — a second hardcoded copy of the segment list three lines below the first — is
derived from the same source.

**Duplicates are displayed.** The count was always in the response and the page never
showed it, so a re-import read "Processed 2, Success 0, Errors 0" — accurate, and
explaining nothing. There is now a Duplicates badge, a "Duplicates skipped" line in the
result, and a distinct toast when a run imports nothing because every row already exists.

**The progress counter was printing the same number twice.** `{processed}/{processed}`
displayed "2/2" from the first poll regardless of actual progress; the bar beneath it was
correct, which is why it looked plausible. Current row and total are now separate values.
Not on any list — found while reading the file.

**Known gap remaining on this page:** the admin API client's 60-second timeout still
outruns large imports even though the server completes them (docs/REGRESSION.md gap 8).
That belongs with the Phase 4 background-job work, not here.


## 2026-08-25 — Bulk upload on the engine registry; the six `models/` wrappers deleted

**Context:** the fifth and last Stage 2D audit item, and the last structural duplication
in the backend. `routes/bulkUploadRoutes.js` was ~450 lines holding a private
`SEGMENT_CONFIG` that restated every segment's fields, its own image downloader, its own
Sharp/S3 pipeline and six per-segment document builders. It was the R9 "logic in routes"
violation, and it was the only remaining importer of the six `models/` wrapper files.

**What changed:** the logic moved to `engine/bulkUploadService.js`, which reads every
per-segment detail from `engine/registry.js`, builds documents with the same
`docBuilder` the admin write path uses, and uploads images through the same
`engine/imageService`. The route file is now ~120 lines of routing. A field added to the
registry is importable immediately, with no change to any bulk-upload file.

**Three general mechanisms, not bulk-upload special cases:**
- **`pickBody` and `applyFlags` extracted to `engine/docBuilder.js`.** They were private
  to `controller.js`, so any second write path had to reimplement required-field rules and
  derived-flag maintenance. Both write paths now share one implementation, which is what
  makes `hasFullArticle` correct on import BY CONSTRUCTION rather than by a second copy
  that happens to agree today.
- **`processUrlAndUpload` added to `engine/imageService.js`.** The engine could only
  handle an image that had already arrived from a browser. Fetching one from a URL — with
  retries, a protocol check and a 15 MB ceiling the legacy downloader never had — is now
  an engine capability rather than something stranded in a route file.
- **`dedupeOn` added to the registry.** Which fields make a row unique (title; `question`
  for tell-me-why; title + category for top10) was hardcoded per segment inside the route.
  It is now configuration, with a fallback to the first required field so a future segment
  gets duplicate protection even if whoever adds it forgets.

**Behaviour changes, all deliberate:**
- **Long-form content is importable.** `fullArticle` and `readMoreUrl` columns now work,
  and `hasFullArticle` is set exactly as it is on a normal save. This closes the
  2026-08-19 PLAN note. The enabling fix was case-insensitive column matching: the CSV
  parser lowercases headers, so a literal match against camelCase registry names would
  have imported a correctly-named `fullArticle` column as nothing and still reported
  success.
- **`category` now imports on all six segments.** The legacy builders copied it for top10
  only, so every bulk import on the other five silently landed uncategorised even when the
  spreadsheet had the column. Nobody decided that; the code simply didn't carry the field.
- **top10 import is strict (ADR-008).** A row missing any point or any image is rejected
  and named in the report instead of saving with blank slots. Error messages name
  positions (`missing points: 4`) rather than a column name, because both `point4` and
  `points4` are valid headings and guessing one sends the reader hunting for a column
  their file does not contain.
- **Over-length values fail instead of being silently truncated.** Trimming to `maxLength`
  is right for a person watching a textarea and wrong for a file of 500 rows nobody is
  watching.
- **`/progress/:id` and `/report/:id` now require the admin token.** The global gate
  leaves every GET public for the mobile app, which meant a guessed upload id exposed
  import progress and the report rows themselves.

**Unchanged on purpose:** multi-row CSV/JSON import, per-row validation, per-row errors
that never abort the file, the downloadable report, the progress endpoint the admin
polls, both `point`/`points` and `image`/`images` column spellings, and the
`/api/bulk-upload` path itself (ADR-007). Readable S3 object keys were kept for imports
too — a bulk run can add hundreds of objects at once, and `zztest-longform-import-one-971357dc.webp`
is findable in the S3 console where a bare UUID is not.

**Deletions:** `models/NewsContent.js`, `Top10Content.js`, `MovieMinuteContent.js`,
`ReadBitesContent.js`, `BelieveContent.js`, `TellMeWhyContent.js`. Confirmed by searching
the tree for importers, not by trusting the docs. `models/Category.js` and
`models/SegmentControl.js` remain in use. The ENGINE FIRST comment in `server.js` was
rewritten: it described a load-order constraint that existed only because those wrappers
could win a schema registration race, and that race no longer exists.

**Verified before deleting anything** (2D method — prove the new path, then remove):
baseline fixture imported 2/2; re-run reported both as duplicates; longform fixture
imported 3 of 4 with row 4 failing on `image is required`; top10 fixture imported 1 of 2
with row 2 failing on `missing points: 4`, then reported row 1 as a duplicate on re-run,
confirming two-field matching. `GET /api/v1/content/believe` showed `hasFullArticle` true
on the row with a body and false on the rows without, with the body itself absent from the
list response.


## 2026-08-20 — Bookmarks display: saved articles as a browsable feed

**Context:** the fourth of five Stage 2D audit items. `utils/bookmarks.js` had always
saved correctly; the "Saved" panel in the profile sheet was hardcoded to "It's Empty
Here" and never called `getBookmarks()`. Readers tapped a bookmark icon that appeared to
work and saved into a void.

**Shape (owner's design):** saved articles are not a list — they are a MODE. A "Saved"
tile on the Categories page (next to "All", with a live count) switches the feed to
bookmarks-only; every segment then shows just its saved items, with the same cards, the
same vertical swipe, the same reading experience. Un-saving is the bookmark icon already
on the card, so no separate remove UI was needed. The profile panel's Saved section now
reports the count and points at the tile.

**Architecture decisions worth keeping:**
- **`savedMode` is its own flag, never a value inside `category`.** category is sent to
  the API; a sentinel in there is exactly what emptied the feed when "__all__" leaked
  into a request. Belt and braces: `useSegments` routes every server call through
  `apiParams()`, which strips `saved`, so the flag cannot reach a request BY CONSTRUCTION
  rather than by convention.
- **Saved mode reads AsyncStorage directly and never the memory cache** — un-saving an
  item must be visible on the next visit, and the source of truth is the device. No
  cursor, no pagination, no preload: a bookmark list is small and complete by definition.
- **`FeedModeContext` (new, deliberately tiny).** The chain is TabPager -> one of six
  near-identical Screen passthroughs -> SegmentPager; threading one boolean would have
  meant editing eight files, and the Screen files are F3 leftovers that should not grow
  responsibilities. The context holds how the feed is being VIEWED and nothing else —
  documented in the file as a warning against it becoming a state dump. It is also the
  mechanism the deferred admin-controlled `readerShowsSummary` will need.
- **Not persisted.** Reopening the app lands in normal content. Reading saved items is a
  visit, not a state to get stuck in — unlike the category filter, which IS persisted,
  because a category is an ongoing reading preference while Saved is an errand.
- **Entering saved mode clears any category filter.** Saved is a SOURCE, not a narrowing:
  combined, an empty feed would have two possible causes and no way to tell which.
- **Four consistent exits:** pill ×, home, back (new rung 4b in the ladder), or picking
  any category. The pill wears a fixed dark colour rather than a palette one, since Saved
  is not a category.

**Storage layer:** `savedAt` timestamp added on toggle so saved items order newest-first;
pre-existing bookmarks lack it, fall back to 0 and sort last — no migration, a missing
field just means an old bookmark. New: `getAllBookmarks()`, `getBookmarkCounts()`,
`getBookmarkTotal()`. Bookmarks store a SNAPSHOT of the card at save time, so an article
later edited or deleted in the admin still shows its old version when saved — correct for
a bookmark, but recorded here because someone will eventually ask.

**Pre-existing bug fixed on the way:** `SegmentPager` had NO empty state. The skeleton
overlay only faded when `items.length > 0`, so any zero-result feed — a category filter
with no matches in a segment, and every un-bookmarked segment in saved mode — showed a
loading skeleton forever. The skeleton now fades when loading finishes regardless of
count, and an empty feed renders a contextual message (nothing saved here / nothing in
this category here / nothing here yet).

**Also caught before shipping:** the first cut of the SegmentPager patch read
`savedMode` in a useMemo above its own `const` declaration — a guaranteed
ReferenceError on first render. Caught by re-reading the diff, not by the parser: Babel
accepts it because it is a runtime temporal-dead-zone error, not a syntax error. Parse
checks are necessary, not sufficient.

**Verified on device:** tile count; per-segment saved feeds; empty-state message on
un-bookmarked segments; un-save reflected on next visit; all four exits; restart lands in
normal content.

## 2026-08-20 — Active-filter pill, and the home button actually clearing filters

**Context:** the last item left over from the navigation audit. Clearing a filter was
solved there; knowing you were IN one was not. A reader who filtered by Nature yesterday
reopened the app into a Nature-only feed with nothing on screen explaining why there was
less content than usual.

**Bug fixed first (regression against an agreed decision).** During the audit we decided
the home button would clear the active filter. It was only ever implemented in the back
ladder — the nav bar button was still a bare `go(1)`, so tapping home landed on the first
segment while STILL filtered. Home now clears the filter before navigating, so home and
back agree. Home means "everything"; landing on the first segment while narrowed was the
exact trap the button exists to escape.

**The pill.** `(Nature) (×)` centred above the home button, 10px above the nav bar,
shown only on feed pages and only while a filter is active.

Design decisions worth keeping:
- **Absolutely positioned**, so it costs no layout space. In normal flow the card would
  shift up and down every time a filter came or went.
- **Only the × is tappable**; the name capsule is `pointerEvents="none"`. The owner raised
  accidental taps as a concern given Read More sits on the same screen — a stray tap on
  the label now does nothing. (In practice the two are far apart: the card's text block is
  top-anchored, so Read More sits around mid-screen while the pill hugs the nav bar.)
- **Solid fill, not translucent**, so card content behind cannot bleed through.

**Colour per category — by POSITION, not by name hash.** Hashing names into an 8-colour
palette was tried first and distributed badly: Science, Technology and History all landed
on the same colour, and 12 sample names used only 5 of 8 slots. Using each category's
index in the admin-ordered list guarantees distinct colours for the first eight and wraps
cleanly beyond. A name hash survives only as a fallback for the moment before the category
list has loaded, so the pill is never colourless. Nothing is stored — colours are derived,
so there is no migration and a category added in the admin picks one up with no code
change. The × uses the same colour darkened 22%, so the halves read as one control.

**Sizing note worth remembering.** Getting the pill to hug its text took two things that
are easy to miss: an explicit `lineHeight` (RN reserves ascender/descender space, so a
Text node is taller than its font size) and `includeFontPadding: false` (Android pads
around the full glyph box, including room for accents the text never uses). Without those,
`paddingVertical: 0` still looks padded. The shell thickness is now a single expression —
`FILTER_PILL_H = FILTER_TXT_LINE + 4` — so it can be tuned in one place.

**Result:** a filter is now visible while reading and escapable three ways — the ×, home,
and back. Redundant by design: each matches a different instinct and none costs anything.

**Rejected along the way:** a full-width banner above the nav bar (reserves space even
when unfiltered); a chip pinned inside the top stripe (scrolls out of view, defeating an
indicator); appending the category to the active segment name (workable, but the owner
preferred a separate control).

## 2026-08-20 — Preload render loop fixed, plus a boot race it exposed

**Context:** flagged during the navigation audit. `Preload skipped (cached)` was firing
hundreds of times per second — sometimes 8 times in 10 ms for one segment. The dedupe
cache absorbed every one of them, so nothing appeared in the API logs and no request was
wasted; the entire cost was battery and frame time, invisible to any network-level check.

**Cause:** `handlePageScroll` in `TabPager.js` is bound to PagerView's `onPageScroll`,
which fires on EVERY ANIMATION FRAME of a swipe (~60/s). Each frame past the 0.05 offset
threshold called `preloadSegment`, which normalizes params, builds a cache key, does a Map
lookup and writes a log line. One gesture meant hundreds of those cycles.

**Fix:** a `lastPreloaded` ref so the call fires once per neighbour per gesture, cleared
when the swipe settles. Also simplified an indexing quirk that computed `position + 1` and
then immediately subtracted 1 to index `segsVisible` — same result, but it read as though
an offset mattered when none did.

**Result:** hundreds of calls per second down to roughly one per navigation. Feed
behaviour, prefetching and perceived speed unchanged.

---

**The bug this exposed.** With the noise gone, a warning was visible at cold start:

```
Preloaded(v1) -> tell-me-why (20) in 156ms
WARN Load failed Cannot read property 'items' of undefined
```

`preloadSegment` and `useSegments.fetchFirstPage` share the dedupe key
`preload|<cacheKey>`, but their factory functions returned DIFFERENT SHAPES — preload
stored into the cache and returned `undefined`, while fetchFirstPage returned
`{ items, nextCursor, hasMore }`. Whichever called first installed the promise and the
other received its value. When a preload won the race at boot, the screen got `undefined`
and threw.

Intermittent, cold-start only, and masked whenever the cache happened to be warm — on a
slow connection it would have surfaced as an empty segment with an error. It had been
present since 2B and was never noticed because the log it appeared in was unreadable.

**Fix:** `preloadSegment` now resolves to the same shape as `fetchFirstPage` (or `null` on
failure), including on the cached-hit path. `fetchFirstPage` additionally guards: if the
deduped result has no items array it logs and refetches for itself rather than throwing,
so a future breach of that contract degrades to a redundant request instead of an error.
The contract — that both sides share a dedupe key and must return the same shape — is now
written above `preloadSegment`, since it is invisible when reading either function alone.

**Verified:** repeated cold starts with no `Load failed`; four content fetches at boot
(landing segment plus neighbours, ~150 ms each) then cache hits; one preload log per
navigation instead of a wall.

**Noted, not fixed:** `Image chosen` still prints for all cards TWICE per segment mount,
about 100 ms apart. Harmless in practice — the second pass is near-instant since images
are cached — but it means something upstream changes identity right after mount, causing
the card list to render twice. Same family as this bug. Recorded in PLAN.md Phase 3.

**Worth carrying forward:** both bugs in this entry were invisible at the network layer and
only became findable once the log was readable. Log noise is not cosmetic — it hides
defects.

## 2026-08-19 — Read More restored (backend + admin + mobile)

**Context:** the first of the five half-built features found during the Stage 2D audit,
and the one the owner flagged as a major lost capability. It had never worked end to
end: `NewsUploadForm.jsx` carried a "Read More URL" input whose handler only called
`console.log`, and `FullArticle.jsx` read `fullArticle` and `source` — fields no schema
ever had — from `GET /api/news/:id`, an endpoint that was never written. Two halves and
no middle, which is why it vanished without a visible break.

**Shape decided with the owner:** both an in-app body and an external link. Cards prefer
the body; an item with only a link opens the browser directly rather than showing an
empty overlay.

**Segment coverage:**
| Segment | fullArticle | readMoreUrl |
|---|---|---|
| news, movie-minute, believe, tell-me-why | yes | yes |
| read-bites | yes | no — `affiliateLink` already serves that role |
| top10 | no | no — ten points with ten images is already the long form |

Giving read-bites a second link field would have left one card with two external links and
no rule about which wins.

**Backend (`engine/`):**
- `registry.js` — `fullArticle` (50k chars, not searchable) and `readMoreUrl` (1k) added
  as shared constants spread per segment. Three new mechanisms introduced, all general
  rather than special-cased for this feature:
  - `detailOnly` — excluded from list responses. Without it, a 20-item feed page would
    carry 20 article bodies: ~300 KB instead of ~10 KB, on the app whose whole identity
    is speed. `publicProjection` skips these; the new `detailProjection` includes them.
  - `flag` / `derivedFlags` — a boolean the controller maintains on write
    (`hasFullArticle`), returned by lists. Necessary because a detailOnly body is
    invisible to the feed, so a card could not otherwise tell whether a Read More exists.
    One byte instead of fifty thousand.
  - `readerShowsSummary` — per-segment, false everywhere. See "Editorial rule" below.
- `modelFactory.js` — builds derived flag fields as `Boolean` with `default: false`, so
  every existing document reads correctly with NO migration.
- `controller.js` — public `getOne` uses `detailProjection`; `applyFlags` keeps flags in
  step on every create/update, touching a flag only when its source field is part of that
  write; new `adminGetOne`.
- `routes.js` — `GET /api/v1/admin/content/:segment/:id`.

**Two problems found by reading the code rather than assuming:**
1. The admin list had NO projection — it returned complete documents. Harmless when the
   largest field was a 4k summary; with a 50k body, a 100-row page becomes multi-megabyte
   for a table that displays a title and a snippet. Now projected, which makes Content
   Manager faster than it was before this feature existed.
2. `pickBody` skipped every empty value, so an optional field could never be CLEARED once
   set — only replaced. Optional fields submitted explicitly empty during an update are
   now written as empty. Required fields still reject blanks.

   Correction to an earlier claim in this session: because of that same skip, a blank
   `fullArticle` would NOT have wiped stored content. The admin hydration below is still
   required — without it the editor cannot see or edit an existing body — but the
   "silent data loss" reasoning given at the time was wrong.

**Admin:**
- `packages/shared` — the two fields mirrored for the forms, plus `hasReadMore()` and
  `detailOnlyFields()`. Header now documents the known duplication: field definitions
  live BOTH here and in `engine/registry.js`, and both must be edited to add a field.
- `ContentManager.jsx` — the edit modal now fetches the full document via `adminGetOne`
  before allowing edits, because the list it was handed no longer contains the body.
  Inputs disabled and Save blocked while hydrating, and on fetch failure Save stays
  disabled with an explanatory panel — refusing to save beats saving something wrong.

**Mobile:**
- `api/v1.js` — `getContentItem(segmentKey, id)`.
- `components/ArticleReader.js` (NEW) — full-screen Modal overlay. Self-contained by
  design: it renders above the pager without `TabPager` knowing it exists, fetches its own
  content so no props thread through `SegmentPager`, and closes on Android back via
  `onRequestClose`, so it needs no rung in the back ladder. Body set at 17px/28px for
  long-form reading.
- `components/ItemCard.js` — a text link under the summary, not a fifth capsule icon: the
  capsule width is fixed for four slots, and an icon alone cannot say what it does. Label
  matches behaviour — "Read More ›" opens the overlay, "Open full story ↗" opens the
  browser. Cards with neither field are visually unchanged.

**Editorial rule (owner decision).** The reader does NOT repeat the card's summary. It was
doing so at first, and the owner correctly identified the cost: the reader either re-reads
the same words or has to hunt for where they left off. So a full article ALWAYS opens from
the beginning — the summary is a teaser, never paragraph one. The registry keeps a
per-segment `readerShowsSummary` switch (false everywhere) and `ArticleReader` has the
standfirst styling ready — muted italic above a divider, deliberately unlike body text —
so turning it on for one segment later is a one-word change rather than a component edit.
The mobile side currently mirrors the flag as a local constant; when a segment first needs
`true`, the value should come from `/api/v1/segments`.

**Verified end to end:** field renders in upload and edit forms; body saves, reloads, and
can now be cleared; editing a title leaves the body untouched; Top 10 edit opens with no
hydration fetch; card shows the correct label per item; overlay opens, scrolls, closes on
back with the pager intact; link-only items open the browser; items with neither are
unchanged.

**Still open:** the admin-controlled version of `readerShowsSummary` (owner wants a
Segment Manager toggle eventually — needs the field on `SegmentControl`, in
`/api/v1/segments`, and a segment-settings cache on mobile, since `ArticleReader` sits
three layers below where segments are fetched).

## 2026-08-19 — Navigation audit (mobile)

**Context:** owner-requested session, deferred from Stage 2D. Three reported symptoms —
no way to clear a category filter, no persistent "All" control, and the Android back
button exiting the app silently — plus whatever else the audit turned up. All work is
in `apps/mobile/src/components/TabPager.js`; no other file changed.

**1. Back button — a ladder instead of a single case.** The handler covered only the
search overlay and then `return false`, which in React Native means "let Android exit."
So back exited from any segment, from Categories, and even with the Profile sheet open.
It now walks a ladder, each rung firing only if those above do not apply:
search overlay → search resume → profile sheet → clear active filter → Categories to
first segment → later segment to first segment → exit. The app now exits at exactly one
place: the first segment with nothing open. Each rung logs under `NAV`.

Decided against a confirm-to-exit dialog or a "press back again" toast: exiting costs
the reader nothing (the app reopens on the same segment and filter), and six rungs now
sit above the exit, so it cannot be reached by accident.

**2. Filter and segment now persist across restarts.** Previously neither survived a
relaunch, and `last:index` stored a PAGE NUMBER — unsafe, because usage-based reordering
can move a segment between sessions, so index 3 last night could be a different segment
this morning. Replaced with two keys:
- `last:segment` — the segment KEY, resolved to an index at boot, falling back to the
  first segment when the saved one is hidden or deleted. Page 0 is never saved: the app
  must never reopen on Categories.
- `last:category` — the active filter, restored only if that category still exists. A
  category deleted in the admin clears itself rather than stranding the reader on an
  empty feed with no visible cause.
A `bootDone` ref gates both writes until the restore has run; without it the initial
null state overwrote the saved filter within milliseconds of every launch.

**3. Fixed a double-boot along the way.** The boot effect listed `segsVisible.length` as
a dependency, so it re-ran the moment `computeVisible` populated that list — refetching
segments and categories and re-setting the page a second time. `computeVisible` now
returns its list directly and boot runs once.

**4. Removed a second owner for the horizontal swipe.** `CategoriesPage` installed its
own touch responder that claimed horizontal swipes and cycled the category filter with
wraparound — while the parent PagerView was also handling that gesture. One swipe, two
owners: it could page, silently change the filter, or both. The owner's intended
four-direction model (up/down = article, left/right = page, Categories as the leftmost
stop) was already fully implemented by PagerView and SegmentPager, so the responder was
redundant as well as conflicting. Deleted, with a comment so nobody re-adds one.

**5. "All" is a real control now.** It was built with `id: null` and `key: null`, so
`key={c.key || c.id}` handed React an undefined key, and with `image: null` it rendered
as a blank grey box among picture tiles. It now carries a stable id and an `isAll` flag,
renders dark with a ☰ glyph, and the active tile shows a blue border and label — the
first visible indication anywhere in the app that a filter is on.

**Bug found and fixed during testing (introduced by item 5).** Giving "All" the id
`__all__` made `pick()` send that sentinel as the filter value, because it read
`c.key ?? c.id` and All's key is null. The API then searched for a category literally
named `__all__` and returned an empty feed, with no tile highlighted. Fixed in three
places: `pick` short-circuits on `isAll` and sends null; the active check treats All as
selected when no filter is set; boot validation runs against the real categories only,
so a stale `__all__` in storage clears itself. Worth remembering — the sentinel existed
purely to satisfy React's key requirement and leaked into application state.

**Verified on device:** every back rung; segment and filter restored after force-close;
a category deleted in the admin clearing itself on relaunch; swipe on Categories paging
without touching the filter; All clearing the filter and highlighting correctly.

**Still open (not in scope):**
- No filter indicator on the feed itself — the blue outline only shows on the Categories
  page. A chip in the top stripe is the remaining piece.
- `Preload skipped (cached)` fires hundreds of times per second in the logs, sometimes 8
  times in 10ms for one segment. The dedupe cache prevents wasted requests, but something
  re-renders in a tight loop to ask that often. Real battery and jank cost on mid-range
  Android; worth a performance pass in Phase 3.

## 2026-08-18 — Phase 2 Stage 2D: legacy per-segment content routes deleted

**Context:** 2B and 2C moved both clients onto `/api/v1`, leaving the six original
per-segment route families serving nobody. This stage removed them. Inventory was
done by reading the uploaded project files rather than trusting memory (RULES R1),
which surfaced three things the audit had not recorded — see "Discovered" below.

**Done:**
- Deleted 15 backend files:
  - six route files — `newsRoutes.js`, `top10Routes.js`, `movieMinuteRoutes.js`,
    `readBitesRoutes.js`, `believeRoutes.js`, `tellMeWhyRoutes.js`
  - their six controllers — `newsController.js`, `top10Controller.js`,
    `movieMinuteController.js`, `readBitesController.js`, `believeController.js`,
    `tellMeWhyController.js`
  - a dead seventh duplicate — `contentRoutes.js` + `contentController.js`, serving
    `POST /api/content/top10`, which no client had ever called
  - `middleware/checkSegmentEnabled.js`, orphaned once the six routes went
- Backend file count: 42 → 27 JS files.
- Cleaned the route section of `server.js`; the comments there now describe why the
  three surviving legacy families are kept and why the engine must load first.
- Added `docs/REGRESSION.md` (repeatable checklist + known gaps) and
  `docs/fixtures/bulk-test-believe.csv` (two-row Believe import used to test bulk
  upload without touching real content).

**Kept deliberately:**
- The six files in `models/` — `bulkUploadRoutes.js` imports all of them. They are
  guarded wrappers reusing the engine's schemas, so they cost nothing. Deleting them
  would have crashed the server on boot. They go when bulk upload moves to the engine
  registry (Phase 3).
- `/api/segment/*`, `/api/category/*`, `/api/bulk-upload/*` — these serve Segment
  Manager, Category Manager and Bulk Upload, which the engine does not yet cover.

**Method (worth repeating next time):** the seven route mounts were commented out
first and the full app re-tested before a single file was deleted. That kept rollback
to seven comment marks throughout the risky part, and proved the deletions were safe
rather than assuming it. Files were then removed with `git rm` in one action.

**Behaviour change (owner-accepted):** the segment-enabled upload guard is gone. An
admin can now upload to a disabled segment. Readers are unaffected — `/api/v1/segments`
serves only enabled segments, so the phone still hides it. Judged an improvement:
content can be staged before a segment launches. Recorded in `docs/API.md`.

**Verified after deletion:** backend boots clean; admin login, dashboard counts,
content list/filter/search, edit, upload, delete, category add/delete, segment
reorder/toggle/rename, and a live bulk CSV import all pass; phone shows all six
segments, paginates, searches, and picks up a renamed label.

**Discovered, not fixed** (full detail in `docs/REGRESSION.md` "Known gaps"):
1. **Read More was never wired end to end.** `FullArticle.jsx` reads `fullArticle`
   and `source` — fields the news schema has never had — from `GET /api/news/:id`,
   an endpoint that was never written. `NewsUploadForm.jsx` has a "Read More URL"
   input whose handler only calls `console.log`. Two halves, no middle; that is why
   the feature "disappeared" with no visible break. Restoring it is two fields in
   `engine/registry.js`, after which the generic admin form renders the inputs.
2. **Bookmarks save but never display.** `utils/bookmarks.js` writes to device
   storage correctly; the "Saved" panel in `TabPager.js` is hardcoded to
   "It's Empty Here" and never calls `getBookmarks()`.
3. **Reorder Content is a mock** — four hardcoded headlines and a success toast, no
   API call.
4. **Admin wording reaches readers.** `models/SegmentControl.js` defaults include
   "News Upload" and "Top 10 Upload" — menu names served to the phone whenever a
   segment has no saved label. Owner is renaming from Segment Manager, which
   overrides them; the defaults themselves still need rewording.
5. **Login path drift** — `docs/API.md` says `/api/auth/login` (live), PLAN.md §5
   says `/api/v1/auth/login`. Decision pending.

**Phase 2 acceptance met:** all six segments CRUD and display through the generic
engine; `grep` finds no per-segment controller, manager, or screen duplicates; the
mobile API layer has no fallback hacks.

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

## 2026-08-13 — Phase 2, Stage 2A: the content engine + /api/v1 (backend)

Resolves/advances: F3+A3 (six-way duplication -> one engine, backend side),
F4/A4 (API contract), A11 (top10 search safe on v1), A13 (cursor pagination),
A14 (no counts on public lists), A17 (batched S3 deletes), A18 (single image
pipeline), A22 (model import noise + registration guards). Owner decision
implemented: CATEGORIES FOR ALL SEGMENTS (optional field everywhere, required
for top10; existing docs uncategorized until assigned).

- NEW `engine/`: registry.js (single source of truth for all 6 segments — real
  field shapes verified against data), modelFactory.js (same model/collection
  names = zero migration; adds category + createdAt/category indexes),
  imageService.js (one Sharp->WebP->S3 pipeline + DeleteObjectsCommand batching),
  controller.js (one list/get/create/update/delete for everything),
  routes.js (/api/v1 public + /api/v1/admin).
- /api/v1 mounted ALONGSIDE legacy routes; nothing existing changes behavior.
  Engine registers models first; legacy model files now guarded
  (mongoose.models.X ||) and reuse the richer schemas.
- v1 scope note: top10 create/update intentionally answer USE_LEGACY until the
  new admin form exists (stage 2C). Everything else is full CRUD on v1.
- read-bites affiliateLink relaxed to optional (matches real data).
- Verified in-container: 8-case suite (envelopes, unknown segment, cursor/query
  validation, auth gate on v1 writes, USE_LEGACY, bulk-delete cap, clean error
  envelope on failure, legacy regression) — all passing. DB-dependent behavior
  (cursor walk, search incl. top10, category filter, CRUD) verified on owner
  machine per INSTALL-2A checklist.
- docs/API.md rewritten with the live v1 contract.

Next: 2B (mobile -> v1, delete client hacks), 2C (admin -> Vite + generic
ContentManager + top10 v1 writes + real dashboard), 2D (legacy removal).

## 2026-08-14 — Phase 2, Stage 2B: mobile app on /api/v1

Resolves: A4/F4 (client hacks deleted), A5 (category filter now real end-to-end,
including a newly-found third defect: the picker passed category IDs while
content stores names — categories now expose key=name), A6 (dead seen param
removed from the wire), A7 (dead onViewableItemsChanged wiring removed),
A11-client (top10 search exclusion deleted), residual double-fetch (screen and
preloader now share identical cache keys).

- NEW src/api/v1.js — the only place the app speaks the v1 envelope.
- src/hooks/useSegments.js rewritten v1-native: cursor pagination
  (nextCursor/hasMore), in-flight dedupe + 60s freshness kept, plain
  { q, category, limit } params. Deleted: extract() multi-shape parsing,
  retry-on-500, withoutSearch, seen param, endpoint guessing.
- SegmentPager: hook called with plain params; dead viewability callback gone.
- NewsScreen: meaningless sort param dropped (v1 is always newest-first).
- SearchScreen: single q param, limit within v1 cap (was 30 with q/query/search
  triplicate), client-side re-filter fallback removed (v1 search is trusted).
- All changed files parse-verified (babel). Runtime verified on owner device
  per INSTALL-2B checklist (v1 URLs in logs, single fetch per segment, category
  chips filter for real, top10 search works in-app).

## 2026-08-14 — Phase 2, Stage 2C: admin rebuilt (Vite + generic manager)

Resolves: A3/F3 admin side (12 per-segment pages -> 2 generic components),
A9 (dashboard now shows real counts from /api/v1/admin/stats),
A19 (CRA/react-scripts retired -> Vite 6; prod build ~10s, dev start ~1-2s),
plus engine completion: top10 create/update on v1 (USE_LEGACY removed),
admin GETs now require auth (found+fixed in-container: /api/v1/admin/* was
GET-readable without a token under the Phase 1 write-only gate).

- Admin toolchain: Vite 6 + @vitejs/plugin-react; entry index.html + src/main.jsx;
  env var VITE_API_BASE (was REACT_APP_API_BASE); port stays 3000.
- NEW generic pages: ContentManager (/manage/:segment) and ContentUpload
  (/upload/:segment) driven by @explora/shared SEGMENTS — search, pagination,
  edit modal with CATEGORY ASSIGNMENT, image replace (incl. per-slot for top10),
  bulk delete. Dashboard rewritten with real stats + uncategorized counts.
  Sidebar generated from the shared registry.
- DELETED: 6 manager pages, 6 upload pages, CRA files (index.js, public/,
  App.css, index.css, react-scripts config). SegmentsContext.js -> .jsx (Vite
  requires JSX in .jsx files). packages/shared converted to ESM and now actually
  shared (first real consumer).
- Kept as-is (already client-based): CategoryManager, SegmentManager, BulkUpload,
  ReorderContent, Categories, Settings, Login, FullArticle (route now /article/:id).
- Verified in-container: engine live-tests (top10 create validation envelope,
  401 on admin GETs, stats route), vite production build green, dev server smoke.
