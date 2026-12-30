create table if not exists public.fcm_device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  app_id text not null check (app_id in (
    'za.co.swifthaul.customer',
    'za.co.swifthaul.driver',
    'za.co.swifthaul.company'
  )),
  platform text not null default 'android' check (platform = 'android'),
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint fcm_device_tokens_token_key unique (token)
);

create index if not exists fcm_device_tokens_user_app_idx
  on public.fcm_device_tokens(user_id, app_id);

alter table public.fcm_device_tokens enable row level security;

revoke all on table public.fcm_device_tokens from public, anon, authenticated;
grant all on table public.fcm_device_tokens to service_role;

comment on table public.fcm_device_tokens is
  'Private Android FCM registration tokens; managed only by the push-notifications Edge Function using service_role.';
comment on column public.fcm_device_tokens.token is
  'FCM device token. Unique across accounts so a shared device is associated with only its currently registered account.';
