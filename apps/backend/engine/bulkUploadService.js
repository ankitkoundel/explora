// Backend/engine/bulkUploadService.js
// ============================================================================
// BULK IMPORT — all of it. Previously ~400 lines inside routes/bulkUploadRoutes.js
// with its own private copy of every segment's field list (RULES.md R9: route
// files route, services think; R7: segments are configuration, not code).
//
// Everything per-segment now comes from engine/registry.js, so a new segment or
// a new field becomes importable the moment it is registered. Documents are
// built with the SAME docBuilder the admin write path uses, and images go
// through the SAME engine/imageService pipeline — no second implementation to
// drift.
//
// DRAFTS (owner decision 2026-10-18). Every imported row is saved as a DRAFT
// (published: false) that readers never see until the admin switches it on.
// Picture columns are OPTIONAL: a row without `image` (or with only some of
// Top 10's images1..10) is imported, and the pictures are added later in Edit.
// The publish switch refuses an article whose pictures are missing, so a
// picture-less card can never reach a phone. Since 2026-10-24 a picture link
// that cannot be downloaded (many news sites block direct downloads) no longer
// fails the row either: the story is saved as a draft without that picture and
// the report says "picture link failed", so one blocked link never costs a
// story. The owner adds or swaps the picture in Manage.
//
// This module knows nothing about HTTP. It takes a segment key and a file on
// disk and reports what happened to each row.
// ============================================================================
const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");

const { REGISTRY, getSegment, dedupeFields, thumbFields } = require("./registry");
const { getModel } = require("./modelFactory");
const { pickBody, applyFlags } = require("./docBuilder");
const { processUrlAndUpload } = require("./imageService");
const logger = require("../utils/logger");

/* ------------------------------ segment keys ------------------------------ */
/**
 * Resolve a URL segment to a registry key, tolerating the spellings the admin
 * and older links use ("top-10", "movieminute", "Tell_Me_Why"). Derived from
 * the registry rather than an alias list, so future segments are covered too.
 */
function resolveSegment(raw) {
  const s = String(raw || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (REGISTRY[s]) return s;
  const squashed = s.replace(/-/g, "");
  const match = Object.keys(REGISTRY).find((k) => k.replace(/-/g, "") === squashed);
  return match || null;
}

/* ------------------------------ file parsing ------------------------------ */
const extOf = (filename) => path.extname(String(filename || "")).toLowerCase();

function isSupportedFile(filename) {
  const e = extOf(filename);
  return e === ".csv" || e === ".json";
}

function parseCsvFile(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    fs.createReadStream(filePath)
      .pipe(
        csv({
          separator: ",",
          // Strip the byte-order mark Excel likes to add, and trim. Headers are
          // NOT lowercased here any more: normalizeKey below handles matching,
          // and the untouched header is what the report file echoes back.
          mapHeaders: ({ header }) => String(header || "").replace(/﻿/g, "").trim(),
          mapValues: ({ value }) => (typeof value === "string" ? value.trim() : value),
        })
      )
      .on("data", (row) => rows.push(row))
      .on("end", () => resolve(rows))
      .on("error", reject);
  });
}

async function parseJsonFile(filePath) {
  const raw = await fs.promises.readFile(filePath, "utf-8");
  const data = JSON.parse(raw);
  return Array.isArray(data) ? data : [data];
}

async function parseFile(filePath, originalName) {
  const e = extOf(originalName);
  if (e === ".csv") return parseCsvFile(filePath);
  if (e === ".json") return parseJsonFile(filePath);
  throw new Error("Unsupported file type. Please upload .csv or .json");
}

/* --------------------------- column name matching ------------------------- */
// A spreadsheet heading and a registry field name rarely match character for
// character: CSV headers arrive as the person typed them, registry fields are
// camelCase. Comparing both with capitals, spaces, underscores and hyphens
// removed means `fullArticle`, `Full Article` and `full_article` all reach the
// same field. Without this, a correctly-named fullArticle column would import
// as nothing and the run would still report success.
const normalizeKey = (k) => String(k || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** { normalizedHeader: value } for one row. */
function indexRow(row) {
  const map = {};
  for (const [k, v] of Object.entries(row || {})) {
    const nk = normalizeKey(k);
    if (nk && map[nk] === undefined) map[nk] = v;
  }
  return map;
}

const readCell = (index, ...names) => {
  for (const n of names) {
    const v = index[normalizeKey(n)];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
};

/**
 * Numbered columns for an array field. A field named `points` accepts
 * points1..N or point1..N; `images` accepts images1..N or image1..N. The
 * singular/plural pair is derived from the field name, so this keeps working
 * for any future array field without another alias list.
 */
function readNumberedCells(index, fieldName, count) {
  const plural = fieldName;
  const singular = fieldName.endsWith("s") ? fieldName.slice(0, -1) : fieldName;
  const out = [];
  for (let i = 1; i <= count; i++) {
    out.push(readCell(index, `${plural}${i}`, `${singular}${i}`));
  }
  return out;
}

/**
 * Message for a partly-filled set of numbered columns.
 * Names POSITIONS, not a column name: both `point4` and `points4` are valid
 * headings, so guessing one sends the reader hunting for a column their file
 * does not contain. Strict validation is only useful if the message is.
 */
function missingPositions(values) {
  return values.map((v, i) => (v === "" ? i + 1 : null)).filter(Boolean).join(", ");
}

/* -------------------------------- report ---------------------------------- */
const REPORT_DIR = path.join(process.cwd(), "uploads", "reports");

function reportPathFor(uploadId) {
  return path.join(REPORT_DIR, `${String(uploadId).replace(/[^a-zA-Z0-9-]/g, "")}.csv`);
}

function ensureReportDir() {
  if (!fs.existsSync(REPORT_DIR)) fs.mkdirSync(REPORT_DIR, { recursive: true });
}

function csvEscape(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(rows, headerOrder) {
  const header = headerOrder.join(",");
  const lines = rows.map((r) => headerOrder.map((h) => csvEscape(r[h])).join(","));
  return [header, ...lines].join("\n");
}

/* ----------------------------- row -> document ---------------------------- */
/**
 * Assemble one document body from a row, using registry field definitions.
 * Returns { body, errors, imageJobs } — image downloads are described but NOT
 * performed here, so a row that fails validation never costs a network fetch.
 */
function buildRow(cfg, row) {
  const index = indexRow(row);
  const body = {};
  const errors = [];

  for (const [name, def] of Object.entries(cfg.fields)) {
    if (def.type === "stringArray") {
      const count = def.length || cfg.imageArray?.count || 0;
      const values = readNumberedCells(index, name, count);
      const filled = values.filter((v) => v !== "").length;
      // Strict (owner decision 2026-08-25): a partly-filled list is a list that
      // breaks on a reader's phone, and the old importer reported it as a
      // success. Better to fail the row here, where it can be fixed.
      if (filled === 0) {
        errors.push(`all ${count} ${name} are required`);
      } else if (filled !== count) {
        errors.push(`missing ${name}: ${missingPositions(values)}`);
      }
      body[name] = values;
      continue;
    }

    const value = readCell(index, name);
    if (!value) {
      if (def.required) errors.push(`${name} is required`);
      continue;
    }
    // Fail rather than truncate. docBuilder trims to maxLength for form input,
    // which is right for a person watching a textarea and wrong for a file of
    // 500 rows nobody is watching.
    if (def.maxLength && value.length > def.maxLength) {
      errors.push(`${name} is longer than ${def.maxLength} characters`);
      continue;
    }
    body[name] = value;
  }

  // Category is a first-class optional field on EVERY segment (owner decision
  // 2026-08-13). The legacy importer copied it for top10 only, so every bulk
  // import on the other five segments silently landed uncategorised even when
  // the spreadsheet had the column. Reading from the registry fixes that.
  const category = readCell(index, "category");
  if (category) body.category = category;
  else if (cfg.categoryRequired) errors.push("category is required");

  // Image sources: described now, fetched later. OPTIONAL since 2026-10-18
  // (drafts): an empty picture cell means "picture comes later".
  const imageJobs = [];
  const nameHint = readCell(index, "title", "question") || "item";

  if (cfg.image) {
    const url = readCell(index, cfg.image.field, "imageurl", "imagelink");
    if (url) {
      imageJobs.push({
        target: cfg.image.field,
        thumbTarget: thumbFields(cfg).find((t) => !t.array)?.name,
        url,
        size: cfg.image,
        nameHint,
      });
    }
  }

  if (cfg.imageArray) {
    // Top 10: any of the ten picture columns may be empty; the empty slots
    // stay "" and are filled in Edit. (Until 2026-10-18 a row needed all ten,
    // ADR-008; the ten POINTS above are still strict.)
    const { field, count } = cfg.imageArray;
    const urls = readNumberedCells(index, field, count);
    const thumbTarget = thumbFields(cfg).find((t) => t.array)?.name;
    body[field] = new Array(count).fill("");
    if (thumbTarget) body[thumbTarget] = new Array(count).fill("");
    urls.forEach((url, i) => {
      if (!url) return;
      imageJobs.push({
        target: field,
        thumbTarget,
        slot: i,
        url,
        size: cfg.imageArray,
        nameHint: `${nameHint}-${i + 1}`,
        label: `#${i + 1}`,
      });
    });
  }

  return { body, errors, imageJobs };
}

/** Duplicate lookup built from the segment's dedupeOn fields. */
async function isDuplicate(segmentKey, cfg, body) {
  const fields = dedupeFields(cfg);
  if (!fields.length) return false;
  const query = {};
  for (const f of fields) {
    const v = f === "category" ? body.category : body[f];
    if (v === undefined || v === null || String(v).trim() === "") return false;
    query[f] = String(v).trim();
  }
  return Boolean(await getModel(segmentKey).exists(query));
}

/* --------------------------------- import --------------------------------- */
/**
 * Import one file into one segment.
 *
 * onProgress is called after every row so a caller can publish progress
 * somewhere (today an in-memory store; Redis in Phase 4). This module does not
 * import the store, so swapping it changes nothing here.
 */
async function importFile({ segmentKey, filePath, originalName, uploadId, onProgress }) {
  const cfg = getSegment(segmentKey);
  if (!cfg) throw new Error(`Unsupported segment "${segmentKey}"`);
  const report = typeof onProgress === "function" ? onProgress : () => {};

  const rows = await parseFile(filePath, originalName);
  const total = rows.length;
  report({ status: "processing", total, current: 0, success: 0, errorCount: 0, duplicates: 0 });

  if (total === 0) {
    return { processed: 0, success: 0, errorCount: 0, duplicates: 0, errors: [], reportWritten: false };
  }

  const Model = getModel(segmentKey);
  const reportRows = [];
  const errors = [];
  let success = 0;
  let duplicates = 0;

  for (let i = 0; i < rows.length; i++) {
    const rowNumber = i + 1;
    const row = rows[i];
    const line = { ...row, status: "", reason: "" };

    try {
      const { body, errors: rowErrors, imageJobs } = buildRow(cfg, row);
      if (rowErrors.length) throw new Error(rowErrors.join("; "));

      if (await isDuplicate(segmentKey, cfg, body)) {
        duplicates++;
        line.status = "duplicate";
        line.reason = "Already exists";
        continue;
      }

      // Images last: a row rejected above costs no bandwidth. A picture that
      // cannot be downloaded is skipped (noted below), never fatal to the row.
      const pictureFailures = [];
      for (const job of imageJobs) {
        let result;
        try {
          result = await processUrlAndUpload({
            url: job.url,
            keyPrefix: cfg.keyPrefix,
            size: job.size,
            nameHint: job.nameHint,
            label: `row ${rowNumber}${job.label || ""}`,
          });
        } catch (e) {
          const where = job.slot === undefined ? job.target : `${job.target} ${job.slot + 1}`;
          pictureFailures.push(`${where}: ${e.message}`);
          logger.warn({ segment: segmentKey, row: rowNumber, where, err: e.message }, "bulk import picture skipped");
          continue;
        }
        if (job.slot === undefined) {
          body[job.target] = result.url;
          if (job.thumbTarget) body[job.thumbTarget] = result.thumb;
        } else {
          body[job.target] = body[job.target] || [];
          body[job.target][job.slot] = result.url;
          if (job.thumbTarget) {
            body[job.thumbTarget] = body[job.thumbTarget] || [];
            body[job.thumbTarget][job.slot] = result.thumb;
          }
        }
      }

      // Same builder the admin write path uses, so required-field rules,
      // trimming and derived flags (hasFullArticle) behave identically.
      const { out, errors: buildErrors } = pickBody(cfg, body);
      if (buildErrors.length) throw new Error(buildErrors.join("; "));
      for (const job of imageJobs) {
        if (body[job.target] === undefined) continue; // picture skipped above
        if (out[job.target] === undefined) out[job.target] = body[job.target];
        if (job.thumbTarget && out[job.thumbTarget] === undefined)
          out[job.thumbTarget] = body[job.thumbTarget];
      }
      // Top 10 with no picture columns at all still stores ten empty slots.
      if (cfg.imageArray) {
        const f = cfg.imageArray.field;
        const tf = thumbFields(cfg).find((t) => t.array)?.name;
        if (out[f] === undefined) out[f] = body[f];
        if (tf && out[tf] === undefined) out[tf] = body[tf];
      }
      applyFlags(cfg, out);
      out.published = false; // drafts: live only when switched on in the admin

      await Model.create(out);
      success++;
      line.status = "ok";
      // Say so in the report when the picture is still to come.
      const noPicture =
        (cfg.image && !out[cfg.image.field]) ||
        (cfg.imageArray && (out[cfg.imageArray.field] || []).filter(Boolean).length < cfg.imageArray.count);
      line.reason = pictureFailures.length
        ? `Saved as draft; picture link failed (${pictureFailures.join("; ")}), add the picture in Manage`
        : noPicture
        ? "Saved as draft (picture still needed)"
        : "Saved as draft";
    } catch (err) {
      errors.push({ index: rowNumber, reason: err.message, raw: row });
      line.status = "error";
      line.reason = err.message;
      logger.warn({ segment: segmentKey, row: rowNumber, err: err.message }, "bulk import row failed");
    } finally {
      reportRows.push(line);
      report({ current: rowNumber, success, errorCount: errors.length, duplicates });
    }
  }

  ensureReportDir();
  const headerOrder = [...Object.keys(rows[0] || {}), "status", "reason"];
  await fs.promises.writeFile(reportPathFor(uploadId), buildCsv(reportRows, headerOrder), "utf8");

  logger.info(
    { segment: segmentKey, total, success, errors: errors.length, duplicates },
    "bulk import complete"
  );

  return {
    processed: total,
    success,
    errorCount: errors.length,
    duplicates,
    errors,
    reportWritten: true,
  };
}

module.exports = { importFile, resolveSegment, isSupportedFile, reportPathFor };
