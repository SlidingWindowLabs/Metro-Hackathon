create index requests_queue_idx on public.requests (status, needed_by);
create index requests_buyer_idx on public.requests (buyer_id);
create index requests_ip_idx on public.requests (ip_hash, created_at);
create index offers_request_idx on public.offers (request_id);
create index offers_supplier_idx on public.offers (supplier_id);
create index events_request_idx on public.events (request_id, at);
create index catalog_pn_trgm on public.catalog_parts using gin (part_number_norm extensions.gin_trgm_ops);
create index catalog_desc_trgm on public.catalog_parts using gin (description extensions.gin_trgm_ops);

create unique index offers_one_accepted on public.offers (request_id) where status = 'accepted';

create or replace function public.set_part_number_norm()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.part_number_norm := nullif(public.normalize_part_number(new.part_number), '');
  return new;
end
$$;

create trigger requests_norm
  before insert or update of part_number on public.requests
  for each row execute function public.set_part_number_norm();

create trigger catalog_norm
  before insert or update of part_number on public.catalog_parts
  for each row execute function public.set_part_number_norm();
