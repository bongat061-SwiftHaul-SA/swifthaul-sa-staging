-- Native Android FCM registration tokens are private routing credentials.
-- Only trusted Edge Functions using service_role may read or mutate this table.
create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  app_id text not null check (app_id in ('customer','driver','company')),
  package_name text not null check (package_name in (
    'za.co.swifthaul.customer',
    'za.co.swifthaul.driver',
    'za.co.swifthaul.company'
  )),
  platform text not null default 'android' check (platform = 'android'),
  token text not null check (char_length(token) between 100 and 4096),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint native_push_tokens_app_token_unique unique (app_id, token)
);

create index if not exists native_push_tokens_user_app_idx
  on public.native_push_tokens (user_id, app_id);

alter table public.native_push_tokens enable row level security;
revoke all on table public.native_push_tokens from anon, authenticated;
grant all on table public.native_push_tokens to service_role;
