create or replace function public.set_request_status(p_request_id uuid, p_to public.request_status)
returns public.request_status
language plpgsql
set search_path = ''
as $$
declare
  v_from public.request_status;
begin
  if p_to = 'CANCELLED' then raise exception 'use_cancel_request'; end if;
  if p_to = 'READY' and not exists (
    select 1 from public.requests r where r.id = p_request_id and r.accepted_offer_id is not null
  ) then
    raise exception 'no_accepted_offer';
  end if;
  v_from := public.apply_transition(p_request_id, p_to, 'operator');
  insert into public.events (request_id, type, actor, payload)
    values (p_request_id, 'STATUS_CHANGED', 'operator', jsonb_build_object('from', v_from, 'to', p_to));
  return p_to;
end
$$;

create or replace function public.set_offer_status(p_offer_id uuid, p_to public.offer_status)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_req uuid;
  v_from public.offer_status;
begin
  if p_to not in ('no_reply', 'withdrawn') then raise exception 'bad_arguments'; end if;
  select o.request_id into v_req from public.offers o where o.id = p_offer_id;
  if v_req is null then raise exception 'offer_not_found'; end if;
  perform 1 from public.requests where id = v_req for update;
  select o.status into v_from from public.offers o where o.id = p_offer_id for update;
  if v_from not in ('requested', 'confirmed') or (p_to = 'no_reply' and v_from <> 'requested') then
    raise exception 'offer_closed';
  end if;
  update public.offers set status = p_to where id = p_offer_id;
  insert into public.events (request_id, offer_id, type, actor, payload)
    values (v_req, p_offer_id, 'OFFER_STATUS_CHANGED', 'operator',
            jsonb_build_object('from', v_from, 'to', p_to));
  if exists (select 1 from public.requests r where r.id = v_req and r.status = 'OFFER_RECEIVED')
     and not exists (select 1 from public.offers o where o.request_id = v_req and o.status = 'confirmed') then
    perform public.apply_transition(v_req, 'SOURCING', 'system');
  end if;
end
$$;

create or replace function public.update_offer_meta(p_offer_id uuid, p_distance_bucket text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.offers set distance_bucket = p_distance_bucket where id = p_offer_id;
  if not found then raise exception 'offer_not_found'; end if;
end
$$;

create or replace function public.log_event(
  p_request_id uuid, p_offer_id uuid, p_type text, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_type not in ('MANUAL_NOTE', 'PHYSICAL_CHECK') then raise exception 'bad_arguments'; end if;
  perform 1 from public.requests where id = p_request_id;
  if not found then raise exception 'request_not_found'; end if;
  if p_type = 'MANUAL_NOTE' and (
    coalesce(p_payload ->> 'text', '') = '' or char_length(p_payload ->> 'text') > 500
  ) then
    raise exception 'bad_arguments';
  end if;
  if p_type = 'PHYSICAL_CHECK' then
    if coalesce(jsonb_typeof(p_payload -> 'matches'), '') <> 'boolean' then
      raise exception 'bad_arguments';
    end if;
    perform 1 from public.requests
      where id = p_request_id and accepted_offer_id = p_offer_id
        and status in ('ACCEPTED', 'READY', 'RECEIVED');
    if not found then raise exception 'request_not_acceptable'; end if;
  end if;
  insert into public.events (request_id, offer_id, type, actor, payload)
    values (p_request_id, p_offer_id, p_type, 'operator', p_payload);
end
$$;

create or replace function public.set_request_sample(p_request_id uuid, p_is_sample boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.requests set is_sample = p_is_sample, updated_at = now() where id = p_request_id;
  if not found then raise exception 'request_not_found'; end if;
  insert into public.events (request_id, type, actor, payload)
    values (p_request_id, 'MANUAL_NOTE', 'operator',
            jsonb_build_object('text', case when p_is_sample then 'Marked as simulated' else 'Marked as live' end));
end
$$;

create or replace function public.search_parts(q text, max_rows integer default 8)
returns table (
  id uuid, manufacturer text, part_number text, description text,
  category text, score real
)
language sql
stable
set search_path = ''
as $$
  select c.id, c.manufacturer, c.part_number, c.description, c.category,
         greatest(extensions.similarity(c.part_number_norm, public.normalize_part_number(q)),
                  extensions.similarity(c.description, q)) as score
  from public.catalog_parts c
  where c.part_number_norm operator(extensions.%) public.normalize_part_number(q)
     or c.description operator(extensions.%) q
  order by score desc
  limit max_rows
$$;

create or replace function public.metrics_summary(p_include_sample boolean default false)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not (select public.is_operator()) then raise exception 'forbidden'; end if;
  with r as (
    select * from public.requests where p_include_sample or not is_sample
  ), chk as (
    select (e.payload ->> 'matches')::boolean as matches
    from public.events e join r on r.id = e.request_id where e.type = 'PHYSICAL_CHECK'
  )
  select jsonb_build_object(
    'includeSample', p_include_sample,
    'counts', jsonb_build_object(
      'requests', (select count(*) from r),
      'withConfirmedOffer', (select count(*) from r where first_offer_at is not null),
      'accepted', (select count(*) from r where accepted_at is not null),
      'received', (select count(*) from r where received_at is not null),
      'fitted', (select count(*) from r where status = 'CLOSED_FITTED')
    ),
    'ttfcMin', jsonb_build_object(
      'median', (select percentile_cont(0.5) within group (
                   order by extract(epoch from (first_offer_at - created_at)) / 60)
                 from r where first_offer_at is not null),
      'n', (select count(*) from r where first_offer_at is not null)
    ),
    'timeToAcceptMin', jsonb_build_object(
      'median', (select percentile_cont(0.5) within group (
                   order by extract(epoch from (accepted_at - created_at)) / 60)
                 from r where accepted_at is not null),
      'n', (select count(*) from r where accepted_at is not null)
    ),
    'timeToReceiptMin', jsonb_build_object(
      'median', (select percentile_cont(0.5) within group (
                   order by extract(epoch from (received_at - created_at)) / 60)
                 from r where received_at is not null),
      'n', (select count(*) from r where received_at is not null)
    ),
    'fulfilment', jsonb_build_object(
      'onTime', (select count(*) from r where received_at is not null and received_at <= needed_by),
      'total', (select count(*) from r)
    ),
    'confirmationAccuracy', jsonb_build_object(
      'matched', (select count(*) from chk where matches),
      'checked', (select count(*) from chk)
    ),
    'technicalAcceptance', jsonb_build_object(
      'fitted', (select count(*) from r where status = 'CLOSED_FITTED'),
      'received', (select count(*) from r where received_at is not null)
    ),
    'rows', coalesce((
      select jsonb_agg(q.x order by q.created_at desc) from (
        select r.created_at, jsonb_build_object(
          'ref', r.ref, 'createdAt', r.created_at, 'status', r.status,
          'ttfcMin', extract(epoch from (r.first_offer_at - r.created_at)) / 60,
          'baselineMin', r.buyer_baseline_minutes,
          'onTime', case when r.received_at is null then null else r.received_at <= r.needed_by end,
          'isSample', r.is_sample
        ) as x
        from r order by r.created_at desc limit 100
      ) q
    ), '[]'::jsonb),
    'suppliers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'supplierId', s.id, 'name', s.name, 'sent', t.sent,
        'confirmed', t.confirmed, 'avgResponseMin', t.avg_min
      ))
      from (
        select o.supplier_id, count(*) as sent,
               count(*) filter (where o.status in ('confirmed', 'accepted', 'not_selected')) as confirmed,
               avg(extract(epoch from (o.responded_at - o.requested_at)) / 60) as avg_min
        from public.offers o join r on r.id = o.request_id
        group by o.supplier_id
      ) t
      join public.suppliers s on s.id = t.supplier_id
    ), '[]'::jsonb)
  ) into v;
  return v;
end
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.is_operator() to authenticated;
grant execute on function public.metrics_summary(boolean) to authenticated;
