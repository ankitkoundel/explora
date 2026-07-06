import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = (seg) => `seen:${seg}`;

export async function getSeenSet(segmentKey) {
  try {
    const raw = await AsyncStorage.getItem(KEY(segmentKey));
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

export async function addSeen(segmentKey, ids) {
  const set = await getSeenSet(segmentKey);
  let changed = false;
  for (const id of ids) {
    if (id && !set.has(id)) { set.add(id); changed = true; }
  }
  if (changed) {
    await AsyncStorage.setItem(KEY(segmentKey), JSON.stringify([...set]));
  }
}

// 👇 New: quick reset for testing
export async function resetSeen(segmentKey) {
  await AsyncStorage.removeItem(KEY(segmentKey));
}
