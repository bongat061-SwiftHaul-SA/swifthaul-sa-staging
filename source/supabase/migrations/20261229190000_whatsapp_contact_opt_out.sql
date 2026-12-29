create table if not exists public.whatsapp_contact_preferences (
  phone_e164 text primary key
    check (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  opted_out boolean not null default false,
  opted_out_at timestamptz,
  opted_in_at timestamptz,
  last_command text check (last_command in ('STOP','START')),
  source text not null default 'inbound_whatsapp',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_contact_preferences_opted_out_idx
  on public.whatsapp_contact_preferences (opted_out, updated_at desc);

alter table public.whatsapp_contact_preferences enable row level security;
revoke all on table public.whatsapp_contact_preferences from anon, authenticated;
grant all on table public.whatsapp_contact_preferences to service_role;

comment on table public.whatsapp_contact_preferences is
  'Private WhatsApp messaging preferences. Only trusted server-side service-role code may read or change these records.';
