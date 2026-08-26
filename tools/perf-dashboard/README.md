# Perf Dashboard (tools/perf-dashboard)

Local performance lab for the QuickRead mobile app. **Stage 1 only is built**
(collector + in-app exporter); the dashboard UI is deliberately deferred to
pre-launch — see "Deferred stages" below for the agreed design, and PLAN.md for
the deferral decision (2026-08-26: the terminal p50/p95 summaries solved the
active problem; the UI earns its keep when release-build baselines across real
connection types matter, i.e. launch prep).

## Zero-impact contract (non-negotiable, enforced in code)

Nothing in apps/ or packages/ imports anything from this folder. The app-side
exporter (`apps/mobile/src/utils/perfExport.js`):
1. does NOTHING in release builds (`__DEV__` gate);
2. in dev, health-checks `<API host>:5050` once (1.5s timeout) and goes
   dormant for the session if this collector is not running;
3. wraps every send so a dying collector produces silence, never an error.

Deleting this entire folder must never require an app change. Keep it that way.

## Running the recorder (Stage 1, works today)

```
node tools/perf-dashboard/server.js
```

Then use the app in dev. Each session appends to `data/<session>.ndjson`
(git-ignored): first a `meta` sample (platform, device, app version, measured
connection speed in KB/s from a timed 25KB probe), then the perf samples —
`ttfc`, `data` (tagged memory-mount / memory / disk / network / saved),
`fetch`, and any kinds added later. The dashboard must stay SCHEMA-DRIVEN:
group and render whatever kinds arrive; new metrics are new data, not new code.

Run the collector whenever you remember to — history only exists from the day
recording starts, which is why Stage 1 was banked early.

## Measurement protocol (for comparable runs)

Cold-start the app, sweep every segment, apply a category filter, sweep again,
pull-to-refresh, ~2 minutes total. Note: dev-mode numbers LIE about disk
hydration (AsyncStorage over the debug bridge loses races it wins in release
builds); release-build runs are the only trustworthy source for disk and
cold-start numbers. Throttled-connection runs need the Android emulator's
network profiles — a physical device cannot throttle.

## Deferred stages (build at launch prep)

- **Stage 3 — dashboard UI** served by this same server at `/`: session list
  (date, device, KB/s), per-run n/p50/p95/max tables grouped by `kind/source`,
  cross-run trend sparklines per metric.
- **Deviation engine:** each new run compared against the median of the
  previous five per metric; regressions beyond ~30% flagged red with the
  metric named.
- **Stage 4 — docs/PERF.md:** protocol above formalized, benchmark table
  (RAIL: <100ms response; segment switch <200ms; cold start <2s; Android flags
  >=5s), first recorded baselines. Baselines already on record in
  CHANGELOG 2026-08-26: heavy-segment mount 129–161ms post-windowing, ttfc
  ~1360–1391ms (dev, JS start to first content).

Local-first, files and localhost only — no cloud, no accounts. A measuring tool
that depends on a network is less trustworthy, not more.
