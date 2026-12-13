create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create index direct_messages_sender_created_idx
  on public.direct_messages (sender_id, created_at desc);
create index direct_messages_recipient_created_idx
  on public.direct_messages (recipient_id, created_at desc);

alter table public.direct_messages enable row level security;

create policy "Participants read direct messages"
on public.direct_messages for select to authenticated using (
  sender_id = (select auth.uid()) or recipient_id = (select auth.uid())
);

create policy "Users send direct messages as themselves"
on public.direct_messages for insert to authenticated with check (
  sender_id = (select auth.uid())
  and recipient_id <> (select auth.uid())
);

revoke all on public.direct_messages from anon, authenticated;
grant select, insert on public.direct_messages to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'direct_messages'
  ) then
    alter publication supabase_realtime add table public.direct_messages;
  end if;
end;
$$;
