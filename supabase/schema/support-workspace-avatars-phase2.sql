-- Human Support profile avatars.
-- Staff avatars live in a private bucket; Customer and Driver avatars continue
-- using their existing private profile-photo buckets.
alter table public.support_agents
  add column if not exists user_id uuid references auth.users(id) on delete set null;

update public.support_agents sa
set user_id = u.id
from auth.users u
where lower(u.email) = lower(sa.email)
  and sa.user_id is distinct from u.id;

create unique index if not exists support_agents_user_id_unique
  on public.support_agents(user_id) where user_id is not null;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('support-agent-photos','support-agent-photos',false,2097152,
  array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=2097152,
  allowed_mime_types=excluded.allowed_mime_types;

-- The support-workspace Edge Function uses the service role after validating
-- the signed-in agent. No direct browser access is granted to this bucket.
