// Backend/engine/modelFactory.js
// Builds every segment's mongoose model FROM the registry. Model names match
// the legacy ones exactly, so the same MongoDB collections are used — zero
// migration. Legacy model files are guarded (mongoose.models.X ||) and simply
// receive these richer models when they require them.
//
// Additions over legacy schemas:
//  - `category` (optional string; required for top10) — owner decision 2026-08-13
//  - indexes: { createdAt:-1, _id:-1 } (cursor pagination) and
//             { category:1, createdAt:-1 } (category filtering)
//  - derived boolean flags (e.g. hasFullArticle) for detailOnly fields, so a
//    feed list can report that a long body exists without carrying it
//  - DRAFTS (owner decision 2026-10-18): `published` (default false — every
//    new article is a draft readers never see) and `liveAt` (when it first
//    went live; the reader feed is ordered by it). Pictures are no longer
//    required by the schema: an article may be saved without one and get it
//    later; the publish switch refuses to put it live until it has one
//    (registry `requiredToPublish`, docBuilder.publishProblems).
const mongoose = require("mongoose");
const { REGISTRY, derivedFlags, thumbFields, dedupeFields } = require("./registry");

function buildSchema(cfg) {
  const shape = {};

  for (const [name, def] of Object.entries(cfg.fields)) {
    if (def.type === "string") {
      shape[name] = {
        type: String,
        required: !!def.required,
        trim: true,
        maxlength: def.maxLength || 5000,
      };
    } else if (def.type === "stringArray") {
      shape[name] = { type: [String], default: [] };
    }
  }

  // Never required by the schema since 2026-10-18 (drafts): a picture is
  // needed to go LIVE, not to be saved. Empty string = no picture yet.
  if (cfg.image) {
    shape[cfg.image.field] = { type: String, default: "" };
  }
  if (cfg.imageArray) {
    shape[cfg.imageArray.field] = { type: [String], default: [] };
  }

  // Thumb fields (ADR-010): optional siblings of each image field holding the
  // tiny-rendition URL(s). Never required and defaulted, so the ~55 documents
  // that predate thumbs read as "no thumb yet" with zero migration — the app
  // falls back to today's behaviour wherever a thumb is absent.
  for (const t of thumbFields(cfg)) {
    shape[t.name] = t.array ? { type: [String], default: [] } : { type: String, default: "" };
  }

  // Derived flags for detailOnly fields (registry `flag`). Default false so
  // every existing document reads correctly without a migration: no stored
  // fullArticle means no Read More, which is exactly right.
  for (const flagName of Object.keys(derivedFlags(cfg))) {
    shape[flagName] = { type: Boolean, default: false };
  }

  shape.category = {
    type: String,
    required: !!cfg.categoryRequired,
    trim: true,
    default: cfg.categoryRequired ? undefined : "",
  };

  // Drafts (2026-10-18). Only the admin's publish switch changes these.
  // liveAt is set the FIRST time an article goes live and kept after that:
  // switching an article off to fix it and on again does not move it to the
  // top of the feed as if it were new.
  shape.published = { type: Boolean, default: false };
  shape.liveAt = { type: Date, default: null };

  const schema = new mongoose.Schema(shape, { timestamps: true });
  // Feed sort + cursor: newest first, _id as the tiebreaker (both declared
  // since Stage 2A). 2026-08-30: the category index gained the SAME tiebreaker
  // — bulk import routinely creates several rows inside one second, and
  // without _id in the index a filtered feed has to hand-sort those ties.
  // The admin lists still sort by createdAt and use these two.
  schema.index({ createdAt: -1, _id: -1 });
  schema.index({ category: 1, createdAt: -1, _id: -1 });
  // Reader feed since 2026-10-18: live articles only, newest go-live first,
  // with and without a category filter.
  schema.index({ published: 1, liveAt: -1, _id: -1 });
  schema.index({ published: 1, category: 1, liveAt: -1, _id: -1 });
  // Duplicate check (2026-08-30): bulk import asks "does this row exist?" per
  // row, matched on the segment's dedupeOn fields. Unindexed, that is a full
  // collection scan per imported row — invisible at 86 documents, a real cost
  // at five thousand. Registry-driven, so tell-me-why indexes `question` and
  // top10 indexes title+category without anything hand-listed here.
  const dd = dedupeFields(cfg);
  if (dd.length) schema.index(Object.fromEntries(dd.map((f) => [f, 1])));
  return schema;
}

const models = {};
for (const [key, cfg] of Object.entries(REGISTRY)) {
  models[key] =
    mongoose.models[cfg.modelName] ||
    mongoose.model(cfg.modelName, buildSchema(cfg));
}

function getModel(segmentKey) {
  return models[segmentKey] || null;
}

module.exports = { getModel, models };
