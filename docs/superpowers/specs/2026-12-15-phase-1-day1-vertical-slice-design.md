# Phase 1 (Day 1) Design Spec: The Missing Spare Part

*Date: 2026-12-15 | Status: Draft for review | Scope: Phase 1 vertical slice (DB + Server Infra + `/new` + `/ops/login` + `/ops` + Vercel deploy)*

## 1. Goal & Scope

Deliver the Day 1 end-to-end vertical slice on the deployed Vercel URL backed by a hosted Supabase project:
- A buyer submits an urgent spare part request on `/new` (with optional photo upload and part-number or photo validation).
- The request is persisted atomically in Postgres via `create_request()`, returns a private `/r/[token]?new=1` tracking link, and appears in the operator queue at `/ops`.
- An operator signs in at `/ops/login` and views the live queue at `/ops` under RLS.

**Out of scope for Phase 1** (deferred to Phase 2+):
- Operator request workspace (`/ops/[id]`), supplier shortlist/fan-out (`create_offers`), WhatsApp link builder, supplier confirmation page (`/s/[token]`), full buyer tracking offers/accept/outcome flow, metrics dashboard (`/ops/metrics`), CSV export, pgTAP local suite.

## 2. Decisions Locked

1. **Scope:** Full Day 1 vertical slice (DB migrations + server infra + `/new`, `/r/[token]` stub, `/ops/login`, `/ops`).
2. **Database target:** Hosted Supabase project directly (migrations pushed via Supabase CLI/MCP).
3. **Directory layout:** Keep existing Next.js root layout (`app/`, `lib/`, `components/`, `hooks/`) and add `server/` at root (`@/server/*`, `@/lib/*` in `tsconfig.json`), avoiding churn on existing shadcn setup.

## 3. Database & Supabase Setup

### 3.1 Migrations (`supabase/migrations/`)

Fold all `BRD.md` section 5.3–5.7 deltas into clean initial migrations before pushing:

| File | Contents |
| --- | --- |
| `0001_types_helpers.sql` | `pg_trgm` in `extensions`; enums (`supplier_type`, `urgency`, `request_status`, `offer_status`, `offer_condition`, `delivery_mode`, `event_actor`); `normalize_part_number(text)`, `new_ref()` (`MP-XXXXX`). |
| `0002_tables.sql` | `buyers`, `suppliers`, `catalog_parts`, `requests` (with `ref`, `token_revoked_at`, `requests_accepted_same_request` composite FK), `offers` (with `source`, `last_response_key`, `token_revoked_at`, `expires_at` default `now() + interval '24 hours'`, `confirmed_needs_fields` check), `events` (`events_type_check`), `request_transitions`, `rate_limits`. |
| `0003_indexes.sql` | `requests_queue_idx`, `requests_buyer_idx`, `requests_ip_idx`, `offers_request_idx`, `offers_supplier_idx`, `events_request_idx`, `offers_one_accepted` partial unique index, `catalog_pn_trgm`, `catalog_desc_trgm`, `set_part_number_norm()` triggers on `requests` and `catalog_parts`. |
| `0004_rls_grants.sql` | `is_operator()` checking `(auth.jwt() -> 'app_metadata' ->> 'role') = 'operator'`; RLS enabled on all tables; `ops_select` select-only policies for `authenticated`; `anon` revoked from all tables; explicit grants for `service_role` (`events` insert/select only; `request_transitions` select only). |
| `0005_core_functions.sql` | `apply_transition`, `hit_rate_limit`, `create_request`, `create_offers`, `record_offer_response`, `accept_offer`, `mark_outcome`, `cancel_request` — all `set search_path = ''`, `revoke execute` from `public, anon, authenticated`, `grant execute` to `service_role`. |
| `0007_realtime_storage.sql` | Private `part-photos` bucket (2 MB limit, `image/jpeg`, `image/png`, `image/webp`); identifier-only broadcast triggers on `requests` and `offers` to `ops:queue`; `realtime.messages` select policy for operators. |
| `0008_seed_transitions.sql` | All 22 rows of `request_transitions` matching `BRD.md` section 4.2. |

Note: `0006_operator_functions.sql` (`set_request_status`, `set_offer_status`, `update_offer_meta`, `log_event`, `replace_token`, `set_request_sample`, `search_parts`, `metrics_summary`) is needed in Phase 2, except `replace_token` which `createRequest()` calls on idempotency replay — include `replace_token` in `0005_core_functions.sql` or ship minimal `0006_operator_functions.sql` with `replace_token` in Phase 1 so idempotency replay works from Day 1.

### 3.2 Seed, Provisioning & Types

- `supabase/seed.sql`: 30–50 `catalog_parts` + 10–15 `suppliers` in Pimpri-Chinchwad/Bhosari/Chakan, all with `is_sample = true`.
- `scripts/create-operator.ts`: creates operator user via `supabase.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: 'operator' } })`. Disable public sign-ups in Supabase Auth settings.
- `lib/database.types.ts`: generated from hosted project via Supabase CLI/MCP.

## 4. Server Layer & Contracts

### 4.1 Dependencies & Environment

- Install `zod`, `server-only`, and dev dependencies `tsx`, `vitest`.
- `server/env.ts` (`import 'server-only'`): Zod-validated `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `APP_BASE_URL`, `RATE_LIMIT_SALT`, `RATE_LIMIT_PER_HOUR` (default 10), `DATA_SOURCE` (`supabase` | `mock`, throws if `mock` in production).

### 4.2 Shared Contracts (`lib/contracts.ts`)

- `ErrorCode`: `'not_found' | 'conflict' | 'closed' | 'expired' | 'validation' | 'forbidden' | 'rate_limited' | 'upload_rejected' | 'internal'`.
- `Result<T>`: `{ ok: true; data: T } | { ok: false; code: ErrorCode; message: string; ref?: string; fieldErrors?: Record<string, string> }`.
- `CATEGORIES`: 6 allowed categories excluding safety equipment (`Bearings`, `Belts and pulleys`, `Pneumatic fittings and tubing`, `Contactors and relays`, `Motors and gearbox parts`, `Other (not safety equipment)`).
- `BLOCKED_KEYWORDS`: `['pressure relief', 'relief valve', 'safety valve', 'brake', 'hoist', 'crane', 'lifting', 'sling', 'interlock', 'light curtain', 'emergency stop', 'fire', 'gas detector']`.
- `CreateRequestSchema`: validates all `/new` fields (`partNumber` or `photoPath` required, `quantity` 1–10000, `neededByLocal` IST `+05:30` between +15m and +30d, Indian mobile 10-digit normalization, `consent === true`, `website` honeypot empty).
- `SignUploadSchema`: Phase 1 `kind: 'request'`, `contentType` in `['image/jpeg', 'image/png', 'image/webp']`, `size <= 2 * 1024 * 1024`.

### 4.3 Clients, Security & Utilities (`lib/supabase/`, `server/`)

- `lib/supabase/server.ts`: `@supabase/ssr` cookie client using publishable key.
- `lib/supabase/client.ts`: browser client using publishable key.
- `server/db/admin.ts`: single `service_role` client (`import 'server-only'`). ESLint `no-restricted-imports` bans importing `@/server/db/admin` outside `server/services/**`, `server/views/**`, `server/uploads.ts`.
- `server/db/session.ts`: `requireOperator()` (redirects to `/ops/login` if `!claims || claims.app_metadata?.role !== 'operator'`) and `operatorOrForbidden()`.
- `server/tokens.ts`: `newToken()` (32 random bytes `base64url` + SHA-256 hex hash) and `hashToken(token)`.
- `server/errors.ts`: `ok()`, `fail()`, `mapDbError()` mapping SQL exceptions (`23505`, `23514`, named exceptions) to `ErrorCode` with 8-char `reqId`.
- `server/log.ts`: structured JSON logger; logs `{ ts, level, action, route, reqId, actor, ok, code, pg, ms }` only — never PII, tokens, or raw DB messages.
- `server/rate-limit.ts`: `hashIp(ip)` with `RATE_LIMIT_SALT` + `hitRateLimit(key, limit, windowSeconds)` calling `hit_rate_limit` RPC.
- `server/http.ts`: `sameOrigin(req)` comparing `Origin` header against `APP_BASE_URL` origin, plus `getClientIp(req)` reading first `x-forwarded-for`.

### 4.4 Upload & Request Flow

1. **Sign upload (`POST /api/uploads/sign`):**
   - `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `Cache-Control: no-store`.
   - Verifies `sameOrigin(req)` and `application/json`, parses `SignUploadSchema`.
   - Applies rate limit `sign:<ipHash>` (30/hour).
   - Generates server-chosen path `pending/<uuid>.<ext>` via `admin.storage.from('part-photos').createSignedUploadUrl(path)`.
2. **Submit request (`createRequestAction` in `server/actions/requests.ts`):**
   - Wrapped in `guarded('createRequest', ...)`.
   - Checks honeypot (`website` non-empty → generic failure).
   - Parses `CreateRequestSchema` and runs authoritative `hasBlockedKeyword(partText, manufacturer, machineRef)`.
   - Applies rate limit `req:<ipHash>` (`RATE_LIMIT_PER_HOUR`/hour).
   - If `photoPath` provided, `verifyUploaded(photoPath, 'pending/')` downloads from `part-photos`, checks size ≤ 2 MB and JPEG/PNG/WebP magic bytes; deletes via Storage API and rejects if invalid.
   - Calls `createRequest()` (`server/services/requests.ts`), which generates token+hash and calls `create_request` RPC. On `23505` `idempotency_key` conflict, rotates token via `replace_token` and returns the fresh token.
   - Calls `redirect('/r/' + token + '?new=1')`.
3. **Operator auth & queue (`server/actions/auth.ts`, `server/views/ops.ts`):**
   - `signInAction`: `signInWithPassword`, verifies `app_metadata.role === 'operator'` (signs out and returns error if not), redirects to `/ops`.
   - `getOpsQueue()`: uses `requireOperator()` session client (RLS enforced), queries `requests` joined to `buyers(area)` and `offers(status)`, ordered by `urgency ASC, needed_by ASC`.

## 5. Frontend Routes (`app/`)

- `app/page.tsx` (`/`): Landing page with primary CTA to `/new`, operator link to `/ops`, and demo disclaimer.
- `app/new/page.tsx` (`/new`): Mobile-first single-column form using shadcn components (`Input`, `Select`, `Textarea`, `Checkbox`, `Button`, `Alert`, `Card`). Client-side canvas compression to ≤1 MB before `POST /api/uploads/sign` + PUT upload. Shows field-level Zod errors on blur/submit and blocked-category banner.
- `app/r/[token]/page.tsx` (`/r/[token]`): Phase 1 tracking stub — resolves token via `hashToken` + admin lookup (`ref`, `status`, `part_text`, `quantity`, `needed_by`, `created_at`), shows `404`-equivalent `not_found` message for invalid/revoked tokens, displays private tracking link copy banner when `?new=1`.
- `app/ops/login/page.tsx` (`/ops/login`): Operator email/password sign-in form.
- `app/ops/page.tsx` (`/ops`): Operator queue view showing `ref`, `part_text`, `part_number`, `quantity`, `urgency`, `needed_by`, `area`, `status`, `is_sample` badge, and sign-out button.

## 6. Verification & Deployment

- **Unit tests (Vitest):** `server/tokens.ts`, `server/errors.ts`, `CreateRequestSchema` (IST→UTC conversion, phone normalization, blocked keywords, part-number-or-photo invariant).
- **Lint & Bundle Guard:** `npm run lint` (including `no-restricted-imports` for `server/db/admin`), `npm run build`, verify `grep -r sb_secret_ .next/static` returns no matches.
- **Live Deploy Check:** Deploy to Vercel with env vars configured; submit a request on `/new` from mobile/desktop → confirm redirect to `/r/[token]?new=1` → sign in at `/ops/login` → confirm request appears in `/ops`.
