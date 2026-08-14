// @explora/shared — cross-app constants (RULES R9: never copy-pasted).
// SEGMENTS mirrors the backend engine/registry.js for CLIENT purposes:
// which fields each segment's forms/tables show. The backend registry remains
// the authority for storage/validation.

export const SEGMENTS = [
  {
    key: "news",
    label: "News",
    fields: [
      { name: "title", label: "Title", type: "text", required: true },
      { name: "summary", label: "Summary", type: "textarea", required: true },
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
    ],
    primary: "question",
    secondary: "answer",
    image: "single",
  },
  {
    key: "top10",
    label: "Top 10",
    fields: [{ name: "title", label: "Title", type: "text", required: true }],
    primary: "title",
    secondary: null,
    image: "array10",
    categoryRequired: true,
  },
];

export const SEGMENT_KEYS = SEGMENTS.map((s) => s.key);
export const getSegmentMeta = (key) => SEGMENTS.find((s) => s.key === key) || null;

