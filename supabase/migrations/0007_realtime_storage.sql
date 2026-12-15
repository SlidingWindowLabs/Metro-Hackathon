create or replace function public.broadcast_ops_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    payload => jsonb_build_object('table', tg_table_name, 'id', new.id, 'op', tg_op),
    event => 'change',
    topic => 'ops:queue',
    private => true
  );
  return new;
end
$$;

create trigger requests_broadcast
  after insert or update on public.requests
  for each row execute function public.broadcast_ops_change();

create trigger offers_broadcast
  after insert or update on public.offers
  for each row execute function public.broadcast_ops_change();

create policy ops_receive on realtime.messages for select to authenticated
  using (
    realtime.topic() = 'ops:queue'
    and realtime.messages.extension in ('broadcast')
    and (select public.is_operator())
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('part-photos', 'part-photos', false, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy ops_read_photos on storage.objects for select to authenticated
  using (bucket_id = 'part-photos' and (select public.is_operator()));
