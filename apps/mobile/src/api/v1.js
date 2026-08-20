// src/api/v1.js
// The ONLY place the app talks to /api/v1 (RULES R8/R9). Parses the envelope
// once; everything downstream receives plain data or a thrown Error.
import { client } from "./client";

function unwrap(res) {
  const body = res?.data;
  if (body && body.ok === true) return { data: body.data, meta: body.meta || null };
  const code = body?.error?.code || "BAD_RESPONSE";
  const message = body?.error?.message || "Unexpected server response";
  const err = new Error(message);
  err.code = code;
  throw err;
}

export async function getSegments() {
  const { data } = unwrap(await client.get("/api/v1/segments"));
  return data; // [{ key, label, position }]
}

export async function getCategories() {
  const { data } = unwrap(await client.get("/api/v1/categories"));
  return data; // [{ id, name, image, position }]
}

export async function listContent(segmentKey, { limit = 20, cursor, q, category } = {}) {
  const params = { limit: Math.min(Math.max(1, limit), 20) };
  if (cursor) params.cursor = cursor;
  if (q && String(q).trim()) params.q = String(q).trim();
  if (category && category !== "ALL") params.category = String(category);
  const { data, meta } = unwrap(
    await client.get(`/api/v1/content/${segmentKey}`, { params })
  );
  return {
    items: data.items || [],
    nextCursor: meta?.nextCursor ?? null,
    hasMore: !!meta?.hasMore,
  };
}

/**
 * One item, WITH detailOnly fields (fullArticle). Lists omit those to stay
 * light, so this is what the Read More screen calls when a reader opens an
 * article — the body is fetched on demand, never shipped with the feed.
 */
export async function getContentItem(segmentKey, id) {
  const { data } = unwrap(await client.get(`/api/v1/content/${segmentKey}/${id}`));
  return data; // full item
}
