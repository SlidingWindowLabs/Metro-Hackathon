# The Missing Spare Part

Concierge urgent industrial spare-part sourcing platform for manufacturing belts in Pune MIDC (Bhosari, Chakan, Pimpri, Chinchwad, Talawade, Moshi, Hinjewadi, Alandi Phata).

Buyers submit a breakdown part request without creating an account. An operator triages the request, contacts verified local dealers via prefilled WhatsApp links, collects confirmed quotes with real photos, and coordinates runner dispatch.

> **Demo disclaimer:** This is a hackathon demo platform. Sample records are marked `SAMPLE` (`is_sample = true`). No payments are processed through the app; warranty and returns follow the supplier's terms.

## Key Features

- **Buyer Request Flow (`/new`, `/r/[token]`, `/requests`)**: Submit urgent part requests with part-number autocomplete, compressed photo upload, urgency tiers (`now`, `today`, `this_week`), live private tracking link, offer comparison, accept/cancel actions, and fit outcome reporting.
- **Public Catalog & Supplier Onboarding (`/catalog`, `/suppliers/register`)**: Searchable industrial parts catalog and self-registration page for local dealers and repair shops.
- **Supplier Confirmation Link (`/s/[token]`)**: No-login, expiring private link where dealers confirm stock availability, condition (`new_sealed`, `new_open`, `refurbished`), quantity, unit price (INR), ready-by time, delivery mode, and part photo.
- **Runner Dispatch Link (`/d/[token]`)**: Private pickup/delivery status view for assigned runners.
- **Operator Console (`/ops`, `/ops/[id]`, `/ops/dispatch`, `/ops/suppliers`, `/ops/metrics`, `/ops/export`)**:
  - Collapsible icon-rail sidebar (collapsed by default, expandable on desktop).
  - Queue triage with Needs Attention SLA highlights, urgency/status/sample filters, and recent activity feed.
  - Request workspace with supplier shortlisting, WhatsApp link generation, manual offer entry (phone/WhatsApp/in-person), link reissue/revoke, and status transitions.
  - Dispatch board, supplier directory, metrics & analytics charts (Recharts), and CSV export.

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide icons, Recharts
- **Validation:** Zod v4
- **Backend & Data:** Supabase (PostgreSQL, Auth, private Storage bucket `part-photos`, Realtime)
- **Testing:** Vitest

## Security & Access Model

- Buyers, suppliers, and runners access their pages using unguessable 128-bit random tokens; only SHA-256 hashes are stored in Postgres.
- Operator routes (`/ops/*`, excluding `/ops/login`) require Supabase Auth with `app_metadata.role === 'operator'` and are protected by RLS and `operatorOrForbidden()` checks.
- Uploaded photos live in a private Supabase Storage bucket and are served via short-lived signed URLs.
- Public mutations, catalog search, and polling endpoints are rate-limited.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/new` | Submit a spare-part request |
| `/catalog` | Browse sample parts catalog |
| `/requests` | Look up a request |
| `/suppliers/register` | Supplier registration |
| `/r/[token]` | Buyer live tracking & offer selection |
| `/s/[token]` | Supplier quote confirmation |
| `/d/[token]` | Runner delivery view |
| `/ops/login` | Operator sign in (includes demo prefill button) |
| `/ops` | Operator request queue |
| `/ops/[id]` | Request workspace & supplier dispatch |
| `/ops/dispatch` | Runner dispatch queue |
| `/ops/suppliers` | Supplier directory |
| `/ops/metrics` | Sourcing metrics & analytics |
| `/ops/export` | CSV export (operator-only) |

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your Supabase credentials:

```bash
cp .env.example .env
```

Required variables (see [.env.example](.env.example)):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `APP_BASE_URL` (e.g. `http://localhost:3000`)
- `RATE_LIMIT_SALT` (random 16+ char string)
- `RATE_LIMIT_PER_HOUR` (e.g. `10`)
- `DATA_SOURCE` (`supabase`)
- `NEXT_PUBLIC_DEMO_MODE` (`true` for hackathon/demo mode)

### 3. Set up the database

Apply migrations in `supabase/migrations/` (`0001_types_helpers.sql` through `0010_deliveries.sql`) and seed base catalog/supplier data from `supabase/seed.sql` in your Supabase project.

Optional: seed realistic sample requests, offers, buyers, and timeline events (`is_sample = true`):

```bash
# Load .env into your shell first, then run:
npx tsx scripts/seed-demo.ts
```

### 4. Provision an operator account

```bash
# bash / zsh
OPERATOR_PASSWORD="your-strong-password" npx tsx scripts/create-operator.ts ops@yourdomain.com

# PowerShell
$env:OPERATOR_PASSWORD="your-strong-password"
npx tsx scripts/create-operator.ts ops@yourdomain.com
```

### 5. Run the app

```bash
npm run dev
```

Open `http://localhost:3000`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle |
| `npm run start` | Start production server |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Vitest unit tests |
| `npm run test:integration` | Run Supabase integration test (requires env vars) |

## Project Structure

```text
app/          Next.js App Router pages, layouts, and API route handlers
components/   Shared shells, UI primitives, buyer/supplier/ops feature clients
lib/          Contracts (Zod schemas), state machine, formatting, Supabase clients
server/       Server actions, services, views, auth guards, uploads, rate limiting
scripts/      Operator provisioning and idempotent demo seeding scripts
supabase/     SQL migrations (0001–0010) and base seed data
tests/        Unit and integration tests
docs/         PRD, SDD, FRD, BRD, and implementation plans
```

## Documentation

Product and engineering specs live in `docs/`:

- [PRD](docs/PRD.md)
- [SDD](docs/SDD.md)
- [FRD](docs/FRD.md)
- [BRD](docs/BRD.md)
