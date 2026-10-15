// @explora/shared — GENERATED FILE. DO NOT EDIT.
//
// Derived from apps/backend/engine/registry.js by scripts/generate-shared.js
// (ADR-013). Labels, input widgets and table columns come from the registry's
// `ui` hints; everything else from its storage definitions. To change ANYTHING
// here, edit the registry and run `npm run dev` (the predev hook regenerates)
// or `node apps/backend/scripts/generate-shared.js`.
//
// A hand edit to this file WILL be overwritten by the next regeneration.

export const SEGMENTS = [
  {
    "key": "news",
    "label": "News",
    "fields": [
      {
        "name": "title",
        "label": "Title (max 70 characters)",
        "type": "text",
        "required": true
      },
      {
        "name": "summary",
        "label": "Summary (max 700 characters, about 100 words)",
        "type": "textarea",
        "required": true
      },
      {
        "name": "fullArticle",
        "label": "Full Article (optional — shown on the Read More screen)",
        "type": "textarea",
        "required": false,
        "detailOnly": true
      },
      {
        "name": "readMoreUrl",
        "label": "Read More URL (optional — opens outside the app)",
        "type": "text",
        "required": false
      },
      {
        "name": "source",
        "label": "Source (optional — e.g. The Hindu; shown on the card)",
        "type": "text",
        "required": false
      },
      {
        "name": "publishedAt",
        "label": "Published at (optional — date and time; empty = upload time)",
        "type": "datetime",
        "required": false
      }
    ],
    "primary": "title",
    "secondary": "summary",
    "image": "single"
  },
  {
    "key": "movie-minute",
    "label": "Movie Minute",
    "fields": [
      {
        "name": "title",
        "label": "Title",
        "type": "text",
        "required": true
      },
      {
        "name": "summary",
        "label": "Summary",
        "type": "textarea",
        "required": true
      },
      {
        "name": "fullArticle",
        "label": "Full Article (optional — shown on the Read More screen)",
        "type": "textarea",
        "required": false,
        "detailOnly": true
      },
      {
        "name": "readMoreUrl",
        "label": "Read More URL (optional — opens outside the app)",
        "type": "text",
        "required": false
      }
    ],
    "primary": "title",
    "secondary": "summary",
    "image": "single"
  },
  {
    "key": "read-bites",
    "label": "Read Bites",
    "fields": [
      {
        "name": "title",
        "label": "Title",
        "type": "text",
        "required": true
      },
      {
        "name": "summary",
        "label": "Summary",
        "type": "textarea",
        "required": true
      },
      {
        "name": "affiliateLink",
        "label": "Affiliate Link (optional)",
        "type": "text",
        "required": false
      },
      {
        "name": "fullArticle",
        "label": "Full Article (optional — shown on the Read More screen)",
        "type": "textarea",
        "required": false,
        "detailOnly": true
      }
    ],
    "primary": "title",
    "secondary": "summary",
    "image": "single"
  },
  {
    "key": "believe",
    "label": "Believe It or Not",
    "fields": [
      {
        "name": "title",
        "label": "Title",
        "type": "text",
        "required": true
      },
      {
        "name": "fact",
        "label": "Fact",
        "type": "textarea",
        "required": true
      },
      {
        "name": "fullArticle",
        "label": "Full Article (optional — shown on the Read More screen)",
        "type": "textarea",
        "required": false,
        "detailOnly": true
      },
      {
        "name": "readMoreUrl",
        "label": "Read More URL (optional — opens outside the app)",
        "type": "text",
        "required": false
      }
    ],
    "primary": "title",
    "secondary": "fact",
    "image": "single"
  },
  {
    "key": "tell-me-why",
    "label": "Tell Me Why?",
    "fields": [
      {
        "name": "question",
        "label": "Question",
        "type": "text",
        "required": true
      },
      {
        "name": "answer",
        "label": "Answer",
        "type": "textarea",
        "required": true
      },
      {
        "name": "fullArticle",
        "label": "Full Article (optional — shown on the Read More screen)",
        "type": "textarea",
        "required": false,
        "detailOnly": true
      },
      {
        "name": "readMoreUrl",
        "label": "Read More URL (optional — opens outside the app)",
        "type": "text",
        "required": false
      }
    ],
    "primary": "question",
    "secondary": "answer",
    "image": "single"
  },
  {
    "key": "top10",
    "label": "Top 10",
    "fields": [
      {
        "name": "title",
        "label": "Title",
        "type": "text",
        "required": true
      }
    ],
    "primary": "title",
    "secondary": null,
    "image": "array10",
    "categoryRequired": true
  }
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
