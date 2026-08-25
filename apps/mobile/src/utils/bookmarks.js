import AsyncStorage from "@react-native-async-storage/async-storage";

// structure: { [segmentKey]: { [id]: item } }
// Each stored item is a SNAPSHOT of the card at the moment it was saved, so a
// saved article renders without a network call. Consequence worth knowing: if
// the article is later edited or deleted in the admin, the saved copy still
// shows the old version. Acceptable for a bookmark — the reader saved what they
// saw — but it is why saved mode never claims to be live content.
const KEY = "bookmarks_v1";

// Added 2026-08-20 so saved items can be ordered newest-first. Bookmarks stored
// before this have no timestamp and fall back to 0, sorting to the bottom.
// No migration: a missing field is simply an old bookmark.
const SAVED_AT = "__savedAt";

async function load() {
  try {
    const json = await AsyncStorage.getItem(KEY);
    return json ? JSON.parse(json) : {};
  } catch {
    return {};
  }
}

async function save(store) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(store));
  } catch {}
}

export async function toggleBookmark(segmentKey, id, item) {
  const store = await load();
  store[segmentKey] = store[segmentKey] || {};
  if (store[segmentKey][id]) {
    delete store[segmentKey][id];
    await save(store);
    return false;
  } else {
    store[segmentKey][id] = { ...item, [SAVED_AT]: Date.now() };
    await save(store);
    return true;
  }
}

export async function isBookmarked(segmentKey, id) {
  const store = await load();
  return Boolean(store?.[segmentKey]?.[id]);
}

/**
 * Saved items for ONE segment, newest first. This is what saved mode renders
 * per segment page — same item shape the API returns, so the existing cards
 * need no special case.
 */
export async function getBookmarks(segmentKey) {
  const store = await load();
  const items = Object.values(store?.[segmentKey] || {});
  return items.sort((a, b) => (b?.[SAVED_AT] || 0) - (a?.[SAVED_AT] || 0));
}

/**
 * Every saved item across all segments, newest first, each tagged with the
 * segment it came from. Used for counts and any cross-segment view.
 */
export async function getAllBookmarks() {
  const store = await load();
  const out = [];
  for (const [segmentKey, byId] of Object.entries(store || {})) {
    for (const item of Object.values(byId || {})) out.push({ ...item, segmentKey });
  }
  return out.sort((a, b) => (b?.[SAVED_AT] || 0) - (a?.[SAVED_AT] || 0));
}

/**
 * How many items are saved per segment, as { [segmentKey]: count }.
 * Cheap enough to call on entering saved mode: it reads the same single
 * AsyncStorage key everything else here reads.
 */
export async function getBookmarkCounts() {
  const store = await load();
  const counts = {};
  for (const [segmentKey, byId] of Object.entries(store || {})) {
    counts[segmentKey] = Object.keys(byId || {}).length;
  }
  return counts;
}

/** Total saved items — for the Categories tile and the Profile line. */
export async function getBookmarkTotal() {
  const counts = await getBookmarkCounts();
  return Object.values(counts).reduce((a, b) => a + b, 0);
}
