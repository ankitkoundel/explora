# Explora

Fast, lightweight content-discovery app. Monorepo with three parts:

| Folder          | What it is                          | Start command |
|-----------------|-------------------------------------|---------------|
| `apps/backend`  | API server (Node/Express + MongoDB) | `npm run backend` (from repo root) |
| `apps/admin`    | Admin panel (React + Vite)          | `npm run admin` (from repo root) |
| `apps/mobile`   | User app (Expo / React Native)      | `cd apps/mobile && npm install && npm start` |

**Before doing anything else, read `PLAN.md` (what we're building and why) and
`RULES.md` (rules every contributor — human or AI — must follow).**

## First-time setup

1. Install [Node.js LTS](https://nodejs.org) (v20 or newer).
2. In the repo root: `npm install` (installs backend + admin + shared).
3. In `apps/mobile`: `npm install` (the mobile app installs separately — see docs/DECISIONS.md).
4. Copy each `.env.example` to `.env` in the same folder and fill in real values
   (`apps/backend/.env` is required for the backend to start).
5. **Security setup (required — the backend refuses to start without it):**
   generate a JWT secret and an admin password hash and add them to
   `apps/backend/.env` — full steps in `apps/backend/.env.example` (uses
   `node apps/backend/scripts/hash-password.js "your-password"`).
6. Start EVERYTHING with one command from the root: `npm run dev`
   (`npm run dev:debug` = same with full mobile logging).
   Individually: `npm run backend` / `npm run admin` / `npm run mobile`.
7. Backend: http://localhost:5000/health → admin: http://localhost:3000 (login
   with your admin credentials) → mobile: open the **QuickRead development
   build** (install the APK from the EAS build page, see REGRESSION.md
   dev-environment notes) and connect to http://<your-LAN-IP>:8081. Expo Go can
   no longer run the app: it carries a patched native module (ADR-015).

## Project status

See `CHANGELOG.md` for what's done and `PLAN.md` §7 for the current phase.
