// src/utils/seen.js
// "SEEN GOES TO THE BACK" (owner decision 2026-10-02; replaces the never-wired
// hide-seen idea). Cards a reader has looked at are not hidden — they move
// behind the unseen ones the next time a list is laid out (open, refresh, load
// more), so a section never runs empty. Per segment, per phone, kept until the
// app is uninstalled — same lifetime as bookmarks and votes.
//
// The feed hook orders lists SYNCHRONOUSLY (its state initialisers run during
// render), so seen sets live in memory and are primed from disk at boot
// (TabPager calls primeSeen before any section mounts). Writes go to memory at
// once and to disk shortly after; a mark made before its segment was loaded is
// merged, never lost.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = (seg) => `seen:${seg}`;
const MAX_PER_SEGMENT = 500; // oldest marks dropped first; plenty for this app
const PERSIST_DELAY_MS = 800;
const EMPTY = new Set();

const memory = new Map(); // segmentKey -> Set of ids (insertion order = oldest first)
const loaded = new Set(); // segments whose disk copy has been merged in
const loading = new Map(); // segmentKey -> Promise
const persistTimers = new Map();

function mergeIn(seg, ids) {
  const set = memory.get(seg) || new Set();
  for (const id of ids) if (id) set.add(String(id));
  while (set.size > MAX_PER_SEGMENT) set.delete(set.values().next().value);
  memory.set(seg, set);
  return set;
}

async function load(seg) {
  if (loaded.has(seg)) return;
  if (loading.has(seg)) return loading.get(seg);
  const p = (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY(seg));
      const disk = raw ? JSON.parse(raw) : [];
      // Disk first, then anything marked in memory before the read finished.
      const earlier = memory.get(seg) ? [...memory.get(seg)] : [];
      memory.delete(seg);
      mergeIn(seg, Array.isArray(disk) ? disk : []);
      mergeIn(seg, earlier);
    } catch {
      // unreadable copy: start from what memory has
    } finally {
      loaded.add(seg);
      loading.delete(seg);
    }
  })();
  loading.set(seg, p);
  return p;
}

/** Load every listed segment's seen set into memory. Call before sections mount. */
export async function primeSeen(segmentKeys = []) {
  await Promise.all(segmentKeys.map(load));
}

/** Synchronous read for ordering. Empty until the segment has been primed. */
export function getSeenSync(segmentKey) {
  return memory.get(segmentKey) || EMPTY;
}

function schedulePersist(seg) {
  clearTimeout(persistTimers.get(seg));
  persistTimers.set(
    seg,
    setTimeout(async () => {
      persistTimers.delete(seg);
      await load(seg); // never overwrite the disk copy before it was merged
      try {
        await AsyncStorage.setItem(KEY(seg), JSON.stringify([...(memory.get(seg) || [])]));
      } catch {}
    }, PERSIST_DELAY_MS)
  );
}

/** Mark one card seen (memory now, disk shortly). */
export function markSeen(segmentKey, id) {
  if (!segmentKey || !id) return;
  const set = memory.get(segmentKey);
  if (set && set.has(String(id))) return;
  mergeIn(segmentKey, [id]);
  schedulePersist(segmentKey);
}

// Older async API, kept for any caller that still uses it.
export async function getSeenSet(segmentKey) {
  await load(segmentKey);
  return new Set(memory.get(segmentKey) || []);
}

export async function addSeen(segmentKey, ids) {
  for (const id of ids || []) markSeen(segmentKey, id);
}

// Testing aid: forget a segment's seen cards.
export async function resetSeen(segmentKey) {
  memory.delete(segmentKey);
  loaded.add(segmentKey);
  clearTimeout(persistTimers.get(segmentKey));
  await AsyncStorage.removeItem(KEY(segmentKey));
}
