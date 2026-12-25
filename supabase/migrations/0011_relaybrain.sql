-- Migration 0011: RelayBrain intelligent supplier discovery & adaptive sourcing engine
-- Additive, backward-compatible changes only.

-- 1. Optional geolocation and status columns on existing tables
alter table public.suppliers
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended')),
  add column if not exists lat double precision,
  add column if not exists lng double precision;

alter table public.buyers
  add column if not exists lat double precision,
  add column if not exists lng double precision;

-- 2. First-view tracking on supplier offer links
alter table public.offers
  add column if not exists viewed_at timestamptz;

-- 3. Adaptive sourcing session per request
create table if not exists public.sourcing_sessions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests(id) on delete cascade,
  current_stage integer not null default 1 check (current_stage between 1 and 4),
  current_radius_km numeric(7, 2) not null default 10 check (current_radius_km > 0),
  status text not null default 'active'
    check (status in ('active', 'paused', 'exhausted', 'completed')),
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Persisted explainable supplier recommendations per session/stage
create table if not exists public.supplier_recommendations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  session_id uuid not null references public.sourcing_sessions(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  stage integer not null check (stage between 1 and 4),
  overall_score numeric(5, 2) not null check (overall_score between 0 and 100),
  score_breakdown jsonb not null default '{}'::jsonb,
  reasons jsonb not null default '[]'::jsonb,
  weaknesses jsonb not null default '[]'::jsonb,
  distance_km numeric(7, 2),
  distance_source text not null default 'unknown'
    check (distance_source in ('exact_coords', 'area_estimate', 'distance_bucket', 'unknown')),
  inventory_freshness_state text not null default 'unknown'
    check (inventory_freshness_state in ('confirmed_current', 'recent_evidence', 'stale_evidence', 'unknown')),
  excluded boolean not null default false,
  excluded_reason text,
  created_at timestamptz not null default now(),
  unique (session_id, stage, supplier_id)
);

create index if not exists supplier_recommendations_request_idx
  on public.supplier_recommendations (request_id, stage, overall_score desc);

create index if not exists supplier_recommendations_session_idx
  on public.supplier_recommendations (session_id, stage);

create index if not exists supplier_recommendations_supplier_idx
  on public.supplier_recommendations (supplier_id, created_at desc);

-- 5. Operator feedback on recommendations (for analysis & rule tuning)
create table if not exists public.supplier_recommendation_feedback (
  id uuid primary key default gen_random_uuid(),
  recommendation_id uuid not null references public.supplier_recommendations(id) on delete cascade,
  request_id uuid not null references public.requests(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  operator_id uuid not null,
  feedback_type text not null check (feedback_type in (
    'good',
    'irrelevant',
    'wrong_product',
    'wrong_location',
    'inactive',
    'poor_response'
  )),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists supplier_rec_feedback_rec_idx
  on public.supplier_recommendation_feedback (recommendation_id, created_at desc);

create index if not exists supplier_rec_feedback_supplier_idx
  on public.supplier_recommendation_feedback (supplier_id, created_at desc);

-- 6. RLS & Grants (match 0004_rls_grants.sql operator read-only pattern)
alter table public.sourcing_sessions enable row level security;
alter table public.supplier_recommendations enable row level security;
alter table public.supplier_recommendation_feedback enable row level security;

create policy ops_select on public.sourcing_sessions
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.supplier_recommendations
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.supplier_recommendation_feedback
  for select to authenticated using ((select public.is_operator()));

revoke all on table public.sourcing_sessions from anon, authenticated;
revoke all on table public.supplier_recommendations from anon, authenticated;
revoke all on table public.supplier_recommendation_feedback from anon, authenticated;

grant select on table public.sourcing_sessions to authenticated;
grant select on table public.supplier_recommendations to authenticated;
grant select on table public.supplier_recommendation_feedback to authenticated;

grant all on table public.sourcing_sessions to service_role;
grant all on table public.supplier_recommendations to service_role;
grant all on table public.supplier_recommendation_feedback to service_role;
