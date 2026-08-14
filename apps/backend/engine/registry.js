// Backend/engine/registry.js
// ============================================================================
// THE SEGMENT REGISTRY — single source of truth for all content types.
// Adding a future segment = adding one entry here (RULES.md R7).
// Field shapes mirror the real MongoDB data (verified against legacy models
// and bulkUploadRoutes SEGMENT_CONFIG on 2026-08-13). Model names/collections
// are UNCHANGED — no data migration.
// ============================================================================

const IMG_LANDSCAPE = { width: 480, height: 270 };
const IMG_PORTRAIT = { width: 720, height: 1080 };

const REGISTRY = {
  news: {
    label: "News",
    modelName: "NewsContent",
    keyPrefix: "news",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true },
      summary: { type: "string", required: true, maxLength: 2000, searchable: true },
    },
    image: { field: "image", ...IMG_LANDSCAPE, required: true },
  },

  "movie-minute": {
    label: "Movie Minute",
    modelName: "MovieMinuteContent",
    keyPrefix: "movie-minute",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true },
      summary: { type: "string", required: true, maxLength: 4000, searchable: true },
    },
    image: { field: "image", ...IMG_LANDSCAPE, required: true },
  },

  "read-bites": {
    label: "Read Bites",
    modelName: "ReadBitesContent",
    keyPrefix: "read-bites",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true },
      summary: { type: "string", required: true, maxLength: 4000, searchable: true },
      // Legacy schema marked this required; real rows exist with "" — engine
      // treats it as optional (more permissive superset; noted in CHANGELOG).
      affiliateLink: { type: "string", required: false, maxLength: 1000 },
    },
    image: { field: "image", ...IMG_LANDSCAPE, required: true },
  },

  believe: {
    label: "Believe It or Not",
    modelName: "BelieveContent",
    keyPrefix: "believe",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true },
      fact: { type: "string", required: true, maxLength: 4000, searchable: true },
    },
    image: { field: "image", ...IMG_LANDSCAPE, required: true },
  },

  "tell-me-why": {
    label: "Tell Me Why?",
    modelName: "TellMeWhyContent",
    keyPrefix: "tell-me-why",
    fields: {
      question: { type: "string", required: true, maxLength: 500, searchable: true },
      answer: { type: "string", required: true, maxLength: 4000, searchable: true },
    },
    image: { field: "image", ...IMG_LANDSCAPE, required: true },
  },

  top10: {
    label: "Top 10",
    modelName: "Top10Content",
    keyPrefix: "top10",
    fields: {
      title: { type: "string", required: true, maxLength: 300, searchable: true },
      points: { type: "stringArray", length: 10 },
    },
    // Array of 10 portrait images stored in `images`
    imageArray: { field: "images", count: 10, ...IMG_PORTRAIT },
    categoryRequired: true, // legacy behavior: top10 always has a category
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

/** Field names the public API returns (everything defined + image(s) + category + timestamps). */
function publicProjection(cfg) {
  const names = Object.keys(cfg.fields);
  if (cfg.image) names.push(cfg.image.field);
  if (cfg.imageArray) names.push(cfg.imageArray.field);
  names.push("category", "createdAt", "updatedAt");
  return names.join(" ");
}

module.exports = { REGISTRY, SEGMENT_KEYS, getSegment, searchableFields, publicProjection };
