// Backend/scripts/generate-shared.js
// ============================================================================
// Generates packages/shared/src/index.js FROM engine/registry.js (ADR-013).
//
//   node apps/backend/scripts/generate-shared.js --check   # compare only
//   node apps/backend/scripts/generate-shared.js           # write the file
//
// The shared package was a hand-maintained mirror of the registry — the last
// structural duplication in the codebase, and twice the cause of drift (the
// wrong "Expected columns" hint; the mirror not knowing top10 has a points
// array). It is now DERIVED: field names/order/required/detailOnly come from
// the registry's storage definitions, labels and input widgets from its `ui`
// hints, and the client shape (image: "single"|"array10", primary/secondary,
// categoryRequired) is computed the same way every time.
//
// SHAPE CONTRACT: output is deliberately identical to the last hand-written
// version — top10 lists only `title` (stringArray fields are skipped; the
// admin handles points as a special case keyed off image:"array10"). Changing
// the client shape is separate work from collapsing the duplication; --check
// exists precisely so the collapse can be proven to change NOTHING.
//
// Wire-up: `npm run dev` regenerates via the predev hook, so under normal use
// drift is impossible; --check is for suspicion and for verifying this very
// migration.
// ============================================================================
const fs = require("fs");
const path = require("path");
const { REGISTRY } = require("../engine/registry");

const OUT = path.join(__dirname, "..", "..", "..", "packages", "shared", "src", "index.js");
const CHECK = process.argv.includes("--check");

/* ------------------------------ build shape ------------------------------ */
function buildSegments() {
  return Object.entries(REGISTRY).map(([key, cfg]) => {
    const fields = Object.entries(cfg.fields)
      .filter(([, def]) => def.type !== "stringArray") // shape contract: top10 shows only title
      .map(([name, def]) => {
        const f = {
          name,
          label: def.ui?.label ?? name,
          type: def.ui?.input ?? "text",
          required: !!def.required,
        };
        if (def.detailOnly) f.detailOnly = true;
        return f;
      });
    const seg = {
      key,
      label: cfg.label,
      fields,
      primary: cfg.ui?.primary ?? fields[0]?.name ?? null,
      secondary: cfg.ui?.secondary ?? null,
      image: cfg.imageArray ? "array10" : "single",
    };
    if (cfg.categoryRequired) seg.categoryRequired = true;
    return seg;
  });
}

/* ------------------------------- emit file ------------------------------- */
function buildSource(segments) {
  return `// @explora/shared — GENERATED FILE. DO NOT EDIT.
//
// Derived from apps/backend/engine/registry.js by scripts/generate-shared.js
// (ADR-013). Labels, input widgets and table columns come from the registry's
// \`ui\` hints; everything else from its storage definitions. To change ANYTHING
// here, edit the registry and run \`npm run dev\` (the predev hook regenerates)
// or \`node apps/backend/scripts/generate-shared.js\`.
//
// A hand edit to this file WILL be overwritten by the next regeneration.

export const SEGMENTS = ${JSON.stringify(segments, null, 2)};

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
`;
}

/* --------------------------------- check --------------------------------- */
async function currentSegments() {
  // The shared package is ESM; this script is CJS. Dynamic import bridges it.
  const mod = await import("file://" + OUT.replace(/\\/g, "/"));
  return mod.SEGMENTS;
}

async function main() {
  const built = buildSegments();

  if (CHECK) {
    let existing;
    try {
      existing = await currentSegments();
    } catch (e) {
      console.error(`[generate-shared] CHECK FAILED — could not load current file: ${e.message}`);
      process.exit(1);
    }
    const a = JSON.stringify(existing, null, 2);
    const b = JSON.stringify(built, null, 2);
    if (a === b) {
      console.log("[generate-shared] MATCH — generator output is identical to the current shared file.");
      process.exit(0);
    }
    console.error("[generate-shared] MISMATCH — generator output differs from the current file:");
    const al = a.split("\n"), bl = b.split("\n");
    for (let i = 0; i < Math.max(al.length, bl.length); i++) {
      if (al[i] !== bl[i]) {
        console.error(`  first difference at line ${i + 1}:`);
        console.error(`    current:   ${al[i] ?? "<missing>"}`);
        console.error(`    generated: ${bl[i] ?? "<missing>"}`);
        break;
      }
    }
    process.exit(1);
  }

  fs.writeFileSync(OUT, buildSource(built), "utf8");
  console.log(`[generate-shared] wrote ${OUT}`);
  console.log(`[generate-shared] ${built.length} segment(s), ${built.reduce((n, s) => n + s.fields.length, 0)} field(s)`);
}

main();
