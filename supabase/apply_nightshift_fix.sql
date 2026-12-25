-- Consolidated NightShift 24/7 Emergency Sourcing migration & operator RLS fix.
-- Safe to run multiple times (idempotent) in the Supabase SQL Editor.

-- 1. Emergency classification fields on requests
alter table public.requests
  add column if not exists is_emergency boolean not null default false,
  add column if not exists emergency_priority text
    check (emergency_priority is null or emergency_priority in ('critical', 'high', 'moderate')),
  add column if not exists estimated_downtime_cost_inr numeric(12, 2)
    check (estimated_downtime_cost_inr is null or estimated_downtime_cost_inr >= 0);

create index if not exists requests_emergency_idx
  on public.requests (is_emergency, status, created_at desc)
  where is_emergency = true;

-- 2. Emergency surcharge on offers
alter table public.offers
  add column if not exists emergency_surcharge_inr numeric(12, 2) not null default 0
    check (emergency_surcharge_inr >= 0),
  add column if not exists is_emergency_outreach boolean not null default false;

-- 3. Mode column on sourcing_sessions (if 0011_relaybrain.sql is already applied)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'sourcing_sessions'
  ) then
    alter table public.sourcing_sessions
      add column if not exists mode text not null default 'standard'
        check (mode in ('standard', 'nightshift'));
  end if;
end $$;

-- 4. Supplier emergency availability & commercial terms
create table if not exists public.supplier_emergency_availability (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null unique references public.suppliers(id) on delete cascade,
  enabled boolean not null default false,
  available_days text[] not null default '{}',
  availability_windows jsonb not null default '[]'::jsonb,
  weekend_available boolean not null default false,
  holiday_available boolean not null default false,
  emergency_radius_km numeric(7, 2) not null default 10 check (emergency_radius_km > 0),
  expected_response_minutes integer not null default 20 check (expected_response_minutes between 1 and 240),
  supported_categories text[] not null default '{}',
  emergency_fee_type text not null default 'none'
    check (emergency_fee_type in ('none', 'fixed', 'percent', 'both')),
  emergency_fixed_fee_inr numeric(12, 2) not null default 0 check (emergency_fixed_fee_inr >= 0),
  emergency_percent_surcharge numeric(5, 2) not null default 0 check (emergency_percent_surcharge between 0 and 200),
  pickup_available boolean not null default true,
  delivery_available boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists supplier_emergency_enabled_idx
  on public.supplier_emergency_availability (enabled, supplier_id)
  where enabled = true;

-- 5. Application-side notification records
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_role text not null check (recipient_role in ('operator', 'supplier')),
  recipient_id uuid,
  request_id uuid references public.requests(id) on delete cascade,
  offer_id uuid references public.offers(id) on delete cascade,
  event_type text not null,
  title text not null,
  body text not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'whatsapp_link')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_role_created_idx
  on public.notifications (recipient_role, created_at desc);

create index if not exists notifications_request_idx
  on public.notifications (request_id, created_at desc);

-- 6. Update create_request RPC to persist optional NightShift emergency fields
create or replace function public.create_request(p jsonb, p_token_hash text, p_ip_hash text)
returns table (out_id uuid, out_ref text)
language plpgsql
set search_path = ''
as $$
declare
  v_buyer uuid;
  v_id uuid;
  v_ref text;
begin
  insert into public.buyers (plant_name, contact_name, phone, area, is_sample)
  values (
    p ->> 'plantName',
    p ->> 'contactName',
    p ->> 'phone',
    p ->> 'area',
    coalesce((p ->> 'isSample')::boolean, false)
  )
  returning id into v_buyer;

  insert into public.requests (
    token_hash, idempotency_key, buyer_id, part_text, manufacturer, part_number,
    quantity, needed_by, machine_ref, photo_path, urgency, category,
    buyer_baseline_minutes, is_emergency, emergency_priority,
    estimated_downtime_cost_inr, ip_hash, is_sample
  )
  values (
    p_token_hash,
    (p ->> 'idempotencyKey')::uuid,
    v_buyer,
    p ->> 'partText',
    nullif(p ->> 'manufacturer', ''),
    nullif(p ->> 'partNumber', ''),
    (p ->> 'quantity')::integer,
    (p ->> 'neededBy')::timestamptz,
    nullif(p ->> 'machineRef', ''),
    nullif(p ->> 'photoPath', ''),
    (p ->> 'urgency')::public.urgency,
    p ->> 'category',
    nullif(p ->> 'baselineMinutes', '')::integer,
    coalesce((p ->> 'isEmergency')::boolean, false),
    nullif(p ->> 'emergencyPriority', ''),
    nullif(p ->> 'estimatedDowntimeCostInr', '')::numeric,
    p_ip_hash,
    coalesce((p ->> 'isSample')::boolean, false)
  )
  returning id, ref into v_id, v_ref;

  insert into public.events (request_id, type, actor, payload)
  values (
    v_id,
    'REQUEST_CREATED',
    'buyer',
    jsonb_build_object(
      'is_emergency', coalesce((p ->> 'isEmergency')::boolean, false),
      'emergency_priority', nullif(p ->> 'emergencyPriority', '')
    )
  );

  out_id := v_id;
  out_ref := v_ref;
  return next;
end
$$;

-- 7. RLS & Grants (operator read/write + service_role full access)
alter table public.supplier_emergency_availability enable row level security;
alter table public.notifications enable row level security;

drop policy if exists ops_select on public.supplier_emergency_availability;
drop policy if exists ops_insert on public.supplier_emergency_availability;
drop policy if exists ops_update on public.supplier_emergency_availability;

create policy ops_select on public.supplier_emergency_availability
  for select to authenticated using ((select public.is_operator()));
create policy ops_insert on public.supplier_emergency_availability
  for insert to authenticated with check ((select public.is_operator()));
create policy ops_update on public.supplier_emergency_availability
  for update to authenticated
  using ((select public.is_operator()))
  with check ((select public.is_operator()));

drop policy if exists ops_select on public.notifications;
drop policy if exists ops_insert on public.notifications;
drop policy if exists ops_update on public.notifications;

create policy ops_select on public.notifications
  for select to authenticated using ((select public.is_operator()));
create policy ops_insert on public.notifications
  for insert to authenticated with check ((select public.is_operator()));
create policy ops_update on public.notifications
  for update to authenticated
  using ((select public.is_operator()))
  with check ((select public.is_operator()));

revoke all on table public.supplier_emergency_availability from anon, authenticated;
revoke all on table public.notifications from anon, authenticated;

grant select, insert, update on table public.supplier_emergency_availability to authenticated;
grant select, insert, update on table public.notifications to authenticated;

grant all on table public.supplier_emergency_availability to service_role;
grant all on table public.notifications to service_role;

-- Allow authenticated operators to persist NightShift sourcing_sessions
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'sourcing_sessions'
  ) then
    drop policy if exists ops_insert on public.sourcing_sessions;
    drop policy if exists ops_update on public.sourcing_sessions;
    create policy ops_insert on public.sourcing_sessions
      for insert to authenticated with check ((select public.is_operator()));
    create policy ops_update on public.sourcing_sessions
      for update to authenticated
      using ((select public.is_operator()))
      with check ((select public.is_operator()));
    grant select, insert, update on table public.sourcing_sessions to authenticated;
  end if;
end $$;

-- Reload PostgREST schema cache so new tables/columns are immediately visible
notify pgrst, 'reload schema';
