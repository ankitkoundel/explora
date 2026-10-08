// Admin/src/pages/dateTimeField.js
// The "datetime" field input (News "Published at", 2026-10-07). The browser's
// datetime-local picker works in "YYYY-MM-DDTHH:mm" with no time zone; the
// backend reads such a value as India time and stores an ISO instant. This
// turns a stored ISO instant back into the picker's India-time form.
const IST_MIN = 330;

export function toLocalInput(value) {
  if (!value) return "";
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return s; // already picker form
  const t = new Date(s).getTime();
  if (Number.isNaN(t)) return "";
  return new Date(t + IST_MIN * 60 * 1000).toISOString().slice(0, 16);
}
