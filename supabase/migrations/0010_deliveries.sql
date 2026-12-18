-- Migration 0010: Runner deliveries table for pickup/delivery dispatch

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
