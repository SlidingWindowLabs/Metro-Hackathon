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
  ref text not null default public.new_ref(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_revoked_at timestamptz,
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
  constraint requests_ref_key unique (ref),
  constraint part_or_photo check (part_number is not null or photo_path is not null)
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  token_revoked_at timestamptz,
  request_id uuid not null references public.requests (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id),
  status public.offer_status not null default 'requested',
  source text not null default 'supplier_link'
    check (source in ('supplier_link', 'phone', 'whatsapp', 'in_person')),
  last_response_key uuid,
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
  expires_at timestamptz not null default (now() + interval '24 hours'),
  unique (request_id, supplier_id),
  constraint offers_request_id_id_key unique (request_id, id),
  constraint confirmed_needs_fields check (
    status not in ('confirmed', 'accepted') or (
      condition is not null and quantity_available > 0 and unit_price_inr is not null
      and ready_by is not null and delivery_mode is not null and photo_path is not null
    )
  )
);

alter table public.requests
  add constraint requests_accepted_same_request
  foreign key (id, accepted_offer_id) references public.offers (request_id, id);

create table public.events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.requests (id) on delete cascade,
  offer_id uuid references public.offers (id) on delete set null,
  type text not null check (type in (
    'REQUEST_CREATED', 'OFFER_REQUESTED', 'OFFER_CONFIRMED', 'OFFER_AMENDED',
    'OFFER_DECLINED', 'OFFER_ACCEPTED', 'OFFER_STATUS_CHANGED', 'STATUS_CHANGED',
    'RECEIVED', 'OUTCOME_FITTED', 'OUTCOME_MISMATCH', 'REQUEST_CANCELLED',
    'LINK_REISSUED', 'LINK_REVOKED', 'MANUAL_NOTE', 'PHYSICAL_CHECK'
  )),
  actor public.event_actor not null,
  payload jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);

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
