import AsyncStorage from "@react-native-async-storage/async-storage";

const TOTAL = "usage:total_swipes";
const CAT_PREFIX = "usage:cat:"; // usage:cat:<key>
export const PERSONALIZE_THRESHOLD = 100;

async function inc(key, by = 1) {
  const v = parseInt((await AsyncStorage.getItem(key)) || "0", 10) + by;
  await AsyncStorage.setItem(key, String(v));
  return v;
}

export async function recordSwipe(catKey) {
  const total = await inc(TOTAL, 1);
  await inc(CAT_PREFIX + catKey, 1);
  return total;
}

export async function getTotals(catKeys) {
  const total = parseInt((await AsyncStorage.getItem(TOTAL)) || "0", 10);
  const perCat = {};
  for (const k of catKeys) {
    perCat[k] = parseInt((await AsyncStorage.getItem(CAT_PREFIX + k)) || "0", 10);
  }
  return { total, perCat };
}

export function shouldPersonalize(total) {
  return total >= PERSONALIZE_THRESHOLD;
}

export async function resetUsage() {
  await AsyncStorage.removeItem(TOTAL);
}
