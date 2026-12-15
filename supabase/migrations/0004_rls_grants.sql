create or replace function public.is_operator()
returns boolean
language sql
stable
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
alter table public.request_transitions enable row level security;
alter table public.rate_limits enable row level security;

create policy ops_select on public.buyers for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.suppliers for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.catalog_parts for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.requests for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.offers for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.events for select to authenticated using ((select public.is_operator()));
create policy ops_select on public.request_transitions for select to authenticated using ((select public.is_operator()));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.buyers, public.suppliers, public.catalog_parts, public.requests,
  public.offers, public.events, public.request_transitions to authenticated;
grant select, insert, update, delete on public.buyers, public.suppliers, public.catalog_parts,
  public.requests, public.offers, public.rate_limits to service_role;
grant select, insert on public.events to service_role;
grant select on public.request_transitions to service_role;
