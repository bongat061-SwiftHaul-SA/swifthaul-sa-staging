create table if not exists public.whatsapp_inbound_messages (
  id uuid primary key default gen_random_uuid(),
  provider_message_id text not null unique,
  sender_phone text not null,
  sender_name text,
  message_type text not null default 'unknown',
  message_text text not null default '',
  provider_timestamp timestamptz,
  received_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists whatsapp_inbound_messages_received_idx
  on public.whatsapp_inbound_messages (received_at desc);
alter table public.whatsapp_inbound_messages enable row level security;
revoke all on public.whatsapp_inbound_messages from anon, authenticated;
grant all on public.whatsapp_inbound_messages to service_role;
