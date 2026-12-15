create extension if not exists pg_trgm with schema extensions;

create type public.supplier_type as enum ('dealer', 'repair_shop', 'factory');
create type public.urgency as enum ('now', 'today', 'this_week');
create type public.request_status as enum (
  'NEW', 'SOURCING', 'OFFER_RECEIVED', 'ACCEPTED', 'READY', 'RECEIVED',
  'CLOSED_FITTED', 'CLOSED_MISMATCH', 'NO_SUPPLY', 'CANCELLED'
);
create type public.offer_status as enum (
  'requested', 'confirmed', 'declined', 'no_reply', 'accepted', 'not_selected', 'withdrawn'
);
create type public.offer_condition as enum ('new_sealed', 'new_open', 'refurbished');
create type public.delivery_mode as enum ('pickup', 'delivery');
create type public.event_actor as enum ('buyer', 'supplier', 'operator', 'system');

create or replace function public.normalize_part_number(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p, ''), '[ ./-]', '', 'g'))
$$;

create or replace function public.new_ref()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  out_ref text := 'MP-';
begin
  for i in 1..5 loop
    out_ref := out_ref || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
  end loop;
  return out_ref;
end
$$;
