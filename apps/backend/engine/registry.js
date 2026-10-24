// Backend/engine/registry.js
// ============================================================================
// THE SEGMENT REGISTRY — single source of truth for all content types.
// Adding a future segment = adding one entry here (RULES.md R7).
// Field shapes mirror the real MongoDB data (verified against legacy models
// and bulkUploadRoutes SEGMENT_CONFIG on 2026-08-13). Model names/collections
// are UNCHANGED — no data migration.
//
// FIELD FLAGS
//   required    — mongoose validation
//   maxLength   — mongoose maxlength (defaults to 5000 in modelFactory)
//   strictLength — a value longer than maxLength is REFUSED with a clear
//                 message on every write path, never silently cut. Without it
//                 the admin form trims to maxLength (docBuilder) — fine for a
//                 4000-character answer, wrong for a News card whose summary
//                 must end where its writer ended it (2026-10-15).
//   searchable  — included in ?q= search
//   detailOnly  — EXCLUDED from list responses, returned only by
//                 GET /api/v1/content/:segment/:id. Use for long bodies: a
//                 20-item feed page carrying full article text would be
//                 hundreds of KB instead of ~10 KB, which is exactly the
//                 weight this app exists to avoid.
//   derivedFlag — a boolean the controller maintains on every write, named in
//                 the source field's `flag` property. It IS returned by lists,
//                 so a feed card can tell whether a detailOnly body exists
//                 without shipping the body itself.
//
// SEGMENT-LEVEL OPTIONS
//   readerShowsSummary — whether the Read More screen repeats the card's
//                 summary above the body. Default false everywhere: the card
//                 already showed it, so repeating it makes a reader either
//                 re-read the same words or hunt for where they left off.
//                 The editorial rule that follows is that a full article
//                 ALWAYS opens from the beginning — the summary is a teaser,
//                 never paragraph one.
//                 Set true per segment where restating the question or fact
//                 genuinely helps; it then renders as a standfirst (muted
//                 italic above a divider), not as body text.
//   THUMBS (ADR-010, 2026-08-26) — every image field implies a derived sibling
//                 `<field>Thumb` (image -> imageThumb: String; images ->
//                 imagesThumb: [String]) holding the URL(s) of a ~1-2KB
//                 pixelated rendition shown instantly while the full image
//                 loads. STORED, not derived by URL convention, so existence is
//                 explicit: an absent thumb costs nothing at runtime, while a
//                 guessed URL for a missing file would fire a doomed request on
//                 every render, forever, mostly billed to 3G readers. Optional
//                 with safe defaults — existing documents read as "no thumb
//                 yet" with no migration. thumbFields() below is the single
//                 source of the naming rule.
//   ui          — CLIENT-ONLY presentation hints, ignored by the backend
//                 entirely. Per field: { label, input: "text"|"textarea"|"datetime" };
//                 per segment: { primary, secondary } (which fields the admin
//                 table shows). These exist because packages/shared is now
//                 GENERATED from this file (ADR-013): the mirror carried
//                 display knowledge no heuristic can derive (readMoreUrl is
//                 1000 chars and still a one-line input), so that knowledge
//                 moved here — the single source now includes presentation.
//                 Edit labels HERE; the generated file says so too.
//   dedupeOn    — which field(s) make a row unique, used by bulk import to
//                 skip rows that already exist. Added 2026-08-25 when bulk
//                 upload moved onto the registry: this rule previously lived
//                 per-segment inside bulkUploadRoutes.js, which is the exact
//                 duplication R7 forbids. Values below reproduce the legacy
//                 behaviour exactly. A segment that omits it falls back to its
//                 first required field, so forgetting to set it means "still
//                 checks for duplicates" rather than "silently imports the
//                 same rows twice". NOT mirrored into packages/shared: that
//                 mirror is for what the admin's forms display, and this is a
//                 storage rule the client never needs.
//   requiredToPublish (on `image` / `imageArray`) — DRAFTS (owner decision
//                 2026-10-18). Every article is saved as a DRAFT, unseen by
//                 readers, and goes live only when the admin switches it on.
//                 Pictures are NOT needed to save (CSV rows and the Add form
//                 may arrive without them and get them later in Edit); they
//                 ARE needed to go live: the publish switch refuses an article
//                 whose picture is missing (Top 10: all ten). This replaced
//                 `required: true`, which refused the whole save. The check
//                 itself lives in docBuilder.publishProblems().
// ============================================================================

const IMG_LANDSCAPE = { width: 480, height: 270 };
const IMG_PORTRAIT = { width: 720, height: 1080 };

// Read More (restored 2026-08-19). The feature previously existed as two
// disconnected halves — an admin input that only logged to console, and a
// display page reading fields no schema ever had. These are the fields that
// join them. Both are optional: a card shows a Read More action if either is
// present, preferring the in-app body over the external link.
const FULL_ARTICLE = {
  type: "string",
  required: false,
  maxLength: 50000,
  ui: { label: "Full Article (optional — shown on the Read More screen)", input: "textarea" },
  searchable: false, // long bodies would dominate/slow regex search
  detailOnly: true,
  // Because the body is detailOnly, a feed card cannot see whether one exists.
  // The controller keeps this boolean in step on every create/update, and it
  // rides along in list responses — one byte instead of 50,000.
  flag: "hasFullArticle",
};
const READ_MORE_URL = {
  type: "string",
  required: false,
  maxLength: 1000,
  ui: { label: "Read More URL (optional — opens outside the app)", input: "text" },
};

const REGISTRY = {
  news: {
    label: "News",
    modelName: "NewsContent",
    keyPrefix: "news",
    fields: {
      // Card limits (owner, 2026-10-15, feature/play-compliance): the title
      // takes at most 2 lines on the card (70 characters); the summary is
      // 60–100 words by the editorial rulebook, capped here at 700 characters
      // (100 ordinary words with a little margin) so the whole summary fits
      // the card (ItemCard fit-to-card). strictLength: refused, never cut.
      title: { type: "string", required: true, maxLength: 70, strictLength: true, searchable: true , ui: { label: "Title (max 70 characters)", input: "text" } },
      summary: { type: "string", required: true, maxLength: 700, strictLength: true, searchable: true , ui: { label: "Summary (max 700 characters, about 100 words)", input: "textarea" } },
      fullArticle: { ...FULL_ARTICLE },
      readMoreUrl: { ...READ_MORE_URL },
      // News meta line on the card: "15 Oct 2026, 11:07 AM · QuickRead via IIFL"
      // (owner 2026-10-07, exact date since 2026-10-14; News only — the other
      // sections are timeless).
      source: {
        type: "string",
        required: false,
        maxLength: 100,
        ui: { label: "Source (optional — e.g. The Hindu; shown on the card)", input: "text" },
      },
      // Stored as an ISO date-time string. format "datetime" makes docBuilder
      // validate and normalise it on every write path (admin form and bulk
      // CSV); a value without a time zone is read as India time. Empty = the
      // card uses the upload time (createdAt). The feed is still ordered by
      // upload time.
      publishedAt: {
        type: "string",
        format: "datetime",
        required: false,
        maxLength: 40,
        ui: { label: "Published at (optional — date and time; empty = upload time)", input: "datetime" },
      },
    },
    ui: { primary: "title", secondary: "summary" },
    readerShowsSummary: false,
    dedupeOn: ["title"],
    image: { field: "image", ...IMG_LANDSCAPE, requiredToPublish: true },
  },

  "movie-minute": {
    label: "Movie Minute",
    modelName: "MovieMinuteContent",
    keyPrefix: "movie-minute",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true , ui: { label: "Title", input: "text" } },
      summary: { type: "string", required: true, maxLength: 4000, searchable: true , ui: { label: "Summary", input: "textarea" } },
      fullArticle: { ...FULL_ARTICLE },
      readMoreUrl: { ...READ_MORE_URL },
    },
    ui: { primary: "title", secondary: "summary" },
    readerShowsSummary: false,
    dedupeOn: ["title"],
    image: { field: "image", ...IMG_LANDSCAPE, requiredToPublish: true },
  },

  "read-bites": {
    label: "Read Bites",
    modelName: "ReadBitesContent",
    keyPrefix: "read-bites",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true , ui: { label: "Title", input: "text" } },
      summary: { type: "string", required: true, maxLength: 4000, searchable: true , ui: { label: "Summary", input: "textarea" } },
      // Legacy schema marked this required; real rows exist with "" — engine
      // treats it as optional (more permissive superset; noted in CHANGELOG).
      // NOTE: affiliateLink IS this segment's external link, so read-bites
      // deliberately has no readMoreUrl — two link fields on one card would be
      // ambiguous for both the admin filling the form and the card deciding
      // which to open.
      affiliateLink: { type: "string", required: false, maxLength: 1000 , ui: { label: "Affiliate Link (optional)", input: "text" } },
      fullArticle: { ...FULL_ARTICLE },
    },
    ui: { primary: "title", secondary: "summary" },
    readerShowsSummary: false,
    dedupeOn: ["title"],
    image: { field: "image", ...IMG_LANDSCAPE, requiredToPublish: true },
  },

  believe: {
    label: "Believe It or Not",
    modelName: "BelieveContent",
    keyPrefix: "believe",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true , ui: { label: "Title", input: "text" } },
      fact: { type: "string", required: true, maxLength: 4000, searchable: true , ui: { label: "Fact", input: "textarea" } },
      fullArticle: { ...FULL_ARTICLE },
      readMoreUrl: { ...READ_MORE_URL },
    },
    ui: { primary: "title", secondary: "fact" },
    readerShowsSummary: false,
    dedupeOn: ["title"],
    image: { field: "image", ...IMG_LANDSCAPE, requiredToPublish: true },
  },

  "tell-me-why": {
    label: "Tell Me Why?",
    modelName: "TellMeWhyContent",
    keyPrefix: "tell-me-why",
    fields: {
      question: { type: "string", required: true, maxLength: 500, searchable: true , ui: { label: "Question", input: "text" } },
      answer: { type: "string", required: true, maxLength: 4000, searchable: true , ui: { label: "Answer", input: "textarea" } },
      fullArticle: { ...FULL_ARTICLE },
      readMoreUrl: { ...READ_MORE_URL },
    },
    readerShowsSummary: false,
    ui: { primary: "question", secondary: "answer" },
    // This segment has no title — the question is what makes a row unique.
    dedupeOn: ["question"],
    image: { field: "image", ...IMG_LANDSCAPE, requiredToPublish: true },
  },

  top10: {
    label: "Top 10",
    modelName: "Top10Content",
    keyPrefix: "top10",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true , ui: { label: "Title", input: "text" } },
      points: { type: "stringArray", length: 10 },
    },
    ui: { primary: "title", secondary: null },
    // No Read More: ten points with ten images IS the long form. A reader
    // scrolls it in place rather than leaving for a longer version.
    // Array of 10 portrait images stored in `images`
    imageArray: { field: "images", count: 10, ...IMG_PORTRAIT, requiredToPublish: true },
    categoryRequired: true, // legacy behavior: top10 always has a category
    // The same title under two categories is a legitimate second list
    // ("Top 10 Beaches" in Travel and in Photography), so both fields count.
    dedupeOn: ["title", "category"],
  },
};

// Category is a first-class OPTIONAL field on every segment (owner decision
// 2026-08-13: "Categories for ALL segments"). Stored as the Category title
// string, matching legacy top10 usage. Existing docs simply lack the field
// and appear under "All" until assigned.

const SEGMENT_KEYS = Object.keys(REGISTRY);

function getSegment(key) {
  return REGISTRY[key] || null;
}

function searchableFields(cfg) {
  return Object.entries(cfg.fields)
    .filter(([, def]) => def.searchable)
    .map(([name]) => name);
}

/**
 * Field names the public LIST endpoints return. Excludes detailOnly fields so
 * a 20-item page stays small — see the FIELD FLAGS note at the top.
 */
function publicProjection(cfg) {
  const names = Object.entries(cfg.fields)
    .filter(([, def]) => !def.detailOnly)
    .map(([name]) => name);
  names.push(...Object.keys(derivedFlags(cfg)));
  if (cfg.image) names.push(cfg.image.field);
  if (cfg.imageArray) names.push(cfg.imageArray.field);
  // Thumbs ride in LIST responses on purpose: the preview must arrive with the
  // feed, not be fetched after it — a few dozen bytes of URL per item.
  names.push(...thumbFields(cfg).map((t) => t.name));
  names.push("category", "createdAt", "updatedAt");
  return names.join(" ");
}

/**
 * Field names a single-item endpoint returns — everything, detailOnly included.
 * This is what makes Read More work: the body is fetched only when a reader
 * actually opens an article.
 */
function detailProjection(cfg) {
  const names = Object.keys(cfg.fields);
  names.push(...Object.keys(derivedFlags(cfg)));
  if (cfg.image) names.push(cfg.image.field);
  if (cfg.imageArray) names.push(cfg.imageArray.field);
  names.push(...thumbFields(cfg).map((t) => t.name));
  names.push("category", "createdAt", "updatedAt");
  return names.join(" ");
}

/**
 * Boolean flag fields a segment carries, as { flagName: sourceFieldName }.
 * modelFactory adds them to the schema; the controller sets them on write;
 * publicProjection includes them.
 */
function derivedFlags(cfg) {
  const out = {};
  for (const [name, def] of Object.entries(cfg.fields || {})) {
    if (def.flag) out[def.flag] = name;
  }
  return out;
}

/**
 * Whether the Read More screen repeats the card summary. Defaults to false for
 * any segment that does not say otherwise, including future ones.
 */
function readerShowsSummary(cfg) {
  return cfg?.readerShowsSummary === true;
}

/** True when a segment has any Read More capability (used by clients/admin). */
function hasReadMore(cfg) {
  return Boolean(cfg?.fields?.fullArticle || cfg?.fields?.readMoreUrl);
}

/**
 * Derived thumb fields for a segment (ADR-010): [{ name, array }]. The ONE
 * place the `<imageField>Thumb` naming rule lives — schema, projections, write
 * paths and the backfill all consume this instead of restating the convention.
 */
function thumbFields(cfg) {
  const out = [];
  if (cfg.image) out.push({ name: `${cfg.image.field}Thumb`, array: false });
  if (cfg.imageArray) out.push({ name: `${cfg.imageArray.field}Thumb`, array: true });
  return out;
}

/**
 * Which field(s) identify an existing row, for bulk import's duplicate skip.
 * Falls back to the first required field so a segment added without a
 * `dedupeOn` still gets duplicate protection rather than silently losing it.
 * Returns [] only if a segment has no required fields at all.
 */
function dedupeFields(cfg) {
  if (Array.isArray(cfg?.dedupeOn) && cfg.dedupeOn.length) return cfg.dedupeOn;
  const firstRequired = Object.entries(cfg?.fields || {}).find(
    ([, def]) => def.required && def.type === "string"
  );
  return firstRequired ? [firstRequired[0]] : [];
}

module.exports = {
  REGISTRY,
  SEGMENT_KEYS,
  getSegment,
  searchableFields,
  publicProjection,
  detailProjection,
  derivedFlags,
  dedupeFields,
  thumbFields,
  hasReadMore,
  readerShowsSummary,
};
