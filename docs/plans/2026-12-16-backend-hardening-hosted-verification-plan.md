# Backend Hardening (Hosted-Supabase Verified) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Verify and harden the existing backend (no UI) against PRD/BRD/SDD P0 contracts on a hosted Supabase test target, adding missing DB/integration checks and fixing only verification-found issues.

**Architecture:** Verification-first, minimal-churn. Use the existing Next.js 16 + Supabase server-only architecture (`server/services -> SQL RPC/service_role`, `server/views -> session/admin read models`, `app/api/*` route handlers). Add pgTAP tests under `supabase/tests`, run gated integration tests against an isolated hosted Supabase test project, and record evidence. No schema redesign; any DB fix is a new migration.

**Tech Stack:** Next.js 16.5.1, TypeScript, Vitest, Supabase Postgres/Auth/Storage/Realtime, pgTAP (`supabase test db`), Zod.

---

## Safety / Guardrails (read before Task 1)

- Use a **separate hosted Supabase test project** (preferred). If reusing a project, only isolated `is_sample=true` / `VERIFICATION` data and a written cleanup list.
- Never print or commit secrets/tokens/PII. Do not read `.env` into logs or commit it.
- No UI work, no feature expansion, no unrelated refactors.
- Never edit an applied migration; add a new migration only if a real mismatch is found.
- Every fix maps to a PRD/BRD/SDD ID (FR/NFR/AC/BE-*/INV-*).

## Target files

- Create: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`
- Create: `supabase/tests/001_schema_rls.sql`
- Create: `supabase/tests/002_state_machine.sql`
- Create: `supabase/tests/003_security_invariants.sql`
- Modify (only if needed): `tests/integration/backend.test.ts`
- Create: `tests/integration/backend.hosted.helpers.ts` (only if needed for cleanup/tagging)
- Modify (only if needed): `package.json` (add `test:integration` script)
- Modify (only if needed): `server/*`, `app/api/*`, `supabase/migrations/0009_*.sql` (only for verification-found bugs)
- Reference: `docs/PRD.md`, `docs/BRD.md`, `docs/SDD.md`, `docs/plans/2026-12-16-backend-hardening-hosted-verification-design.md`

---

### Task 1: Preflight, baseline, and evidence log

**Files:**
- Create: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`
- Read: `package.json`, `supabase/migrations/*`, `.env.example`

**Step 1: Confirm test target**

Run: `echo "CONFIRM: using separate hosted Supabase TEST project; record project ref/URL in evidence log before any DB command"`
Expected: operator confirms target is not demo/prod.

**Step 2: Create evidence log skeleton**

Create `docs/plans/2026-12-16-backend-hardening-verification-evidence.md` with sections:
```md
# Backend Hardening Verification Evidence

- Date: 2026-12-16
- Target Supabase project ref: <fill>
- Target URL: <fill>
- Operator: <fill>
- Rule: test project only / isolated verification data only

## Baseline
| Check | Command | Result | Notes |

## DB/RLS/Functions
| ID | Check | Command/SQL | Result | Notes |

## Tests
| Suite | Command | Result | Notes |

## API/Script checks
| ID | Check | Command | Result | Notes |

## Fixes
| ID | Problem | Fix (file/migration) | Result |

## Cleanup
| Item | Command | Result |
```

**Step 3: Run baseline**

Run: `npm run lint && npm test && npm run build`
Expected: lint exits 0, Vitest shows existing suites passing (integration skipped unless env set), build exits 0.

**Step 4: Secret bundle scan**

Run: `npm run build && ! grep -r "sb_secret_" .next/static`
Expected: command exits 0 (no matches).

**Step 5: Record baseline in evidence log and commit**

```bash
git add docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "docs: add backend hardening verification evidence log"
```

---

### Task 2: Hosted migration/schema/constraint verification (W1)

**Files:**
- Read: `supabase/migrations/0001_types_helpers.sql` ... `0008_seed_transitions.sql`
- Modify: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`

**Step 1: Push migrations to TEST project**

Run (Supabase CLI, after linking TEST project): `supabase db push`
Expected: migrations apply cleanly or report already applied; no errors.

**Step 2: Verify schema objects exist (SQL)**

Run in SQL editor/psql against TEST project:
```sql
select table_name from information_schema.tables
where table_schema='public'
and table_name in ('buyers','suppliers','catalog_parts','requests','offers','events','request_transitions','rate_limits')
order by 1;
```
Expected: 8 rows.

**Step 3: Verify key constraints/indexes (SQL)**

Run:
```sql
select conname from pg_constraint
where conname in ('requests_accepted_same_request','confirmed_needs_fields','events_type_check','request_token_hash_format')
order by 1;
select indexname from pg_indexes
where schemaname='public'
and indexname in ('offers_one_accepted','catalog_pn_trgm','catalog_desc_trgm','requests_queue_idx')
order by 1;
```
Expected: all listed names present.

**Step 4: Verify transitions seeded**

Run: `select count(*) from public.request_transitions;`
Expected: `22`.

**Step 5: Record results (pass/fail) in evidence log and commit**

```bash
git add docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "docs: record hosted schema verification"
```

---

### Task 3: RLS/grant matrix verification (AC-060 / BE-DB-01/05)

**Files:**
- Read: `supabase/migrations/0004_rls_grants.sql`
- Modify: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`

**Step 1: Verify anon/authenticated grants (SQL)**

Run:
```sql
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema='public'
and grantee in ('anon','authenticated')
order by 1,2,3;
```
Expected: no anon grants on business tables; authenticated only select where intended (RLS still applies).

**Step 2: Verify anon cannot read tables (SQL)**

Run as anon role context (Supabase SQL editor role simulation / PostgREST test):
```sql
set local role anon;
select count(*) from public.requests;
```
Expected: permission denied / RLS-blocked (no rows leaked).

**Step 3: Verify function execute grants (SQL)**

Run:
```sql
select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema='public'
and routine_name in ('create_request','accept_offer','record_offer_response','metrics_summary','is_operator')
order by 1,2;
```
Expected: no execute for `anon`/`public` on service-role-only mutation functions; only intended grants (`metrics_summary`/`is_operator` as designed).

**Step 4: Record evidence and commit**

```bash
git add docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "docs: record hosted rls and grant verification"
```

---

### Task 4: Add pgTAP security/schema invariant tests

**Files:**
- Create: `supabase/tests/001_schema_rls.sql`
- Create: `supabase/tests/003_security_invariants.sql`
- Read: `supabase/migrations/0002_tables.sql`, `0003_indexes.sql`, `0004_rls_grants.sql`

**Step 1: Write failing/coverage pgTAP schema test**

Create `supabase/tests/001_schema_rls.sql`:
```sql
begin;
select plan(8);
select has_table('public','requests');
select has_table('public','offers');
select has_table('public','events');
select has_table('public','request_transitions');
select col_is_unique('public','requests', array['idempotency_key']);
select ok(exists(select 1 from pg_indexes where indexname='offers_one_accepted'), 'offers_one_accepted exists');
select ok(exists(select 1 from pg_constraint where conname='confirmed_needs_fields'), 'confirmed_needs_fields exists');
select ok((select count(*) from public.request_transitions)=22, '22 transitions seeded');
select * from finish();
rollback;
```

**Step 2: Run to verify test executes**

Run: `supabase test db` (or project-configured pgTAP command)
Expected: FAIL only if environment missing / or PASS when DB matches; fix test assumptions if needed.

**Step 3: Write pgTAP security invariant test**

Create `supabase/tests/003_security_invariants.sql`:
```sql
begin;
select plan(3);
select ok(
  not exists(
    select 1 from information_schema.role_table_grants
    where table_schema='public' and grantee='anon' and table_name in ('requests','offers','events','buyers','suppliers')
  ),
  'anon has no business table grants'
);
select ok(
  exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='create_request'),
  'create_request exists'
);
select ok(
  exists(select 1 from pg_constraint where conname='events_type_check'),
  'events_type_check exists'
);
select * from finish();
rollback;
```

**Step 4: Run tests**

Run: `supabase test db`
Expected: PASS.

**Step 5: Commit**

```bash
git add supabase/tests/001_schema_rls.sql supabase/tests/003_security_invariants.sql
git commit -m "test: add pgTAP schema and security invariant checks"
```

---

### Task 5: Add pgTAP state-machine/function tests (W2)

**Files:**
- Create: `supabase/tests/002_state_machine.sql`
- Read: `supabase/migrations/0005_core_functions.sql`, `0006_operator_functions.sql`, `0008_seed_transitions.sql`

**Step 1: Write state-machine pgTAP test**

Create `supabase/tests/002_state_machine.sql` covering:
- `create_request` creates buyer/request/event and returns token/request_id.
- invalid transition fails (`apply_transition`/function path rejects disallowed status move).
- `create_offers` moves NEW->SOURCING.
- `record_offer_response` requires confirmed fields (constraint/function behavior).
- `accept_offer` makes one accepted and others not selected.
- `mark_outcome` not_fitted requires reason and reopens to SOURCING.

Use deterministic test data and `rollback` transaction. Example skeleton:
```sql
begin;
select plan(6);
-- setup buyer/request via create_request
-- assert status/events/transitions
select * from finish();
rollback;
```

**Step 2: Run focused pgTAP**

Run: `supabase test db supabase/tests/002_state_machine.sql` (or full suite if CLI requires)
Expected: FAIL first if assumptions mismatch; then adjust test to actual function signatures/behavior.

**Step 3: Fix-forward only if real bug found**

- If SQL bug: create `supabase/migrations/0009_<fix>.sql` (new migration), push to TEST project, rerun.
- If test expectation wrong: fix test.

**Step 4: Run full pgTAP suite**

Run: `supabase test db`
Expected: PASS.

**Step 5: Commit**

```bash
git add supabase/tests/002_state_machine.sql
# include migration only if needed
git commit -m "test: add pgTAP state machine verification"
```

---

### Task 6: Hosted integration test execution (AC-001 / concurrency / poll)

**Files:**
- Modify (if needed): `tests/integration/backend.test.ts`
- Modify (if needed): `package.json`
- Modify: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`

**Step 1: Add explicit integration script (if missing)**

In `package.json` scripts add:
```json
"test:integration": "vitest run tests/integration/backend.test.ts"
```

**Step 2: Make cleanup deterministic (only if current test leaks data)**

If needed, extend `tests/integration/backend.test.ts` to:
- tag created buyer/request rows as `is_sample=true` and identifiable notes/part_text prefix `VERIFICATION_`.
- delete created requests (cascade) in `finally` block.

**Step 3: Run integration against TEST project env**

Run:
```bash
NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... SUPABASE_SECRET_KEY=... APP_BASE_URL=http://localhost:3000 RATE_LIMIT_SALT=... RATE_LIMIT_PER_HOUR=10 DATA_SOURCE=supabase npm run test:integration
```
Expected: previously skipped test runs and passes (token rotation, accept concurrency winner=1, poll 200/304/429, AC-001 hash-only token storage).

**Step 4: Record evidence (no secrets) and commit any test harness changes**

```bash
git add tests/integration/backend.test.ts package.json docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "test: run hosted backend integration verification"
```

---

### Task 7: API/security/logging hardening checks (W4)

**Files:**
- Read: `app/api/uploads/sign/route.ts`, `app/api/poll/request/route.ts`, `app/api/health/route.ts`, `app/ops/export/route.ts`, `server/errors.ts`, `server/log.ts`
- Modify (if needed): `tests/unit/*`
- Modify: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`

**Step 1: Add/adjust missing unit-contract tests (only gaps)**

Examples to add only if absent:
- upload sign rejects bad kind/content type/size/origin (contract-level).
- poll route returns 304 when ETag matches and 429 on rate limit (exists; keep).
- export route 403 for non-operator and CSV has no phone columns/formula-safe (exists; extend if needed).
- health route has no secret/error leak on 503 (exists; keep).

Run: `npm test`
Expected: PASS.

**Step 2: Manual/automated endpoint smoke against local server with TEST env**

Run:
```bash
npm run dev
# in another shell:
curl -i http://localhost:3000/api/health
```
Expected: `200` JSON with `ok/db/storage/commit` only (no secrets/error text), or `503` with safe fields.

**Step 3: Verify export guard**

Run (unauthenticated): `curl -i http://localhost:3000/ops/export?type=requests`
Expected: `403` JSON error (forbidden), not CSV.

**Step 4: Secret/log review**

Run: `! grep -r "sb_secret_" .next/static && npm run build`
Expected: no secret in bundle.
Review `server/log.ts` allowlist manually: no token/phone/email/part text fields.

**Step 5: Record evidence and commit**

```bash
git add tests/unit docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "test: harden api and security verification checks"
```

---

### Task 8: Ops scripts & maintenance verification (W5)

**Files:**
- Read: `scripts/purge-real-data.ts`, `scripts/cleanup-orphans.ts`, `scripts/create-operator.ts`, `scripts/import-evidence.ts`
- Modify: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`

**Step 1: Purge dry-run**

Run:
```bash
set -a; source .env.test.local; set +a
npx tsx scripts/purge-real-data.ts
```
Expected: dry-run counts only; no mutation.

**Step 2: Orphan cleanup dry-run**

Run: `npx tsx scripts/cleanup-orphans.ts`
Expected: dry-run counts only; no mutation.

**Step 3: Confirmed cleanup on verification-tagged data only (if any created)**

Run (only after confirming target/counts): `npx tsx scripts/purge-real-data.ts --confirm`
Expected: deletes only non-sample/targeted verification rows per script rules; prints counts.

**Step 4: Sanity-check operator/evidence scripts (safe mode)**

Run:
```bash
npx tsx scripts/create-operator.ts --help || true
npx tsx scripts/import-evidence.ts --help || true
```
Expected: usage/argument validation visible; do not create real users/import real evidence unless explicitly intended for TEST project.

**Step 5: Record evidence and commit**

```bash
git add docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "docs: record ops script verification"
```

---

### Task 9: Final verification, cleanup, and handoff

**Files:**
- Modify: `docs/plans/2026-12-16-backend-hardening-verification-evidence.md`

**Step 1: Run full local verification**

Run: `npm run lint && npm test && npm run build`
Expected: all pass.

**Step 2: Run DB/integration verification suites (TEST project env)**

Run:
```bash
supabase test db
# plus hosted integration command from Task 6
```
Expected: PASS.

**Step 3: Confirm cleanup**

Run SQL/checks on TEST project:
```sql
select count(*) from public.requests where part_text like 'VERIFICATION_%';
```
Expected: `0` (or documented remaining sample rows).

**Step 4: Final evidence update and commit**

```bash
git add docs/plans/2026-12-16-backend-hardening-verification-evidence.md
git commit -m "docs: complete backend hardening verification evidence"
```

**Step 5: Report**

Summarize: pass/fail by workstream, any fix-forward migrations/code changes, residual risks, and whether backend hardening exit gate is met.
