# Explora API

**Status:** Phase 0 — this file documents the TARGET contract (PLAN.md §5).
The legacy endpoints below it describe what currently exists. Phase 1–2 migrate
legacy → target. Every endpoint change must update this file in the same commit (RULES R8).

## Target contract (v1)

See PLAN.md §5 for the full specification (envelope, public endpoints, admin endpoints).
It will be moved here in full during Phase 1.

## Legacy endpoints (current reality, pre-v1)

Base: `http://<host>:5000`

- `GET /health` — `{ ok, db }`
- Per segment (`news`, `top10`, `movie-minute`, `read-bites`, `believe`, `tell-me-why`):
  - `GET  /api/<segment>/list?page&limit&q&sort&order`
  - `POST /api/<segment>/upload` (multipart)
  - `PUT  /api/<segment>/:id` (multipart)
  - `DELETE /api/<segment>/:id`
  - `POST /api/<segment>/bulk-delete` `{ ids: [] }`
- `GET/POST/PUT /api/segment/...` — segment toggles, labels, reorder
- `GET/... /api/category/...` — category CRUD
- `POST /api/bulk-upload/:segment` — CSV/JSON import with progress polling

⚠️ Response shapes are inconsistent across legacy endpoints — that inconsistency is
finding F4 and gets eliminated in Phase 2. Do not build new clients against legacy shapes.
