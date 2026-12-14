# The Missing Spare Part: SDD Spec and Technical Implementation Plan

*Version 0.1 | December 2026 | Derived from the PRD v0.1 | Stack: Next.js 16.4 (App Router) and Supabase. Version facts were checked against vendor documentation and release notes on 14 Dec 2026. Both products ship fixes monthly, so re-check versions on the day you install.*

## 0. How to use this document

This is the single source of truth for building the demo with spec-driven development (SDD). It has three layers: the what (section 4), the how (sections 5 to 12), and the when (section 13). Every requirement has an ID (FR- or NFR-), every task cites the IDs it satisfies (T-), and every test cites the acceptance criteria it proves (AC-).

**Precedence when things disagree:** constitution, then this spec, then plan, then tasks, then code. If code and spec disagree, one of them is wrong. Fix it in the same pull request.

**Assumptions:** a team of 3 (developer, field, pitch), 4 days, a single Next.js app, a single Supabase project (plus a local Supabase stack for development), deployment on Vercel. Change these in section 15 if they are wrong.

## 1. Scope and deltas from the PRD

**In scope:** PRD P0 and P1 features: buyer request form, operator console, supplier confirm page, buyer tracking page, event log and metrics, seed data, fuzzy part search, supplier ranking suggestion, offer comparison, CSV export.

**Out of scope:** payments, stock reservation, factory surplus listing, WhatsApp Business API automation, native apps, photo-based part recognition, multi-language UI (strings are kept in a dictionary so it can be added).

**Decisions made while writing this spec (deltas from the PRD):**

1. **Token links are stored as hashes.** The server generates the token, shows the link once, and stores only a SHA-256 hash. A database leak then does not expose live links. Lost links are reissued, not recovered.
2. **Buyer and supplier pages never talk to Supabase from the browser.** They are server-rendered and use a server-only data layer. Reason: these users are not Supabase users, and the Data API no longer exposes new tables by default (section 2).
3. **Realtime is for the operator console only.** Buyer and supplier pages poll every 10 seconds.
4. **Offer statuses grow from 5 to 7:** requested, confirmed, declined, no\_reply, accepted, not\_selected, withdrawn. Accepting an offer needs explicit states for the winner and the others.
5. **Photos use signed upload and download URLs** and never pass through the Next.js image optimizer.
6. **Part search is a Postgres function** using trigram matching, called from the server.

## 2. Technology baseline and version policy

| Component | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16.4.x, App Router | 16.4.5 (Active LTS) is the minimum: it contains the fixes released on 3 Nov 2026. Security releases are now scheduled monthly, so check for a newer patch when you install |
| React | The version bundled with Next.js 16 (React 19.x) | Do not pin React separately |
| Language | TypeScript, strict mode |  |
| Runtime | Node.js LTS that satisfies the engines field of the installed Next.js | Verify against the Next.js 16 upgrade guide |
| Database and auth | Supabase (Postgres, Auth, Storage, Realtime) | One project for the demo, local stack for development |
| Client libraries | @supabase/supabase-js and @supabase/ssr, latest |  |
| API keys | Publishable key (sb\_publishable\_...) and secret key (sb\_secret\_...) | Legacy anon and service\_role keys are not used |
| UI | Tailwind CSS and shadcn/ui components | Optional but quick; verify versions at install |
| Validation | Zod | Shared by forms, Server Actions and Route Handlers |
| Tests | Vitest (unit), Playwright (end to end), pgTAP via supabase test db (database) |  |
| Lint | ESLint and Prettier run directly | Do not rely on next lint, check the Next.js 16 upgrade guide |
| Hosting | Vercel | Preview deployment per pull request |

**Version facts that change the design**

1. **proxy.ts replaces middleware.ts in Next.js 16.** On Next.js 15 and earlier a proxy.ts file is never called. We use it only to refresh the operator session.
2. **Request APIs are async.** Always await cookies(), headers(), params and searchParams.
3. **Cache Components and the use cache directive** had cache-isolation security advisories in Nov 2026. This app does not need them. Leave Cache Components off, never use use cache, and keep every page dynamic.
4. **Image optimizer advisories** (a critical remote code execution issue in SVG processing in Oct 2026, and an SVG-filter bypass in Nov 2026). User uploads never go through next/image. Storage accepts only JPEG, PNG and WebP. Keep images.dangerouslyAllowSVG at false and keep remotePatterns narrow.
5. **Supabase Data API grants changed.** New tables in the public schema are not exposed to the Data API by default: this became the default for new projects on 30 May 2026 and was applied to existing projects on 30 Oct 2026. Every table needs explicit GRANT statements and Row Level Security (RLS). The service\_role role also needs explicit grants. A migration copied from an older project that contains alter default privileges ... grant ... to anon will silently re-open tables locally while production stays closed.
6. **Verify identity with getClaims().** It verifies the token signature. Never trust getSession() in server code, because it reads the cookie without revalidation. New projects use asymmetric JWT signing keys, so verification can run locally.
7. **Realtime:** Broadcast from the database is the recommended method, and postgres\_changes is discouraged for new applications. Private channels need RLS policies on realtime.messages and an authenticated session, so they suit the operator console only.
8. **pg\_graphql is off by default** since 18 May 2026. We use the REST Data API only and do not enable GraphQL.
9. **Next.js 16.3 and later write a version-matched AGENTS.md block** when next dev runs, so coding agents read the bundled docs. Commit AGENTS.md and keep our own rules outside the managed block.

## 3. SDD workflow

### 3.1 Principles

- The spec is the product. Code is a build artifact of the spec.
- Small vertical slices. Each slice has its own spec, plan and task list.
- Nothing is done until its acceptance criteria are proven by a test or a recorded manual check.
- Specs are updated when reality changes (converge step), not left to rot.

### 3.2 Artifacts and repository layout

```
repo/
  AGENTS.md                      # agent rules (Next.js managed block untouched)
  docs/constitution.md           # or .specify/memory/constitution.md with Spec Kit
  specs/
    000-foundation/              # schema, auth, tokens, storage, CI
    001-request-intake/
    002-ops-sourcing/
    003-supplier-confirmation/
    004-buyer-tracking/
    005-metrics-evidence/
      spec.md  plan.md  tasks.md  data-model.md  contracts/
  supabase/{config.toml,migrations/,seed.sql,tests/}
  src/{app,components,lib,server}
  e2e/
```

### 3.3 Lifecycle and gates

The stages match GitHub Spec Kit, which is optional. Its slash commands are prefixed /speckit. in most agents and /speckit- in some, so check the installed version. The folder layout above works with or without the tool.

| Stage | Output | Spec Kit command | Exit gate | Budget |
| --- | --- | --- | --- | --- |
| Constitution | constitution.md | constitution | All 3 people agree on the rules in 3.7 | 30 min, once |
| Specify | spec.md per slice | specify | Every story has acceptance criteria; no open P0 question | 20 min per slice |
| Clarify | Answers recorded in spec | clarify | Zero NEEDS CLARIFICATION on P0 | 15 min |
| Plan | plan.md, data-model.md, contracts | plan | Plan cites FR IDs and passes the constitution check | 30 min |
| Checklist | Requirements quality checklist | checklist | Optional gate for ambiguous slices | 10 min |
| Tasks | tasks.md | tasks | Every FR has a task; each task is 2 hours or less | 20 min |
| Analyze | Consistency report | analyze | No critical gaps between spec, plan and tasks | 10 min |
| Implement | Code and tests | implement | Task tests green; typecheck and lint clean | Bulk of time |
| Converge | Spec updated to match code | converge | Spec equals behaviour | End of each day |

### 3.4 Compressed 4-day cadence

- **Day 1 morning:** constitution, then specify, clarify and plan for all slices. Use sections 4 to 12 of this document as the starting spec and plan so this takes under 2 hours.
- **Every day ends with converge,** a 15-minute pass that updates the spec to match what was built and logs open questions.
- **Feature freeze** at the end of Day 3. Day 4 is bug fixes and rehearsal only.

### 3.5 Definition of Ready and Done

**A task is ready when** it cites at least one FR, names its files, and has a test or check defined.

**A task is done when** code and tests are merged; typecheck, lint and tests pass in CI; the AC it cites is checked off in the traceability table (section 14); and no secret or token appears in logs or the client bundle.

### 3.6 Traceability conventions

- IDs: FR-nnn (functional), NFR-nnn (non-functional), AC-nnn (acceptance), T-nnn (task), ADR-n (decision).
- Commit messages: conventional commits with the task ID, for example feat(intake): create request action (T-021).
- Test names include the AC ID, for example AC-012 buyer sees only own request.

### 3.7 Constitution (draft, adopt on Day 1)

1. **Spec first.** No code without an FR and an AC.
2. **Closed by default.** No grants to anon. RLS on every table. The secret key is server-only.
3. **Server-only data access for token flows.** Browser code never queries the database for buyers or suppliers.
4. **Evidence integrity.** All timestamps come from the database clock. The events table is append-only. Sample data is flagged and visibly labelled.
5. **Simplicity.** The fewest moving parts that satisfy the spec. A new dependency needs an ADR.
6. **Test the contract.** Every AC has a test. Database access rules are tested with a role matrix.
7. **Stay patched.** Run the latest patched Next.js 16.4.x. Check for security releases before the demo.
8. **No PII in logs,** no tokens in logs, no secrets in the repository.
9. **Small changes.** Tasks of 2 hours or less, pull requests of 400 changed lines or fewer where possible.
10. **Mobile-first and accessible** (see NFR-001 and NFR-003).

### 3.8 Feature spec template

Each spec.md uses: Summary; User stories with priority; Acceptance scenarios (Given, When, Then); Functional requirements; Key entities; Edge cases; Success criteria; Out of scope; Open questions marked NEEDS CLARIFICATION.

### 3.9 Rules for AI coding agents

**Agents may:** write code under src/ and tests; create new migrations; update specs to match built behaviour (converge) with a note in the pull request.

**Agents must:** read the relevant spec.md, plan.md and the AGENTS.md block before coding; run typecheck, lint and tests before marking a task done; keep changes inside the task's files.

**Agents must not:** edit a migration that has been applied (add a new one); add grants to anon; put the secret key in client code or in a NEXT\_PUBLIC\_ variable; use use cache; send user photos through next/image; log tokens or phone numbers; invent requirements.

### 3.10 Change control

A change to a P0 FR needs agreement from all 3 people and an update to spec, plan and tasks in one pull request. P1 and P2 changes need the owner's approval. After feature freeze, only bug fixes that cite an AC are allowed.

## 4. Requirements

### 4.1 Functional requirements

| ID | Pri | Requirement |
| --- | --- | --- |
| FR-001 | P0 | Tokens: the server generates 32 random bytes encoded as base64url, stores only the SHA-256 hash, shows the link once, and supports reissue (rotation) |
| FR-002 | P0 | Operator sign-in with Supabase Auth. Access to /ops requires app\_metadata.role equal to operator. Operators are provisioned by an admin script, never by sign-up |
| FR-010 | P0 | Request form with fields: plant name, contact name, phone, area, part description, manufacturer, part number, quantity, needed-by, machine reference (optional), photo (optional if part number given), urgency. Part number or photo is required. Quantity is at least 1. Needed-by is in the future |
| FR-011 | P0 | Excluded safety-critical categories are blocked with a clear message (category dropdown plus keyword check) |
| FR-012 | P0 | The original part number text is stored along with a normalized key (Appendix B of the PRD): uppercase, strip spaces, hyphens, slashes and dots; never drop prefixes or suffixes |
| FR-013 | P1 | Catalog autocomplete from a trigram search function |
| FR-014 | P0 | Photo upload: JPEG, PNG or WebP up to 2 MB, compressed in the browser to about 1 MB, uploaded to a private bucket through a signed upload URL |
| FR-015 | P0 | Creating a request sets status NEW, writes event REQUEST\_CREATED, and returns the tracking link |
| FR-016 | P0 | Abuse control on request creation: honeypot field and a per-IP-hash limit (default 10 requests per hour) |
| FR-020 | P0 | Operator queue sorted by urgency then needed-by, showing age and status, updating live through Realtime Broadcast |
| FR-021 | P0 | Request detail with supplier selection, up to 5 suppliers. The ranking suggestion (P1) pre-selects but never sends |
| FR-022 | P0 | Creating offers generates a token per supplier and returns a wa.me link with prefilled text. A human taps send |
| FR-023 | P0 | Manual offer entry and manual event logging for phone steps |
| FR-024 | P0 | Operator can set NO\_SUPPLY, READY, CANCELLED and outcome values, following the state machine |
| FR-025 | P0 | Operator can reissue or revoke any buyer or supplier link |
| FR-026 | P1 | Operator notes on a request |
| FR-030 | P0 | Supplier page by token shows part, quantity, needed-by and area only. It never shows buyer name, phone or plant |
| FR-031 | P0 | Supplier answers Have or Do not have. Have requires condition, quantity, price, ready-by, delivery mode and a photo of the actual item. Without a photo the offer cannot become confirmed |
| FR-032 | P0 | A supplier can amend a response until the buyer accepts. Each amendment writes an event with the previous values |
| FR-033 | P0 | After closure or expiry the supplier page shows a closed message and no other supplier's data |
| FR-040 | P0 | Buyer tracking page by token shows a timeline and confirmed offers only, refreshing every 10 seconds |
| FR-041 | P0 | Accepting an offer is one transaction: offer becomes accepted, other confirmed offers become not\_selected, request becomes ACCEPTED, event written |
| FR-042 | P0 | Buyer marks Received, then Fitted or Not fitted with a reason. Not fitted writes the reason and reopens the request to SOURCING |
| FR-043 | P0 | Buyer can cancel before acceptance |
| FR-044 | P1 | Offer comparison view with price, ready-by and distance bucket |
| FR-050 | P0 | Metrics views for the definitions in PRD section 15, computed from the events table |
| FR-051 | P1 | Operator can export request timelines and the metrics summary as CSV |
| FR-052 | P0 | Rows flagged is\_sample are labelled SAMPLE everywhere they are shown, and a banner shows in demo mode |

### 4.2 Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-001 | Mobile-first, usable at 360 px width. Target (to be measured with Lighthouse): p75 LCP under 2.5 s on a mid-range phone over 4G for /new and /s/\[token\] |
| NFR-002 | Security: no grants to anon, RLS on every table, secret key only in server code, no secrets in the repository |
| NFR-003 | Accessibility: WCAG 2.2 AA for forms (labels, contrast, focus order, error messages) |
| NFR-004 | Reliability: a recorded fallback demo and seeded sample requests exist before demo day |
| NFR-005 | Privacy: collect the minimum, label what is stored, provide a deletion script for real contact data |
| NFR-006 | Observability: structured server logs with a request ID and no PII or tokens |
| NFR-007 | Polling cost: at most one request per 10 seconds per open page, paused when the tab is hidden |
| NFR-008 | UI strings live in one dictionary file so Hindi or Marathi can be added later |
| NFR-009 | Idempotency: create-request and submit-offer accept a client-generated idempotency key, so a retry on a flaky network does not duplicate rows |

### 4.3 Acceptance criteria (P0)

| ID | FR | Given, When, Then |
| --- | --- | --- |
| AC-001 | FR-001 | Given a created request, when the database is inspected, then no raw token exists in any table and each token column holds a 64-character hex hash |
| AC-002 | FR-002 | Given a signed-in user without the operator role, when they open /ops, then they are redirected to the sign-in page and no data is returned |
| AC-010 | FR-010 | Given the request form, when part number and photo are both empty, then submission is blocked with a field error |
| AC-011 | FR-011 | Given a part description in an excluded category, when submitted, then no request is created and a message explains why |
| AC-012 | FR-012 | Given part number 6205-2RS, when saved, then the original is stored as typed and the normalized key is 62052RS; 6205 2Z normalizes to 62052Z, which differs |
| AC-014 | FR-014 | Given a 5 MB or SVG file, when selected, then it is rejected client-side and server-side |
| AC-015 | FR-015 | Given a valid submission, when it succeeds, then the buyer is shown a tracking link and an operator queue row appears within 5 seconds |
| AC-022 | FR-022 | Given 3 selected suppliers, when Send is pressed, then 3 offers in state requested exist and 3 wa.me links contain the supplier link |
| AC-030 | FR-030 | Given a valid supplier token, when the page loads, then the HTML contains no buyer name, phone or plant name |
| AC-031 | FR-031 | Given Have it without a photo, when submitted, then the offer stays requested and the form shows an error |
| AC-040 | FR-040 | Given an offer confirmed in the operator console, when the buyer page is open, then the offer appears within 15 seconds |
| AC-041 | FR-041 | Given two confirmed offers, when the buyer accepts one, then exactly one offer is accepted, the other is not\_selected, and the request is ACCEPTED |
| AC-042 | FR-042 | Given a received part, when the buyer marks Not fitted with a reason, then the request returns to SOURCING and the reason is stored |
| AC-050 | FR-050 | Given a completed test request, when the metrics view is queried, then TTFC equals the difference between request creation and the first confirmed offer timestamps |
| AC-060 | NFR-002 | Given the anon and authenticated roles, when each reads and writes every public table through the Data API, then anon gets no access and authenticated non-operators get no rows |

## 5. Architecture

### 5.1 System context

1. **Buyer browser** opens /new and /r/\[token\]. It talks only to the Next.js server.
2. **Supplier browser** opens /s/\[token\]. It talks only to the Next.js server.
3. **Operator browser** opens /ops. It signs in with Supabase Auth and may subscribe to a private Realtime channel.
4. **Next.js server (Vercel)** holds the secret key, validates tokens, runs Server Actions and Route Handlers, and serves pages.
5. **Supabase** provides Postgres, Auth, Storage and Realtime.
6. **WhatsApp** is used through wa.me links opened by the operator. There is no server integration.

### 5.2 Route map

| Route | Actor | Rendering | Data access |
| --- | --- | --- | --- |
| /new | Buyer | Dynamic, form | Server Action create\_request; signed upload URL action |
| /r/\[token\] | Buyer | Dynamic, server-rendered, client poll | Server data layer by token hash |
| /s/\[token\] | Supplier | Dynamic, server-rendered | Server data layer by token hash |
| /ops, /ops/\[id\] | Operator | Dynamic, authenticated | Supabase server client with the operator session and RLS; Realtime on the client |
| /ops/metrics | Operator | Dynamic | SQL views through the operator session |
| /api/poll/request | Buyer | Route Handler, no-store | Token lookup, returns the same view model as the page |
| /api/uploads/sign | Buyer, Supplier | Route Handler | Validates token or idempotency key, returns a signed upload URL |

### 5.3 Rendering and caching policy

- All pages are dynamic. No use cache, no Cache Components, no static generation for data pages.
- Responses for token pages and the poll endpoint send Cache-Control: no-store.
- Pages carry Referrer-Policy: no-referrer so tokens in URLs are not leaked, and X-Robots-Tag: noindex.

### 5.4 Access model

| Actor | Identity | How they reach data | Database role |
| --- | --- | --- | --- |
| Buyer | Possession of a tracking token | Server data layer, token hash lookup | secret key (service\_role) on the server only |
| Supplier | Possession of an offer token | Server data layer, token hash lookup | secret key on the server only |
| Operator | Supabase Auth user with app\_metadata.role = operator | Supabase server client with the user session, RLS enforced | authenticated |
| Anyone else | none | Nothing | anon has no grants |

### 5.5 Data access layer rule

All secret-key access lives in src/server/db/, every file starting with import 'server-only'. Each function takes a validated token or an operator context and returns a narrow view model (never a raw row). No other code imports the secret-key client. Because the secret key bypasses RLS, authorization logic lives in these functions and is covered by tests (section 10).

### 5.6 Realtime

Only the operator console subscribes. Database triggers call realtime.broadcast\_changes on a topic such as ops:queue. The channel is private. A policy on realtime.messages allows only operators to receive. Buyer and supplier pages poll.

### 5.7 Storage

One private bucket, part-photos, with a 2 MB limit and allowed MIME types set to JPEG, PNG and WebP. The server issues signed upload URLs for paths requests/\<request\_id>/... and offers/\<offer\_id>/... after validating the token. Downloads use short-lived signed URLs created on the server. Photos are shown with a plain img element, never next/image.

### 5.8 Notifications

No automated sending. The operator console builds wa.me links of the form https://wa.me/\<phone>?text=\<url-encoded message> using the templates in the PRD (Appendix A). Phone numbers are stored in E.164 format without the plus sign for the link.

### 5.9 Architecture decisions

| ADR | Decision | Alternatives | Why |
| --- | --- | --- | --- |
| ADR-1 | Server-only data layer with the secret key for token flows | SECURITY DEFINER RPC functions callable by anon | Keeps anon fully closed and keeps logic in testable TypeScript. Trade-off: authorization is in code, so tests must cover it |
| ADR-2 | Store token hashes | Store raw tokens | A database leak does not expose live links |
| ADR-3 | Poll for buyer and supplier pages | Anonymous sign-in plus Realtime | Simpler and enough for a 10-second refresh |
| ADR-4 | No Cache Components | Enable for speed | Not needed here and recent advisories concern cache isolation |
| ADR-5 | wa.me deep links | WhatsApp Business API | API onboarding is unlikely to finish in 4 days and is not needed to prove the workflow |
| ADR-6 | One Next.js app, no separate API service | Separate backend | Fewer moving parts for 4 days |

## 6. Data design

### 6.1 Conventions

- Migrations live in supabase/migrations. Create them with supabase migration new, apply locally with supabase db reset, and push to the demo project with supabase db push. Never edit an applied migration.
- uuid primary keys with gen\_random\_uuid(), timestamptz everywhere, enums for fixed state sets. All timestamps use the database clock.
- Every function sets search\_path to empty and uses schema-qualified names.
- Every table has RLS enabled, explicit grants, and indexes on foreign keys and policy columns.
- Functions that must not be public revoke execute from public, anon and authenticated, and grant it to service\_role only. Postgres grants execute to PUBLIC by default, so the revoke is required.
- Invented seed rows have is\_sample = true.

### 6.2 Migration files

| File | Contents |
| --- | --- |
| 0001\_types.sql | Extensions and enums |
| 0002\_tables.sql | Tables and constraints |
| 0003\_indexes.sql | Indexes including trigram indexes |
| 0004\_rls\_grants.sql | is\_operator(), RLS policies, explicit grants |
| 0005\_functions.sql | normalize\_part\_number, search\_parts, create\_offers, record\_offer\_response, accept\_offer, mark\_outcome |
| 0006\_realtime.sql | Broadcast triggers and realtime.messages policy |
| 0007\_storage.sql | part-photos bucket and operator read policy |
| 0008\_views.sql | Metrics views |

### 6.3 Extensions and types (0001)

```sql
create extension if not exists pg_trgm with schema extensions;

create type public.supplier_type as enum ('dealer', 'repair_shop', 'factory');
create type public.urgency as enum ('now', 'today', 'this_week');
create type public.request_status as enum (
  'NEW', 'SOURCING', 'OFFER_RECEIVED', 'ACCEPTED', 'READY', 'RECEIVED',
  'CLOSED_FITTED', 'CLOSED_MISMATCH', 'NO_SUPPLY', 'CANCELLED');
create type public.offer_status as enum (
  'requested', 'confirmed', 'declined', 'no_reply', 'accepted', 'not_selected', 'withdrawn');
create type public.offer_condition as enum ('new_sealed', 'new_open', 'refurbished');
create type public.delivery_mode as enum ('pickup', 'delivery');
create type public.event_actor as enum ('buyer', 'supplier', 'operator', 'system');
```

### 6.4 Tables (0002)

```sql
create table public.buyers (
  id uuid primary key default gen_random_uuid(),
  plant_name text not null check (char_length(plant_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  phone text not null check (phone ~ '^[0-9]{10,15}$'),
  area text not null check (char_length(area) between 2 and 80),
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type public.supplier_type not null,
  contact_name text,
  phone text not null check (phone ~ '^[0-9]{10,15}$'),
  area text not null,
  categories text[] not null default '{}',
  brands text[] not null default '{}',
  verified_at timestamptz,
  verification_note text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.catalog_parts (
  id uuid primary key default gen_random_uuid(),
  manufacturer text not null,
  part_number text not null,
  part_number_norm text not null,
  description text not null,
  category text not null,
  specs jsonb not null default '{}'::jsonb,
  is_sample boolean not null default true,
  unique (manufacturer, part_number_norm)
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  idempotency_key uuid unique,
  buyer_id uuid not null references public.buyers (id),
  part_text text not null check (char_length(part_text) between 3 and 300),
  manufacturer text,
  part_number text,
  part_number_norm text,
  quantity integer not null check (quantity >= 1),
  needed_by timestamptz not null,
  machine_ref text,
  photo_path text,
  urgency public.urgency not null,
  category text,
  status public.request_status not null default 'NEW',
  accepted_offer_id uuid,
  buyer_baseline_minutes integer check (buyer_baseline_minutes >= 0),
  outcome_reason text,
  mismatch_count integer not null default 0,
  ip_hash text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  first_offer_at timestamptz,
  accepted_at timestamptz,
  ready_at timestamptz,
  received_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint part_or_photo check (part_number is not null or photo_path is not null)
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  request_id uuid not null references public.requests (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id),
  status public.offer_status not null default 'requested',
  condition public.offer_condition,
  part_number_confirmed text,
  quantity_available integer check (quantity_available >= 0),
  unit_price_inr numeric(12, 2) check (unit_price_inr >= 0),
  delivery_mode public.delivery_mode,
  ready_by timestamptz,
  photo_path text,
  distance_bucket text not null default 'unknown'
    check (distance_bucket in ('under_5km', '5_15km', 'over_15km', 'unknown')),
  notes text,
  requested_at timestamptz not null default now(),
  responded_at timestamptz,
  amended_count integer not null default 0,
  expires_at timestamptz not null,
  unique (request_id, supplier_id),
  constraint confirmed_needs_fields check (
    status not in ('confirmed', 'accepted') or (
      condition is not null and quantity_available > 0 and unit_price_inr is not null
      and ready_by is not null and delivery_mode is not null and photo_path is not null))
);

alter table public.requests
  add constraint requests_accepted_offer_fk
  foreign key (accepted_offer_id) references public.offers (id);

create table public.events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.requests (id) on delete cascade,
  offer_id uuid references public.offers (id) on delete set null,
  type text not null,
  actor public.event_actor not null,
  payload jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
```

The confirmed\_needs\_fields constraint enforces FR-031 in the database: an offer cannot be confirmed without a photo, however the application behaves.

### 6.5 Indexes (0003)

```sql
create index requests_queue_idx on public.requests (status, needed_by);
create index requests_buyer_idx on public.requests (buyer_id);
create index requests_ip_idx on public.requests (ip_hash, created_at);
create index offers_request_idx on public.offers (request_id);
create index offers_supplier_idx on public.offers (supplier_id);
create index events_request_idx on public.events (request_id, at);
create index catalog_pn_trgm on public.catalog_parts using gin (part_number_norm extensions.gin_trgm_ops);
create index catalog_desc_trgm on public.catalog_parts using gin (description extensions.gin_trgm_ops);
```

### 6.6 Operator role, RLS and grants (0004)

The operator role is read from app\_metadata in the JWT. Do not use user\_metadata, which users can edit themselves.

```sql
create or replace function public.is_operator()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'operator'
$$;

alter table public.buyers enable row level security;
alter table public.suppliers enable row level security;
alter table public.catalog_parts enable row level security;
alter table public.requests enable row level security;
alter table public.offers enable row level security;
alter table public.events enable row level security;

create policy ops_all on public.buyers for all to authenticated
  using ((select public.is_operator())) with check ((select public.is_operator()));
create policy ops_all on public.suppliers for all to authenticated
  using ((select public.is_operator())) with check ((select public.is_operator()));
create policy ops_all on public.catalog_parts for all to authenticated
  using ((select public.is_operator())) with check ((select public.is_operator()));
create policy ops_all on public.requests for all to authenticated
  using ((select public.is_operator())) with check ((select public.is_operator()));
create policy ops_all on public.offers for all to authenticated
  using ((select public.is_operator())) with check ((select public.is_operator()));
create policy ops_read on public.events for select to authenticated
  using ((select public.is_operator()));
create policy ops_insert on public.events for insert to authenticated
  with check ((select public.is_operator()));

-- Explicit grants. anon gets nothing. events is append-only (no update, no delete).
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete
  on public.buyers, public.suppliers, public.catalog_parts, public.requests, public.offers
  to authenticated, service_role;
grant select, insert on public.events to authenticated, service_role;
```

The secret key maps to service\_role, which bypasses RLS but still needs the grants above since the 2026 default change.

### 6.7 Functions (0005)

```sql
create or replace function public.normalize_part_number(p text)
returns text language sql immutable set search_path = ''
as $$ select upper(regexp_replace(coalesce(p, ''), '[ ./-]', '', 'g')) $$;

create or replace function public.search_parts(q text, max_rows integer default 8)
returns table (id uuid, manufacturer text, part_number text, description text,
               category text, score real)
language sql stable set search_path = ''
as $$
  select c.id, c.manufacturer, c.part_number, c.description, c.category,
         greatest(extensions.similarity(c.part_number_norm, public.normalize_part_number(q)),
                  extensions.similarity(c.description, q)) as score
  from public.catalog_parts c
  where c.part_number_norm operator(extensions.%) public.normalize_part_number(q)
     or c.description operator(extensions.%) q
  order by score desc
  limit max_rows
$$;

create or replace function public.accept_offer(p_request_id uuid, p_offer_id uuid)
returns void language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.requests
    where id = p_request_id and status in ('SOURCING', 'OFFER_RECEIVED') for update;
  if not found then raise exception 'request_not_acceptable'; end if;

  update public.offers set status = 'accepted'
    where id = p_offer_id and request_id = p_request_id and status = 'confirmed';
  if not found then raise exception 'offer_not_confirmed'; end if;

  update public.offers set status = 'not_selected'
    where request_id = p_request_id and id <> p_offer_id and status = 'confirmed';
  update public.offers set status = 'withdrawn'
    where request_id = p_request_id and id <> p_offer_id and status = 'requested';

  update public.requests
    set status = 'ACCEPTED', accepted_offer_id = p_offer_id,
        accepted_at = now(), updated_at = now()
    where id = p_request_id;

  insert into public.events (request_id, offer_id, type, actor)
    values (p_request_id, p_offer_id, 'OFFER_ACCEPTED', 'buyer');
end $$;

revoke execute on function public.accept_offer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_offer(uuid, uuid) to service_role;
```

```sql
create or replace function public.record_offer_response(
  p_offer_id uuid, p_decision text, p_condition public.offer_condition,
  p_part_number text, p_qty integer, p_price numeric, p_mode public.delivery_mode,
  p_ready_by timestamptz, p_photo_path text, p_notes text)
returns void language plpgsql set search_path = ''
as $$
declare
  v_req uuid;
  v_status public.offer_status;
begin
  select request_id, status into v_req, v_status
    from public.offers where id = p_offer_id for update;
  if v_req is null then raise exception 'offer_not_found'; end if;
  if v_status in ('accepted', 'not_selected', 'withdrawn') then
    raise exception 'offer_closed';
  end if;

  if p_decision = 'decline' then
    update public.offers set status = 'declined', responded_at = now() where id = p_offer_id;
    insert into public.events (request_id, offer_id, type, actor)
      values (v_req, p_offer_id, 'OFFER_DECLINED', 'supplier');
    return;
  end if;

  update public.offers set
    status = 'confirmed', condition = p_condition, part_number_confirmed = p_part_number,
    quantity_available = p_qty, unit_price_inr = p_price, delivery_mode = p_mode,
    ready_by = p_ready_by, photo_path = p_photo_path, notes = p_notes,
    responded_at = coalesce(responded_at, now()),
    amended_count = amended_count + case when v_status = 'confirmed' then 1 else 0 end
    where id = p_offer_id;

  update public.requests set
    first_offer_at = coalesce(first_offer_at, now()),
    status = case when status in ('NEW', 'SOURCING')
                  then 'OFFER_RECEIVED'::public.request_status else status end,
    updated_at = now()
    where id = v_req;

  insert into public.events (request_id, offer_id, type, actor, payload)
    values (v_req, p_offer_id,
            case when v_status = 'confirmed' then 'OFFER_AMENDED' else 'OFFER_CONFIRMED' end,
            'supplier',
            jsonb_build_object('qty', p_qty, 'price', p_price, 'ready_by', p_ready_by));
end $$;

revoke execute on function public.record_offer_response(
  uuid, text, public.offer_condition, text, integer, numeric, public.delivery_mode,
  timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.record_offer_response(
  uuid, text, public.offer_condition, text, integer, numeric, public.delivery_mode,
  timestamptz, text, text) to service_role;
```

Three more functions follow the same pattern: lock the row, validate the transition against the state machine, update, write an event, and grant execute to service\_role only.

| Function | Purpose | Key rules |
| --- | --- | --- |
| create\_offers(request\_id, supplier\_ids\[\], token\_hashes\[\], expires\_at) | Operator sends to suppliers | At most 5 per request; request moves NEW to SOURCING; one OFFER\_REQUESTED event each |
| mark\_outcome(request\_id, outcome, reason) | Buyer received, fitted or not fitted | Fitted sets CLOSED\_FITTED; not fitted sets mismatch\_count + 1, stores the reason and returns to SOURCING |
| set\_request\_status(request\_id, status) | Operator transitions | Only moves allowed by the state machine in PRD section 7 |

### 6.8 Realtime and storage (0006, 0007)

The trigger sends only identifiers, never personal data. The console then refetches through its own RLS-protected session.

```sql
create or replace function public.broadcast_ops_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send(
    payload => jsonb_build_object('table', tg_table_name, 'id', new.id, 'op', tg_op),
    event => 'change', topic => 'ops:queue', private => true);
  return new;
end $$;

create trigger requests_broadcast after insert or update on public.requests
  for each row execute function public.broadcast_ops_change();
create trigger offers_broadcast after insert or update on public.offers
  for each row execute function public.broadcast_ops_change();

create policy ops_receive on realtime.messages for select to authenticated
  using (realtime.topic() = 'ops:queue'
         and realtime.messages.extension in ('broadcast')
         and (select public.is_operator()));
```

In Realtime Settings, turn off public access so every channel must be private.

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('part-photos', 'part-photos', false, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy ops_read_photos on storage.objects for select to authenticated
  using (bucket_id = 'part-photos' and (select public.is_operator()));
```

### 6.9 Metrics views (0008)

```sql
create or replace view public.request_metrics with (security_invoker = true) as
select r.id, r.created_at, r.status, r.is_sample, r.buyer_baseline_minutes,
       extract(epoch from (r.first_offer_at - r.created_at)) / 60 as ttfc_min,
       extract(epoch from (r.accepted_at - r.created_at)) / 60 as time_to_accept_min,
       extract(epoch from (r.received_at - r.created_at)) / 60 as time_to_receipt_min,
       (r.received_at is not null and r.received_at <= r.needed_by) as on_time
from public.requests r;

create or replace view public.supplier_stats with (security_invoker = true) as
select o.supplier_id,
       count(*) as offers_sent,
       count(*) filter (where o.status in ('confirmed', 'accepted', 'not_selected')) as confirmed,
       avg(extract(epoch from (o.responded_at - o.requested_at)) / 60) as avg_response_min
from public.offers o
group by o.supplier_id;
```

The security\_invoker option makes the views respect the caller's RLS, so only operators see rows. Confirmation accuracy and technical acceptance are computed from OFFER\_ACCEPTED, mark\_outcome events and a manual physical-check event (type PHYSICAL\_CHECK, payload matches true or false) that the operator logs on pickup.

### 6.10 Clarifications to the PRD

- **CLOSED\_MISMATCH** is set by the operator only when a mismatched request is abandoned. The buyer action Not fitted moves the request directly back to SOURCING.
- **FR-010 gains one optional field:** the buyer's usual time to source this part, in minutes. It is stored as buyer\_baseline\_minutes and feeds the baseline metric. Update FR-010 at the next converge.
- **FR-032:** earlier values of an amended offer remain in the earlier OFFER\_CONFIRMED or OFFER\_AMENDED event.
- **Distance bucket** is set by the operator on each offer, because distance depends on the buyer and supplier pair.

### 6.11 Operator provisioning and seed data

- scripts/create-operator.ts uses the Supabase Admin API with the secret key: auth.admin.createUser with email, password and app\_metadata set to role operator. Run it from a developer machine only.
- supabase/seed.sql loads 30 to 50 catalog parts and 10 to 15 suppliers, all with is\_sample = true. Real suppliers are entered through the operator console with their consent and is\_sample = false.
- A cleanup script deletes pending/ photos older than 24 hours that no request references.

## 7. Server layer

### 7.1 Source layout

```
src/
  app/
    new/page.tsx            r/[token]/page.tsx      s/[token]/page.tsx
    ops/(auth)/login/page.tsx
    ops/page.tsx            ops/[id]/page.tsx       ops/metrics/page.tsx
    api/poll/request/route.ts     api/uploads/sign/route.ts
  components/               # UI only, no data access
  lib/
    supabase/{client.ts,server.ts,proxy.ts}   # operator session clients
    schemas.ts  states.ts  strings.ts  whatsapp.ts  part-number.ts
  server/
    tokens.ts  ip.ts  result.ts
    db/{admin.ts,requests.ts,offers.ts,storage.ts,metrics.ts}   # server-only
    actions/{buyer.ts,supplier.ts,operator.ts}
proxy.ts                    # root, refreshes operator session
```

### 7.2 Tokens and clients

```ts
// src/server/tokens.ts
import 'server-only';
import { randomBytes, createHash } from 'node:crypto';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
export function newToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}
```

```ts
// src/server/db/admin.ts (the only place the secret key is read)
import 'server-only';
import { createClient } from '@supabase/supabase-js';

export const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
```

The operator clients follow the current Supabase SSR guide: a browser client and a server client from @supabase/ssr built with the publishable key, plus a root proxy.ts that refreshes the session. Create a new server client per request.

```ts
// proxy.ts (project root, Next.js 16)
import { type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/proxy';

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}
export const config = { matcher: ['/ops/:path*'] };
```

```ts
// operator guard, used by every /ops page and action
const supabase = await createClient();
const { data } = await supabase.auth.getClaims();
if (data?.claims?.app_metadata?.role !== 'operator') redirect('/ops/login');
```

### 7.3 Contracts

Every action returns a typed result, never throws to the client:

```ts
type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; fieldErrors?: Record<string, string> };
// ErrorCode: validation | blocked_category | rate_limited | not_found | expired |
//            closed | forbidden | conflict | upload_rejected | internal
```

| Name | Caller | Input (Zod) | Effects | Events |
| --- | --- | --- | --- | --- |
| createRequest | Buyer | form fields, idempotency key, honeypot | Validate, check category, rate limit, insert buyer and request, hash a new token, redirect to /r/\[token\] | REQUEST\_CREATED |
| signUpload | Buyer, supplier | kind, token or idempotency key, content type, size | Validate MIME and size, return a signed upload URL for a safe path | none |
| submitOfferResponse | Supplier | token, decision, fields, photo path | Hash token, load offer, check expiry, call record\_offer\_response | OFFER\_CONFIRMED, OFFER\_AMENDED, OFFER\_DECLINED |
| acceptOffer | Buyer | token, offer id | Call accept\_offer | OFFER\_ACCEPTED |
| markOutcome | Buyer | token, outcome, reason | Call mark\_outcome | RECEIVED, OUTCOME\_FITTED, OUTCOME\_MISMATCH |
| cancelRequest | Buyer | token | Allowed before ACCEPTED | REQUEST\_CANCELLED |
| createOffers | Operator | request id, supplier ids (5 or fewer) | Generate tokens, call create\_offers, return wa.me links once | OFFER\_REQUESTED |
| enterManualOffer, logEvent | Operator | fields | Same function path as supplier, actor is operator | OFFER\_CONFIRMED, MANUAL\_NOTE |
| reissueLink, revokeLink | Operator | request or offer id | Replace or null the token hash | LINK\_REISSUED, LINK\_REVOKED |
| setRequestStatus | Operator | request id, status | Validate with states.ts, call set\_request\_status | STATUS\_CHANGED |

Buyer and supplier actions never accept an id without the matching token. The token is looked up by hash first, and the ids it grants are derived from the row, not from the client.

### 7.4 State machine in code

src/lib/states.ts holds the same transition table as PRD section 7 as a typed map. The database functions repeat the critical checks, so a bug in either layer cannot create an illegal state. A unit test iterates every pair of states and asserts the map and the SQL agree.

### 7.5 Polling endpoint

GET /api/poll/request reads the token from a header (not the query string, so it does not appear in logs), returns the same view model as the page, sends Cache-Control: no-store, and answers 304 when an ETag built from updated\_at and the offer count matches. The client polls every 10 seconds and stops when the tab is hidden or the request reaches a terminal status.

### 7.6 Rate limiting and abuse control

- ip\_hash is SHA-256 of the client IP plus a server-side salt. The raw IP is never stored.
- createRequest and signUpload for new requests reject when the count of requests with the same ip\_hash in the last hour reaches the limit (default 10).
- A hidden honeypot field rejects naive bots.
- Operators can lower the limit through an environment variable during the demo.

## 8. Frontend specification

### 8.1 Principles

- Server Components by default. Client Components only where needed: the request form (photo compression and upload), the polling hook, the operator Realtime subscription, and dialogs.
- Forms use Server Actions with useActionState and the shared Zod schemas, so client and server validation cannot drift.
- Mobile-first layouts at 360 px. Tap targets of at least 44 px. One column on the buyer and supplier pages.
- All user-facing text comes from src/lib/strings.ts (NFR-008).
- No window.alert, confirm or prompt. Confirmations are in-page dialogs.
- Sample rows show a SAMPLE badge, and demo mode shows a banner on every page (FR-052).

### 8.2 Screen specifications

| Screen | Content and behaviour | States to implement |
| --- | --- | --- |
| Buyer /new | Order: part number, manufacturer, description, photo button, quantity, needed-by, urgency, usual time to source (optional), plant, contact, phone, area. Autocomplete suggestions after 250 ms of typing (P1). Photo input accepts images and opens the camera on phones; the file is compressed in the browser to a maximum of 1600 px on the long side and about 1 MB, then uploaded through a signed URL with a progress bar. Submit is disabled until the upload finishes | Idle, validating, uploading, submitting, field errors, rate limited, blocked category, server error with retry |
| Buyer /r/\[token\] | Summary card, status chip, timeline of events in plain language, confirmed offers as cards (photo, price, condition, ready-by, distance bucket) with an Accept button that opens a confirmation dialog. After acceptance: pickup details, a Received button, then Fitted or Not fitted with a reason. Refreshes by polling | Waiting for offers (empty), offers arrived, accepted, received, closed fitted, mismatch reopened, cancelled, no supply, unknown or revoked link |
| Supplier /s/\[token\] | Part, quantity, needed-by, area. Two large buttons: Have it and Do not have it. The Have it form asks condition, quantity, price in INR, ready-by, delivery mode, part number as printed on the item, and a photo. Shows a countdown to the deadline | Open, submitted, amended, closed by buyer, expired, unknown or revoked link (same generic message for unknown and revoked) |
| Operator /ops | Queue table: age, urgency, part, plant area, status, offers confirmed over sent. A live indicator shows the Realtime connection. Click opens the detail | Empty queue, live, disconnected (falls back to refresh every 15 seconds) |
| Operator /ops/\[id\] | Panels: request and photo; supplier picker with ranking hints and Send via WhatsApp buttons; offers table with manual entry and distance bucket; timeline; notes; status and outcome actions; links panel with reissue and revoke | Loading, no suppliers match, sent, offer arrived, accepted, read-only after close |
| Operator /ops/metrics | Summary cards (requests, median time to first confirmed offer, fulfilment rate, confirmation accuracy, technical acceptance), a per-request table, supplier response table, CSV export | No data, sample-only data, mixed data (filter on is\_sample) |

### 8.3 Client utilities

```ts
// src/lib/whatsapp.ts
export function waLink(phoneDigits: string, text: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}
```

Phone numbers are stored as digits with the country code. For an Indian 10-digit number the form prepends 91 (Assumption: demo is India-only).

```ts
// src/components/use-poll.ts
'use client';
import { useEffect, useRef } from 'react';

export function usePoll(tick: () => void, ms = 10000, enabled = true) {
  const saved = useRef(tick);
  saved.current = tick;
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      if (!document.hidden) saved.current();
    }, ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
}
```

The operator subscription follows the current Realtime pattern: call supabase.realtime.setAuth() before subscribing, create a channel named ops:queue with config private set to true, listen for the broadcast event named change, and call router.refresh() when it fires. Remove the channel on unmount.

### 8.4 Accessibility checklist (NFR-003)

- Every input has a visible label and an error message linked with aria-describedby.
- Focus moves to the first error after a failed submit.
- Colour contrast meets AA. Status is never conveyed by colour alone.
- Dialogs trap focus and close with Escape.
- Run axe in Playwright on the five main pages.

## 9. Security and privacy

### 9.1 Threat model (demo scope)

| Threat | Control |
| --- | --- |
| Guessing a token | 256-bit random tokens, hashed at rest, link expiry on offers, revoke and reissue |
| Token leakage through Referer, logs or search engines | Referrer-Policy no-referrer, noindex header, token in a header for polling, never logged |
| Reading another request or offer (IDOR) | Ids are derived from the token row, never taken from the client; tests AC-030 and AC-060 |
| Supplier seeing buyer details | The supplier view model has no buyer fields (AC-030) |
| Open database through the Data API | No grants to anon, RLS everywhere, role-matrix tests in CI |
| Secret key exposure | Read only in src/server/db/admin.ts with server-only, never in NEXT\_PUBLIC\_ variables, marked sensitive in Vercel, rotatable |
| Malicious or oversized uploads | Bucket limits (2 MB, JPEG, PNG, WebP), server-issued signed URLs, no SVG, no image optimizer, files never executed |
| Spam requests | Honeypot, per-IP-hash limit, operator review before anything is sent to suppliers |
| Cross-site scripting through free text | React escaping, no dangerouslySetInnerHTML, strict header set, optional CSP in report-only mode |
| Cross-site request forgery | Server Actions check origin; Route Handlers require JSON content type and a same-origin check |
| Operator account takeover | Provisioned accounts only, strong passwords, optional Supabase TOTP MFA for the demo |
| Framework vulnerabilities | Pin to the latest patched Next.js 16.4.x, no use cache, review monthly security releases before demo day |

### 9.2 next.config.ts baseline

```ts
import type { NextConfig } from 'next';

const config: NextConfig = {
  images: { dangerouslyAllowSVG: false, remotePatterns: [] },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};
export default config;
```

### 9.3 Privacy and data inventory

| Data | Purpose | Stored in | Who can see it | Retention |
| --- | --- | --- | --- | --- |
| Buyer name, phone, plant, area | Contact and evidence | buyers | Operators only | Delete real data after the demo period unless the person agrees to keep it |
| Supplier name, phone, area | Sourcing | suppliers | Operators only; suppliers see only their own link | Same |
| Part photos | Identify and confirm parts | part-photos bucket | Operators; the buyer and supplier on that request through signed URLs | 30 days, then delete |
| IP hash | Rate limiting | requests.ip\_hash | Operators | 30 days |
| Events | Evidence and metrics | events | Operators | Until project end |

A consent line on /new and the supplier page states what is stored and why. scripts/purge-real-data.ts removes all rows where is\_sample is false, plus their photos, on request.

### 9.4 Supabase hygiene checks before demo

- Run supabase db lint and the dashboard Security Advisor. Fix every finding about RLS, exposed tables or mutable function search paths.
- Run the role-matrix tests against the hosted project, not only locally.
- Confirm Realtime public access is off and the secret key is not present in any client bundle (search the built output for sb\_secret).
- Query information\_schema.role\_table\_grants for the anon role and confirm zero rows for public tables.

## 10. Test strategy

### 10.1 Layers

| Layer | Tool | What it proves |
| --- | --- | --- |
| Unit | Vitest | Part number normalization (AC-012), state map, Zod schemas, token hashing, wa.me builder, view models contain no buyer fields on the supplier side |
| Database | pgTAP through supabase test db | Constraints (confirmed offer needs a photo), functions (accept\_offer picks exactly one winner), grants, RLS role matrix (AC-060) |
| Integration | Vitest against the local stack | Server actions and the data layer end to end, idempotency (NFR-009) |
| End to end | Playwright with mobile viewport | The three journeys in 10.3 |
| Accessibility | axe in Playwright | NFR-003 |
| Manual | Mid-range Android phone on 4G | Photo capture, upload on a slow link, LCP |

### 10.2 RLS role matrix

| Role | Any public table | events | Storage part-photos | Functions |
| --- | --- | --- | --- | --- |
| anon | No privileges (error 42501) | No privileges | No access | No execute |
| authenticated, not operator | Grants exist but zero rows visible and writes rejected | Zero rows | No access | No execute |
| authenticated, operator | Full access except events update and delete | Select and insert only | Read | No execute on service functions |
| service\_role | Full access through the server only | Select and insert | Signed URLs | Execute |

```sql
begin;
select plan(3);

set local role anon;
select throws_ok('select * from public.requests', '42501', null, 'anon is denied');

reset role;
select set_config('request.jwt.claims',
  json_build_object('sub', gen_random_uuid(), 'role', 'authenticated',
                    'app_metadata', json_build_object())::text, true);
set local role authenticated;
select is((select count(*) from public.requests), 0::bigint,
          'non-operator sees zero rows');
select throws_ok(
  'insert into public.events (request_id, type, actor) values (gen_random_uuid(), ''x'', ''system'')',
  null, null, 'non-operator cannot write events');

select * from finish();
rollback;
```

### 10.3 End to end journeys

1. **Happy path (AC-015, 022, 031, 040, 041):** buyer submits, operator selects 2 suppliers, supplier A confirms with a photo, supplier B declines, buyer accepts, buyer marks received and fitted.
2. **Mismatch (AC-042):** same flow, buyer marks Not fitted, request returns to SOURCING, a new offer is confirmed and accepted.
3. **Guard rails (AC-002, 010, 011, 014, 030):** unauthenticated /ops redirect, blocked category, empty part number and photo, SVG upload rejected, supplier page contains no buyer data.

### 10.4 CI pipeline (GitHub Actions)

```yaml
name: ci
on: [pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: lts/*, cache: npm }
      - uses: supabase/setup-cli@v1
        with: { version: latest }
      - run: npm ci
      - run: npm run typecheck && npm run lint && npm run test
      - run: supabase start
      - run: supabase test db
      - run: supabase gen types typescript --local > /tmp/types.ts && diff /tmp/types.ts src/lib/database.types.ts
      - run: npx playwright install --with-deps chromium && npm run e2e
      - run: npm run build
```

The action versions are examples. Check current major versions when you create the workflow. The type diff step fails the build when migrations and generated types drift.

## 11. Environments, DevOps and release

### 11.1 Environments

| Environment | Database | App | Purpose |
| --- | --- | --- | --- |
| Local | supabase start (Docker) | next dev | Daily development and database tests |
| Dev (optional) | Hosted project A | Vercel preview | Shared testing with the team |
| Demo | Hosted project B | Vercel production | The demo and live test requests |

If the free tier limits the number of projects, use one hosted project and a separate Vercel preview, and keep sample data and real data separated by the is\_sample flag.

### 11.2 Environment variables

| Variable | Scope | Notes |
| --- | --- | --- |
| NEXT\_PUBLIC\_SUPABASE\_URL | Public | Project URL |
| NEXT\_PUBLIC\_SUPABASE\_PUBLISHABLE\_KEY | Public | sb\_publishable\_... key, used only by operator clients |
| SUPABASE\_SECRET\_KEY | Server only | sb\_secret\_... key. Mark as sensitive. Name is our convention |
| APP\_BASE\_URL | Server | Used to build links |
| RATE\_LIMIT\_SALT | Server | Random string for ip\_hash |
| RATE\_LIMIT\_PER\_HOUR | Server | Default 10 |
| NEXT\_PUBLIC\_DEMO\_MODE | Public | true shows the demo banner |

### 11.3 Setup commands

```bash
npx create-next-app@latest missing-part   # TypeScript, ESLint, Tailwind, src dir, App Router, Turbopack
cd missing-part
npm i @supabase/supabase-js @supabase/ssr zod server-only
npm i -D vitest @playwright/test
npx supabase init
npx supabase start
npx supabase migration new types          # repeat for each file in 6.2
npx supabase db reset                     # applies migrations and seed.sql
npx supabase gen types typescript --local > src/lib/database.types.ts
npx supabase test db
npx supabase link --project-ref <ref>
npx supabase db push
```

The flags and prompts of create-next-app change between releases. Accept the defaults that match the stack in section 2.

### 11.4 Release checklist

1. All P0 acceptance criteria checked in section 14.
2. npm ls next shows 16.4.5 or later. Read nextjs.org/blog for any security release since then and upgrade if one exists.
3. Hosted project passes the hygiene checks in 9.4.
4. Seed data loaded and labelled. Real contact data entered only with consent.
5. Backup screen recording stored outside the app. Demo accounts and links tested on a phone.
6. Tag the commit demo-v1 and stop merging.

## 12. Observability and evidence

### 12.1 Logging and errors

- Structured JSON logs with ts, level, reqId, route, actor and code. Never log tokens, phone numbers or free text.
- error.tsx in each route group shows a friendly message and a request ID that the team can search in the logs.
- Unexpected database errors map to the internal code and are logged with the Postgres error code only.

### 12.2 Evidence pipeline

The metrics come from the events table, so the demo numbers are traceable. Requests handled by hand before the app was ready go into a sheet with these columns, and scripts/import-evidence.ts loads them as flagged rows so they appear in the same views.

| Column | Meaning |
| --- | --- |
| request\_ref | Your own ID |
| part, manufacturer, part\_number | What was asked |
| created\_at, first\_confirmed\_at, accepted\_at, received\_at | Timestamps from your log |
| supplier | Who confirmed |
| fitted | true or false |
| buyer\_baseline\_minutes | Their usual time |
| source | live, simulated or interview |

Slides cite counts with the sample size, and exclude simulated rows from any headline number.

## 13. Implementation plan

### 13.1 Slices and specs

| Spec folder | Slice | Tasks |
| --- | --- | --- |
| 000-foundation | Schema, grants, RLS, functions, tokens, operator auth, seed, deploy, CI | T-001 to T-009 |
| 001-request-intake | Buyer form, upload, blocking, rate limit | T-010 to T-012 |
| 002-ops-sourcing | Queue, supplier selection, WhatsApp links, manual entry, status actions | T-020 to T-023 |
| 003-supplier-confirmation | Supplier page and response | T-030, T-031 |
| 004-buyer-tracking | Tracking page, accept, received, outcome | T-040 to T-043 |
| 005-metrics-evidence | Metrics views and page, export, evidence import | T-050, T-051 |
| Quality | E2E, security pass, device test, demo mode, backup | T-060 to T-064 |

### 13.2 Task list (seed for tasks.md)

Estimates are working hours for one person and are guesses, not measurements. Re-estimate after Day 1.

| ID | Task | FR or AC | Pri | Est (h) |
| --- | --- | --- | --- | --- |
| T-001 | Bootstrap repo: create-next-app, dependencies, lint, Vitest and Playwright config, AGENTS.md, constitution | NFR-002 | P0 | 1.5 |
| T-002 | Local Supabase; migrations 0001 to 0004 (types, tables, indexes, RLS, grants) | FR-001, AC-060 | P0 | 3 |
| T-003 | Functions migration 0005 (normalize, search, create\_offers, record\_offer\_response, accept\_offer, mark\_outcome, set\_request\_status) | FR-012, 022, 031, 041, 042 | P0 | 3 |
| T-004 | Migrations 0006 to 0008 (Realtime triggers and policy, storage bucket, metrics views) | FR-014, 020, 050 | P0 | 1.5 |
| T-005 | pgTAP tests: role matrix, confirmed\_needs\_fields, accept\_offer | AC-031, AC-060 | P0 | 2 |
| T-006 | Server infrastructure: admin client, tokens, Result type, ip hash, strings, states, Zod schemas | FR-001, NFR-009 | P0 | 2 |
| T-007 | Operator auth: SSR clients, proxy.ts, login page, create-operator script, guard | FR-002, AC-002 | P0 | 2 |
| T-008 | Seed data: 30 to 50 sample parts, 10 to 15 sample suppliers | FR-052 | P0 | 1.5 |
| T-009 | Hosted project, link and push, Vercel deploy with env vars, CI workflow | NFR-004 | P0 | 2 |
| T-010 | /new form, validation, createRequest, category blocking, rate limit | FR-010, 011, 012, 015, 016 | P0 | 3.5 |
| T-011 | Photo compression, signUpload route, upload UI | FR-014, AC-014 | P0 | 2.5 |
| T-012 | Catalog autocomplete | FR-013 | P1 | 1.5 |
| T-020 | Operator queue with Realtime subscription and 15-second fallback refresh | FR-020 | P0 | 2.5 |
| T-021 | Request detail, supplier picker, createOffers, wa.me links | FR-021, 022 | P0 | 3.5 |
| T-022 | Manual offer entry, log event, status actions, reissue and revoke | FR-023, 024, 025 | P0 | 2.5 |
| T-023 | Supplier ranking suggestion | FR-021 | P1 | 1.5 |
| T-030 | /s/\[token\] page and buyer-free view model | FR-030, AC-030 | P0 | 1.5 |
| T-031 | Supplier response form, submitOfferResponse, photo upload, closed and expired states | FR-031, 032, 033 | P0 | 3 |
| T-040 | /r/\[token\] page, timeline, polling endpoint and hook | FR-040, AC-040 | P0 | 3 |
| T-041 | Offer cards, accept dialog, acceptOffer | FR-041, AC-041 | P0 | 1.5 |
| T-042 | Received, outcome and cancel | FR-042, 043 | P0 | 1.5 |
| T-043 | Offer comparison view | FR-044 | P1 | 1 |
| T-050 | Metrics page, queries, supplier table | FR-050, AC-050 | P0 | 2 |
| T-051 | CSV export and evidence import script | FR-051 | P1 | 1.5 |
| T-060 | Playwright journeys 1 to 3 and axe | AC-015 to AC-042 | P0 | 3 |
| T-061 | Security hygiene pass (9.4) and headers | NFR-002 | P0 | 1 |
| T-062 | Mobile device test and performance fixes | NFR-001 | P0 | 1.5 |
| T-063 | Demo banner, sample labels, error boundaries, empty states | FR-052, NFR-006 | P0 | 1.5 |
| T-064 | Backup recording and release checklist | NFR-004 | P0 | 1 |

**Totals:** P0 is about 53.5 hours and P1 about 5.5 hours, so about 59 hours in all.

### 13.3 Capacity check (read this before committing)

One developer has roughly 32 to 38 productive hours across 4 days. The full plan above needs about 59 hours, so it only fits with **two builders** (for example the developer plus the pitch teammate on the UI tasks) and a disciplined cut line.

**If you are one builder (about 35 hours):** do T-001, T-002, T-003, T-006, T-007, T-008, T-009, T-010, T-011, a simplified T-021 (no ranking), T-030, T-031, T-040, T-041, T-042, a minimal T-050, T-063, T-064, and only journey 1 of T-060. Use the 15-second refresh instead of Realtime in T-020. Skip every P1 task. If even that is too much, switch to the no-code Option B from PRD section 10 for the supplier and buyer pages.

### 13.4 Schedule with two builders

Builder A owns data and operator flows. Builder B owns intake, supplier and buyer screens.

| Day | Builder A | Builder B | Exit checkpoint |
| --- | --- | --- | --- |
| 1 | T-001, T-002, T-003, T-006 | T-008, T-009, T-007, T-010 (UI first, wire to the action when T-006 lands) | Migrations apply locally and on the hosted project. A request submitted on the deployed URL appears in the database. The operator can sign in |
| 2 | T-004, T-005, T-020, T-021 | T-011, T-030, T-031, T-040 | One full loop works on staging: request, send, supplier confirms with photo, buyer sees the offer |
| 3 | T-022, T-050, T-023 (P1), T-060 | T-041, T-042, T-063, T-012, T-043, T-051, T-061 | Two clean end-to-end runs by someone other than the builder. **Feature freeze** |
| 4 | Fix failing E2E and database tests, T-062 | Polish, T-064, rehearsals | Demo build tagged demo-v1, backup video recorded, submitted with margin |

**Dependencies:** T-002 then T-003 then T-021, T-031 and T-041. T-006 is needed by every action. T-007 is needed by every /ops page. T-011 is needed by T-031.

**Cut line (drop in this order):** T-023 ranking, T-012 autocomplete, T-043 comparison, T-051 export, Realtime in T-020 (use refresh), T-042 buyer outcome screen (operator logs the outcome instead). Never cut T-005 grants and role-matrix tests, T-030, T-031, T-040 or the events log.

## 14. Traceability matrix

Tick a row only when the test passes in CI or a recorded manual check exists.

| FR or NFR | AC | Tasks | Proof | Done |
| --- | --- | --- | --- | --- |
| FR-001 | AC-001 | T-002, T-006, T-021 | pgTAP and unit | \[ \] |
| FR-002 | AC-002 | T-007 | E2E | \[ \] |
| FR-010 | AC-010 | T-010 | E2E | \[ \] |
| FR-011 | AC-011 | T-010 | E2E | \[ \] |
| FR-012 | AC-012 | T-003, T-010 | Unit and pgTAP | \[ \] |
| FR-014 | AC-014 | T-011 | Unit and E2E | \[ \] |
| FR-015 | AC-015 | T-010, T-020 | E2E | \[ \] |
| FR-016 | none | T-010 | Integration | \[ \] |
| FR-020, FR-021 | none | T-020, T-021 | E2E and manual | \[ \] |
| FR-022 | AC-022 | T-021 | Integration | \[ \] |
| FR-023, 024, 025 | none | T-022 | Integration | \[ \] |
| FR-030 | AC-030 | T-030 | Unit and E2E | \[ \] |
| FR-031 | AC-031 | T-003, T-031 | pgTAP and E2E | \[ \] |
| FR-032, FR-033 | none | T-031 | Integration | \[ \] |
| FR-040 | AC-040 | T-040 | E2E | \[ \] |
| FR-041 | AC-041 | T-003, T-041 | pgTAP and E2E | \[ \] |
| FR-042, FR-043 | AC-042 | T-003, T-042 | E2E | \[ \] |
| FR-050 | AC-050 | T-004, T-050 | pgTAP | \[ \] |
| FR-052 | none | T-063 | Manual | \[ \] |
| NFR-002 | AC-060 | T-002, T-005, T-061 | pgTAP and checklist 9.4 | \[ \] |
| NFR-001, NFR-003 | none | T-062, T-060 | Lighthouse, axe | \[ \] |
| NFR-009 | none | T-006, T-010 | Integration | \[ \] |

## 15. Technical risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Scope exceeds capacity (59 hours against 35 for one builder) | Unfinished demo | Two builders, the cut line, or Option B for the buyer and supplier pages |
| Missing grants after the 2026 Data API change | Error 42501 from the operator console | Grants in migration 0004, role-matrix tests, never rely on default privileges |
| A migration copied from an older project re-opens tables locally | Local works, production behaves differently | Ban alter default privileges ... to anon in review; run the matrix against the hosted project |
| Realtime authorization misconfigured | Console does not update live | 15-second fallback refresh; check private-only setting and the realtime.messages policy |
| Secret key leaks into client code | Full database access | server-only imports, grep the build for sb\_secret, rotate the key if in doubt |
| Next.js security release lands during the week | Vulnerable demo build | Check the blog at install and the day before the demo; avoid use cache and avoid the image optimizer for user content |
| Uploads fail on slow networks | Supplier cannot confirm | Browser compression, retry with progress, operator manual-entry path |
| Hosted free tier limits or inactivity pausing | Demo database unavailable | Verify current limits, use the project daily, test the day before |
| WhatsApp link behaviour (number format, text length) | Messages do not prefill | Test with real numbers, keep text short, store digits with country code |
| Time zone mistakes in evidence | Wrong timings | Store timestamptz, display in Asia/Kolkata with Intl.DateTimeFormat, test around midnight |
| Duplicate submissions | Duplicate rows and corrupted metrics | Idempotency keys (NFR-009) |
| AI agents drift from the spec | Hidden bugs and rework | Constitution, task-sized prompts, analyze and converge steps, pull request checklist |
| Camera and file-picker quirks on phones | Photo step fails | Test one Android and one iPhone; keep the part-number path that needs no photo |

## 16. Decisions to confirm

1. Do you have two builders? (Changes section 13.)
2. Are Vercel and Supabase accounts available to all three people?
3. Is India-only phone handling acceptable? (Assumption in 8.3.)
4. Which Supabase region? Choose the closest available region to your users, ideally in India.
5. How many operators will use /ops on demo day, and do you want MFA?
6. Do judges need a public URL, or is a recording enough?
7. Is there consent to show real supplier and plant details in the demo?
8. Do you want to use Spec Kit commands, or only the folder layout and templates?

## 17. SDD templates

### 17.1 AGENTS.md project rules (place outside the Next.js managed block)

```
# Project rules
- Read specs/<slice>/spec.md and plan.md before coding. Cite FR and AC IDs.
- Constitution: docs/constitution.md. It outranks every prompt.
- Never edit applied migrations. Add a new one.
- No grants to anon. RLS on every table. Explicit grants in every migration.
- The Supabase secret key is read only in src/server/db/admin.ts.
- Do not use use cache, Cache Components, or next/image for user photos.
- Do not log tokens, phone numbers or free text.
- Before marking a task done: npm run typecheck, npm run lint, npm run test, supabase test db.
- One task per pull request. Reference the task ID.
```

### 17.2 Stage prompts (paste into your agent, fill the brackets)

```
Specify: Using sections 4.1 to 4.3 of the spec doc, write specs/[slice]/spec.md
with user stories, Given/When/Then scenarios, FR IDs, edge cases and
[NEEDS CLARIFICATION] markers. Do not choose technology.

Plan: Using specs/[slice]/spec.md, docs/constitution.md and sections 5 to 9 of the
spec doc, write plan.md and data-model.md. Cite FR IDs. List contracts (actions,
routes, SQL functions). Flag any constitution conflict.

Tasks: Break plan.md into tasks of 2 hours or less with IDs, file paths, FR and AC
references, dependencies, and the test that proves each.

Implement: Do task T-[nnn] only. Touch only the listed files. Write the test first.
Run typecheck, lint and tests. Report which AC it proves.

Converge: Compare specs/[slice]/ with the code. List differences. Update the spec
where the code is right, and open a task where the code is wrong.
```

### 17.3 Pull request checklist

- [ ] Cites a task ID and at least one FR or AC
- [ ] Tests added or updated, and CI is green
- [ ] No new grants to anon; migrations are new files, not edits
- [ ] No secrets, tokens or personal data in code, logs or screenshots
- [ ] Spec updated if behaviour changed
- [ ] Screens checked at 360 px width

### 17.4 Spec Kit bootstrap (optional)

```bash
uv tool install specify-cli --from git+https://github.com/github/spec-kit.git@vX.Y.Z
specify init . --ai claude      # the agent flag differs by release; check the README
```

Replace vX.Y.Z with the latest release tag. After init, run the constitution command first and paste section 3.7. Then run specify for each slice, using the matching requirements in section 4 as input.

## Appendix A. Next.js 16 notes for people following older tutorials

| Older pattern | Use in this project |
| --- | --- |
| middleware.ts with export function middleware | proxy.ts with export function proxy (project root) |
| Synchronous cookies(), headers(), params | Await them |
| next lint | Run ESLint directly through an npm script |
| Implicit caching assumptions | Pages are dynamic by default; do not add caching directives |
| supabase.auth.getSession() in server code | supabase.auth.getClaims() |
| anon and service\_role keys | Publishable and secret keys |
| postgres\_changes subscriptions | Broadcast from the database with private channels (operator only) |
| Tables in public reachable by default | Explicit grants plus RLS in every migration |

## Appendix B. Source notes

The version and platform facts in section 2 come from the Next.js blog and security release notes (Next.js 16.3 and 16.4 lines, the 3 Nov 2026 release that lists 16.4.5 and 15.5.29 as patched versions), the Supabase documentation for server-side auth with Next.js (proxy.ts, getClaims, publishable keys), the Supabase changelog on the Data API grant change (28 Apr 2026 announcement, 30 May default for new projects, 30 Oct enforcement for existing projects), the Supabase Realtime guidance on Broadcast and authorization, and the GitHub Spec Kit documentation for the SDD stages. Re-verify each before relying on it, because all of these change frequently.
