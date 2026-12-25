-- Consolidated pending migrations for hosted Supabase (pwioemyszwggouulaedc)
-- Safely applies 0009_audit_fixes.sql + 0010_deliveries.sql + 0011_relaybrain.sql
-- plus sample Pune MIDC lat/lng backfill. Idempotent where possible.

-- ============================================================================
-- 1. Migration 0009: Audit fixes (rounds, transitions, supplier fields, stats)
-- ============================================================================
alter table public.requests
  add column if not exists round integer not null default 1 check (round >= 1);

alter table public.offers
  add column if not exists round integer not null default 1 check (round >= 1);

alter table public.offers
  drop constraint if exists offers_request_id_supplier_id_key;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'offers_request_supplier_round_key'
  ) then
    alter table public.offers
      add constraint offers_request_supplier_round_key unique (request_id, supplier_id, round);
  end if;
end $$;

alter table public.suppliers
  add column if not exists address text,
  add column if not exists gst_number text;

insert into public.request_transitions (from_status, to_status, actor) values
  ('SOURCING', 'CLOSED_MISMATCH', 'operator'),
  ('SOURCING', 'OFFER_RECEIVED', 'operator')
on conflict do nothing;

create or replace view public.supplier_stats with (security_invoker = true) as
select
  o.supplier_id,
  count(*) as offers_sent,
  count(*) filter (where o.status in ('confirmed', 'accepted', 'not_selected')) as confirmed,
  avg(extract(epoch from (o.responded_at - o.requested_at)) / 60) as avg_response_min
from public.offers o
group by o.supplier_id;

grant select on public.supplier_stats to authenticated, service_role;

-- ============================================================================
-- 2. Migration 0010: Runner deliveries table
-- ============================================================================
create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  token_hash text not null unique,
  runner_name text not null,
  runner_phone text not null,
  vehicle_info text,
  status text not null default 'assigned' check (status in ('assigned', 'picked_up', 'delivered')),
  pickup_at timestamptz,
  delivered_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists deliveries_status_idx on public.deliveries (status, created_at desc);

alter table public.deliveries enable row level security;
revoke all on table public.deliveries from anon, authenticated;
grant all on table public.deliveries to service_role;

-- ============================================================================
-- 3. Migration 0011: RelayBrain intelligent discovery & adaptive sourcing
-- ============================================================================
alter table public.suppliers
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended')),
  add column if not exists lat double precision,
  add column if not exists lng double precision;

alter table public.buyers
  add column if not exists lat double precision,
  add column if not exists lng double precision;

alter table public.offers
  add column if not exists viewed_at timestamptz;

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

alter table public.sourcing_sessions enable row level security;
alter table public.supplier_recommendations enable row level security;
alter table public.supplier_recommendation_feedback enable row level security;

drop policy if exists ops_select on public.sourcing_sessions;
create policy ops_select on public.sourcing_sessions
  for select to authenticated using ((select public.is_operator()));

drop policy if exists ops_select on public.supplier_recommendations;
create policy ops_select on public.supplier_recommendations
  for select to authenticated using ((select public.is_operator()));

drop policy if exists ops_select on public.supplier_recommendation_feedback;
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

-- ============================================================================
-- 4. Coordinate backfill for Pune MIDC sample rows
-- ============================================================================
update public.suppliers set lat = 18.6288, lng = 73.8482 where lat is null and area ilike '%bhosari%';
update public.suppliers set lat = 18.6305, lng = 73.8012 where lat is null and area ilike '%pimpri%';
update public.suppliers set lat = 18.7615, lng = 73.8642 where lat is null and area ilike '%chakan%';
update public.suppliers set lat = 18.6290, lng = 73.7875 where lat is null and area ilike '%chinchwad%';
update public.suppliers set lat = 18.6995, lng = 73.7921 where lat is null and area ilike '%talawade%';
update public.suppliers set lat = 18.6792, lng = 73.8472 where lat is null and area ilike '%moshi%';
update public.suppliers set lat = 18.6774, lng = 73.9231 where lat is null and area ilike '%alandi%';
update public.suppliers set lat = 18.7544, lng = 74.2439 where lat is null and area ilike '%ranjangaon%';

update public.buyers set lat = 18.6279, lng = 73.8475 where lat is null and area ilike '%bhosari%';
update public.buyers set lat = 18.7606, lng = 73.8636 where lat is null and area ilike '%chakan%';
update public.buyers set lat = 18.5912, lng = 73.7389 where lat is null and area ilike '%hinjewadi%';
update public.buyers set lat = 18.6989, lng = 73.7916 where lat is null and area ilike '%talawade%';
update public.buyers set lat = 18.6298, lng = 73.7997 where lat is null and area ilike '%pimpri%';
update public.buyers set lat = 18.6285, lng = 73.7868 where lat is null and area ilike '%chinchwad%';
update public.buyers set lat = 18.6788, lng = 73.8466 where lat is null and area ilike '%moshi%';
update public.buyers set lat = 18.6769, lng = 73.9228 where lat is null and area ilike '%alandi%';
