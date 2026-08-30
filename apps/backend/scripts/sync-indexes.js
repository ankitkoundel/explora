// Backend/scripts/sync-indexes.js
// ============================================================================
// Makes MongoDB's indexes match what modelFactory declares — nothing more.
//
//   node apps/backend/scripts/sync-indexes.js --dry   # report only
//   node apps/backend/scripts/sync-indexes.js         # do it
//
// Why this exists: when an index DEFINITION changes in code, MongoDB builds
// the new index on the next boot but never deletes the old one. The
// 2026-08-30 change (category index gained the _id tiebreaker) therefore left
// the old { category, createdAt } index behind on all six content collections
// — useless, and adding a small cost to every write. This script asks
// mongoose to reconcile: drop indexes the schema no longer declares, create
// any it declares that are missing.
//
// Scope, deliberately narrow: ONLY the six registry-built content models.
// Category and SegmentControl have their own hand-written schemas and are not
// touched. MongoDB's own _id index is never touched by syncIndexes.
//
// Safe to run twice: the second run finds nothing to do.
// ============================================================================
require("dotenv").config({ path: __dirname + "/../.env" });
const mongoose = require("mongoose");
const { REGISTRY } = require("../engine/registry");
const { getModel } = require("../engine/modelFactory");

const DRY = process.argv.includes("--dry");

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`[sync-indexes] connected${DRY ? " (DRY RUN — nothing will change)" : ""}`);

  let drops = 0;
  let creates = 0;

  for (const segmentKey of Object.keys(REGISTRY)) {
    const Model = getModel(segmentKey);

    if (DRY) {
      const diff = await Model.diffIndexes();
      const toDrop = diff.toDrop || [];
      const toCreate = diff.toCreate || [];
      drops += toDrop.length;
      creates += toCreate.length;
      console.log(
        `  ${segmentKey}: would drop ${toDrop.length} (${toDrop.join(", ") || "none"}), ` +
          `would create ${toCreate.length}`
      );
      continue;
    }

    const dropped = await Model.syncIndexes();
    drops += dropped.length;
    console.log(`  ${segmentKey}: dropped ${dropped.length} (${dropped.join(", ") || "none"}), missing ones created`);
  }

  console.log(
    `\n[sync-indexes] done${DRY ? " (dry)" : ""}: ${drops} index(es) ${DRY ? "to drop" : "dropped"}` +
      (DRY ? `, ${creates} to create` : "")
  );
  await mongoose.disconnect();
  process.exit(0);
}

main().catch((e) => {
  console.error("[sync-indexes] fatal:", e.message);
  process.exit(1);
});
