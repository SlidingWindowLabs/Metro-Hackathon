create or replace function public.apply_transition(
  p_request_id uuid, p_to public.request_status, p_actor public.event_actor)
returns public.request_status
language plpgsql
set search_path = ''
as $$
declare
  v_from public.request_status;
begin
  select status into v_from from public.requests where id = p_request_id for update;
  if v_from is null then raise exception 'request_not_found'; end if;
  if v_from = p_to then return v_from; end if;
  if not exists (
    select 1 from public.request_transitions t
    where t.from_status = v_from and t.to_status = p_to
      and (t.actor = p_actor or (p_actor = 'operator' and t.actor = 'buyer'))
  ) then
    raise exception 'illegal_transition';
  end if;

  update public.requests set
    status = p_to,
    updated_at = now(),
    accepted_at = case when p_to = 'ACCEPTED' then now() else accepted_at end,
    ready_at = case when p_to = 'READY' then now() else ready_at end,
    received_at = case when p_to = 'RECEIVED' then now() else received_at end,
    closed_at = case
      when p_to in ('CLOSED_FITTED', 'CLOSED_MISMATCH', 'CANCELLED', 'NO_SUPPLY') then now()
      when p_to = 'SOURCING' then null
      else closed_at end
  where id = p_request_id;
  return v_from;
end
$$;

create or replace function public.hit_rate_limit(
  p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_window timestamptz :=
    to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limits as rl (key, window_start, hits)
    values (p_key, v_window, 1)
    on conflict (key, window_start) do update set hits = rl.hits + 1
    returning rl.hits into v_hits;
  return v_hits <= p_limit;
end
$$;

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
    buyer_baseline_minutes, ip_hash, is_sample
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
    p_ip_hash,
    coalesce((p ->> 'isSample')::boolean, false)
  )
  returning id, ref into v_id, v_ref;

  insert into public.events (request_id, type, actor)
  values (v_id, 'REQUEST_CREATED', 'buyer');

  out_id := v_id;
  out_ref := v_ref;
  return next;
end
$$;

create or replace function public.create_offers(
  p_request_id uuid, p_supplier_ids uuid[], p_token_hashes text[])
returns table (out_offer_id uuid, out_supplier_id uuid, out_expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  v_status public.request_status;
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

  select status into v_status from public.requests where id = p_request_id for update;
  if v_status is null then raise exception 'request_not_found'; end if;
  if v_status not in ('NEW', 'SOURCING', 'OFFER_RECEIVED') then raise exception 'request_closed'; end if;

  select count(*) into v_existing from public.offers o
    where o.request_id = p_request_id and o.status <> 'withdrawn';
  if v_existing + array_length(p_supplier_ids, 1) > 10 then raise exception 'max_suppliers'; end if;

  for i in 1..array_length(p_supplier_ids, 1) loop
    insert into public.offers (token_hash, request_id, supplier_id, expires_at)
      values (p_token_hashes[i], p_request_id, p_supplier_ids[i], v_exp)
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

create or replace function public.record_offer_response(
  p_offer_id uuid, p_actor public.event_actor, p_source text, p_idempotency_key uuid,
  p_decision text, p_condition public.offer_condition, p_part_number text, p_qty integer,
  p_price numeric, p_mode public.delivery_mode, p_ready_by timestamptz,
  p_photo_path text, p_notes text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_req uuid;
  v_req_status public.request_status;
  v_status public.offer_status;
  v_exp timestamptz;
  v_key uuid;
begin
  select o.request_id into v_req from public.offers o where o.id = p_offer_id;
  if v_req is null then raise exception 'offer_not_found'; end if;

  select r.status into v_req_status from public.requests r where r.id = v_req for update;
  select o.status, o.expires_at, o.last_response_key into v_status, v_exp, v_key
    from public.offers o where o.id = p_offer_id for update;

  if p_idempotency_key is not null and v_key = p_idempotency_key then return 'unchanged'; end if;
  if v_status in ('accepted', 'not_selected', 'withdrawn') then raise exception 'offer_closed'; end if;
  if v_req_status not in ('SOURCING', 'OFFER_RECEIVED') then raise exception 'request_closed'; end if;
  if p_actor = 'supplier' and v_exp < now() then raise exception 'offer_expired'; end if;

  if p_decision = 'decline' then
    update public.offers set
      status = 'declined',
      source = p_source,
      responded_at = coalesce(responded_at, now()),
      last_response_key = p_idempotency_key
    where id = p_offer_id;
    insert into public.events (request_id, offer_id, type, actor)
      values (v_req, p_offer_id, 'OFFER_DECLINED', p_actor);
    if v_req_status = 'OFFER_RECEIVED' and not exists (
      select 1 from public.offers o where o.request_id = v_req and o.status = 'confirmed'
    ) then
      perform public.apply_transition(v_req, 'SOURCING', 'system');
    end if;
    return 'declined';
  end if;

  update public.offers set
    status = 'confirmed',
    condition = p_condition,
    part_number_confirmed = p_part_number,
    quantity_available = p_qty,
    unit_price_inr = p_price,
    delivery_mode = p_mode,
    ready_by = p_ready_by,
    photo_path = p_photo_path,
    notes = p_notes,
    source = p_source,
    last_response_key = p_idempotency_key,
    responded_at = coalesce(responded_at, now()),
    amended_count = amended_count + case when v_status = 'confirmed' then 1 else 0 end
  where id = p_offer_id;

  update public.requests set
    first_offer_at = coalesce(first_offer_at, now()),
    updated_at = now()
  where id = v_req;

  if v_req_status = 'SOURCING' then
    perform public.apply_transition(v_req, 'OFFER_RECEIVED', 'system');
  end if;

  insert into public.events (request_id, offer_id, type, actor, payload)
  values (
    v_req,
    p_offer_id,
    case when v_status = 'confirmed' then 'OFFER_AMENDED' else 'OFFER_CONFIRMED' end,
    p_actor,
    jsonb_build_object('qty', p_qty, 'price', p_price, 'ready_by', p_ready_by, 'source', p_source)
  );
  return 'confirmed';
end
$$;

create or replace function public.accept_offer(p_request_id uuid, p_offer_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.requests where id = p_request_id and status = 'OFFER_RECEIVED' for update;
  if not found then raise exception 'request_not_acceptable'; end if;

  update public.offers set status = 'accepted'
    where id = p_offer_id and request_id = p_request_id and status = 'confirmed';
  if not found then raise exception 'offer_not_confirmed'; end if;

  update public.offers set status = 'not_selected'
    where request_id = p_request_id and id <> p_offer_id and status = 'confirmed';
  update public.offers set status = 'withdrawn'
    where request_id = p_request_id and id <> p_offer_id and status = 'requested';

  perform public.apply_transition(p_request_id, 'ACCEPTED', 'buyer');
  update public.requests set accepted_offer_id = p_offer_id where id = p_request_id;
  insert into public.events (request_id, offer_id, type, actor)
    values (p_request_id, p_offer_id, 'OFFER_ACCEPTED', 'buyer');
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
      mismatch_count = mismatch_count + 1
    where id = p_request_id;
    insert into public.events (request_id, offer_id, type, actor, payload)
      values (p_request_id, v_acc, 'OUTCOME_MISMATCH', p_actor, jsonb_build_object('reason', p_reason));
    return 'SOURCING';
  end if;
  raise exception 'bad_arguments';
end
$$;

create or replace function public.cancel_request(p_request_id uuid, p_actor public.event_actor)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.apply_transition(p_request_id, 'CANCELLED', p_actor);
  update public.offers set status = 'withdrawn'
    where request_id = p_request_id and status in ('requested', 'confirmed', 'accepted');
  insert into public.events (request_id, type, actor) values (p_request_id, 'REQUEST_CANCELLED', p_actor);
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
      token_revoked_at = case when p_new_hash is null then now() else null end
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

alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.is_operator() to authenticated;
