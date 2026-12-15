# Phase 3 (Day 3) Implementation Plan: Metrics, Export, Health, Maintenance & Verification

*Scope: `BT-11`, `BT-12`, `BT-13`, `BT-14` from `docs/BRD.md` (backend & ops only; UI remains deferred).*

## Task 1: Metrics Read Model (`server/views/metrics.ts`)
- Create `getMetricsSummary(includeSample = false): Promise<Result<MetricsSummary>>`.
- Guard with `operatorOrForbidden()`, call `supabase.rpc('metrics_summary', { p_include_sample: includeSample })` via the operator session client (RLS + `is_operator()`).
- Map JSON `null` medians to `undefined`, preserve `n` counts, and add `MetricsSummary` type to `lib/contracts.ts`.

## Task 2: CSV Export Route (`app/ops/export/route.ts`) & CSV Helper
- Add `csvCell(value: unknown): string` in `server/csv.ts` (neutralizes leading `=`, `+`, `-`, `@` with `'`, quotes cells, doubles embedded quotes).
- Create `GET /ops/export` (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`):
  - Enforce `operatorOrForbidden()` (403 if not operator).
  - Query params: `type` (`requests` | `metrics`, default `requests`), `includeSample` (`true` | `false`, default `false`).
  - Export `requests` columns (`ref, created_at, needed_by, status, urgency, part_text, part_number, quantity, buyer_area, first_offer_at, accepted_at, received_at, ttfc_min, baseline_min, mismatch_count, is_sample` — zero phone numbers) or `metrics` rows.
  - Return `text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="missing-part-<type>-<yyyymmdd>.csv"`.

## Task 3: Health Endpoint (`app/api/health/route.ts`)
- Create `GET /api/health` (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`, no auth).
- Run one cheap DB read (`admin.from('request_transitions').select('from_status').limit(1)`) and one Storage lookup (`admin.storage.getBucket('part-photos')`).
- Return `200` `{ ok: true, db: true, storage: true, commit }` or `503` `{ ok: false, db, storage }` with zero config values or error text.

## Task 4: Maintenance Scripts (`scripts/`)
All scripts default to dry run (printing counts only) and require `--confirm` to mutate:
- `scripts/purge-real-data.ts` (`BE-PR-01`): collect photo paths from `requests` & `offers` where `is_sample = false`, remove via Storage API in batches of 100, delete non-sample requests (cascade offers/events), delete orphan buyers, delete `rate_limits` older than 1 day, null `ip_hash` on requests older than 30 days.
- `scripts/cleanup-orphans.ts` (`BE-UP-04`): list objects under `pending/` and `offers/` older than 24 hours, skip paths referenced by `requests.photo_path` or `offers.photo_path`, remove unreferenced objects via Storage API.
- `scripts/import-evidence.ts`: read CSV/JSON evidence sheet, insert buyer/request/events with explicit timestamps via `admin`, mark `is_sample` when simulated, set `token_revoked_at = now()`.

## Task 5: Phase 3 Unit, Security & Integration Tests
- Unit tests (`tests/unit/phase3.test.ts`):
  - `csvCell` formula-injection neutralization (`=`, `+`, `-`, `@`, quotes).
  - `getMetricsSummary` null-to-undefined median mapping and `operatorOrForbidden()` guard.
  - `GET /ops/export` 403 without operator, 200 CSV headers & no phone columns.
  - `GET /api/health` 200 and 503 responses.
- Integration tests (`tests/integration/`, gated on `SUPABASE_SECRET_KEY`):
  - `createRequest` replay token rotation, `createOffers` -> `submitOfferResponse` -> `acceptOffer` concurrency (parallel `acceptOffer` yields 1 winner), `GET /api/poll/request` 200/304/429, and `AC-001` (no raw 43-char tokens stored in DB).

## Task 6: Final Verification & Ops Checklist
- Run `npx tsc --noEmit`, `npm test`, `npx eslint lib/ server/ app/api/ app/ops/ tests/ scripts/`, `npm run build`, and `! grep -r "sb_secret_" .next/static`.
- Provision operator (`npx tsx scripts/create-operator.ts <email>`), disable public sign-ups in Supabase Auth, configure Vercel env vars, and deploy.
