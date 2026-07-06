// backend/utils/progressStore.js
const store = new Map();

/** create a new progress entry */
function create(id) {
  const value = {
    status: "pending",
    total: 0,
    current: 0,
    success: 0,
    errorCount: 0,
    startedAt: Date.now(),
    errors: [],
  };
  store.set(id, value);
  return value;
}

function get(id) {
  return store.get(id) || null;
}

function update(id, patch) {
  const prev = store.get(id) || {};
  const next = { ...prev, ...patch };
  store.set(id, next);
  return next;
}

function finish(id, patch = {}) {
  const final = update(id, { status: "done", finishedAt: Date.now(), ...patch });
  // auto-clean after 5 minutes
  setTimeout(() => store.delete(id), 5 * 60 * 1000);
  return final;
}

module.exports = { create, get, update, finish };
