# Backend Hardening (Hosted-Supabase Verified) — Design

*Date: 2026-12-16 | Status: Approved (user) | Scope: Backend hardening only (UI deferred)*

## 1. Context

### Product/docs (PRD/BRD/SDD)
- **PRD:** 4-day concierge demo for urgent spare-part sourcing (buyer request -> operator sourcing -> supplier confirm -> buyer accept/close). Evidence-first; no payments, no WhatsApp Business API automation, no stock reservation/surplus/AI.
- **SDD/BRD:** Next.js 16 (App Router) + Supabase (Postgres/Auth/Storage/Realtime). Server-only token flows (128-bit tokens, SHA-256 hash stored), SQL-function state machine, RLS-closed tables (`anon` no access), signed photo uploads, operator realtime/polling, metrics/export/health/maintenance scripts. Precedence: constitution > BRD/SDD/backend spec > code.

### Current repo status (verified)
- Backend foundation implemented (Phase 1-3): `supabase/migrations/0001-0008.sql`, `supabase/seed.sql`, `server/*` (env/db/tokens/errors/log/rate-limit/uploads/services/actions/views), `lib/contracts.ts`, API routes (`app/api/uploads/sign`, `app/api/poll/request`, `app/api/health`, `app/ops/export/route.ts`), root page only.
- UI deferred (no `/new`, `/r/[token]`, `/s/[token]`, `/ops/*` pages) — intentional per Phase 2/3 plans.
- Baseline verification: `npm test` passes (58 passed, 1 skipped) and `npm run build` passes. Skipped: gated DB integration test (`tests/integration/backend.test.ts`). Missing: `supabase/tests` pgTAP suite, CI workflow.

### Gaps to harden
- Hosted Supabase reality not yet proven by this pass (RLS/grants/functions/storage/realtime on target project).
- DB-level tests missing (pgTAP) for SDD/BRD invariants and ACs.
- Integration test gated/skipped; needs hosted-test execution and cleanup discipline.
- Need explicit evidence for security/logging/no-secret-bundle/ops scripts.

## 2. Goal & Non-Goals

### Goal
Prove the existing backend meets PRD/BRD/SDD P0 backend contracts on a hosted Supabase test environment, and close verification gaps with repeatable evidence (no UI work).

### In scope
- Hosted Supabase verification (separate test project preferred; otherwise isolated test data + cleanup): migrations `0001-0008`, seed assumptions, RLS/grants, SQL functions/state machine, storage bucket/policies, realtime broadcast setup.
- Test hardening: add/enable pgTAP DB tests (`supabase/tests`) for BRD/SDD invariants; run gated integration tests against hosted test DB; add/adjust unit/contract tests only where gaps are found.
- API/ops hardening checks: `/api/uploads/sign`, `/api/poll/request` (ETag/304/rate limit), `/api/health`, `/ops/export` (CSV + no PII/formula injection), server actions/service guards (operator/token/rate-limit/error mapping).
- Maintenance/ops: dry-run + confirmed-run verification for `scripts/purge-real-data.ts` and `scripts/cleanup-orphans.ts`; operator provisioning/import-evidence sanity checks; capture runbook + evidence log.
- Security/logging checks: no `sb_secret_` in bundle, no tokens/PII/raw DB errors in logs/responses, anon has no table access, token hashes only.

### Out of scope
- Any buyer/supplier/operator UI pages/components.
- New product features (P2, WhatsApp API, payments, AI, surplus, reservation), schema redesign, or refactors not required by a failing verification.
- CI pipeline build-out (follow-up).

### Success criteria (exit)
- Migrations applied cleanly on hosted test project; RLS/grant matrix passes (anon blocked, operator reads scoped, service_role mutations only as designed).
- pgTAP + integration + unit tests pass; `npm run lint`, `npm test`, `npm run build` pass.
- End-to-end backend flow verified on hosted DB: create request -> create offers -> supplier response -> accept -> outcome/cancel paths, including idempotency/concurrency/rate-limit cases.
- Export/health/metrics/scripts verified; evidence recorded (commands, SQL checks, outputs, timestamps, test data cleanup).

## 3. Chosen Approach

**Approach 1 (selected): Verification-first hardening pass (hosted-Supabase verified).**
- Keep code churn minimal. Build a hosted-Supabase verification matrix (migrations/RLS/grants/functions/storage/realtime), add missing DB-level tests (pgTAP) + run integration tests against a dedicated hosted test project/data, fix only failures found.
- Pros: highest confidence for demo, aligned with SDD/BRD acceptance criteria, low regression risk. Cons: requires careful test-data isolation/cleanup on hosted Supabase.

**Alternatives considered**
- *Audit + manual SQL smoke checks only:* fastest, but weak repeatability/evidence.
- *Hardening + refactor/CI expansion:* better long-term, but unnecessary churn/risk for this scope.

## 4. Workstreams & Task Plan

### W0 — Preflight & safety (no demo/prod pollution)
- **T0.1 Create verification target:** separate hosted Supabase test project (preferred) or isolated schema/data namespace; record project ref/URL and confirm not demo/prod.
- **T0.2 Env setup (local only):** test env (no secrets committed) with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `APP_BASE_URL`, `RATE_LIMIT_SALT`, `RATE_LIMIT_PER_HOUR`, `DATA_SOURCE=supabase`.
- **T0.3 Baseline:** run `npm run lint && npm test && npm run build`; capture outputs.
- **T0.4 Data marking rule:** verification rows use `is_sample=true` or a distinct `VERIFICATION` marker; keep cleanup list.

### W1 — Hosted DB/schema/RLS/function verification (SDD/BRD)
- **T1.1 Apply migrations:** push `0001-0008` in order; confirm clean apply/no drift.
- **T1.2 Schema/constraint checks (SQL):** tables/enums/checks/FKs/indexes (`requests_accepted_same_request`, `confirmed_needs_fields`, `offers_one_accepted`, trigram indexes, token hash checks, event type checks). Map: BE-DB-01/02/03/07, INV-01..09.
- **T1.3 RLS/grant matrix:** `anon` no table access; `authenticated` non-operator cannot read/write business tables; operator session reads scoped by policy; `service_role` execute rights only intended functions. Map: AC-060, BE-DB-01/05, BE-AU-03.
- **T1.4 Function/state-machine smoke (SQL):** exercise `create_request`, `create_offers`, `record_offer_response`, `accept_offer`, `mark_outcome`, `cancel_request`, `set_request_status`, `replace_token/reissue/revoke`, `log_event` limits. Confirm 22 `request_transitions` rows; invalid transitions fail. Map: FR-024/031/041/042/043, AC-012/015/031/041/042.
- **T1.5 Storage/realtime checks:** private `part-photos` bucket (2MB, JPEG/PNG/WebP), signed upload/download path behavior, broadcast triggers on `requests/offers`, `realtime.messages` operator policy present, no public channel exposure. Map: FR-014/020, BE-UP-01/03, BE-RT-01.

### W2 — pgTAP DB tests (add missing `supabase/tests`)
- **T2.1 Add pgTAP suite:** tests for RLS/grant matrix, token hash-only storage (AC-001), normalization trigger (AC-012), state machine/transition rejection, `offers_one_accepted` + accept concurrency guard, confirmed-offer field constraint, append-only events, rate-limit function behavior.
- **T2.2 Run on hosted test DB:** execute via Supabase CLI/test runner against test project; record evidence.
- **T2.3 Fix-forward only:** if mismatch found, patch smallest migration/code surface; never edit applied migration; document delta.

### W3 — App integration/contract tests against hosted Supabase
- **T3.1 Un-gate integration run:** run `tests/integration/backend.test.ts` with hosted test env so skipped case executes. Map: AC-001, idempotency replay token rotation, accept concurrency, poll 200/304/429.
- **T3.2 Expand integration coverage (minimal):** only for missing P0 backend contracts: upload sign/verify reject bad type/size/signature, supplier token expiry/closed behavior, operator guard on export/actions, metrics summary null->undefined mapping, health 200/503.
- **T3.3 Deterministic cleanup:** tag/track created rows and purge after run (script or test-local cleanup).

### W4 — API/security/logging hardening checks
- **T4.1 Endpoint contract checks:** `/api/uploads/sign` (same-origin/json/rate limit/kind auth), `/api/poll/request` (ETag/304/rate limit/token hash/no-store), `/api/health` (no secrets/error text), `/ops/export` (operator-only, CSV headers, no phone/PII, formula neutralization).
- **T4.2 Error/log redaction review:** `mapDbError` safe codes/messages; logs contain no tokens/PII/raw DB messages; request IDs present.
- **T4.3 Bundle/secret scan:** `npm run build` + `! grep -r "sb_secret_" .next/static`; confirm no service-role key in client bundle.
- **T4.4 Auth/abuse checks:** operator provisioning flow, public signup disabled assumption documented, honeypot/rate-limit paths behave as specified.

### W5 — Ops scripts & maintenance verification
- **T5.1 Purge script dry-run/confirm:** `scripts/purge-real-data.ts` dry-run on test data; then `--confirm` on marked verification data only; verify photo/object cleanup + DB deletion + rate-limit/ip-hash handling. Map: BE-PR-01/UP-04.
- **T5.2 Orphan cleanup:** `scripts/cleanup-orphans.ts` dry-run/confirm; referenced objects preserved, old pending/offer orphans removed.
- **T5.3 Evidence import/provisioning:** sanity-check `scripts/create-operator.ts` and `scripts/import-evidence.ts` against test project (or dry-run where supported); document commands.
- **T5.4 Metrics/export sanity:** validate `metrics_summary` output shape/medians/n and CSV export matches expected columns.

### W6 — Evidence pack & signoff
- **T6.1 Evidence log:** dated checklist (commands, SQL queries, pass/fail, timestamps, project ref, cleanup confirmation) in `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`.
- **T6.2 Residual risk list:** unverified items and explicit backend-hardening verdict.
- **T6.3 Cleanup:** remove verification rows/objects from hosted test project; confirm no secrets added to git.

**Execution order:** W0 -> W1 -> W2/W3 (parallel where safe) -> W4 -> W5 -> W6.  
**Estimated effort:** ~0.5 day setup + 1–1.5 days verification/fixes + 0.5 day evidence/cleanup (depends on failures found).

## 5. Risks & Guardrails

### Risks / mitigations
- **Wrong Supabase target (demo/prod pollution):** hard gate — confirm project ref/URL before W0.2; separate hosted test project preferred. If reusing a project, only isolated `is_sample=true`/`VERIFICATION` data and written cleanup list.
- **Missing tooling (Supabase CLI/psql/pgTAP runner):** preflight in W0; if absent, use SQL-based verification via Supabase SQL editor/MCP and record exact commands. Do not skip silently.
- **Integration tests mutate hosted data:** run only against test target; tag created rows; cleanup after run and verify zero residual verification rows/objects.
- **State/RLS fixes require migration changes:** fix-forward only with a new migration (never edit applied migrations); document BRD/SDD delta.
- **Secrets/log leakage:** local env files only; never print tokens/PII/secret keys; keep logs redacted; bundle scan for `sb_secret_`.
- **False confidence from unit-only green:** hosted DB checks + pgTAP + unskipped integration run are the pass gate.

### Guardrails
- No UI work, no feature expansion, no unrelated refactors.
- No writes to demo/prod data; no disabling RLS/grants except through reviewed migration tests in isolated env.
- Every finding maps to PRD/BRD/SDD ID (FR/NFR/AC/BE-*) and ends as `pass` / `fail` / `fixed` / `deferred-with-risk`.
- Evidence required for signoff: command + timestamp + target project ref + result summary + cleanup confirmation.

## 6. Deliverables

- **Design doc (this):** `docs/plans/2026-12-16-backend-hardening-hosted-verification-design.md`
- **Implementation plan (next):** `docs/plans/2026-12-16-backend-hardening-hosted-verification-plan.md` (via `writing-plans` skill)
- **Verification evidence log (execution):** `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`
