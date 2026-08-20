// @explora/shared — cross-app constants (RULES R9: never copy-pasted).
// SEGMENTS mirrors the backend engine/registry.js for CLIENT purposes:
// which fields each segment's forms/tables show. The backend registry remains
// the authority for storage/validation.
//
// KNOWN DUPLICATION (flagged 2026-08-19): field definitions live here AND in
// engine/registry.js, so adding a field means editing both. Worth collapsing
// later — the backend could serve its registry over an endpoint the admin
// reads at boot. Until then, keep the two in sync.
//
// FIELD FLAGS
//   type: "text" | "textarea"
//   required
//   detailOnly — NOT returned by list endpoints. Forms must load the single
//                item (GET /api/v1/admin/content/:segment/:id) before editing,
//                or saving would submit an empty value over stored content.

// Read More (restored 2026-08-19): fullArticle is the in-app body, readMoreUrl
// an external link. Both optional — a card shows the action if either exists,
// preferring the in-app body. read-bites deliberately has no readMoreUrl: its
// affiliateLink already serves that role.
const FULL_ARTICLE = {
  name: "fullArticle",
  label: "Full Article (optional — shown on the Read More screen)",
  type: "textarea",
  required: false,
  detailOnly: true,
};
const READ_MORE_URL = {
  name: "readMoreUrl",
  label: "Read More URL (optional — opens outside the app)",
  type: "text",
  required: false,
};

export const SEGMENTS = [
  {
    key: "news",
    label: "News",
    fields: [
      { name: "title", label: "Title", type: "text", required: true },
      { name: "summary", label: "Summary", type: "textarea", required: true },
      { ...FULL_ARTICLE },
      { ...READ_MORE_URL },
    ],
    primary: "title",
    secondary: "summary",
    image: "single",
  },
  {
    key: "movie-minute",
    label: "Movie Minute",
    fields: [
      { name: "title", label: "Title", type: "text", required: true },
      { name: "summary", label: "Summary", type: "textarea", required: true },
      { ...FULL_ARTICLE },
      { ...READ_MORE_URL },
    ],
    primary: "title",
    secondary: "summary",
    image: "single",
  },
  {
    key: "read-bites",
    label: "Read Bites",
    fields: [
      { name: "title", label: "Title", type: "text", required: true },
      { name: "summary", label: "Summary", type: "textarea", required: true },
      { name: "affiliateLink", label: "Affiliate Link (optional)", type: "text", required: false },
      { ...FULL_ARTICLE },
    ],
    primary: "title",
    secondary: "summary",
    image: "single",
  },
  {
    key: "believe",
    label: "Believe It or Not",
    fields: [
      { name: "title", label: "Title", type: "text", required: true },
      { name: "fact", label: "Fact", type: "textarea", required: true },
      { ...FULL_ARTICLE },
      { ...READ_MORE_URL },
    ],
    primary: "title",
    secondary: "fact",
    image: "single",
  },
  {
    key: "tell-me-why",
    label: "Tell Me Why?",
    fields: [
      { name: "question", label: "Question", type: "text", required: true },
      { name: "answer", label: "Answer", type: "textarea", required: true },
      { ...FULL_ARTICLE },
      { ...READ_MORE_URL },
    ],
    primary: "question",
    secondary: "answer",
    image: "single",
  },
  {
    key: "top10",
    label: "Top 10",
    // No Read More: ten points with ten images is already the long form.
    fields: [{ name: "title", label: "Title", type: "text", required: true }],
    primary: "title",
    secondary: null,
    image: "array10",
    categoryRequired: true,
  },
];

export const SEGMENT_KEYS = SEGMENTS.map((s) => s.key);
export const getSegmentMeta = (key) => SEGMENTS.find((s) => s.key === key) || null;

/** True when a segment has any Read More capability. */
export const hasReadMore = (key) =>
  (getSegmentMeta(key)?.fields || []).some(
    (f) => f.name === "fullArticle" || f.name === "readMoreUrl"
  );

/** Fields a list response does NOT include — forms must fetch the item first. */
export const detailOnlyFields = (key) =>
  (getSegmentMeta(key)?.fields || []).filter((f) => f.detailOnly).map((f) => f.name);
