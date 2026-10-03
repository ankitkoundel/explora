// Admin/src/pages/adsShared.js
// Small helpers shared by the Ads and Ad Stats pages (feature/ads, session 2).
// Dates: the admin picks calendar days; the backend stores instants. A start day
// begins at 00:00 India time and an end day runs through 23:59:59 India time,
// matching the India-time days used in the stats.
const IST_OFFSET_MIN = 330;

export const errMsg = (e, fallback = "Something went wrong") =>
  e?.response?.data?.error?.message || e?.response?.data?.error || e?.message || fallback;

export const startOfDayIso = (day) => (day ? `${day}T00:00:00+05:30` : "");
export const endOfDayIso = (day) => (day ? `${day}T23:59:59+05:30` : "");

// ISO instant -> "YYYY-MM-DD" in India time ("" for none)
export function istDay(iso) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  return new Date(t + IST_OFFSET_MIN * 60 * 1000).toISOString().slice(0, 10);
}

export const todayIst = () => istDay(new Date().toISOString());
export const daysAgoIst = (n) => istDay(new Date(Date.now() - n * 864e5).toISOString());

export const pct = (ctr) => `${((ctr || 0) * 100).toFixed(2)}%`;

// Running / Scheduled / Ended / Off — what the app would do right now.
export function adStatus(ad, now = new Date()) {
  if (!ad.active) return { label: "Off", color: "gray" };
  if (ad.startAt && new Date(ad.startAt) > now) return { label: "Scheduled", color: "purple" };
  if (ad.endAt && new Date(ad.endAt) <= now) return { label: "Ended", color: "orange" };
  return { label: "Running", color: "green" };
}

// Look shared with the app (session 3 implements the same on the phone):
// full-screen 9:16 image, small "Ad" label top-left, and — when ribbon text is
// set — a blue half-width ribbon at the bottom-left: a rectangle with only its
// right-hand corners rounded (8 px), not a pill (owner, 2026-10-03).
export const RIBBON_BLUE = "#2563EB";
