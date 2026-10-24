// Backend/engine/docBuilder.js
// Turning a submitted body into a document that matches the registry.
//
// These two functions were extracted from controller.js unchanged (Phase 3,
// bulk-upload migration). They were private to the controller, which meant any
// other write path — bulk CSV import being the one that matters — had to
// reimplement required-field checking, length capping and derived-flag
// maintenance. A second copy of that logic is exactly the duplication RULES.md
// R7 exists to prevent, and it would drift the first time a registry field
// gained an option.
//
// Nothing here knows about HTTP. It takes a registry config and a plain object
// and returns a plain object, so the same rules apply whether a field arrived
// from an admin form or a spreadsheet column.
const { derivedFlags } = require("./registry");

/**
 * Keep derived boolean flags in step with their source fields. Called on every
 * write. A flag is only touched when its source field is part of this write, so
 * a partial update that never mentions fullArticle leaves hasFullArticle alone.
 * This is what lets a feed card know a body exists without carrying it.
 */
function applyFlags(cfg, out) {
  for (const [flagName, sourceField] of Object.entries(derivedFlags(cfg))) {
    if (Object.prototype.hasOwnProperty.call(out, sourceField)) {
      out[flagName] = String(out[sourceField] || "").trim().length > 0;
    }
  }
  return out;
}

/**
 * A date-time from a form or a spreadsheet cell, as an ISO string, or null if
 * it is not one. Values without a time zone ("2026-10-07 14:30",
 * "2026-10-07T14:30", "2026-10-07") are India time (+05:30) — that is what the
 * admin's datetime picker and a person typing into a CSV mean; the server
 * itself runs in UTC. Values with a zone ("…Z", "…+01:00") are taken as given.
 */
function toIsoDateTime(v) {
  const s = String(v).trim();
  const naive = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::(\d{2}))?)?$/.exec(s);
  const d = naive
    ? new Date(`${naive[1]}T${naive[2] || "00:00"}:${naive[3] || "00"}+05:30`)
    : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Build+validate a document body from registry config (create or update). */
function pickBody(cfg, body, { partial = false } = {}) {
  body = body || {};
  const out = {};
  const errors = [];
  for (const [name, def] of Object.entries(cfg.fields)) {
    let v = body[name];
    if (def.type === "stringArray") {
      if (v === undefined) continue;
      if (typeof v === "string") {
        try { v = JSON.parse(v); } catch { v = null; }
      }
      if (!Array.isArray(v)) { errors.push(`${name} must be an array`); continue; }
      out[name] = v.map((x) => String(x ?? ""));
      continue;
    }
    if (v === undefined || v === null || String(v).trim() === "") {
      if (def.required && !partial) errors.push(`${name} is required`);
      // An OPTIONAL field submitted explicitly as empty is a deliberate clear.
      // Without this, blanks were always skipped, so a saved fullArticle or
      // readMoreUrl could never be removed once set — only replaced.
      if (partial && !def.required && v !== undefined && v !== null) out[name] = "";
      continue;
    }
    if (def.format === "datetime") {
      const iso = toIsoDateTime(v);
      if (!iso) errors.push(`${name} is not a valid date and time`);
      else out[name] = iso;
      continue;
    }
    const text = String(v).trim();
    // strictLength fields (News title and summary, 2026-10-15) are refused
    // when too long, with the count in the message, instead of being cut
    // mid-word: a chopped news summary is worse than a rejected save. Other
    // fields keep the old behaviour (trimmed to maxLength).
    if (def.strictLength && def.maxLength && text.length > def.maxLength) {
      errors.push(`${name} is longer than ${def.maxLength} characters (it has ${text.length})`);
      continue;
    }
    out[name] = text.slice(0, def.maxLength || 5000);
  }
  const cat = body.category;
  if (cat !== undefined) out.category = String(cat).trim();
  else if (cfg.categoryRequired && !partial) errors.push("category is required");
  return { out, errors };
}

/**
 * Why an article may NOT go live yet, as plain sentences ([] = ready).
 * DRAFTS (owner decision 2026-10-18): saving never needs a picture, going live
 * does. Called by the publish switch for every article it is asked to turn on,
 * so an article without its picture can never reach a reader's phone — the app
 * itself has no "card without a picture" design and does not need one.
 * Works on a stored document (plain object or mongoose document).
 */
function publishProblems(cfg, doc) {
  const problems = [];
  for (const [name, def] of Object.entries(cfg.fields || {})) {
    if (def.type === "stringArray") {
      const count = def.length || cfg.imageArray?.count || 0;
      const filled = (doc[name] || []).filter((v) => String(v || "").trim()).length;
      if (count && filled !== count) problems.push(`${name}: ${filled} of ${count} filled`);
      continue;
    }
    if (def.required && !String(doc[name] || "").trim()) problems.push(`${name} is empty`);
  }
  if (cfg.categoryRequired && !String(doc.category || "").trim()) problems.push("no category");
  if (cfg.image?.requiredToPublish && !doc[cfg.image.field]) problems.push("no picture yet");
  if (cfg.imageArray?.requiredToPublish) {
    const { field, count } = cfg.imageArray;
    const have = (doc[field] || []).filter(Boolean).length;
    if (have !== count) problems.push(`pictures: ${have} of ${count}`);
  }
  return problems;
}

module.exports = { pickBody, applyFlags, toIsoDateTime, publishProblems };
