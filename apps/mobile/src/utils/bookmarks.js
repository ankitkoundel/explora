import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "bookmarks_v1"; // structure: { [segmentKey]: { [id]: item } }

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
    store[segmentKey][id] = item;
    await save(store);
    return true;
  }
}

export async function isBookmarked(segmentKey, id) {
  const store = await load();
  return Boolean(store?.[segmentKey]?.[id]);
}

export async function getBookmarks(segmentKey) {
  const store = await load();
  return Object.values(store?.[segmentKey] || {});
}
