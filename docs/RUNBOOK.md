# Runbook

**Status (2026-09-25):** backend deployed; the rest of Phase 4 (error tracking,
uptime monitoring, background jobs) still to come. Sections marked *TODO* are not yet real.

## Where things run

| Piece | Where | Notes |
|---|---|---|
| Backend API (`apps/backend`) | Render web service `explora-backend`, region as created | https://explora-backend-qqhu.onrender.com — free tier at the moment (sleeps after ~15 min idle; first request then takes 30–60 s). Switch to the Starter plan before Play submission. |
| Database | MongoDB Atlas `Cluster0`, free tier, AWS Mumbai (ap-south-1) | User `explora_admin` (readWrite). Network access allows `0.0.0.0/0`; the URI password is the protection. |
| Images | AWS S3 bucket `explora-content`, eu-north-1 | Originals under `<segment>/`, thumbnails under `<segment>/thumbs/`. |
| Admin panel (`apps/admin`) | Runs locally on the owner's PC (`http://localhost:3000`) | Not hosted yet. Points at Render via `apps/admin/.env`. |
| Mobile app (`apps/mobile`) | EAS builds | `preview` and `production` profiles bake in the Render URL (see `eas.json`). |

## Deploying the backend

Render auto-deploys `main` on every `git push` (root directory `apps/backend`,
build `npm install`, start `npm start`). Only changes under `apps/backend/` trigger a
deploy. Watch it: Render dashboard → `explora-backend` → **Events** / **Logs**. A good
deploy ends with `MongoDB connected` and `Your service is live`.

**Environment variables** (Render → service → Environment). Names only; values live in
`apps/backend/.env` on the owner's PC and in Render, nowhere else:
`MONGO_URI`, `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `ADMIN_ORIGINS`,
`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_BUCKET_NAME`,
`BULK_HTTP_TIMEOUT_MS`, `BULK_HTTP_RETRIES`, `BULK_HTTP_RETRY_DELAY_MS`, `LOG_LEVEL`.
Do **not** set `PORT` — Render assigns it. `ADMIN_ORIGINS` is `http://localhost:3000`
while the admin runs locally; add the hosted admin origin (comma-separated) when the
admin is deployed. Changing a variable redeploys automatically.

**Node version:** Render currently uses its default (24.x at the time of writing). *TODO:*
pin with an `engines.node` field in `apps/backend/package.json` matching the version used
locally, so the two cannot drift.

## Rolling back the backend

Render → `explora-backend` → **Events** → find the previous successful deploy → **Rollback
to this deploy**. Takes about a minute. Then fix forward on `main`.

## Pointing the clients at a server

- **Admin:** `apps/admin/.env` → `VITE_API_BASE=https://explora-backend-qqhu.onrender.com`
  (or `http://localhost:5000` for a local backend). Restart the admin after changing it;
  Vite reads `.env` only at start. Log in again — tokens are per server.
- **Mobile, dev build:** `npm run dev:hosted` (Render) or `npm run dev:debug` (local
  backend on the LAN IP) from `apps/mobile`. The phone still needs the PC's bundler
  over Wi-Fi; only the API address changes.
- **Mobile, release/preview build:** `API_BASE` comes from `eas.json` — no env needed.

## Dev setup gotchas (phone ↔ PC)

- **The PC's LAN address moves** (seen: `.194` ↔ `.195`; the router has a second, hidden
  band, "T.O.R.T.O.I.S.E 2", and the PC gets a different address on each). Since
  2026-10-06 `dev` / `dev:debug` use `API_BASE=auto`: `app.config.js` reads the PC's current
  Wi-Fi/Ethernet address when the bundler starts. The first app log line
  (`[API] Base -> …`) shows which address it picked. Restart the bundler after the PC
  changes networks.
- **Backend port blocked** (phone gets the bundler on 8081 but every API call fails with
  `Network Error`, and `http://<pc-ip>:5000/health` in the phone's Chrome stays blank):
  Windows Defender Firewall with Advanced Security → Inbound Rules → New Rule → Port,
  TCP 5000, Allow, **Private** only, name `QuickRead backend 5000` (added 2026-10-06).
- **Phone gets `ERR_ADDRESS_UNREACHABLE` / "Host unreachable"** for
  `http://<pc-ip>:8081/status` while the PC can ping the phone: Windows is blocking
  incoming connections. Settings → Network & internet → Wi-Fi → (network) → Network
  profile type → **Private**. If still blocked: "Allow an app through Windows Firewall"
  → Node.js → tick Private (not Public). Happened after a router restart.
- **Development build expired on EAS** (old download no longer listed): rebuild with
  `eas build --profile development --platform android` from `apps/mobile`, reuse the
  existing keystore. Installing it replaces any preview APK (same package) and resets
  local data on the phone.
- **Which app is running?** The dev build prints `Android Bundled …` in the bundler
  window on open; a preview/release APK never does and ignores local code changes.

## S3 CORS rule for video ad uploads

Video ads upload from the admin's browser straight to the `explora-content` bucket
(signed URLs from `/api/v1/admin/ads/upload-url`). The bucket must allow that origin.
AWS console → S3 → `explora-content` → **Permissions** → **Cross-origin resource sharing
(CORS)** → Edit:

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["PUT"],
    "AllowedOrigins": ["http://localhost:3000"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

Add the hosted admin's address to `AllowedOrigins` when the admin is deployed. Symptom
when missing: "Upload to storage failed — network error or the S3 CORS rule is missing".

## Push notifications: scheduler and environment

- Scheduled notifications and delivery receipts are handled by a one-minute timer in the
  backend. **Render's free plan sleeps** after ~15 min idle, and a sleeping server sends
  nothing. Fix (free): set `PUSH_CRON_SECRET` on Render (any random string, 16+ chars)
  and create a job at cron-job.org calling
  `https://explora-backend-qqhu.onrender.com/api/v1/push/tick?key=<PUSH_CRON_SECRET>`
  every 5 minutes. It wakes the server and sends whatever is due; worst-case delay 5 min.
  (A paid always-on plan makes the cron unnecessary.)
- `EXPO_ACCESS_TOKEN` (optional): only if Expo "enhanced push security" is switched on
  for the project. Not needed by default.
- Android delivery: Firebase project "QuickRead" → `apps/mobile/google-services.json`
  (in the repo; identifies the project) + the FCM V1 service-account key on expo.dev →
  quickread → Credentials → Android → com.quickread.app (the secret; keep the JSON
  outside the repo). Rotate: generate a new key in Firebase → Project settings → Service
  accounts, upload it on expo.dev, delete the old key in Firebase.
- A phone that switches notifications off in its own settings keeps counting as
  reachable until QuickRead is next opened — Android tells no one earlier.

## Checking the hosted API by hand

- `GET /api/v1/segments` — six sections with labels.
- `GET /api/v1/content/<segment>?limit=2` — items with S3 image URLs.
- A wrong path returns Express's plain "Cannot GET …" — that still proves the phone
  reached the server.

## Logs and errors

Render → `explora-backend` → **Logs** (live tail, pino JSON lines plus the emoji startup
lines). *TODO:* Sentry for error tracking; uptime monitor (Render sleeps the free tier, so
an external pinger would also keep it awake — decide deliberately, don't do it by accident).

## Database backup / restore

*TODO.* Atlas free tier has no automated backups. Before launch: either upgrade to a tier
with backups or schedule `mongodump` from the owner's PC.

## Incident checklist

*TODO.* First cut: (1) Render Logs for the error; (2) Atlas → Metrics for connection
count and storage (512 MB cap on the free tier); (3) S3 for missing images; (4) roll back
if a deploy caused it.
