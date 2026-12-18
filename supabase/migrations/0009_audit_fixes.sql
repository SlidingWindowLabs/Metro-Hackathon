-- Audit fix-forward migration:
-- 1. Sourcing rounds to prevent mismatch reopen deadlocks
-- 2. Additional transitions (SOURCING -> CLOSED_MISMATCH, SOURCING -> OFFER_RECEIVED)
-- 3. Supplier onboarding fields (address, gst_number) + supplier_stats view
-- 4. replace_token refreshes offer expires_at on reissue
-- 5. update_offer_meta bumps requests.updated_at for ETag invalidation
-- 6. broadcast_ops_change includes request_id for offers

alter table public.requests
  add column if not exists round integer not null default 1 check (round >= 1);

alter table public.offers
  add column if not exists round integer not null default 1 check (round >= 1);

alter table public.offers
  drop constraint if exists offers_request_id_supplier_id_key;

alter table public.offers
  add constraint offers_request_supplier_round_key unique (request_id, supplier_id, round);

alter table public.suppliers
  add column if not exists address text,
  add column if not exists gst_number text;

insert into public.request_transitions (from_status, to_status, actor) values
  ('SOURCING', 'CLOSED_MISMATCH', 'operator'),
  ('SOURCING', 'OFFER_RECEIVED', 'operator')
on conflict do nothing;

create or replace function public.create_offers(
  p_request_id uuid, p_supplier_ids uuid[], p_token_hashes text[])
returns table (out_offer_id uuid, out_supplier_id uuid, out_expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_status public.request_status;
  v_round integer;
  v_existing integer;
  v_offer uuid;
  v_exp timestamptz := now() + interval '24 hours';
begin
  if coalesce(array_length(p_supplier_ids, 1), 0) not between 1 and 5 then
    raise exception 'max_suppliers';
  end if;
  if array_length(p_supplier_ids, 1) <> coalesce(array_length(p_token_hashes, 1), 0) then
    raise exception 'bad_arguments';
  end if;

  select status, round into v_status, v_round from public.requests where id = p_request_id for update;
  if v_status is null then raise exception 'request_not_found'; end if;
  if v_status not in ('NEW', 'SOURCING', 'OFFER_RECEIVED') then raise exception 'request_closed'; end if;

  select count(*) into v_existing from public.offers o
    where o.request_id = p_request_id and o.round = v_round and o.status <> 'withdrawn';
  if v_existing + array_length(p_supplier_ids, 1) > 10 then raise exception 'max_suppliers'; end if;

  for i in 1..array_length(p_supplier_ids, 1) loop
    insert into public.offers (token_hash, request_id, supplier_id, round, expires_at)
      values (p_token_hashes[i], p_request_id, p_supplier_ids[i], v_round, v_exp)
      returning id into v_offer;
    insert into public.events (request_id, offer_id, type, actor)
      values (p_request_id, v_offer, 'OFFER_REQUESTED', 'operator');
    out_offer_id := v_offer;
    out_supplier_id := p_supplier_ids[i];
    out_expires_at := v_exp;
    return next;
  end loop;

  if v_status = 'NEW' then
    perform public.apply_transition(p_request_id, 'SOURCING', 'operator');
  end if;
end
$$;

create or replace function public.mark_outcome(
  p_request_id uuid, p_outcome text, p_reason text,
  p_actor public.event_actor default 'buyer')
returns public.request_status
language plpgsql
set search_path = ''
as $$
declare
  v_status public.request_status;
  v_acc uuid;
begin
  select status, accepted_offer_id into v_status, v_acc
    from public.requests where id = p_request_id for update;
  if v_status is null then raise exception 'request_not_found'; end if;

  if p_outcome = 'received' then
    perform public.apply_transition(p_request_id, 'RECEIVED', p_actor);
    insert into public.events (request_id, type, actor) values (p_request_id, 'RECEIVED', p_actor);
    return 'RECEIVED';
  elsif p_outcome = 'fitted' then
    perform public.apply_transition(p_request_id, 'CLOSED_FITTED', p_actor);
    insert into public.events (request_id, type, actor) values (p_request_id, 'OUTCOME_FITTED', p_actor);
    return 'CLOSED_FITTED';
  elsif p_outcome = 'not_fitted' then
    if p_reason is null or char_length(p_reason) not between 5 and 300 then
      raise exception 'reason_required';
    end if;
    perform public.apply_transition(p_request_id, 'SOURCING', p_actor);
    update public.offers set status = 'withdrawn' where id = v_acc;
    update public.requests set
      accepted_offer_id = null,
      outcome_reason = p_reason,
      mismatch_count = mismatch_count + 1,
      round = round + 1
    where id = p_request_id;
    insert into public.events (request_id, offer_id, type, actor, payload)
      values (p_request_id, v_acc, 'OUTCOME_MISMATCH', p_actor, jsonb_build_object('reason', p_reason));
    return 'SOURCING';
  end if;
  raise exception 'bad_arguments';
end
$$;

create or replace function public.replace_token(
  p_kind text, p_id uuid, p_new_hash text,
  p_actor public.event_actor default 'operator')
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_req uuid;
begin
  if p_kind = 'request' then
    update public.requests set
      token_hash = coalesce(p_new_hash, token_hash),
      token_revoked_at = case when p_new_hash is null then now() else null end,
      updated_at = now()
    where id = p_id returning id into v_req;
  elsif p_kind = 'offer' then
    update public.offers set
      token_hash = coalesce(p_new_hash, token_hash),
      token_revoked_at = case when p_new_hash is null then now() else null end,
      expires_at = case
        when p_new_hash is not null then greatest(expires_at, now() + interval '24 hours')
        else expires_at end
    where id = p_id returning request_id into v_req;
  else
    raise exception 'bad_arguments';
  end if;
  if v_req is null then raise exception 'request_not_found'; end if;
  insert into public.events (request_id, offer_id, type, actor, payload)
  values (
    v_req,
    case when p_kind = 'offer' then p_id end,
    case when p_new_hash is null then 'LINK_REVOKED' else 'LINK_REISSUED' end,
    p_actor,
    jsonb_build_object('kind', p_kind)
  );
end
$$;

create or replace function public.update_offer_meta(p_offer_id uuid, p_distance_bucket text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_req uuid;
begin
  update public.offers set distance_bucket = p_distance_bucket
    where id = p_offer_id returning request_id into v_req;
  if v_req is null then raise exception 'offer_not_found'; end if;
  update public.requests set updated_at = now() where id = v_req;
end
$$;

create or replace function public.broadcast_ops_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    payload => jsonb_build_object(
      'table', tg_table_name,
      'id', new.id,
      'request_id', case when tg_table_name = 'offers' then new.request_id else new.id end,
      'op', tg_op
    ),
    event => 'change',
    topic => 'ops:queue',
    private => true
  );
  return new;
end
$$;

create or replace view public.supplier_stats with (security_invoker = true) as
select
  o.supplier_id,
  count(*) as offers_sent,
  count(*) filter (where o.status in ('confirmed', 'accepted', 'not_selected')) as confirmed,
  avg(extract(epoch from (o.responded_at - o.requested_at)) / 60) as avg_response_min
from public.offers o
group by o.supplier_id;

grant select on public.supplier_stats to authenticated, service_role;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.is_operator() to authenticated;
grant execute on function public.metrics_summary(boolean) to authenticated;
