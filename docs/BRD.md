# Backend Specification: The Missing Spare Part

*Version 0.1 | December 2026 | Companion to the PRD v0.1, the SDD Spec and Technical Implementation Plan v0.1, and the Frontend Page Specification v0.1 | Audience: the backend builder and AI coding agents working under the SDD workflow | Stack: Supabase (Postgres, Auth, Storage, Realtime) and Next.js 16.4 server code (Server Actions and Route Handlers) on Vercel.*

## 1. Purpose, scope and deltas

### 1.1 Purpose

This document is the build specification for everything that runs on the server: the database, the SQL functions that move requests through their lifecycle, the TypeScript data layer, the HTTP surface, security controls, tests, and operations. It implements SDD sections 5 to 12 in full detail and satisfies every contract in Frontend Specification section 5, including the additions the frontend asked for in its section 10.1.

**Precedence:** constitution, then this document for backend matters, then the SDD spec, then code. Where this document changes something in the SDD spec, section 1.3 says so, and the SDD spec should be updated at the next converge.

### 1.2 Scope

**In scope:** schema and migrations, RLS and grants, SQL functions, state machine, token service, uploads, read models, Server Actions, Route Handlers, rate limiting, Realtime, metrics, seed and scripts, security, logging, testing, CI and release, demo-day runbook.

**Out of scope:** UI (Frontend Specification), payments, WhatsApp Business API, surplus listing, multi-tenant operations, automated notifications.

**Conventions:** requirement IDs are BE-\<area>-\<nn>. Areas: DB database, AU tokens and auth, LC lifecycle, UP uploads, RD read models, RT realtime, AB abuse control, PL platform, PR privacy. Priority P0 must ship in the demo, P1 if time allows. Contracts use UTC ISO 8601 timestamps.

### 1.3 Deltas from the SDD spec and the frontend requests

**Frontend requests (Frontend Specification section 10.1), all accepted**

| # | Request | Where specified |
| --- | --- | --- |
| 1 | Operator can set the distance bucket on any offer | update\_offer\_meta, section 5.5 |
| 2 | Operator photo upload for manual offers | Upload sign kind ops, section 7.1 |
| 3 | Supplier phone digits in operator offer rows | Ops read model, section 6.4 |
| 4 | logEvent limited to MANUAL\_NOTE and PHYSICAL\_CHECK | log\_event, section 5.5 |
| 5 | Buyer view shows supplier name and area only after acceptance | Buyer read model, section 6.3 |
| 6 | Metrics medians and n computed on the server | metrics\_summary, section 5.5 |
| 7 | Mark an offer no\_reply or withdrawn | set\_offer\_status, section 5.5 |
| 8 | Offer links expire after 24 hours by default | create\_offers, section 5.4 |

**Additional backend changes**

| # | Change | Reason |
| --- | --- | --- |
| A | offers gain source and last\_response\_key | Records how a confirmation arrived (link, phone, WhatsApp, in person) and makes supplier retries idempotent |
| B | requests and offers gain token\_revoked\_at | Revocation without inventing a fake hash |
| C | requests gain ref and the new\_ref() function | The short reference MP-XXXXX shown in the UI |
| D | request\_transitions table is the single source of truth for the state machine | The same rules are used by every function and by TypeScript, and a test proves they agree |
| E | rate\_limits table and hit\_rate\_limit() replace the SDD idea of counting requests by ip\_hash | One mechanism for request creation, uploads and polling |
| F | create\_request() creates buyer, request and first event in one transaction | supabase-js has no multi-statement transactions |
| G | New event type OFFER\_STATUS\_CHANGED and a set\_request\_sample() toggle | The frontend needs a label for offer status changes, and rehearsal requests must be excludable from evidence |
| H | All mutations run as service\_role after a code-level operator guard. Operator reads still use the operator session and RLS | One consistent mutation path, simpler grants. The guard is tested |
| I | A replay of createRequest with the same idempotency key rotates the buyer token and returns the new link | The raw token is not stored, so a lost response cannot otherwise be recovered |

The frontend spec needs two small updates: add OFFER\_STATUS\_CHANGED to EventType with the operator label {supplier} marked {status}, and add a Mark as simulated toggle in the operator workspace (P1).

## 2. Architecture

### 2.1 Runtime and request flow

- Every Route Handler declares runtime nodejs and dynamic force-dynamic. Node is required for node:crypto, and the November 2026 Next.js advisory about cookie exposure concerned Edge routes.
- No use cache, no Cache Components, no route-level caching. Responses that carry data send Cache-Control: no-store.
- Mutations execute as the Supabase service\_role through SQL functions. Operator reads execute with the operator session so RLS applies.

**A buyer or supplier request**

1. The browser calls a Server Action or Route Handler with a token or an idempotency key.
2. The action parses input with the shared Zod schema, applies rate limits, and hashes the token.
3. A service function calls one SQL function through the admin client. The function locks rows, validates the state transition, writes data and events atomically, and returns a result or raises a named exception.
4. The action maps exceptions to a Result code and returns the typed result.
5. A database trigger sends an identifier-only broadcast on ops:queue, and the operator console refetches.

**An operator request**

1. The page or action calls requireOperator(), which verifies the session with getClaims() and checks app\_metadata.role.
2. Reads use the session client (RLS enforced). Mutations use the admin client with the actor set to operator.

### 2.2 Module map

| Path | Responsibility | May import |
| --- | --- | --- |
| src/server/env.ts | Validated environment (Zod), server-only | none |
| src/server/db/admin.ts | The one service\_role client | env |
| src/server/db/session.ts | Operator session client and requireOperator() | lib/supabase/server |
| src/server/tokens.ts | Token generation and hashing | node:crypto |
| src/server/errors.ts | mapDbError, Result helpers, error references | none |
| src/server/rate-limit.ts | hit\_rate\_limit wrapper, IP hashing | db/admin, env |
| src/server/uploads.ts | Sign, verify, signed download URLs, cleanup | db/admin |
| src/server/views/ | Read models: buyer, supplier, ops, metrics | db, uploads |
| src/server/services/ | Orchestration of SQL functions: requests, offers, operator | db, tokens, errors |
| src/server/actions/ | Server Actions: parse, guard, call service, return Result | services, views, rate-limit |
| src/app/api/\*/route.ts | Route Handlers | actions or services, views |

**Layering rules:** actions and routes call services and views, never the database directly. Only services, views and uploads import db/admin. Services receive already-validated typed input. Views return narrow view models, never raw rows.

### 2.3 Trust boundaries

| Boundary | Identity | Authorization |
| --- | --- | --- |
| Browser to Next.js, buyer | Possession of a request token | Hash lookup, revoked\_at must be null |
| Browser to Next.js, supplier | Possession of an offer token | Hash lookup, revoked\_at must be null, expiry checked |
| Browser to Next.js, operator | Supabase session cookie | getClaims() and app\_metadata.role equal to operator |
| Next.js to Postgres, mutations and token reads | service\_role secret key | Code-level checks plus SQL function rules |
| Next.js to Postgres, operator reads | Operator JWT | RLS policies with is\_operator() |
| Browser to Postgres | Nothing | anon has no grants. Only the operator Realtime subscription connects from the browser |

### 2.4 Architecture decisions

| ADR | Decision | Why |
| --- | --- | --- |
| ADR-1 | Server-only token access with the secret key (from SDD) | Keeps anon fully closed |
| ADR-2 | Token hashes only (from SDD) | A database leak does not expose live links |
| ADR-7 | All mutations are SQL functions executed as service\_role | Atomic multi-row changes, one place for rules, tests in pgTAP |
| ADR-8 | Rate limiting in Postgres | Serverless instances share no memory, and the demo scale is small |
| ADR-9 | Replay of a create with the same idempotency key rotates the token | The raw token cannot be recovered, and the key proves ownership |
| ADR-10 | State machine stored as data (request\_transitions) | One source of truth for SQL and TypeScript |
| ADR-11 | Node runtime only | node:crypto and the Edge advisory |
| ADR-12 | Lock order is always request first, then offers | Avoids deadlocks between accept and respond |

## 3. Backend requirements

| ID | Pri | Requirement | Traces to |
| --- | --- | --- | --- |
| BE-DB-01 | P0 | RLS is enabled on every table, grants are explicit, anon has none | NFR-002, AC-060 |
| BE-DB-02 | P0 | Domain invariants (section 4.1) are enforced by constraints wherever Postgres can express them | FR-031 |
| BE-DB-03 | P0 | Every status change goes through apply\_transition and the request\_transitions table | FR-024 |
| BE-DB-04 | P0 | All timestamps come from the database clock. events is append-only | SDD 3.7 |
| BE-DB-05 | P0 | Every function sets an empty search\_path, revokes execute from public, and grants it per the matrix in section 5.6 | NFR-002 |
| BE-DB-06 | P0 | Functions lock the request row before any offer row | ADR-12 |
| BE-DB-07 | P0 | Part-number normalization is one SQL function used by triggers. A TypeScript mirror is tested for equality | FR-012, AC-012 |
| BE-AU-01 | P0 | Tokens are 32 random bytes in base64url. Only the SHA-256 hex hash is stored. Lookups require token\_revoked\_at to be null | FR-001, AC-001 |
| BE-AU-02 | P0 | Reissue replaces the hash and clears revocation. Revoke sets token\_revoked\_at. Both write an event | FR-025 |
| BE-AU-03 | P0 | requireOperator() runs before every operator read or mutation | FR-002, AC-002 |
| BE-AU-04 | P0 | Operators are created only by a provisioning script | FR-002 |
| BE-AU-05 | P0 | Unknown, revoked and malformed tokens return the same not\_found result | FE-S-10 |
| BE-LC-01 | P0 | create\_request is atomic and idempotent. A replay rotates the token | FR-015, NFR-009 |
| BE-LC-02 | P0 | create\_offers accepts 1 to 5 suppliers per call and 10 per request, sets 24-hour expiry, and moves NEW to SOURCING | FR-022, AC-022 |
| BE-LC-03 | P0 | record\_offer\_response confirms, declines or amends, is idempotent per key, rejects expired or closed offers, and relies on the confirmed-needs-fields constraint | FR-031, FR-032, AC-031 |
| BE-LC-04 | P0 | accept\_offer yields exactly one winner under concurrent calls | FR-041, AC-041 |
| BE-LC-05 | P0 | mark\_outcome handles received, fitted and not\_fitted, including reopening | FR-042, AC-042 |
| BE-LC-06 | P0 | cancel\_request withdraws open offers | FR-043 |
| BE-LC-07 | P0 | set\_request\_status accepts only transitions in the table, and READY needs an accepted offer | FR-024 |
| BE-LC-08 | P0 | Manual offers, set\_offer\_status, update\_offer\_meta and log\_event exist as specified | FR-023, FR-026 |
| BE-LC-09 | P1 | set\_request\_sample toggles the simulated flag | FR-052 |
| BE-UP-01 | P0 | Uploads use signed upload URLs only. The server chooses the path. Type and size are allow-listed | FR-014, AC-014 |
| BE-UP-02 | P0 | Before a path is stored, the server verifies size and magic bytes and deletes the object through the Storage API if it fails | AC-014 |
| BE-UP-03 | P0 | Downloads use signed URLs of one hour. The bucket is private | SDD 5.7 |
| BE-UP-04 | P1 | A cleanup script removes unreferenced pending uploads through the Storage API, never through SQL | Section 8 |
| BE-RD-01 | P0 | BuyerRequestView per Frontend 5.3 with the redaction rules in section 6.3 | FR-040 |
| BE-RD-02 | P0 | SupplierOfferView per Frontend 5.5. It never contains buyer name, phone or plant | FR-030, AC-030 |
| BE-RD-03 | P0 | Operator reads use the session client and RLS | FR-020 |
| BE-RD-04 | P0 | The poll endpoint supports ETag and answers 304 | NFR-007 |
| BE-RD-05 | P0 | metrics\_summary returns the shape of MetricsSummary | FR-050, AC-050 |
| BE-RT-01 | P0 | Triggers broadcast identifiers only on a private topic. A policy restricts receiving to operators. Public channels are disabled | FR-020 |
| BE-AB-01 | P0 | hit\_rate\_limit with limits: request creation 10 per hour per IP hash, upload signing 30 per hour per IP hash, polling 12 per minute per token | FR-016 |
| BE-AB-02 | P0 | The honeypot field rejects bots. IPs are stored only as salted hashes | FR-016, NFR-005 |
| BE-AB-03 | P0 | The server is authoritative for blocked categories | FR-011, AC-011 |
| BE-PL-01 | P0 | Node runtime, dynamic rendering, no caching of data responses | ADR-4, ADR-11 |
| BE-PL-02 | P0 | Database errors map to the Frontend error codes. Raw database messages never reach the client | Frontend 5.1 |
| BE-PL-03 | P0 | Structured logs with a request ID and no PII or tokens | NFR-006 |
| BE-PL-04 | P1 | A health endpoint reports database and storage reachability | NFR-004 |
| BE-PL-05 | P0 | Database types are generated and checked in CI | SDD 10.4 |
| BE-PR-01 | P0 | A purge script deletes real data and its photos on request, and removes IP hashes older than 30 days | NFR-005 |

## 4. Domain model and state machines

### 4.1 Invariants

| ID | Invariant | Enforced by |
| --- | --- | --- |
| INV-01 | Every token\_hash is unique and is 64 lowercase hex characters | Check constraint and unique index |
| INV-02 | An offer that is confirmed or accepted has condition, quantity above 0, price, ready-by, delivery mode and a photo | confirmed\_needs\_fields check constraint |
| INV-03 | A request has at most one accepted offer | Partial unique index offers\_one\_accepted |
| INV-04 | requests.accepted\_offer\_id points to an offer of the same request | Composite foreign key |
| INV-05 | A request and a supplier appear together in at most one offer | Unique (request\_id, supplier\_id) |
| INV-06 | events can be inserted and read, never updated or deleted by application roles | Grants. Cascading deletes from a purge still work because referential actions do not use the caller's privileges |
| INV-07 | requests.status changes only through apply\_transition | Convention, plus a test that scans function definitions |
| INV-08 | first\_offer\_at is set once, by the first confirmed offer | record\_offer\_response uses coalesce |
| INV-09 | Every state change writes an event in the same transaction | Functions |

### 4.2 Request state machine

The table request\_transitions (section 5.3) holds these rows. An operator may perform any transition that is allowed for the buyer. The system actor is used for automatic moves.

| From | To | Actor | Triggered by | Guard and side effects | Event |
| --- | --- | --- | --- | --- | --- |
| NEW | SOURCING | operator | create\_offers | Offers created | OFFER\_REQUESTED per offer |
| NEW | NO\_SUPPLY | operator | set\_request\_status | Sets closed\_at | STATUS\_CHANGED |
| NEW, SOURCING, OFFER\_RECEIVED | CANCELLED | buyer | cancel\_request | Open offers withdrawn, closed\_at set | REQUEST\_CANCELLED |
| SOURCING | OFFER\_RECEIVED | system | record\_offer\_response | First confirmed offer, first\_offer\_at set | OFFER\_CONFIRMED |
| SOURCING | NO\_SUPPLY | operator | set\_request\_status | Sets closed\_at | STATUS\_CHANGED |
| OFFER\_RECEIVED | ACCEPTED | buyer | accept\_offer | Offer must be confirmed. Others become not\_selected or withdrawn. accepted\_at set | OFFER\_ACCEPTED |
| OFFER\_RECEIVED | SOURCING | system | Decline or withdrawal leaves no confirmed offer | None | The offer's own event |
| OFFER\_RECEIVED | SOURCING | operator | set\_request\_status | Reopen | STATUS\_CHANGED |
| ACCEPTED | READY | operator | set\_request\_status | An accepted offer must exist. ready\_at set | STATUS\_CHANGED |
| ACCEPTED, READY | RECEIVED | buyer | mark\_outcome received | received\_at set | RECEIVED |
| ACCEPTED, READY, RECEIVED, NO\_SUPPLY | CANCELLED | operator | cancel\_request | Open offers withdrawn | REQUEST\_CANCELLED |
| RECEIVED | CLOSED\_FITTED | buyer | mark\_outcome fitted | closed\_at set | OUTCOME\_FITTED |
| RECEIVED | SOURCING | buyer | mark\_outcome not\_fitted | Reason required. The accepted offer becomes withdrawn, accepted\_offer\_id is cleared, mismatch\_count increases | OUTCOME\_MISMATCH |
| RECEIVED | CLOSED\_MISMATCH | operator | set\_request\_status | Abandoned after a mismatch. closed\_at set | STATUS\_CHANGED |
| NO\_SUPPLY, CLOSED\_MISMATCH | SOURCING | operator | set\_request\_status | Reopen. closed\_at cleared | STATUS\_CHANGED |

Terminal states with no exit: CLOSED\_FITTED and CANCELLED.

### 4.3 Offer state machine

| From | To | Triggered by |
| --- | --- | --- |
| requested, declined, no\_reply | confirmed | Supplier or operator response with all required fields |
| requested, confirmed | declined | Supplier decline (a supplier may change their mind while the offer is open) |
| confirmed | confirmed | Amendment. amended\_count increases |
| requested | no\_reply | Operator, set\_offer\_status |
| requested, confirmed | withdrawn | Operator, cancel\_request, or accept\_offer (requested only) |
| confirmed | accepted | accept\_offer |
| confirmed | not\_selected | Another offer accepted |
| accepted | withdrawn | Mismatch reopen or cancellation |

Open offers are those in requested, confirmed, declined and no\_reply. Closed offers (accepted, not\_selected, withdrawn) reject supplier responses with the offer\_closed error.

### 4.4 Event catalogue

The events.type column is constrained to this list.

| Type | Actor | Written by | Payload |
| --- | --- | --- | --- |
| REQUEST\_CREATED | buyer | create\_request | none |
| OFFER\_REQUESTED | operator | create\_offers | none (offer\_id column set) |
| OFFER\_CONFIRMED | supplier or operator | record\_offer\_response | qty, price, ready\_by, source |
| OFFER\_AMENDED | supplier or operator | record\_offer\_response | qty, price, ready\_by, source |
| OFFER\_DECLINED | supplier or operator | record\_offer\_response | none |
| OFFER\_ACCEPTED | buyer | accept\_offer | none |
| OFFER\_STATUS\_CHANGED | operator | set\_offer\_status | from, to |
| STATUS\_CHANGED | operator | set\_request\_status | from, to |
| RECEIVED | buyer | mark\_outcome | none |
| OUTCOME\_FITTED | buyer | mark\_outcome | none |
| OUTCOME\_MISMATCH | buyer | mark\_outcome | reason |
| REQUEST\_CANCELLED | buyer or operator | cancel\_request | none |
| LINK\_REISSUED | operator or system | replace\_token, create-request replay | kind |
| LINK\_REVOKED | operator | replace\_token | kind |
| MANUAL\_NOTE | operator | log\_event | text, at most 500 characters |
| PHYSICAL\_CHECK | operator | log\_event | matches, true or false |

### 4.5 Derived timestamp rules

- **first\_offer\_at:** set once, by the first confirmed offer.
- **accepted\_at, ready\_at, received\_at:** set by apply\_transition when the status is entered. received\_at is overwritten if the part is received again after a mismatch. Earlier receipts stay in the events table.
- **closed\_at:** set when the request enters CLOSED\_FITTED, CLOSED\_MISMATCH, CANCELLED or NO\_SUPPLY, and cleared when it returns to SOURCING.
- **updated\_at:** set by every function that changes a request. It feeds the poll ETag.

## 5. Database

### 5.1 Conventions

The conventions of SDD section 6.1 apply: snake\_case, uuid keys, timestamptz, enums for fixed sets, schema-qualified names, empty search\_path in every function, explicit grants, RLS on every table. Never edit an applied migration.

### 5.2 Migration files (replaces SDD 6.2)

Nothing has been applied yet, so fold the changes into the files below. If you already applied the SDD migrations, put sections 5.3 to 5.6 in one new migration instead.

| File | Contents |
| --- | --- |
| 0001\_types\_helpers.sql | Extension pg\_trgm, enums (SDD 6.3), normalize\_part\_number, new\_ref |
| 0002\_tables.sql | Tables from SDD 6.4 with the changes in 5.3 folded in, plus request\_transitions and rate\_limits |
| 0003\_indexes.sql | Indexes from SDD 6.5 plus offers\_one\_accepted |
| 0004\_rls\_grants.sql | is\_operator(), RLS policies and grants from SDD 6.6, extended for the new tables (5.6) |
| 0005\_core\_functions.sql | apply\_transition, hit\_rate\_limit, create\_request, create\_offers, record\_offer\_response, accept\_offer, mark\_outcome, cancel\_request |
| 0006\_operator\_functions.sql | set\_request\_status, set\_offer\_status, update\_offer\_meta, log\_event, replace\_token, set\_request\_sample, search\_parts, metrics\_summary |
| 0007\_realtime\_storage.sql | SDD 6.8, unchanged |
| 0008\_seed\_transitions.sql | Rows of request\_transitions |

### 5.3 Schema changes to fold into 0001 to 0003

```sql
-- 0001: helpers must exist before the tables that use them
create or replace function public.normalize_part_number(p text)
returns text language sql immutable set search_path = ''
as $$ select upper(regexp_replace(coalesce(p, ''), '[ ./-]', '', 'g')) $$;

create or replace function public.new_ref()
returns text language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  out_ref text := 'MP-';
begin
  for i in 1..5 loop
    out_ref := out_ref || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
  end loop;
  return out_ref;
end $$;
```

```sql
-- 0002: changes to tables defined in SDD 6.4
alter table public.requests
  add column ref text not null default public.new_ref(),
  add column token_revoked_at timestamptz,
  add constraint requests_ref_key unique (ref);

alter table public.offers
  add column source text not null default 'supplier_link'
    check (source in ('supplier_link', 'phone', 'whatsapp', 'in_person')),
  add column last_response_key uuid,
  add column token_revoked_at timestamptz,
  alter column expires_at set default (now() + interval '24 hours'),
  add constraint offers_request_id_id_key unique (request_id, id);

-- INV-04: replaces requests_accepted_offer_fk
alter table public.requests drop constraint if exists requests_accepted_offer_fk;
alter table public.requests
  add constraint requests_accepted_same_request
  foreign key (id, accepted_offer_id) references public.offers (request_id, id);

alter table public.events add constraint events_type_check check (type in (
  'REQUEST_CREATED', 'OFFER_REQUESTED', 'OFFER_CONFIRMED', 'OFFER_AMENDED',
  'OFFER_DECLINED', 'OFFER_ACCEPTED', 'OFFER_STATUS_CHANGED', 'STATUS_CHANGED',
  'RECEIVED', 'OUTCOME_FITTED', 'OUTCOME_MISMATCH', 'REQUEST_CANCELLED',
  'LINK_REISSUED', 'LINK_REVOKED', 'MANUAL_NOTE', 'PHYSICAL_CHECK'));

create table public.request_transitions (
  from_status public.request_status not null,
  to_status public.request_status not null,
  actor public.event_actor not null,
  primary key (from_status, to_status, actor)
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

-- 0003
create unique index offers_one_accepted on public.offers (request_id) where status = 'accepted';

-- Normalization triggers (BE-DB-07)
create or replace function public.set_part_number_norm()
returns trigger language plpgsql set search_path = ''
as $$ begin
  new.part_number_norm := nullif(public.normalize_part_number(new.part_number), '');
  return new;
end $$;
create trigger requests_norm before insert or update of part_number on public.requests
  for each row execute function public.set_part_number_norm();
create trigger catalog_norm before insert or update of part_number on public.catalog_parts
  for each row execute function public.set_part_number_norm();
```

```sql
-- 0008: the state machine as data (matches the table in 4.2)
insert into public.request_transitions (from_status, to_status, actor) values
  ('NEW', 'SOURCING', 'operator'),
  ('NEW', 'NO_SUPPLY', 'operator'),
  ('NEW', 'CANCELLED', 'buyer'),
  ('SOURCING', 'OFFER_RECEIVED', 'system'),
  ('SOURCING', 'NO_SUPPLY', 'operator'),
  ('SOURCING', 'CANCELLED', 'buyer'),
  ('OFFER_RECEIVED', 'ACCEPTED', 'buyer'),
  ('OFFER_RECEIVED', 'SOURCING', 'system'),
  ('OFFER_RECEIVED', 'SOURCING', 'operator'),
  ('OFFER_RECEIVED', 'CANCELLED', 'buyer'),
  ('ACCEPTED', 'READY', 'operator'),
  ('ACCEPTED', 'RECEIVED', 'buyer'),
  ('ACCEPTED', 'CANCELLED', 'operator'),
  ('READY', 'RECEIVED', 'buyer'),
  ('READY', 'CANCELLED', 'operator'),
  ('RECEIVED', 'CLOSED_FITTED', 'buyer'),
  ('RECEIVED', 'SOURCING', 'buyer'),
  ('RECEIVED', 'CLOSED_MISMATCH', 'operator'),
  ('RECEIVED', 'CANCELLED', 'operator'),
  ('NO_SUPPLY', 'SOURCING', 'operator'),
  ('NO_SUPPLY', 'CANCELLED', 'operator'),
  ('CLOSED_MISMATCH', 'SOURCING', 'operator');
```

### 5.4 Core functions (0005), part 1: helpers and creation

All functions below use language plpgsql, an empty search\_path and invoker rights. They raise exceptions with short names that section 6.2 maps to error codes.

```sql
create or replace function public.apply_transition(
  p_request_id uuid, p_to public.request_status, p_actor public.event_actor)
returns public.request_status language plpgsql set search_path = ''
as $$
declare v_from public.request_status;
begin
  select status into v_from from public.requests where id = p_request_id for update;
  if v_from is null then raise exception 'request_not_found'; end if;
  if v_from = p_to then return v_from; end if;
  if not exists (
    select 1 from public.request_transitions t
    where t.from_status = v_from and t.to_status = p_to
      and (t.actor = p_actor or (p_actor = 'operator' and t.actor = 'buyer'))
  ) then raise exception 'illegal_transition'; end if;

  update public.requests set
    status = p_to, updated_at = now(),
    accepted_at = case when p_to = 'ACCEPTED' then now() else accepted_at end,
    ready_at = case when p_to = 'READY' then now() else ready_at end,
    received_at = case when p_to = 'RECEIVED' then now() else received_at end,
    closed_at = case
      when p_to in ('CLOSED_FITTED', 'CLOSED_MISMATCH', 'CANCELLED', 'NO_SUPPLY') then now()
      when p_to = 'SOURCING' then null
      else closed_at end
  where id = p_request_id;
  return v_from;
end $$;

create or replace function public.hit_rate_limit(
  p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql set search_path = ''
as $$
declare
  v_window timestamptz :=
    to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limits as rl (key, window_start, hits)
    values (p_key, v_window, 1)
    on conflict (key, window_start) do update set hits = rl.hits + 1
    returning rl.hits into v_hits;
  return v_hits <= p_limit;
end $$;
```

hit\_rate\_limit uses a fixed window and returns false once the limit is exceeded. Old rows are removed by the purge script (section 8.4).

### 5.4 Core functions (0005), part 2: lifecycle

**create\_request** creates the buyer, the request and the first event atomically (BE-LC-01). The server passes the validated form as jsonb, with neededBy already converted from IST to a UTC ISO string.

```sql
create or replace function public.create_request(p jsonb, p_token_hash text, p_ip_hash text)
returns table (out_id uuid, out_ref text)
language plpgsql set search_path = ''
as $$
declare v_buyer uuid; v_id uuid; v_ref text;
begin
  insert into public.buyers (plant_name, contact_name, phone, area, is_sample)
  values (p ->> 'plantName', p ->> 'contactName', p ->> 'phone', p ->> 'area',
          coalesce((p ->> 'isSample')::boolean, false))
  returning id into v_buyer;

  insert into public.requests (
    token_hash, idempotency_key, buyer_id, part_text, manufacturer, part_number,
    quantity, needed_by, machine_ref, photo_path, urgency, category,
    buyer_baseline_minutes, ip_hash, is_sample)
  values (
    p_token_hash, (p ->> 'idempotencyKey')::uuid, v_buyer, p ->> 'partText',
    nullif(p ->> 'manufacturer', ''), nullif(p ->> 'partNumber', ''),
    (p ->> 'quantity')::integer, (p ->> 'neededBy')::timestamptz,
    nullif(p ->> 'machineRef', ''), nullif(p ->> 'photoPath', ''),
    (p ->> 'urgency')::public.urgency, p ->> 'category',
    nullif(p ->> 'baselineMinutes', '')::integer, p_ip_hash,
    coalesce((p ->> 'isSample')::boolean, false))
  returning id, ref into v_id, v_ref;

  insert into public.events (request_id, type, actor) values (v_id, 'REQUEST_CREATED', 'buyer');
  out_id := v_id; out_ref := v_ref;
  return next;
end $$;
```

A unique violation on idempotency\_key (error code 23505) means the request already exists. The server then handles the replay as described in section 6.5.

**create\_offers** (BE-LC-02):

```sql
create or replace function public.create_offers(
  p_request_id uuid, p_supplier_ids uuid[], p_token_hashes text[])
returns table (out_offer_id uuid, out_supplier_id uuid, out_expires_at timestamptz)
language plpgsql set search_path = ''
as $$
declare
  v_status public.request_status; v_existing integer; v_offer uuid;
  v_exp timestamptz := now() + interval '24 hours';
begin
  if coalesce(array_length(p_supplier_ids, 1), 0) not between 1 and 5 then
    raise exception 'max_suppliers';
  end if;
  if array_length(p_supplier_ids, 1) <> coalesce(array_length(p_token_hashes, 1), 0) then
    raise exception 'bad_arguments';
  end if;

  select status into v_status from public.requests where id = p_request_id for update;
  if v_status is null then raise exception 'request_not_found'; end if;
  if v_status not in ('NEW', 'SOURCING', 'OFFER_RECEIVED') then raise exception 'request_closed'; end if;

  select count(*) into v_existing from public.offers o
    where o.request_id = p_request_id and o.status <> 'withdrawn';
  if v_existing + array_length(p_supplier_ids, 1) > 10 then raise exception 'max_suppliers'; end if;

  for i in 1..array_length(p_supplier_ids, 1) loop
    insert into public.offers (token_hash, request_id, supplier_id, expires_at)
      values (p_token_hashes[i], p_request_id, p_supplier_ids[i], v_exp)
      returning id into v_offer;
    insert into public.events (request_id, offer_id, type, actor)
      values (p_request_id, v_offer, 'OFFER_REQUESTED', 'operator');
    out_offer_id := v_offer; out_supplier_id := p_supplier_ids[i]; out_expires_at := v_exp;
    return next;
  end loop;

  if v_status = 'NEW' then
    perform public.apply_transition(p_request_id, 'SOURCING', 'operator');
  end if;
end $$;
```

A second offer to the same supplier raises a unique violation (23505), which the server maps to a duplicate\_offer validation message. To re-send to that supplier, reissue the existing offer link.

**record\_offer\_response** (BE-LC-03) serves suppliers and operators (manual entry). It returns confirmed, declined or unchanged (an idempotent replay).

```sql
create or replace function public.record_offer_response(
  p_offer_id uuid, p_actor public.event_actor, p_source text, p_idempotency_key uuid,
  p_decision text, p_condition public.offer_condition, p_part_number text, p_qty integer,
  p_price numeric, p_mode public.delivery_mode, p_ready_by timestamptz,
  p_photo_path text, p_notes text)
returns text language plpgsql set search_path = ''
as $$
declare
  v_req uuid; v_req_status public.request_status;
  v_status public.offer_status; v_exp timestamptz; v_key uuid;
begin
  select o.request_id into v_req from public.offers o where o.id = p_offer_id;
  if v_req is null then raise exception 'offer_not_found'; end if;

  -- lock order: request, then offer (ADR-12)
  select r.status into v_req_status from public.requests r where r.id = v_req for update;
  select o.status, o.expires_at, o.last_response_key into v_status, v_exp, v_key
    from public.offers o where o.id = p_offer_id for update;

  if p_idempotency_key is not null and v_key = p_idempotency_key then return 'unchanged'; end if;
  if v_status in ('accepted', 'not_selected', 'withdrawn') then raise exception 'offer_closed'; end if;
  if v_req_status not in ('SOURCING', 'OFFER_RECEIVED') then raise exception 'request_closed'; end if;
  if p_actor = 'supplier' and v_exp < now() then raise exception 'offer_expired'; end if;

  if p_decision = 'decline' then
    update public.offers set status = 'declined', source = p_source,
      responded_at = coalesce(responded_at, now()), last_response_key = p_idempotency_key
      where id = p_offer_id;
    insert into public.events (request_id, offer_id, type, actor)
      values (v_req, p_offer_id, 'OFFER_DECLINED', p_actor);
    if v_req_status = 'OFFER_RECEIVED' and not exists (
      select 1 from public.offers o where o.request_id = v_req and o.status = 'confirmed'
    ) then perform public.apply_transition(v_req, 'SOURCING', 'system'); end if;
    return 'declined';
  end if;

  update public.offers set
    status = 'confirmed', condition = p_condition, part_number_confirmed = p_part_number,
    quantity_available = p_qty, unit_price_inr = p_price, delivery_mode = p_mode,
    ready_by = p_ready_by, photo_path = p_photo_path, notes = p_notes, source = p_source,
    last_response_key = p_idempotency_key,
    responded_at = coalesce(responded_at, now()),
    amended_count = amended_count + case when v_status = 'confirmed' then 1 else 0 end
    where id = p_offer_id;      -- confirmed_needs_fields rejects missing data (23514)

  update public.requests set first_offer_at = coalesce(first_offer_at, now()), updated_at = now()
    where id = v_req;
  if v_req_status = 'SOURCING' then
    perform public.apply_transition(v_req, 'OFFER_RECEIVED', 'system');
  end if;

  insert into public.events (request_id, offer_id, type, actor, payload)
    values (v_req, p_offer_id,
            case when v_status = 'confirmed' then 'OFFER_AMENDED' else 'OFFER_CONFIRMED' end,
            p_actor,
            jsonb_build_object('qty', p_qty, 'price', p_price, 'ready_by', p_ready_by,
                               'source', p_source));
  return 'confirmed';
end $$;
```

**accept\_offer** (BE-LC-04). Two simultaneous calls cannot both succeed: the first locks the request, the second then finds it no longer in OFFER\_RECEIVED. The partial unique index is a second guard.

```sql
create or replace function public.accept_offer(p_request_id uuid, p_offer_id uuid)
returns void language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.requests where id = p_request_id and status = 'OFFER_RECEIVED' for update;
  if not found then raise exception 'request_not_acceptable'; end if;

  update public.offers set status = 'accepted'
    where id = p_offer_id and request_id = p_request_id and status = 'confirmed';
  if not found then raise exception 'offer_not_confirmed'; end if;

  update public.offers set status = 'not_selected'
    where request_id = p_request_id and id <> p_offer_id and status = 'confirmed';
  update public.offers set status = 'withdrawn'
    where request_id = p_request_id and id <> p_offer_id and status = 'requested';

  perform public.apply_transition(p_request_id, 'ACCEPTED', 'buyer');
  update public.requests set accepted_offer_id = p_offer_id where id = p_request_id;
  insert into public.events (request_id, offer_id, type, actor)
    values (p_request_id, p_offer_id, 'OFFER_ACCEPTED', 'buyer');
end $$;
```

**mark\_outcome** (BE-LC-05) and **cancel\_request** (BE-LC-06):

```sql
create or replace function public.mark_outcome(
  p_request_id uuid, p_outcome text, p_reason text,
  p_actor public.event_actor default 'buyer')
returns public.request_status language plpgsql set search_path = ''
as $$
declare v_status public.request_status; v_acc uuid;
begin
  select status, accepted_offer_id into v_status, v_acc
    from public.requests where id = p_request_id for update;
  if v_status is null then raise exception 'request_not_found'; end if;

  if p_outcome = 'received' then
    perform public.apply_transition(p_request_id, 'RECEIVED', p_actor);
    insert into public.events (request_id, type, actor) values (p_request_id, 'RECEIVED', p_actor);
    return 'RECEIVED';
  elsif p_outcome = 'fitted' then
    perform public.apply_transition(p_request_id, 'CLOSED_FITTED', p_actor);
    insert into public.events (request_id, type, actor) values (p_request_id, 'OUTCOME_FITTED', p_actor);
    return 'CLOSED_FITTED';
  elsif p_outcome = 'not_fitted' then
    if p_reason is null or char_length(p_reason) not between 5 and 300 then
      raise exception 'reason_required';
    end if;
    perform public.apply_transition(p_request_id, 'SOURCING', p_actor);
    update public.offers set status = 'withdrawn' where id = v_acc;
    update public.requests set accepted_offer_id = null, outcome_reason = p_reason,
      mismatch_count = mismatch_count + 1 where id = p_request_id;
    insert into public.events (request_id, offer_id, type, actor, payload)
      values (p_request_id, v_acc, 'OUTCOME_MISMATCH', p_actor, jsonb_build_object('reason', p_reason));
    return 'SOURCING';
  end if;
  raise exception 'bad_arguments';
end $$;

create or replace function public.cancel_request(p_request_id uuid, p_actor public.event_actor)
returns void language plpgsql set search_path = ''
as $$
begin
  perform public.apply_transition(p_request_id, 'CANCELLED', p_actor);
  update public.offers set status = 'withdrawn'
    where request_id = p_request_id and status in ('requested', 'confirmed', 'accepted');
  insert into public.events (request_id, type, actor) values (p_request_id, 'REQUEST_CANCELLED', p_actor);
end $$;
```

### 5.5 Operator functions (0006)

```sql
create or replace function public.set_request_status(p_request_id uuid, p_to public.request_status)
returns public.request_status language plpgsql set search_path = ''
as $$
declare v_from public.request_status;
begin
  if p_to = 'CANCELLED' then raise exception 'use_cancel_request'; end if;
  if p_to = 'READY' and not exists (
    select 1 from public.requests r where r.id = p_request_id and r.accepted_offer_id is not null
  ) then raise exception 'no_accepted_offer'; end if;
  v_from := public.apply_transition(p_request_id, p_to, 'operator');
  insert into public.events (request_id, type, actor, payload)
    values (p_request_id, 'STATUS_CHANGED', 'operator', jsonb_build_object('from', v_from, 'to', p_to));
  return p_to;
end $$;

create or replace function public.set_offer_status(p_offer_id uuid, p_to public.offer_status)
returns void language plpgsql set search_path = ''
as $$
declare v_req uuid; v_from public.offer_status;
begin
  if p_to not in ('no_reply', 'withdrawn') then raise exception 'bad_arguments'; end if;
  select o.request_id into v_req from public.offers o where o.id = p_offer_id;
  if v_req is null then raise exception 'offer_not_found'; end if;
  perform 1 from public.requests where id = v_req for update;
  select o.status into v_from from public.offers o where o.id = p_offer_id for update;
  if v_from not in ('requested', 'confirmed') or (p_to = 'no_reply' and v_from <> 'requested') then
    raise exception 'offer_closed';
  end if;
  update public.offers set status = p_to where id = p_offer_id;
  insert into public.events (request_id, offer_id, type, actor, payload)
    values (v_req, p_offer_id, 'OFFER_STATUS_CHANGED', 'operator',
            jsonb_build_object('from', v_from, 'to', p_to));
  if exists (select 1 from public.requests r where r.id = v_req and r.status = 'OFFER_RECEIVED')
     and not exists (select 1 from public.offers o where o.request_id = v_req and o.status = 'confirmed') then
    perform public.apply_transition(v_req, 'SOURCING', 'system');
  end if;
end $$;

create or replace function public.update_offer_meta(p_offer_id uuid, p_distance_bucket text)
returns void language plpgsql set search_path = ''
as $$
begin
  update public.offers set distance_bucket = p_distance_bucket where id = p_offer_id;
  if not found then raise exception 'offer_not_found'; end if;
end $$;

create or replace function public.log_event(
  p_request_id uuid, p_offer_id uuid, p_type text, p_payload jsonb)
returns void language plpgsql set search_path = ''
as $$
begin
  if p_type not in ('MANUAL_NOTE', 'PHYSICAL_CHECK') then raise exception 'bad_arguments'; end if;
  perform 1 from public.requests where id = p_request_id;
  if not found then raise exception 'request_not_found'; end if;
  if p_type = 'MANUAL_NOTE' and (
    coalesce(p_payload ->> 'text', '') = '' or char_length(p_payload ->> 'text') > 500
  ) then raise exception 'bad_arguments'; end if;
  if p_type = 'PHYSICAL_CHECK' then
    if coalesce(jsonb_typeof(p_payload -> 'matches'), '') <> 'boolean' then
      raise exception 'bad_arguments';
    end if;
    perform 1 from public.requests
      where id = p_request_id and accepted_offer_id = p_offer_id
        and status in ('ACCEPTED', 'READY', 'RECEIVED');
    if not found then raise exception 'request_not_acceptable'; end if;
  end if;
  insert into public.events (request_id, offer_id, type, actor, payload)
    values (p_request_id, p_offer_id, p_type, 'operator', p_payload);
end $$;

-- p_new_hash null means revoke
create or replace function public.replace_token(
  p_kind text, p_id uuid, p_new_hash text,
  p_actor public.event_actor default 'operator')
returns void language plpgsql set search_path = ''
as $$
declare v_req uuid;
begin
  if p_kind = 'request' then
    update public.requests set token_hash = coalesce(p_new_hash, token_hash),
      token_revoked_at = case when p_new_hash is null then now() else null end, updated_at = now()
      where id = p_id returning id into v_req;
  elsif p_kind = 'offer' then
    update public.offers set token_hash = coalesce(p_new_hash, token_hash),
      token_revoked_at = case when p_new_hash is null then now() else null end
      where id = p_id returning request_id into v_req;
  else
    raise exception 'bad_arguments';
  end if;
  if v_req is null then raise exception 'request_not_found'; end if;
  insert into public.events (request_id, offer_id, type, actor, payload)
    values (v_req, case when p_kind = 'offer' then p_id end,
            case when p_new_hash is null then 'LINK_REVOKED' else 'LINK_REISSUED' end,
            p_actor, jsonb_build_object('kind', p_kind));
end $$;

create or replace function public.set_request_sample(p_request_id uuid, p_is_sample boolean)
returns void language plpgsql set search_path = ''
as $$
begin
  update public.requests set is_sample = p_is_sample, updated_at = now() where id = p_request_id;
  if not found then raise exception 'request_not_found'; end if;
  insert into public.events (request_id, type, actor, payload)
    values (p_request_id, 'MANUAL_NOTE', 'operator',
            jsonb_build_object('text', case when p_is_sample then 'Marked as simulated' else 'Marked as live' end));
end $$;
```

**search\_parts** is unchanged from SDD 6.7 (it already normalizes with normalize\_part\_number).

**metrics\_summary** (BE-RD-05) is called with the operator session, so it checks is\_operator() itself. Medians use percentile\_cont. Cancelled requests count in the totals, as in the PRD definitions.

```sql
create or replace function public.metrics_summary(p_include_sample boolean default false)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare v jsonb;
begin
  if not (select public.is_operator()) then raise exception 'forbidden'; end if;
  with r as (
    select * from public.requests where p_include_sample or not is_sample
  ), chk as (
    select (e.payload ->> 'matches')::boolean as matches
    from public.events e join r on r.id = e.request_id where e.type = 'PHYSICAL_CHECK'
  )
  select jsonb_build_object(
    'includeSample', p_include_sample,
    'counts', jsonb_build_object(
      'requests', (select count(*) from r),
      'withConfirmedOffer', (select count(*) from r where first_offer_at is not null),
      'accepted', (select count(*) from r where accepted_at is not null),
      'received', (select count(*) from r where received_at is not null),
      'fitted', (select count(*) from r where status = 'CLOSED_FITTED')),
    'ttfcMin', jsonb_build_object(
      'median', (select percentile_cont(0.5) within group (
                   order by extract(epoch from (first_offer_at - created_at)) / 60)
                 from r where first_offer_at is not null),
      'n', (select count(*) from r where first_offer_at is not null)),
    'timeToAcceptMin', jsonb_build_object(
      'median', (select percentile_cont(0.5) within group (
                   order by extract(epoch from (accepted_at - created_at)) / 60)
                 from r where accepted_at is not null),
      'n', (select count(*) from r where accepted_at is not null)),
    'timeToReceiptMin', jsonb_build_object(
      'median', (select percentile_cont(0.5) within group (
                   order by extract(epoch from (received_at - created_at)) / 60)
                 from r where received_at is not null),
      'n', (select count(*) from r where received_at is not null)),
    'fulfilment', jsonb_build_object(
      'onTime', (select count(*) from r where received_at is not null and received_at <= needed_by),
      'total', (select count(*) from r)),
    'confirmationAccuracy', jsonb_build_object(
      'matched', (select count(*) from chk where matches), 'checked', (select count(*) from chk)),
    'technicalAcceptance', jsonb_build_object(
      'fitted', (select count(*) from r where status = 'CLOSED_FITTED'),
      'received', (select count(*) from r where received_at is not null)),
    'rows', coalesce((
      select jsonb_agg(q.x order by q.created_at desc) from (
        select r.created_at, jsonb_build_object(
          'ref', r.ref, 'createdAt', r.created_at, 'status', r.status,
          'ttfcMin', extract(epoch from (r.first_offer_at - r.created_at)) / 60,
          'baselineMin', r.buyer_baseline_minutes,
          'onTime', case when r.received_at is null then null else r.received_at <= r.needed_by end,
          'isSample', r.is_sample) as x
        from r order by r.created_at desc limit 100) q), '[]'::jsonb),
    'suppliers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'supplierId', s.id, 'name', s.name, 'sent', t.sent,
        'confirmed', t.confirmed, 'avgResponseMin', t.avg_min))
      from (
        select o.supplier_id, count(*) as sent,
               count(*) filter (where o.status in ('confirmed', 'accepted', 'not_selected')) as confirmed,
               avg(extract(epoch from (o.responded_at - o.requested_at)) / 60) as avg_min
        from public.offers o join r on r.id = o.request_id
        group by o.supplier_id) t
      join public.suppliers s on s.id = t.supplier_id), '[]'::jsonb)
  ) into v;
  return v;
end $$;
```

The function returns JSON null for a median when n is 0, and the TypeScript layer maps null to undefined.

### 5.6 RLS, grants and function privileges

Because every mutation runs as service\_role (ADR-7), the operator session becomes read-only. This replaces the ops\_all policies of SDD 6.6 with select-only policies.

```sql
-- 0004: RLS
alter table public.request_transitions enable row level security;
alter table public.rate_limits enable row level security;   -- no policies: service_role only

create policy ops_select on public.buyers for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.suppliers for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.catalog_parts for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.requests for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.offers for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.events for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.request_transitions for select to authenticated using ((select public.is_operator()));

-- 0004: table grants (explicit, since new tables are not exposed by default)
revoke all on all tables in schema public from anon, authenticated;
grant select on public.buyers, public.suppliers, public.catalog_parts, public.requests,
  public.offers, public.events, public.request_transitions to authenticated;
grant select, insert, update, delete on public.buyers, public.suppliers, public.catalog_parts,
  public.requests, public.offers, public.rate_limits to service_role;
grant select, insert on public.events to service_role;
grant select on public.request_transitions to service_role;

-- end of 0006: function privileges (run after every function exists)
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.is_operator() to authenticated;
grant execute on function public.metrics_summary(boolean) to authenticated;
```

**Privilege matrix (BE-DB-01, BE-DB-05)**

| Object | anon | Signed-in, not operator | Operator session | service\_role |
| --- | --- | --- | --- | --- |
| buyers, suppliers, catalog\_parts, requests, offers | No privileges | Select granted, RLS returns zero rows | Select | Select, insert, update, delete |
| events | No privileges | Zero rows | Select | Select, insert |
| request\_transitions | No privileges | Zero rows | Select | Select |
| rate\_limits | No privileges | No privileges | No privileges | Full |
| is\_operator() | No | Yes | Yes | Yes |
| metrics\_summary() | No | Yes, but raises forbidden | Yes | Yes, but raises forbidden |
| Every other function | No | No | No | Yes |
| Storage objects | No | No | Select (read) | Through the Storage API |
| realtime.messages | No | No | Receive on ops:queue | Not used |

### 5.7 Realtime and storage

Realtime is unchanged from SDD 6.8: identifier-only broadcast triggers on requests and offers, a receive policy on realtime.messages for operators, and public channel access disabled.

Storage keeps the bucket definition of SDD 6.8 (private, 2 MB, JPEG, PNG and WebP). Facts from the Supabase upload documentation that shape the design:

- Signed upload URLs are valid for 2 hours, and the SDK does not accept a different expiry.
- Storage policies are checked when the signed upload URL is created. The server creates URLs with the secret key, so the checks that matter are ours: path choice, rate limiting and verification (section 6.6).
- A single signed URL cannot be revoked. Rotating the Storage signing key revokes all of them. Because of this, the server chooses the path, so a leaked URL can only write one known object.
- Abandoned or partial uploads are cleaned up by Supabase, but our own unreferenced objects are not (section 8.4).
- Never delete Storage data with SQL. Always use the Storage API, or objects are orphaned.

| Photo | Path | Created by | Stored in |
| --- | --- | --- | --- |
| Buyer request photo | pending/\<uuid>.\<ext> | Upload sign kind request | requests.photo\_path |
| Supplier offer photo | offers/\<offer\_id>/\<uuid>.\<ext> | Upload sign kind offer | offers.photo\_path |
| Operator manual offer photo | offers/\<offer\_id>/\<uuid>.\<ext> | Upload sign kind ops | offers.photo\_path |

## 6. Server data layer

### 6.1 Environment, clients and the operator guard

```ts
// src/server/env.ts
import 'server-only';
import { z } from 'zod';

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  APP_BASE_URL: z.string().url(),
  RATE_LIMIT_SALT: z.string().min(16),
  RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(10),
  DATA_SOURCE: z.enum(['mock', 'supabase']).default('supabase'),
});
export const env = schema.parse(process.env);
if (env.DATA_SOURCE === 'mock' && process.env.NODE_ENV === 'production') {
  throw new Error('DATA_SOURCE=mock is not allowed in production');
}
```

```ts
// src/server/db/session.ts
import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Result } from '@/lib/contracts';

// For pages: redirects when the caller is not an operator.
export async function requireOperator() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || claims?.app_metadata?.role !== 'operator') redirect('/ops/login');
  return { supabase, userId: claims.sub as string, email: claims.email as string | undefined };
}

// For Server Actions and Route Handlers: returns a Result instead of redirecting.
export async function operatorOrForbidden(): Promise<
  { ok: true; supabase: Awaited<ReturnType<typeof createClient>>; userId: string } | Extract<Result<never>, { ok: false }>
> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || claims?.app_metadata?.role !== 'operator') {
    return { ok: false, code: 'forbidden', message: 'Not allowed' };
  }
  return { ok: true, supabase, userId: claims.sub as string };
}
```

The admin client is the one defined in SDD 7.2. Rules: every operator action calls operatorOrForbidden() as its first statement (BE-AU-03), and a test enumerates every export of src/server/actions/operator.ts to prove it.

### 6.2 Error mapping

| Source | Meaning | Result code | Message shown |
| --- | --- | --- | --- |
| request\_not\_found, offer\_not\_found | Unknown id | not\_found | This link is not valid |
| illegal\_transition, request\_not\_acceptable, offer\_not\_confirmed, no\_accepted\_offer | State changed | conflict | This just changed. Refreshing |
| offer\_closed, request\_closed | Closed | closed | This request is closed |
| offer\_expired | Link expired | expired | This link has expired |
| max\_suppliers, bad\_arguments, reason\_required, use\_cancel\_request | Bad input | validation | Specific text per case |
| forbidden | Not an operator | forbidden | Not allowed |
| Postgres 23505 on offers (request, supplier) | Already sent to this supplier | validation | Already sent to this supplier. Reissue the link instead |
| Postgres 23505 on idempotency\_key | Replay | handled in the service (section 6.5) | none |
| Postgres 23514 confirmed\_needs\_fields | A required offer field is missing | validation | Field errors, photoPath first |
| Postgres 42501 | Missing grant or policy | internal | Reference ID. Logged as a grant bug |
| Anything else | Unexpected | internal | Reference ID |

```ts
// src/server/errors.ts
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { ErrorCode, Result } from '@/lib/contracts';

const BY_MESSAGE: Record<string, ErrorCode> = {
  request_not_found: 'not_found', offer_not_found: 'not_found',
  illegal_transition: 'conflict', request_not_acceptable: 'conflict',
  offer_not_confirmed: 'conflict', no_accepted_offer: 'conflict',
  offer_closed: 'closed', request_closed: 'closed', offer_expired: 'expired',
  max_suppliers: 'validation', bad_arguments: 'validation',
  reason_required: 'validation', use_cancel_request: 'validation', forbidden: 'forbidden',
};

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });

export function mapDbError(err: { message: string; code?: string }): Extract<Result<never>, { ok: false }> {
  const ref = randomUUID().slice(0, 8);
  const byMessage = BY_MESSAGE[err.message];
  if (byMessage) return { ok: false, code: byMessage, message: err.message, ref };
  if (err.code === '23514') return { ok: false, code: 'validation', message: 'check_violation', ref };
  if (err.code === '23505') return { ok: false, code: 'validation', message: 'duplicate', ref };
  // Log the Postgres code only, never the message text (it can contain data).
  console.error(JSON.stringify({ level: 'error', ref, pg: err.code ?? null }));
  return { ok: false, code: 'internal', message: 'Something went wrong', ref };
}
```

### 6.3 Buyer and supplier read models

Both are built by functions in src/server/views that use the admin client. Each takes a raw token, hashes it, and returns a Result. A token that is unknown, revoked or malformed returns not\_found with identical timing characteristics (one indexed lookup).

**Buyer view (BuyerRequestView)**

1. Look up the request: select id, ref, status, is\_sample, part\_text, manufacturer, part\_number, quantity, needed\_by, urgency, photo\_path, accepted\_offer\_id, updated\_at where token\_hash equals the hash and token\_revoked\_at is null.
2. Load offers with status in confirmed, accepted or not\_selected, joined to suppliers for name, area and type, selecting only fields the view needs plus responded\_at and amended\_count (for the ETag).
3. Load events newest first and keep only those visible to the buyer (Frontend 5.10), turning each into a plain-language label.
4. Create signed download URLs for the request photo and every offer photo in one batch call, valid for one hour.
5. Apply redaction: supplierLabel is the type and area (Dealer, Bhosari). The supplier name and area appear in acceptedOffer only when accepted\_offer\_id is set. The supplier phone is never selected.
6. Compute the can flags: accept when the status is OFFER\_RECEIVED and a confirmed offer exists; cancel in NEW, SOURCING or OFFER\_RECEIVED; markReceived in ACCEPTED or READY; reportOutcome in RECEIVED.
7. Compute the ETag as the SHA-256 of updated\_at, each offer's id, status, responded\_at and amended\_count, and the event count. Signed URLs are excluded because they change on every call.
8. Add serverTime and return.

**Supplier view (SupplierOfferView)**

1. Look up the offer by token hash with token\_revoked\_at null, joined to its request and to the buyer's area only. The select list names the columns explicitly, so plant name, contact name and phone are never read.
2. Derive the state in this order: closed when the offer is accepted, not\_selected or withdrawn or the request is in ACCEPTED, READY, RECEIVED, CLOSED\_FITTED, CLOSED\_MISMATCH, CANCELLED or NO\_SUPPLY; then expired when expires\_at is in the past; then submitted (offer confirmed), declined, or open.
3. For closed and expired the builder returns a Result error (closed or expired) and no part data, so the page can show only the short message (FE-S-09).
4. For the other states, sign the part photo and the offer photo and fill myResponse from the offer.

A test serializes every supplier view to JSON and fails if it contains any key or value from the buyer's plant name, contact name or phone (AC-030).

### 6.4 Operator read models

Operator reads use the session client from requireOperator(), so RLS applies.

```ts
// queue
const { data } = await supabase
  .from('requests')
  .select('id, ref, created_at, needed_by, urgency, part_text, part_number, quantity, status, is_sample, buyer:buyers(area), offers(status)')
  .in('status', statusFilter)
  .order('urgency', { ascending: true })      // enum order: now, today, this_week
  .order('needed_by', { ascending: true })
  .limit(200);
// offersSent = offers.length, offersConfirmed = offers with status confirmed or accepted
```

**Workspace (OpsRequestDetail).** One query for the request with buyers(\*) and offers with suppliers(name, phone), one for events newest first, one for suppliers with the supplier\_stats view for avgResponseMin, and one for request\_transitions. Then:

- supplierPhoneDigits and the buyer phoneDigits come from the joined rows (operator-only).
- Operator timeline labels come from the same label module as the buyer view, with supplier names and payloads filled in (Frontend 5.10).
- matchHint compares the request category and manufacturer with supplier categories and brands.
- allowedNext is computed from request\_transitions: rows from the current status whose actor is operator or buyer, minus ACCEPTED and OFFER\_RECEIVED (they happen only through the buyer or automatically), minus RECEIVED to SOURCING (it needs a reason and goes through mark\_outcome), plus READY only when accepted\_offer\_id is set. CANCELLED stays in the list, and the service routes it to cancel\_request.

**Metrics.** rpc metrics\_summary with the session client. The TypeScript mapper converts JSON null to undefined and attaches n values untouched.

### 6.5 Services

Each service takes validated input and returns a Result. Actions (section 7.2) parse, guard, and call them.

| Service | Steps | SQL |
| --- | --- | --- |
| createRequest | Hash a new token, call create\_request, on an idempotency replay rotate the token and return it | create\_request, replace\_token |
| createOffers | Load the request and the suppliers' phones, hash one new token per supplier, call create\_offers, build supplierUrl and waUrl from the template, return the links once | create\_offers |
| submitOfferResponse | Hash the token and look up the offer, verify the photo (6.6), call record\_offer\_response with actor supplier and source supplier\_link | record\_offer\_response |
| enterManualOffer | Same as above with actor operator and the chosen source | record\_offer\_response |
| acceptOffer | Look up the request by token, call accept\_offer | accept\_offer |
| markOutcome | Look up by token, call mark\_outcome | mark\_outcome |
| cancelRequest | Look up by token, call cancel\_request with actor buyer | cancel\_request |
| setRequestStatus | CANCELLED goes to cancel\_request, everything else to set\_request\_status | set\_request\_status, cancel\_request |
| setOfferStatus, updateOfferMeta, logEvent, setRequestSample | Pass-through with validation | the function of the same name |
| reissueLink, revokeLink | Reissue generates a token and returns the URL once. Revoke passes null | replace\_token |

```ts
// src/server/services/requests.ts (createRequest)
export async function createRequest(input: CreateRequestInput, ctx: { ipHash: string }) {
  const { token, hash } = newToken();
  const { data, error } = await admin.rpc('create_request', {
    p: toPayload(input), p_token_hash: hash, p_ip_hash: ctx.ipHash,
  });
  if (!error) return ok({ token, ref: data[0].out_ref as string });

  if (error.code === '23505' && error.message.includes('idempotency_key')) {
    // The first attempt succeeded but its response was lost (ADR-9): rotate and return a fresh link.
    const { data: row } = await admin.from('requests')
      .select('id, ref').eq('idempotency_key', input.idempotencyKey).maybeSingle();
    if (row) {
      const fresh = newToken();
      const r = await admin.rpc('replace_token', {
        p_kind: 'request', p_id: row.id, p_new_hash: fresh.hash, p_actor: 'system' });
      if (!r.error) return ok({ token: fresh.token, ref: row.ref as string });
    }
  }
  return mapDbError(error);
}
```

**Link and message building (createOffers).** supplierUrl is APP\_BASE\_URL plus /s/ plus the token. waUrl is https://wa.me/ plus the supplier phone digits plus ?text= plus the URL-encoded supplier request template (Frontend 6.7.1). The client may rebuild waUrl from supplierUrl when the operator edits the text. Tokens are returned only in this response and are never stored or logged.

### 6.6 Upload service

```ts
// src/server/uploads.ts (outline)
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024;

export async function signUpload(kind: 'request' | 'offer' | 'ops', ctx: { offerId?: string; contentType: string; size: number }) {
  if (!ALLOWED.includes(ctx.contentType) || ctx.size > MAX_BYTES) return fail('upload_rejected');
  const ext = ctx.contentType === 'image/png' ? 'png' : ctx.contentType === 'image/webp' ? 'webp' : 'jpg';
  const path = kind === 'request'
    ? `pending/${randomUUID()}.${ext}`
    : `offers/${ctx.offerId}/${randomUUID()}.${ext}`;
  const { data, error } = await admin.storage.from('part-photos').createSignedUploadUrl(path);
  if (error) return fail('internal');
  return ok({ path: data.path, uploadToken: data.token, signedUrl: data.signedUrl });
}

// Called before a path is stored on a request or an offer (BE-UP-02).
export async function verifyUploaded(path: string, expectedPrefix: string): Promise<boolean> {
  if (!path.startsWith(expectedPrefix)) return false;
  const { data, error } = await admin.storage.from('part-photos').download(path);
  if (error || !data || data.size > MAX_BYTES) { await remove(path); return false; }
  const b = new Uint8Array(await data.slice(0, 12).arrayBuffer());
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const webp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
              b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  if (!(jpeg || png || webp)) { await remove(path); return false; }
  return true;
}
// remove(path) calls admin.storage.from('part-photos').remove([path]); never SQL.
```

The expected prefix is pending/ for a request photo and offers/\<offer\_id>/ for an offer photo, so a client cannot attach someone else's object. The bucket enforces MIME type and size from the declared header, and the magic-byte check covers a client that lies about the type.

## 7. HTTP surface

Every Route Handler declares runtime nodejs and dynamic force-dynamic, sends Cache-Control: no-store, and returns the Result shape of Frontend 5.2 as JSON. Every response carries an x-request-id header.

### 7.1 Route Handlers

**GET /api/poll/request** (BE-RD-04, BE-AB-01)

| Step | Behaviour |
| --- | --- |
| 1 | Read the x-request-token header. Missing or not matching /^\[A-Za-z0-9\_-\]{43}$/ returns 404 not\_found |
| 2 | Hash the token and call hit\_rate\_limit with key poll:\<hash>, limit 12, window 60 seconds. Over the limit returns 429 rate\_limited |
| 3 | Build BuyerRequestView (section 6.3) |
| 4 | Compute the ETag. If it equals If-None-Match, return 304 with the ETag header and no body |
| 5 | Otherwise return 200 with the Result and the ETag header |

Unknown and revoked tokens both return 404 not\_found. 304 responses count against the rate limit, which is acceptable at one poll per 10 seconds.

**POST /api/uploads/sign** (BE-UP-01)

| Item | Specification |
| --- | --- |
| Checks first | Same-origin check (Origin header must match APP\_BASE\_URL), Content-Type must be application/json, body parsed by the SignRequest Zod union |
| kind request | Rate limit sign:\<ipHash> 30 per hour. No token needed. Path pending/\<uuid>.\<ext> |
| kind offer | Hash the token, load the offer, require not revoked, open and not expired. Rate limit sign:\<tokenHash> 20 per hour. Path offers/\<offer\_id>/\<uuid>.\<ext> |
| kind ops | operatorOrForbidden(), then the offer must exist. Path offers/\<offer\_id>/\<uuid>.\<ext> |
| 200 | Result with path, uploadToken, signedUrl |
| 400 | upload\_rejected (type not JPEG, PNG or WebP, or size over 2 MB) or validation |
| 403 | forbidden (kind ops without an operator session, or origin mismatch) |
| 404, 410 | not\_found, or expired and closed for offer tokens |
| 429 | rate\_limited |

```ts
// src/server/http.ts
import { env } from '@/server/env';
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  return origin !== null && origin === new URL(env.APP_BASE_URL).origin;
}
```

**GET /ops/export** (BE-RD-03, P1)

- operatorOrForbidden() first. A non-operator receives 403 and no data.
- Query: type is requests or metrics, includeSample is true or false (default false).
- Response: text/csv with charset utf-8, Content-Disposition attachment with the filename missing-part-\<type>-\<yyyymmdd>.csv, Cache-Control no-store.
- Phone numbers are not exported. The requests export has these columns: ref, created\_at, needed\_by, status, urgency, part\_text, part\_number, quantity, buyer\_area, first\_offer\_at, accepted\_at, received\_at, ttfc\_min, baseline\_min, mismatch\_count, is\_sample.
- **CSV injection defence:** any cell that begins with =, +, - or @ gets a leading apostrophe, and every cell is quoted with embedded quotes doubled. Supplier notes and part descriptions are free text typed by outsiders.

```ts
const Q = String.fromCharCode(34);
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return Q + s.split(Q).join(Q + Q) + Q;
}
```

**GET /api/health** (BE-PL-04, P1). No authentication. Runs one cheap read through the admin client and one Storage bucket lookup. Returns 200 with ok, db, storage and the short git commit, or 503. It returns no configuration values and no error text.

### 7.2 Server Actions

All actions are in src/server/actions, start with the use server directive, return a Result, and run inside the guarded() wrapper.

```ts
// src/server/actions/_wrap.ts
import 'server-only';
import { randomUUID } from 'node:crypto';
import { unstable_rethrow } from 'next/navigation';
import type { Result } from '@/lib/contracts';

export async function guarded<T>(name: string, fn: () => Promise<Result<T>>): Promise<Result<T>> {
  const reqId = randomUUID().slice(0, 8);
  const t0 = Date.now();
  try {
    const out = await fn();
    log({ level: out.ok ? 'info' : 'warn', action: name, reqId, ok: out.ok,
          code: out.ok ? undefined : out.code, ms: Date.now() - t0 });
    return out;
  } catch (e) {
    unstable_rethrow(e);          // lets redirect() and notFound() pass through
    log({ level: 'error', action: name, reqId, ok: false, code: 'internal', ms: Date.now() - t0 });
    return { ok: false, code: 'internal', message: 'Something went wrong', ref: reqId };
  }
}
```

| Action | Guard | Rate limit | Steps | Returns |
| --- | --- | --- | --- | --- |
| createRequestAction | Public | req:\<ipHash>, RATE\_LIMIT\_PER\_HOUR per hour | Honeypot check, Zod parse, blocked-category check, rate limit, verify photo (prefix pending/), service createRequest, redirect with replace to /r/\[token\]?new=1 | Failure only |
| submitOfferResponseAction | Offer token | None beyond the offer's own limits | Token format check, Zod parse, look up offer, verify photo (prefix offers/\<offerId>/), service call | state submitted or declined |
| acceptOfferAction | Request token | poll-style limit on the token | Look up request, service call | status ACCEPTED |
| markOutcomeAction | Request token | Same | Zod parse, service call | New status |
| cancelRequestAction | Request token | Same | Service call | status CANCELLED |
| signInAction | Public | Supabase Auth limits | signInWithPassword, then verify the role claim. A user without the operator role is signed out | Redirect |
| createOffersAction | Operator | None | Zod parse (1 to 5 ids), service createOffers | links\[\] shown once |
| enterManualOfferAction | Operator | None | Zod parse, verify photo, service call with actor operator | none |
| logEventAction | Operator | None | Zod parse (type allow-list), service call | none |
| setRequestStatusAction | Operator | None | Validate the target against allowedNext, service call | status |
| setOfferStatusAction, updateOfferMetaAction, setRequestSampleAction | Operator | None | Zod parse, service call | none |
| reissueLinkAction, revokeLinkAction | Operator | None | Service call. Reissue returns the URL once | url or none |

**Time handling.** The form sends neededByLocal and readyByLocal as local date-times such as 2026-12-14T18:00. The schema transforms them to UTC by appending +05:30 (India has no daylight saving time) and rejects values outside the allowed window (needed-by from 15 minutes to 30 days ahead, ready-by not in the past and at most 30 days ahead).

**Client IP.** On Vercel use the first value of x-forwarded-for, which the platform sets. On any other host do not trust that header without a known proxy in front.

**Request ownership.** Every buyer and supplier action first resolves the token to a row and then uses ids from that row. An id received from the client is used only to select among rows already tied to the token (for example, which confirmed offer to accept) and is verified in SQL by the request\_id match in accept\_offer.

### 7.3 Cross-site request protection

- Server Actions rely on the framework's origin check. Do not add custom actions that bypass it.
- Route Handlers that accept POST use sameOrigin() and require a JSON content type.
- No endpoint accepts a token in a query string, because query strings reach logs and referrers. Tokens live in the URL path of the page and in the x-request-token header of the poll call.

## 8. Security, privacy and scripts

### 8.1 Controls

| Threat | Control | Proof |
| --- | --- | --- |
| Token guessing | 256-bit random tokens, hashed, offer links expire after 24 hours, revoke and reissue exist | AC-001, unit test on newToken |
| Token enumeration | Identical not\_found for unknown, revoked and malformed tokens | Integration test comparing responses |
| Reading another party's data (IDOR) | Ids derived from the token row. SQL checks request\_id matches | Integration tests, AC-030 |
| Mass assignment | toPayload maps an explicit whitelist of fields and ignores everything else | Unit test with extra fields |
| SQL injection | Only parameterized RPC and PostgREST calls. No dynamic SQL in functions | Code review, lint rule against raw SQL strings |
| Service key misuse | One module imports it, and an ESLint no-restricted-imports rule bans importing db/admin outside services, views and uploads | CI lint |
| Secret exposure | Server-only env, marked sensitive in Vercel | Build grep for sb\_secret in the client bundle |
| Hostile uploads | Server-chosen path, type and size allow-list, magic-byte check, private bucket, rate limit | Upload tests |
| Spam and flooding | hit\_rate\_limit, honeypot, operator review before suppliers are contacted | Integration tests |
| Double submit and replay | Idempotency keys and the replay rule | Integration tests |
| CSV injection | csvCell | Unit test |
| PII in logs | Log whitelist of fields, no bodies, no messages | Log test |
| Dependency risk | Lockfile, npm audit in CI (warn), Next.js pinned to the latest patched 16.4.x, security releases checked before the demo | Release checklist |
| Operator takeover | Provisioned accounts, sign-ups disabled, strong passwords, optional TOTP MFA | Manual check |
| Misconfigured RLS or grants | Role-matrix pgTAP tests, Supabase advisors, privilege scan of pg\_proc | CI |

### 8.2 Secrets and keys

- Keys: the publishable key (browser-safe, used for operator auth and Realtime) and the secret key (server only). Legacy anon and service\_role JWT keys are not used.
- Storage: Vercel environment variables with the secret key marked sensitive, a gitignored .env.local for development, and a committed .env.example with names only.
- Rotation: create a new secret key in the Supabase project's API key settings, update the Vercel variable, redeploy, then delete the old key. Follow the current Supabase documentation for the exact steps. Rotate immediately if a key appears in a log, a screenshot or a commit.
- The secret key never appears in tests that print output, in screenshots, or in the demo.

### 8.3 Operator provisioning and seed data

```ts
// scripts/create-operator.ts (run on a developer machine only)
import { createClient } from '@supabase/supabase-js';

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false } });
const email = process.argv[2];
const password = process.env.OPERATOR_PASSWORD;   // never passed on the command line
if (!email || !password) throw new Error('usage: OPERATOR_PASSWORD=... create-operator <email>');
const { data, error } = await admin.auth.admin.createUser({
  email, password, email_confirm: true, app_metadata: { role: 'operator' },
});
if (error) throw error;
console.log('created operator', data.user.id);
```

In the project's Auth settings, turn off new user sign-ups so nobody else can create an account. app\_metadata can be changed only with the secret key, unlike user\_metadata, which is why the role lives there.

Seed data (supabase/seed.sql): 30 to 50 catalog parts and 10 to 15 suppliers, all with is\_sample true, loaded by supabase db reset locally and by an explicit one-time script against the hosted project. Real suppliers are added by the operator with consent.

### 8.4 Maintenance scripts

Each script defaults to a dry run, prints counts only, and requires the flag --confirm to change anything.

| Script | Purpose | Method |
| --- | --- | --- |
| purge-real-data.ts (BE-PR-01) | Delete real contact data and photos after the demo period | Collect photo paths from requests and offers where is\_sample is false, remove them through the Storage API in batches of 100, delete those requests (offers and events cascade), delete buyers with no requests, delete rate\_limits older than 1 day, set ip\_hash to null on requests older than 30 days |
| cleanup-orphans.ts (BE-UP-04) | Remove uploads that no row references | List objects under pending/ and offers/ older than 24 hours, skip any path referenced by requests.photo\_path or offers.photo\_path, remove the rest through the Storage API. Never SQL |
| import-evidence.ts (P1) | Load requests handled by hand before the app was ready | Read the evidence sheet (Frontend 12.2 columns), insert buyer, request and events with explicit timestamps through the service client, mark every row is\_sample when the source is simulated, set token\_revoked\_at so the imported rows have no live link, print a summary |

## 9. Observability and operations

### 9.1 Logging

```ts
// src/server/log.ts
export function log(entry: {
  level: 'info' | 'warn' | 'error'; action?: string; route?: string; reqId: string;
  actor?: 'buyer' | 'supplier' | 'operator' | 'system'; ok?: boolean; code?: string;
  pg?: string | null; ms?: number;
}) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...entry }));
}
```

Only these fields are ever logged. Request bodies, tokens, phone numbers, free text and database error messages are never logged. The reference ID shown to a user in an error banner is the reqId, so a support search is one string.

### 9.2 What to watch on demo day

- Vercel: function errors and duration per route.
- Supabase: API errors (especially 42501 and 429), database connections, Storage errors, Realtime connection count.
- In-app: the operator console's Live indicator.

### 9.3 Runbook

**Day before the demo**

1. Run the full CI suite against a clean local stack, then the role-matrix tests against the hosted project.
2. npm ls next shows 16.4.5 or later, and the Next.js blog has no newer security release.
3. Run supabase db dump against the hosted project and keep the file. Photos are not included in the dump.
4. Send one request through the whole flow on a phone using mobile data.
5. Confirm the project is active (free-tier projects can be paused after inactivity, so verify the current policy) and that sample data is loaded and labelled.
6. Mark all rehearsal requests as simulated.

**Incident playbook**

| Symptom | Likely cause | Check | Fix | Fallback |
| --- | --- | --- | --- | --- |
| Operator pages show a permission error (42501) | Missing grant or policy | Run the privilege matrix test | Re-apply the grants migration | Use the recorded demo |
| Console does not update live | Realtime auth or channel setting | Is the channel private, and does the realtime.messages policy exist? | Fix the policy | The 15-second refresh already runs |
| Photo upload fails | Bucket limits, signing, or the 429 limit | Storage logs, bucket settings, rate\_limits rows | Correct settings, delete the offending rate\_limits row | Operator enters the offer manually with a photo received on WhatsApp |
| Database unavailable | Project paused or provider issue | Supabase dashboard status | Restore or unpause | Recorded demo |
| A link reached the wrong person | Shared by mistake | Event log for that request | Revoke, then reissue the link | None needed |
| Rehearsal data pollutes the numbers | Requests not flagged | Metrics page with include sample on | set\_request\_sample | Include sample is off by default |
| Bad release | Regression | Vercel deployments list | Instant rollback to the previous deployment | Previous deployment |
| Security release announced | Framework advisory | nextjs.org/blog | Upgrade the patch version, run CI, redeploy | Keep the frozen build only if the advisory does not apply to features in use |

## 10. Testing

### 10.1 Layers

| Layer | Tool | Scope |
| --- | --- | --- |
| Database | pgTAP through supabase test db | Constraints, functions, state machine, privileges, metrics |
| Unit | Vitest | tokens, normalizer parity with SQL, csvCell, error mapping, schemas, time conversion, label builders |
| Integration | Vitest against the local Supabase stack | Services, actions, route handlers, view models, concurrency |
| Contract | Vitest with Zod schemas of the view models | Server output matches Frontend contracts |
| Security | Vitest and shell checks in CI | AC-001, AC-030, AC-060, upload abuse, bundle scan |

Every FR in the traceability tables has at least one automated test. The tests for AC-001, AC-030 and AC-060 are mandatory and block a release.

### 10.2 Database tests (pgTAP)

| Area | Cases |
| --- | --- |
| Constraints | confirmed\_needs\_fields rejects a confirmed offer with no photo. offers\_one\_accepted rejects a second accepted offer. The composite foreign key rejects an accepted\_offer\_id from another request. events\_type\_check rejects an unknown type. A token\_hash that is not 64 hex characters is rejected |
| State machine | Every row in request\_transitions is accepted for its actor. A set of illegal moves (NEW to ACCEPTED, CLOSED\_FITTED to SOURCING, CANCELLED to anything) raises illegal\_transition. An operator may perform buyer transitions. READY without an accepted offer raises no\_accepted\_offer |
| create\_request | One call writes buyer, request and event. A failing request insert (quantity 0) leaves no buyer row. A repeated idempotency key raises 23505 |
| create\_offers | More than 5 in one call raises max\_suppliers. More than 10 per request raises max\_suppliers. A duplicate supplier raises 23505. NEW becomes SOURCING. expires\_at is about 24 hours ahead |
| record\_offer\_response | A confirmation moves SOURCING to OFFER\_RECEIVED and sets first\_offer\_at once. A replay with the same key returns unchanged. A supplier response after expiry raises offer\_expired while an operator response succeeds. A closed offer raises offer\_closed. Declining the only confirmed offer returns the request to SOURCING. An amendment increments amended\_count and writes OFFER\_AMENDED |
| accept\_offer | The winner is accepted, other confirmed offers are not\_selected, requested ones are withdrawn. A second call raises request\_not\_acceptable |
| mark\_outcome | received, fitted and not\_fitted behave as in 4.2. not\_fitted without a reason raises reason\_required. After not\_fitted, accepted\_offer\_id is null, the old offer is withdrawn and mismatch\_count is 1 |
| cancel\_request | Open offers become withdrawn and closed\_at is set |
| Operator functions | log\_event rejects other types and a PHYSICAL\_CHECK without a boolean. replace\_token rotates and revokes as specified. set\_offer\_status handles the last-confirmed rule. set\_request\_sample writes a note |
| Rate limit | hit\_rate\_limit returns true up to the limit, false after, and true again in the next window |
| metrics\_summary | A fixture with known timestamps gives known medians and counts, and a non-operator gets forbidden (AC-050) |
| Privileges | For anon and for a signed-in non-operator, every table and every function in public denies access as the matrix in 5.6 says. A loop over pg\_proc proves no function is executable by anon (AC-060) |

A helper sets the role and JWT claims, for example with set\_config of request.jwt.claims from json\_build\_object and then set local role, as in SDD 10.2.

### 10.3 Integration tests

| Subject | Cases |
| --- | --- |
| createRequest | Happy path returns a token whose hash equals the stored hash. Honeypot rejects. Blocked word rejects. Over-limit returns rate\_limited. Replay with the same key returns a different token and the old one stops working |
| Uploads | An SVG, a 5 MB file, and a JPEG header on non-image content are rejected, and the object is deleted. A valid JPEG passes. A path outside the expected prefix is rejected |
| Supplier flow | Open, confirm with photo, amend, decline, expired, closed. A confirmation with no photo fails with a photoPath field error |
| Buyer flow | View model matches the schema. Accept, received, fitted. Not fitted reopens. Cancel before acceptance works and after acceptance fails |
| Operator flow | Every action returns forbidden without an operator session. createOffers returns links that open the supplier view |
| Concurrency | Two accept\_offer calls in parallel on different offers: exactly one succeeds. A supplier amendment racing an accept never leaves two accepted offers and never deadlocks |
| Polling | 200 then 304 with the same ETag. The ETag changes after an offer update. The thirteenth poll in a minute returns 429 |
| State parity | The rows read from request\_transitions equal the transition table in src/lib/states.ts |

### 10.4 Security checks

- **AC-001:** after running the flows, scan every text column of every table for any value that looks like a 43-character base64url token. None may be found.
- **AC-030:** serialize each supplier view and assert that no buyer plant name, contact name or phone appears.
- **Operator guard coverage:** enumerate the exports of src/server/actions/operator.ts and assert each returns forbidden for an anonymous caller.
- **Bundle scan:** after next build, search the client output for sb\_secret\_ and fail if found.
- **CSV:** cells beginning with =, +, - or @ are neutralized.
- **Logs:** run the main flows with logging captured and assert that no phone number, token or free text appears.

### 10.5 Test data

tests/factories.ts creates buyers, suppliers, requests and offers through the admin client, with an option to set any status and timestamp for metrics fixtures. All factory rows are is\_sample true.

## 11. DevOps and release

### 11.1 Workflow

- Trunk-based development with short pull requests. Each pull request cites a task ID.
- supabase migration new \<name> creates a file. supabase db reset applies everything and the seed locally. supabase gen types typescript --local writes the types file.
- supabase link --project-ref \<ref> then supabase db push applies migrations to the hosted project. Take a dump first (section 9.3).
- Migrations are forward-only. If a destructive change is ever needed, write the down script in advance and keep it beside the migration.

### 11.2 CI additions for the backend

```yaml
      - run: supabase start
      - run: supabase db lint --level warning      # flags may differ by CLI version
      - run: supabase test db
      - run: supabase gen types typescript --local > /tmp/types.ts && diff /tmp/types.ts src/lib/database.types.ts
      - run: npm run test:integration
      - run: npm run build && ! grep -r sb_secret_ .next/static
      - run: npm audit --audit-level=high || true   # report only
```

### 11.3 Supabase project settings

| Area | Setting |
| --- | --- |
| Auth | New user sign-ups off. Site URL set to APP\_BASE\_URL. Optional TOTP MFA |
| Data API | Only the public schema exposed. GraphQL not enabled |
| Realtime | Public channel access off, so every channel must be private |
| Storage | Bucket part-photos created by migration (private, 2 MB, JPEG, PNG and WebP) |
| Extensions | pg\_trgm in the extensions schema, nothing else added |
| Region | The closest available region to the people using the demo |
| Keys | Publishable key in the browser, secret key only on the server |

### 11.4 Environments

| Variable | Local | Hosted demo |
| --- | --- | --- |
| NEXT\_PUBLIC\_SUPABASE\_URL | http://127.0.0.1:54321 from supabase start | Project URL |
| NEXT\_PUBLIC\_SUPABASE\_PUBLISHABLE\_KEY | From supabase status | Project publishable key |
| SUPABASE\_SECRET\_KEY | From supabase status | Project secret key, marked sensitive |
| APP\_BASE\_URL | http://localhost:3000 | Production URL |
| RATE\_LIMIT\_SALT | Any 16 or more characters | Random value |
| RATE\_LIMIT\_PER\_HOUR | 10 (raise for tests) | 10 |
| DATA\_SOURCE | supabase or mock | supabase only |
| NEXT\_PUBLIC\_DEMO\_MODE | true | true |

### 11.5 Release and rollback

1. Feature freeze at the end of Day 3, as in the SDD plan. After that only fixes that cite an AC.
2. Run the full CI, then the privilege matrix against the hosted project.
3. Dump the database. Push migrations. Deploy to production. Run the day-before checklist in 9.3.
4. Tag the commit demo-v1.
5. Rollback: use Vercel's instant rollback to the previous deployment for application problems. For a database problem, restore from the dump taken before the push, or switch to the recorded demo.

## 12. Implementation plan

### 12.1 Backend tasks

These tasks are the backend share of the SDD tasks (T-numbers), not extra work. Estimates are working hours and are guesses to be re-estimated after Day 1.

| ID | Task | SDD tasks | Pri | Est (h) |
| --- | --- | --- | --- | --- |
| BT-01 | Migrations 0001 to 0004: types, helpers, tables with deltas, indexes, RLS and grants | T-002 | P0 | 3 |
| BT-02 | Core functions 0005: apply\_transition, hit\_rate\_limit, create\_request, create\_offers, record\_offer\_response, accept\_offer, mark\_outcome, cancel\_request | T-003 | P0 | 4 |
| BT-03 | Operator functions 0006, function privileges, metrics\_summary | T-003, T-004 | P0 | 3 |
| BT-04 | 0007 Realtime and storage, 0008 transition seed | T-004 | P0 | 1 |
| BT-05 | pgTAP suite (10.2) | T-005 | P0 | 3 |
| BT-06 | Server infrastructure: env, admin and session clients, tokens, errors, log, rate limit, guarded wrapper | T-006 | P0 | 2.5 |
| BT-07 | Upload service, sign route, verification | T-011 | P0 | 2 |
| BT-08 | Buyer and supplier views, poll route with ETag | T-030, T-040 | P0 | 3 |
| BT-09 | Services and buyer and supplier actions | T-010, T-031, T-041, T-042 | P0 | 3 |
| BT-10 | Operator views and actions, link and message building | T-020, T-021, T-022 | P0 | 3.5 |
| BT-11 | Metrics read model and CSV export route | T-050, T-051 | P0 and P1 | 2 |
| BT-12 | Scripts: create-operator, seed, purge, cleanup, import-evidence | T-007, T-008 | P0 and P1 | 2.5 |
| BT-13 | Integration and security tests (10.3, 10.4) | T-060 | P0 | 3 |
| BT-14 | Hosted project setup, CI additions, hygiene pass | T-009, T-061 | P0 | 2 |

Total about 37.5 hours. Together with the frontend work this will not match the SDD total exactly, because the estimates were made separately, so compare them after Day 1 and adjust the cut line.

### 12.2 Sequence

| Day | Backend work | Exit checkpoint |
| --- | --- | --- |
| 1 | BT-01, BT-02, BT-06, the create-operator part of BT-12, BT-14 (hosted project and deploy) | Migrations apply locally and on the hosted project. createRequest works end to end. The operator can sign in |
| 2 | BT-03, BT-04, BT-05, BT-07, BT-08 | A full loop works on staging: request, offers, supplier confirm with photo, buyer sees the offer. The privilege matrix passes |
| 3 | BT-09 (remaining), BT-10, BT-11, BT-13 | Two clean end-to-end runs. Feature freeze |
| 4 | Fixes, the rest of BT-12, the runbook rehearsal | demo-v1 tagged, dump taken |

### 12.3 Cut line

Drop in this order: /api/health, CSV export, import-evidence script, orphan cleanup script, poll rate limiting (keep the ETag), set\_request\_sample, set\_offer\_status. **Never cut:** RLS and grants with the matrix tests, token hashing, create\_request, create\_offers, record\_offer\_response, accept\_offer, mark\_outcome, upload verification, requireOperator, and the events log.

### 12.4 Definition of done for the backend

- All P0 BE requirements are implemented and have passing tests.
- supabase test db, integration tests and the security checks pass in CI.
- The privilege matrix passes against the hosted project.
- Types are generated and committed. No secret appears in the repository or the client bundle.
- The runbook day-before checklist has been done once.

## 13. Risks and open questions

### 13.1 Backend risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| A grant or policy is missing after the 2026 Data API default change | 42501 errors in the console | Explicit grants in 0004 and 0006, the privilege matrix test, and running it against the hosted project |
| Functions are executable by anon through the default PUBLIC privilege | Anyone could call a mutation | Revoke from public plus default-privilege change, and the pg\_proc scan test |
| Deadlocks between accept and respond | Intermittent failures under load | Lock order request then offer, and the concurrency test |
| Lost response on create leaves the buyer with no link | A stuck buyer | Idempotent replay rotates the token (ADR-9) |
| Signed upload URLs cannot be revoked individually | A leaked URL can upload one object for 2 hours | Server-chosen path, bucket limits, magic-byte verification, cleanup script |
| Orphaned uploads accumulate | Storage clutter and retained personal photos | cleanup-orphans script and the 30-day photo retention |
| Free-tier limits or project pausing | Demo database unavailable | Verify current limits, use the project daily, keep the dump and the recorded demo |
| Rate limiting blocks the demo network (many people behind one IP) | Legitimate requests rejected | RATE\_LIMIT\_PER\_HOUR can be raised through an environment variable, and a row in rate\_limits can be deleted |
| Framework security releases during build week | Vulnerable build | Pin the patched 16.4.x, check before the demo, avoid use cache and the image optimizer for user content |
| Operator guard forgotten in a new action | Privilege escalation | Coverage test over every operator action, and review checklist |
| Estimates are guesses | Unfinished backend | Cut line in 12.3, and re-estimate after Day 1 |

### 13.2 Open questions

1. Is one Supabase project for development and the demo acceptable, or should there be two?
2. Should the supplier whose offer is accepted see a Selected state instead of Closed? The frontend currently shows Closed to everyone.
3. Are 30 days for photos and IP hashes the right retention periods for your participants?
4. Is a cap of 10 suppliers per request right for the demo?
5. Should the operator receive an email when a request arrives (a database webhook could send it)? It is not in the demo scope.
6. Which region should the project use?
7. Do you want the Mark as simulated toggle in the demo, or will rehearsal requests be removed by the purge script instead?

## Appendix A. Traceability

| Requirement | Implemented in | Proof |
| --- | --- | --- |
| BE-DB-01, BE-DB-05 | 0004 policies and grants, function privileges in 0006 | Privilege matrix and pg\_proc scan (AC-060) |
| BE-DB-02 | Constraints and indexes in 0002 and 0003 | pgTAP constraints |
| BE-DB-03 | apply\_transition, request\_transitions | pgTAP state machine and TypeScript parity test |
| BE-DB-04 | Database clock, grants on events | pgTAP |
| BE-DB-06 | Function bodies | Concurrency integration test |
| BE-DB-07 | normalize\_part\_number and triggers | Unit and pgTAP (AC-012) |
| BE-AU-01 to BE-AU-05 | tokens.ts, replace\_token, session.ts, views | Unit, AC-001, AC-002, enumeration test |
| BE-LC-01 to BE-LC-09 | Sections 5.4 and 5.5 | pgTAP and integration tests |
| BE-UP-01 to BE-UP-04 | uploads.ts, bucket, cleanup script | Upload tests |
| BE-RD-01 to BE-RD-05 | views, poll route, metrics\_summary | Contract, integration, AC-030, AC-050 |
| BE-RT-01 | Realtime triggers and policy | Manual test and optional subscription test |
| BE-AB-01 to BE-AB-03 | hit\_rate\_limit, createRequestAction | Integration tests |
| BE-PL-01 to BE-PL-05 | Route configuration, errors.ts, log.ts, health route, generated types | Build checks, log test, CI |
| BE-PR-01 | purge-real-data script | Dry run, then a staging run |

## Appendix B. Verification notes

Platform facts used in this document and where they came from: the Supabase documentation on signed upload URLs (valid for 2 hours, no custom expiry), the Storage upload FAQ (policies checked when the URL is created, single URLs cannot be revoked, partial uploads cleaned up, never delete Storage data with SQL), the Supabase changelog on the Data API grant change (new tables not exposed by default, enforced on existing projects on 30 Oct 2026), the Supabase server-side auth guide for Next.js (proxy.ts, getClaims, publishable keys), the Supabase Realtime guidance on Broadcast and private channels, and the Next.js 16.4 line and its November 2026 security release. Re-verify each against current documentation before relying on it, because they change often.
