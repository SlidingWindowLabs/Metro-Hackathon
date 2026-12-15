# Phase 1 (Day 1) Implementation Plan: The Missing Spare Part

*Design spec: [2026-12-15-phase-1-day1-vertical-slice-design.md](file:///home/saptanshu/MyFiles/Hackathon/metro-hackathon/docs/superpowers/specs/2026-12-15-phase-1-day1-vertical-slice-design.md)*

## Task 1: Dependencies, Env Template & ESLint Guard
- Install runtime deps: `npm install zod server-only`
- Install dev deps: `npm install -D vitest tsx`
- Add `"test": "vitest run"` to `package.json` scripts.
- Create `.env.example` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `APP_BASE_URL`, `RATE_LIMIT_SALT`, `RATE_LIMIT_PER_HOUR`, `DATA_SOURCE`, `NEXT_PUBLIC_DEMO_MODE`.
- Update `eslint.config.mjs`: add `no-restricted-imports` rule banning `@/server/db/admin` outside `server/services/**`, `server/views/**`, `server/uploads.ts`.
- Verify: `npm run lint`.

## Task 2: Database Migrations (`supabase/migrations/`) & Seed
Create migration files folding `SDD.md` 6.3–6.8 + `BRD.md` 5.3–5.7:
1. `supabase/migrations/0001_types_helpers.sql` — `pg_trgm` in `extensions`, 7 enums, `normalize_part_number()`, `new_ref()`.
2. `supabase/migrations/0002_tables.sql` — `buyers`, `suppliers`, `catalog_parts`, `requests`, `offers`, `events`, `request_transitions`, `rate_limits`, all check constraints and composite FK `requests_accepted_same_request`.
3. `supabase/migrations/0003_indexes.sql` — queue/buyer/ip/offer/event indexes, `offers_one_accepted`, trigram GIN indexes, `set_part_number_norm` triggers.
4. `supabase/migrations/0004_rls_grants.sql` — `is_operator()`, RLS enabled on all tables, select-only `ops_select` policies, revoke all from `anon`, explicit grants for `authenticated` and `service_role`.
5. `supabase/migrations/0005_core_functions.sql` — `apply_transition`, `hit_rate_limit`, `create_request`, `create_offers`, `record_offer_response`, `accept_offer`, `mark_outcome`, `cancel_request`, `replace_token`, plus `revoke execute ... from public, anon, authenticated` and `grant execute ... to service_role`.
6. `supabase/migrations/0007_realtime_storage.sql` — `part-photos` private bucket (2 MB, JPEG/PNG/WebP), `ops:queue` broadcast triggers, `realtime.messages` operator policy.
7. `supabase/migrations/0008_seed_transitions.sql` — 22 `request_transitions` rows.
8. `supabase/seed.sql` — 30–50 `catalog_parts` + 10–15 `suppliers` (`is_sample = true`).
- Push migrations and seed to hosted Supabase project; disable public sign-ups in Supabase Auth.
- Generate `lib/database.types.ts`.

## Task 3: Operator Provisioning Script & Env Setup
- Create `scripts/create-operator.ts` using `SUPABASE_SECRET_KEY` and `OPERATOR_PASSWORD` env var to create operator user with `app_metadata: { role: 'operator' }`.
- Populate `.env.local` with hosted Supabase URL, publishable key, secret key, `APP_BASE_URL=http://localhost:3000`, `RATE_LIMIT_SALT` (≥16 chars).
- Run `npx tsx scripts/create-operator.ts <email>` to provision initial operator.

## Task 4: Shared Contracts & Supabase Clients (`lib/`)
- `lib/contracts.ts`: `ErrorCode`, `Result<T>`, `CATEGORIES`, `BLOCKED_KEYWORDS`, `hasBlockedKeyword()`, `CreateRequestSchema` (IST→UTC `+05:30`, partNumber-or-photo, Indian mobile normalization, honeypot), `SignUploadSchema`, `OpsQueueRow`.
- `lib/supabase/server.ts`: `@supabase/ssr` cookie client using `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- `lib/supabase/client.ts`: browser client using `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Unit tests (`tests/unit/contracts.test.ts`): test `CreateRequestSchema` (valid payload, IST→UTC, phone normalization, missing partNumber+photo rejection, blocked keyword helper).
- Verify: `npm test`.

## Task 5: Server Infrastructure (`server/`)
- `server/env.ts`: Zod-validated server env (`import 'server-only'`).
- `server/db/admin.ts`: single `service_role` client (`import 'server-only'`).
- `server/db/session.ts`: `requireOperator()` and `operatorOrForbidden()`.
- `server/tokens.ts`: `newToken()`, `hashToken()`.
- `server/errors.ts`: `ok()`, `fail()`, `mapDbError()`.
- `server/log.ts`: structured JSON logger (strict field whitelist, zero PII).
- `server/rate-limit.ts`: `hashIp()`, `hitRateLimit()`.
- `server/http.ts`: `sameOrigin()`, `getClientIp()`.
- Unit tests (`tests/unit/server-utils.test.ts`): `newToken`/`hashToken` format & determinism, `mapDbError` codes.
- Verify: `npm test` and `npm run lint`.

## Task 6: Upload Sign Route, Verification & Request/Auth Actions
- `server/uploads.ts`: `signUpload()` (`pending/<uuid>.<ext>`) and `verifyUploaded()` (size ≤ 2 MB + JPEG/PNG/WebP magic bytes + Storage API delete on failure).
- `app/api/uploads/sign/route.ts`: `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`, `sameOrigin`, `hitRateLimit('sign:' + ipHash, 30, 3600)`.
- `server/services/requests.ts`: `createRequest()` calling `create_request` RPC + idempotency `23505` token rotation via `replace_token`.
- `server/actions/_wrap.ts`: `guarded()` wrapper with `unstable_rethrow`.
- `server/actions/requests.ts`: `createRequestAction` (honeypot → Zod → blocked words → rate limit `req:<ipHash>` → `verifyUploaded` → `createRequest` → `redirect('/r/' + token + '?new=1')`).
- `server/actions/auth.ts`: `signInAction` (`signInWithPassword` + `app_metadata.role === 'operator'` check) and `signOutAction`.
- `server/views/ops.ts`: `getOpsQueue()` via `requireOperator()` session client.
- `server/views/buyer.ts`: minimal `getBuyerStubByToken(token)` for `/r/[token]` Phase 1 stub.

## Task 7: Frontend Pages (`app/`)
- `app/page.tsx` (`/`): Landing page with CTA → `/new`, operator link → `/ops`, demo disclaimer.
- `app/new/page.tsx` + client form component: single-column mobile-first buyer request form, client-side canvas image compression ≤1 MB, upload via `/api/uploads/sign` + PUT, Zod validation on blur/submit, blocked-category alert, `idempotencyKey` UUID, `website` honeypot, submits to `createRequestAction`.
- `app/r/[token]/page.tsx`: Phase 1 tracking stub showing `?new=1` copy-link banner + request ref/status (or `not_found` view for unknown/revoked tokens).
- `app/ops/login/page.tsx`: Operator sign-in form calling `signInAction`.
- `app/ops/page.tsx`: Protected by `requireOperator()`, renders queue table/cards sorted by urgency and needed-by, with `is_sample` badge and sign-out button.

## Task 8: Build Guard & Live Verification
- Run `npm run lint`, `npm test`, `npm run build`.
- Run bundle scan: `! grep -r sb_secret_ .next/static`.
- Deploy to Vercel with env vars set (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `APP_BASE_URL`, `RATE_LIMIT_SALT`, `RATE_LIMIT_PER_HOUR`, `DATA_SOURCE=supabase`).
- Smoke test on deployed URL: submit request on `/new` (with and without photo) → lands on `/r/[token]?new=1` → sign in at `/ops/login` → confirm request appears in `/ops`.
