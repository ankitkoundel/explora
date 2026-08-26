// Backend/scripts/backfill-thumbs.js
// ============================================================================
// One-off backfill for ADR-010: give every EXISTING image its ~1-2KB thumb.
// New content generates thumbs at write time (engine/imageService); this
// script covers everything uploaded before 2026-08-26.
//
//   node apps/backend/scripts/backfill-thumbs.js --dry   # report only
//   node apps/backend/scripts/backfill-thumbs.js         # do it
//
// Design rules:
//  - REGISTRY-DRIVEN: segments, image fields and thumb field names all come
//    from engine/registry.js (thumbFields is the single naming source). A
//    future segment needs no change here.
//  - SAME PIPELINE: thumbs are produced by the identical resizeToWebp +
//    thumbSizeOf the live write path uses, stored under the identical
//    <prefix>/thumbs/<same filename> convention — a backfilled thumb is
//    indistinguishable from a born-with-one thumb.
//  - IDEMPOTENT: docs with a thumb are skipped; top10 fills only EMPTY slots.
//    Running it twice is safe and the second run reports nothing to do.
//  - HONEST about what it can't do: images outside our bucket (or absent) are
//    counted and skipped, never guessed at. The app already treats a missing
//    thumb as "behave like before".
//  - Reads originals via S3 GetObject, not public HTTP — works regardless of
//    bucket policy and can't be poisoned by a CDN cache.
// ============================================================================
require("dotenv").config({ path: __dirname + "/../.env" });
const mongoose = require("mongoose");
const { GetObjectCommand } = require("@aws-sdk/client-s3");

const { REGISTRY, thumbFields } = require("../engine/registry");
const { getModel } = require("../engine/modelFactory");
const {
  resizeToWebp,
  thumbSizeOf,
  putObject,
  keyFromUrl,
} = require("../engine/imageService");
const { s3, S3_BUCKET } = require("../utils/s3");

const DRY = process.argv.includes("--dry");

function thumbKeyFor(fullKey) {
  const i = fullKey.lastIndexOf("/");
  return i === -1 ? `thumbs/${fullKey}` : `${fullKey.slice(0, i)}/thumbs/${fullKey.slice(i + 1)}`;
}

async function s3Buffer(Key) {
  const res = await s3.send(new GetObjectCommand({ Bucket: S3_BUCKET, Key }));
  const chunks = [];
  for await (const c of res.Body) chunks.push(c);
  return Buffer.concat(chunks);
}

/** Make one thumb from one full-image URL. Returns the thumb URL. */
async function makeThumb(fullUrl, size) {
  const key = keyFromUrl(fullUrl);
  if (!key) return null; // external / unparseable — caller counts it
  const original = await s3Buffer(key);
  const tiny = await resizeToWebp(original, thumbSizeOf(size), 40);
  return putObject(thumbKeyFor(key), tiny);
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`[backfill-thumbs] connected${DRY ? " (DRY RUN — nothing will be written)" : ""}`);

  const totals = { made: 0, hadThumb: 0, external: 0, noImage: 0, errors: 0 };

  for (const [segmentKey, cfg] of Object.entries(REGISTRY)) {
    const Model = getModel(segmentKey);
    const singleThumb = thumbFields(cfg).find((t) => !t.array)?.name;
    const arrayThumb = thumbFields(cfg).find((t) => t.array)?.name;
    const docs = await Model.find({}).lean();
    console.log(`\n[backfill-thumbs] ${segmentKey}: ${docs.length} document(s)`);

    for (const doc of docs) {
      try {
        const set = {};

        if (cfg.image && singleThumb) {
          const full = doc[cfg.image.field];
          if (!full) totals.noImage++;
          else if (doc[singleThumb]) totals.hadThumb++;
          else if (!keyFromUrl(full)) totals.external++;
          else if (DRY) {
            totals.made++;
            console.log(`  would make: ${segmentKey}/${doc._id} ${cfg.image.field}`);
          } else {
            const url = await makeThumb(full, cfg.image);
            if (url) {
              set[singleThumb] = url;
              totals.made++;
              console.log(`  made: ${segmentKey}/${doc._id} -> ${url.split("/").pop()}`);
            }
          }
        }

        if (cfg.imageArray && arrayThumb) {
          const fulls = Array.isArray(doc[cfg.imageArray.field]) ? doc[cfg.imageArray.field] : [];
          const thumbs = Array.isArray(doc[arrayThumb]) ? [...doc[arrayThumb]] : [];
          let changed = false;
          for (let i = 0; i < fulls.length; i++) {
            const full = fulls[i];
            if (!full) { totals.noImage++; continue; }
            if (thumbs[i]) { totals.hadThumb++; continue; }
            if (!keyFromUrl(full)) { totals.external++; continue; }
            if (DRY) {
              totals.made++;
              console.log(`  would make: ${segmentKey}/${doc._id} slot ${i + 1}`);
              continue;
            }
            const url = await makeThumb(full, cfg.imageArray);
            if (url) {
              thumbs[i] = url;
              changed = true;
              totals.made++;
            }
          }
          if (changed) {
            // Keep alignment: unfilled slots stay "" so thumbs[i] always
            // corresponds to images[i].
            for (let i = 0; i < fulls.length; i++) if (thumbs[i] === undefined) thumbs[i] = "";
            set[arrayThumb] = thumbs;
            console.log(`  made: ${segmentKey}/${doc._id} (${thumbs.filter(Boolean).length}/${fulls.length} slots)`);
          }
        }

        if (!DRY && Object.keys(set).length) {
          await Model.updateOne({ _id: doc._id }, { $set: set });
        }
      } catch (e) {
        totals.errors++;
        console.error(`  ERROR ${segmentKey}/${doc._id}: ${e.message}`);
      }
    }
  }

  console.log(
    `\n[backfill-thumbs] done${DRY ? " (dry)" : ""}: ` +
      `${totals.made} thumb(s) ${DRY ? "to make" : "made"}, ` +
      `${totals.hadThumb} already had one, ${totals.external} external image(s) skipped, ` +
      `${totals.noImage} empty slot(s)/missing image(s), ${totals.errors} error(s)`
  );
  await mongoose.disconnect();
  process.exit(totals.errors ? 1 : 0);
}

main().catch((e) => {
  console.error("[backfill-thumbs] fatal:", e.message);
  process.exit(1);
});
