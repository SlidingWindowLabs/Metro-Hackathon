-- Migration 0013: RelayReserve Government Warehouse Inventory & Automatic Replenishment
-- Additive, backward-compatible changes only.

-- 1. PO reference generator (PO-XXXXX)
create or replace function public.new_po_ref()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  out_ref text := 'PO-';
begin
  for i in 1..5 loop
    out_ref := out_ref || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
  end loop;
  return out_ref;
end
$$;

-- 2. Warehouse locations
create table if not exists public.warehouse_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  address text,
  area text not null,
  lat double precision,
  lng double precision,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

-- 3. Warehouse inventory per location + normalized part number
create table if not exists public.warehouse_inventory (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouse_locations(id) on delete cascade,
  product_id uuid references public.catalog_parts(id) on delete set null,
  part_name text not null,
  part_number text not null,
  part_number_norm text not null,
  manufacturer text,
  category text not null,
  physical_quantity integer not null default 0 check (physical_quantity >= 0),
  reserved_quantity integer not null default 0 check (reserved_quantity >= 0),
  pending_demand integer not null default 0 check (pending_demand >= 0),
  minimum_stock_level integer not null default 0 check (minimum_stock_level >= 0),
  reorder_quantity integer not null default 1 check (reorder_quantity >= 1),
  lead_time_days integer not null default 3 check (lead_time_days >= 1),
  shelf_location text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (warehouse_id, part_number_norm)
);

create index if not exists warehouse_inventory_wh_idx
  on public.warehouse_inventory (warehouse_id, category);

create index if not exists warehouse_inventory_pn_idx
  on public.warehouse_inventory (part_number_norm);

create or replace function public.warehouse_inventory_sync_norm()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.part_number_norm := public.normalize_part_number(new.part_number);
  return new;
end
$$;

drop trigger if exists warehouse_inventory_norm_trg on public.warehouse_inventory;
create trigger warehouse_inventory_norm_trg
  before insert or update of part_number on public.warehouse_inventory
  for each row execute function public.warehouse_inventory_sync_norm();

-- 4. Inventory movements ledger
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouse_locations(id) on delete cascade,
  inventory_id uuid not null references public.warehouse_inventory(id) on delete cascade,
  movement_type text not null check (movement_type in (
    'stock_received',
    'stock_issued',
    'stock_reserved',
    'reservation_released',
    'stock_adjustment',
    'damaged_stock'
  )),
  quantity integer not null,
  physical_before integer not null,
  physical_after integer not null,
  reserved_before integer not null,
  reserved_after integer not null,
  reference_type text,
  reference_id text,
  performed_by uuid,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_inv_idx
  on public.inventory_movements (inventory_id, created_at desc);

create index if not exists inventory_movements_wh_idx
  on public.inventory_movements (warehouse_id, created_at desc);

-- 5. Replenishment alerts (max 1 active/acknowledged per warehouse+inventory)
create table if not exists public.replenishment_alerts (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouse_locations(id) on delete cascade,
  inventory_id uuid not null references public.warehouse_inventory(id) on delete cascade,
  available_quantity integer not null,
  threshold integer not null,
  reorder_quantity integer not null,
  pending_demand integer not null default 0,
  severity text not null check (severity in ('low_stock', 'critical_stock', 'out_of_stock')),
  status text not null default 'active' check (status in ('active', 'acknowledged', 'resolved')),
  stockout_risk text,
  recommended_action text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create unique index if not exists replenishment_alerts_open_uniq
  on public.replenishment_alerts (warehouse_id, inventory_id)
  where status in ('active', 'acknowledged');

create index if not exists replenishment_alerts_status_idx
  on public.replenishment_alerts (status, severity, created_at desc);

-- 6. Replenishment orders (max 1 open PO per warehouse+inventory)
create table if not exists public.replenishment_orders (
  id uuid primary key default gen_random_uuid(),
  po_ref text not null unique default public.new_po_ref(),
  warehouse_id uuid not null references public.warehouse_locations(id) on delete cascade,
  inventory_id uuid not null references public.warehouse_inventory(id) on delete cascade,
  alert_id uuid references public.replenishment_alerts(id) on delete set null,
  part_name text not null,
  part_number text not null,
  part_number_norm text not null,
  manufacturer text,
  category text not null,
  available_stock_at_creation integer not null,
  order_quantity integer not null check (order_quantity >= 1),
  received_quantity integer not null default 0 check (received_quantity >= 0),
  damaged_quantity integer not null default 0 check (damaged_quantity >= 0),
  required_delivery_date timestamptz,
  estimated_unit_price_inr numeric(12, 2),
  estimated_total_inr numeric(12, 2),
  status text not null default 'draft_generated' check (status in (
    'draft_generated',
    'pending_approval',
    'approved',
    'submitted',
    'supplier_accepted',
    'partially_fulfilled',
    'fulfilled',
    'received',
    'closed',
    'rejected',
    'cancelled',
    'supplier_declined',
    'expired'
  )),
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  rejection_reason text,
  linked_request_id uuid references public.requests(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists replenishment_orders_open_uniq
  on public.replenishment_orders (warehouse_id, inventory_id)
  where status in (
    'draft_generated',
    'pending_approval',
    'approved',
    'submitted',
    'supplier_accepted',
    'partially_fulfilled'
  );

create index if not exists replenishment_orders_status_idx
  on public.replenishment_orders (status, created_at desc);

create index if not exists replenishment_orders_wh_idx
  on public.replenishment_orders (warehouse_id, created_at desc);

-- 7. Replenishment order supplier candidates & selections
create table if not exists public.replenishment_order_suppliers (
  id uuid primary key default gen_random_uuid(),
  replenishment_order_id uuid not null references public.replenishment_orders(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  recommendation_rank integer,
  recommendation_score numeric(5, 2),
  score_breakdown jsonb not null default '{}'::jsonb,
  explanation text,
  is_manual_selection boolean not null default false,
  selection_status text not null default 'recommended' check (selection_status in (
    'recommended',
    'selected',
    'removed',
    'replaced',
    'finalized'
  )),
  quoted_price_inr numeric(12, 2),
  estimated_delivery_days integer,
  supplier_response_status text not null default 'pending' check (supplier_response_status in (
    'pending',
    'requested',
    'quoted',
    'accepted',
    'declined'
  )),
  offer_id uuid references public.offers(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (replenishment_order_id, supplier_id)
);

create index if not exists replenishment_order_suppliers_order_idx
  on public.replenishment_order_suppliers (replenishment_order_id, recommendation_rank asc);

-- 8. Replenishment receipts
create table if not exists public.replenishment_receipts (
  id uuid primary key default gen_random_uuid(),
  replenishment_order_id uuid not null references public.replenishment_orders(id) on delete cascade,
  warehouse_id uuid not null references public.warehouse_locations(id) on delete cascade,
  inventory_id uuid not null references public.warehouse_inventory(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  received_quantity integer not null check (received_quantity >= 0),
  damaged_quantity integer not null check (damaged_quantity >= 0),
  accepted_quantity integer not null check (accepted_quantity >= 0),
  invoice_ref text,
  notes text,
  received_by uuid,
  received_at timestamptz not null default now()
);

create index if not exists replenishment_receipts_order_idx
  on public.replenishment_receipts (replenishment_order_id, received_at desc);

-- 9. Replenishment audit logs
create table if not exists public.replenishment_audit_logs (
  id uuid primary key default gen_random_uuid(),
  replenishment_order_id uuid not null references public.replenishment_orders(id) on delete cascade,
  actor_id uuid,
  actor_role text,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists replenishment_audit_logs_order_idx
  on public.replenishment_audit_logs (replenishment_order_id, created_at desc);

-- Covering indexes for RelayReserve foreign keys
create index if not exists warehouse_inventory_product_idx
  on public.warehouse_inventory (product_id) where product_id is not null;
create index if not exists replenishment_alerts_inv_idx
  on public.replenishment_alerts (inventory_id);
create index if not exists replenishment_orders_alert_idx
  on public.replenishment_orders (alert_id) where alert_id is not null;
create index if not exists replenishment_orders_inv_idx
  on public.replenishment_orders (inventory_id);
create index if not exists replenishment_orders_req_idx
  on public.replenishment_orders (linked_request_id) where linked_request_id is not null;
create index if not exists replenishment_order_suppliers_sup_idx
  on public.replenishment_order_suppliers (supplier_id);
create index if not exists replenishment_order_suppliers_offer_idx
  on public.replenishment_order_suppliers (offer_id) where offer_id is not null;
create index if not exists replenishment_receipts_wh_idx
  on public.replenishment_receipts (warehouse_id);
create index if not exists replenishment_receipts_inv_idx
  on public.replenishment_receipts (inventory_id);
create index if not exists replenishment_receipts_sup_idx
  on public.replenishment_receipts (supplier_id) where supplier_id is not null;

-- 10. Atomic RPC: record_inventory_movement
create or replace function public.record_inventory_movement(
  p_warehouse_id uuid,
  p_inventory_id uuid,
  p_movement_type text,
  p_quantity integer,
  p_reference_type text,
  p_reference_id text,
  p_performed_by uuid,
  p_notes text
)
returns table (
  movement_id uuid,
  physical_after integer,
  reserved_after integer
)
language plpgsql
set search_path = ''
as $$
declare
  v_inv public.warehouse_inventory%rowtype;
  v_phys_before integer;
  v_phys_after integer;
  v_res_before integer;
  v_res_after integer;
  v_mov_id uuid;
begin
  select *
  into v_inv
  from public.warehouse_inventory
  where id = p_inventory_id
    and warehouse_id = p_warehouse_id
  for update;

  if not found then
    raise exception 'Warehouse inventory record not found';
  end if;

  v_phys_before := v_inv.physical_quantity;
  v_res_before := v_inv.reserved_quantity;

  if p_movement_type = 'stock_received' then
    if p_quantity <= 0 then
      raise exception 'stock_received requires positive quantity';
    end if;
    v_phys_after := v_phys_before + p_quantity;
    v_res_after := v_res_before;
  elsif p_movement_type = 'stock_issued' then
    if p_quantity <= 0 then
      raise exception 'stock_issued requires positive quantity';
    end if;
    v_phys_after := v_phys_before - p_quantity;
    v_res_after := v_res_before;
  elsif p_movement_type = 'stock_reserved' then
    if p_quantity <= 0 then
      raise exception 'stock_reserved requires positive quantity';
    end if;
    v_phys_after := v_phys_before;
    v_res_after := v_res_before + p_quantity;
    if v_res_after > v_phys_after then
      raise exception 'Insufficient available stock to reserve';
    end if;
  elsif p_movement_type = 'reservation_released' then
    if p_quantity <= 0 then
      raise exception 'reservation_released requires positive quantity';
    end if;
    v_phys_after := v_phys_before;
    v_res_after := v_res_before - p_quantity;
  elsif p_movement_type = 'stock_adjustment' then
    if p_quantity = 0 then
      raise exception 'stock_adjustment requires non-zero quantity';
    end if;
    v_phys_after := v_phys_before + p_quantity;
    v_res_after := v_res_before;
  elsif p_movement_type = 'damaged_stock' then
    if p_quantity < 0 then
      raise exception 'damaged_stock requires non-negative quantity';
    end if;
    v_phys_after := v_phys_before;
    v_res_after := v_res_before;
  else
    raise exception 'Invalid movement_type: %', p_movement_type;
  end if;

  if v_phys_after < 0 or v_res_after < 0 then
    raise exception 'Inventory quantities cannot become negative';
  end if;

  update public.warehouse_inventory
  set physical_quantity = v_phys_after,
      reserved_quantity = v_res_after,
      updated_at = now()
  where id = v_inv.id;

  insert into public.inventory_movements (
    warehouse_id,
    inventory_id,
    movement_type,
    quantity,
    physical_before,
    physical_after,
    reserved_before,
    reserved_after,
    reference_type,
    reference_id,
    performed_by,
    notes
  )
  values (
    p_warehouse_id,
    p_inventory_id,
    p_movement_type,
    p_quantity,
    v_phys_before,
    v_phys_after,
    v_res_before,
    v_res_after,
    p_reference_type,
    p_reference_id,
    p_performed_by,
    p_notes
  )
  returning id into v_mov_id;

  movement_id := v_mov_id;
  physical_after := v_phys_after;
  reserved_after := v_res_after;
  return next;
end
$$;

-- 11. Atomic RPC: verify_replenishment_receipt
create or replace function public.verify_replenishment_receipt(
  p_order_id uuid,
  p_supplier_id uuid,
  p_received_qty integer,
  p_damaged_qty integer,
  p_invoice_ref text,
  p_notes text,
  p_received_by uuid
)
returns table (
  receipt_id uuid,
  accepted_quantity integer,
  new_physical_quantity integer,
  order_status text
)
language plpgsql
set search_path = ''
as $$
declare
  v_order public.replenishment_orders%rowtype;
  v_inv public.warehouse_inventory%rowtype;
  v_accepted integer;
  v_new_phys integer;
  v_total_received integer;
  v_next_status text;
  v_receipt_id uuid;
begin
  if p_received_qty < 0 or p_damaged_qty < 0 or p_damaged_qty > p_received_qty then
    raise exception 'Invalid receipt quantities';
  end if;

  select *
  into v_order
  from public.replenishment_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Replenishment order not found';
  end if;

  select *
  into v_inv
  from public.warehouse_inventory
  where id = v_order.inventory_id
  for update;

  if not found then
    raise exception 'Warehouse inventory record not found';
  end if;

  v_accepted := p_received_qty - p_damaged_qty;
  v_new_phys := v_inv.physical_quantity + v_accepted;
  v_total_received := v_order.received_quantity + v_accepted;
  v_next_status := case
    when v_total_received >= v_order.order_quantity then 'received'
    else 'partially_fulfilled'
  end;

  insert into public.replenishment_receipts (
    replenishment_order_id,
    warehouse_id,
    inventory_id,
    supplier_id,
    received_quantity,
    damaged_quantity,
    accepted_quantity,
    invoice_ref,
    notes,
    received_by
  )
  values (
    v_order.id,
    v_order.warehouse_id,
    v_order.inventory_id,
    p_supplier_id,
    p_received_qty,
    p_damaged_qty,
    v_accepted,
    p_invoice_ref,
    p_notes,
    p_received_by
  )
  returning id into v_receipt_id;

  if v_accepted > 0 then
    update public.warehouse_inventory
    set physical_quantity = v_new_phys,
        updated_at = now()
    where id = v_inv.id;

    insert into public.inventory_movements (
      warehouse_id,
      inventory_id,
      movement_type,
      quantity,
      physical_before,
      physical_after,
      reserved_before,
      reserved_after,
      reference_type,
      reference_id,
      performed_by,
      notes
    )
    values (
      v_order.warehouse_id,
      v_order.inventory_id,
      'stock_received',
      v_accepted,
      v_inv.physical_quantity,
      v_new_phys,
      v_inv.reserved_quantity,
      v_inv.reserved_quantity,
      'replenishment_receipt',
      v_receipt_id::text,
      p_received_by,
      p_notes
    );
  end if;

  if p_damaged_qty > 0 then
    insert into public.inventory_movements (
      warehouse_id,
      inventory_id,
      movement_type,
      quantity,
      physical_before,
      physical_after,
      reserved_before,
      reserved_after,
      reference_type,
      reference_id,
      performed_by,
      notes
    )
    values (
      v_order.warehouse_id,
      v_order.inventory_id,
      'damaged_stock',
      p_damaged_qty,
      v_new_phys,
      v_new_phys,
      v_inv.reserved_quantity,
      v_inv.reserved_quantity,
      'replenishment_receipt',
      v_receipt_id::text,
      p_received_by,
      p_notes
    );
  end if;

  update public.replenishment_orders
  set received_quantity = v_total_received,
      damaged_quantity = damaged_quantity + p_damaged_qty,
      status = v_next_status,
      updated_at = now()
  where id = v_order.id;

  if (v_new_phys - v_inv.reserved_quantity) > v_inv.minimum_stock_level then
    update public.replenishment_alerts
    set status = 'resolved',
        resolved_at = now()
    where warehouse_id = v_order.warehouse_id
      and inventory_id = v_order.inventory_id
      and status in ('active', 'acknowledged');
  end if;

  receipt_id := v_receipt_id;
  accepted_quantity := v_accepted;
  new_physical_quantity := v_new_phys;
  order_status := v_next_status;
  return next;
end
$$;

-- 12. RLS & Grants (match 0004_rls_grants.sql / 0011 / 0012 operator read-only pattern)
alter table public.warehouse_locations enable row level security;
alter table public.warehouse_inventory enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.replenishment_alerts enable row level security;
alter table public.replenishment_orders enable row level security;
alter table public.replenishment_order_suppliers enable row level security;
alter table public.replenishment_receipts enable row level security;
alter table public.replenishment_audit_logs enable row level security;

create policy ops_select on public.warehouse_locations
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.warehouse_inventory
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.inventory_movements
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.replenishment_alerts
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.replenishment_orders
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.replenishment_order_suppliers
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.replenishment_receipts
  for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.replenishment_audit_logs
  for select to authenticated using ((select public.is_operator()));

revoke all on table public.warehouse_locations from anon, authenticated;
revoke all on table public.warehouse_inventory from anon, authenticated;
revoke all on table public.inventory_movements from anon, authenticated;
revoke all on table public.replenishment_alerts from anon, authenticated;
revoke all on table public.replenishment_orders from anon, authenticated;
revoke all on table public.replenishment_order_suppliers from anon, authenticated;
revoke all on table public.replenishment_receipts from anon, authenticated;
revoke all on table public.replenishment_audit_logs from anon, authenticated;

grant select on table public.warehouse_locations to authenticated;
grant select on table public.warehouse_inventory to authenticated;
grant select on table public.inventory_movements to authenticated;
grant select on table public.replenishment_alerts to authenticated;
grant select on table public.replenishment_orders to authenticated;
grant select on table public.replenishment_order_suppliers to authenticated;
grant select on table public.replenishment_receipts to authenticated;
grant select on table public.replenishment_audit_logs to authenticated;

grant all on table public.warehouse_locations to service_role;
grant all on table public.warehouse_inventory to service_role;
grant all on table public.inventory_movements to service_role;
grant all on table public.replenishment_alerts to service_role;
grant all on table public.replenishment_orders to service_role;
grant all on table public.replenishment_order_suppliers to service_role;
grant all on table public.replenishment_receipts to service_role;
grant all on table public.replenishment_audit_logs to service_role;

revoke all on function public.new_po_ref() from anon, authenticated;
revoke all on function public.record_inventory_movement(uuid, uuid, text, integer, text, text, uuid, text) from anon, authenticated;
revoke all on function public.verify_replenishment_receipt(uuid, uuid, integer, integer, text, text, uuid) from anon, authenticated;

grant execute on function public.new_po_ref() to service_role;
grant execute on function public.record_inventory_movement(uuid, uuid, text, integer, text, text, uuid, text) to service_role;
grant execute on function public.verify_replenishment_receipt(uuid, uuid, integer, integer, text, text, uuid) to service_role;
