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
const mongoose = require("mongoose");
const { REGISTRY } = require("./registry");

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

  if (cfg.image) {
    shape[cfg.image.field] = { type: String, required: !!cfg.image.required };
  }
  if (cfg.imageArray) {
    shape[cfg.imageArray.field] = { type: [String], default: [] };
  }

  shape.category = {
    type: String,
    required: !!cfg.categoryRequired,
    trim: true,
    default: cfg.categoryRequired ? undefined : "",
  };

  const schema = new mongoose.Schema(shape, { timestamps: true });
  schema.index({ createdAt: -1, _id: -1 });
  schema.index({ category: 1, createdAt: -1 });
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
