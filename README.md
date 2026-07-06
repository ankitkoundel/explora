# Explora

Fast, lightweight content-discovery app. Monorepo with three parts:

| Folder          | What it is                          | Start command |
|-----------------|-------------------------------------|---------------|
| `apps/backend`  | API server (Node/Express + MongoDB) | `npm run backend` (from repo root) |
| `apps/admin`    | Admin panel (React)                 | `npm run admin` (from repo root) |
| `apps/mobile`   | User app (Expo / React Native)      | `cd apps/mobile && npm install && npm start` |

**Before doing anything else, read `PLAN.md` (what we're building and why) and
`RULES.md` (rules every contributor — human or AI — must follow).**

## First-time setup

1. Install [Node.js LTS](https://nodejs.org) (v20 or newer).
2. In the repo root: `npm install` (installs backend + admin + shared).
3. In `apps/mobile`: `npm install` (the mobile app installs separately — see docs/DECISIONS.md).
4. Copy each `.env.example` to `.env` in the same folder and fill in real values
   (`apps/backend/.env` is required for the backend to start).
5. Start the backend: `npm run backend` → check http://localhost:5000/health
6. Start the admin: `npm run admin` → opens http://localhost:3000
7. Start the mobile app: `cd apps/mobile && npm start`, then scan the QR with Expo Go.

## Project status

See `CHANGELOG.md` for what's done and `PLAN.md` §7 for the current phase.
