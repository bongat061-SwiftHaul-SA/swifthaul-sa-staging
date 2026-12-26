-- Customer and Driver notification inbox storage.
-- Inserts are performed by trusted server-side functions using the service role.
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_id text not null,
  category text not null default 'system',
  title text not null,
  message text not null,
  deep_link text,
  is_read boolean not null default false,
  read_at timestamptz,
  dedupe_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists user_notifications_user_app_created_idx
  on public.user_notifications (user_id, app_id, created_at desc);
create index if not exists user_notifications_user_app_unread_idx
  on public.user_notifications (user_id, app_id, is_read, created_at desc);
create unique index if not exists user_notifications_dedupe_uidx
  on public.user_notifications (user_id, app_id, dedupe_key)
  where dedupe_key is not null;

alter table public.user_notifications enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_notifications'
      and policyname = 'Users can read their own notifications'
  ) then
    create policy "Users can read their own notifications"
      on public.user_notifications for select to authenticated
      using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_notifications'
      and policyname = 'Users can update their own notifications'
  ) then
    create policy "Users can update their own notifications"
      on public.user_notifications for update to authenticated
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end
$$;

revoke all on public.user_notifications from anon, authenticated;
grant select on public.user_notifications to authenticated;
grant update (is_read, read_at) on public.user_notifications to authenticated;
