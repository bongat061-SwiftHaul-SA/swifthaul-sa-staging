-- SwiftHaul Human Support Workspace operations schema.
-- Applied to Supabase project tagkbropgzthsbjlhyvz on 2026-12-27.
-- The six tables are service-role-only, with RLS enabled. Browser clients must use
-- the support-workspace Edge Function; never expose the service-role key.

create table if not exists public.support_agent_sessions (
  id uuid primary key default gen_random_uuid(),
  agent_user_id uuid not null references auth.users(id) on delete cascade,
  agent_email text not null,
  display_name text,
  login_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  logout_at timestamptz,
  session_status text not null default 'online' check (session_status in ('online','offline','expired')),
  active_section text,
  device_label text
);
create index if not exists support_agent_sessions_presence_idx on public.support_agent_sessions (session_status,last_seen_at desc);
create index if not exists support_agent_sessions_agent_idx on public.support_agent_sessions (agent_user_id,login_at desc);

create table if not exists public.support_agent_activity (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.support_agent_sessions(id) on delete cascade,
  agent_user_id uuid not null references auth.users(id) on delete cascade,
  agent_email text not null,
  section_key text not null,
  event_type text not null default 'section_view' check (event_type in ('login','logout','section_view','case_open','attachment_upload','access_request','message_sent')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists support_agent_activity_session_idx on public.support_agent_activity (session_id,created_at desc);

create table if not exists public.support_internal_messages (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid not null references auth.users(id) on delete cascade,
  sender_email text not null,
  sender_role text not null check (sender_role in ('agent','support_admin','company_admin')),
  recipient_user_id uuid references auth.users(id) on delete set null,
  case_id uuid references public.support_conversations(id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists support_internal_messages_inbox_idx on public.support_internal_messages (recipient_user_id,created_at desc);
create index if not exists support_internal_messages_case_idx on public.support_internal_messages (case_id,created_at desc);

create table if not exists public.support_access_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id) on delete cascade,
  requester_email text not null,
  request_type text not null check (request_type in ('booking_lookup','payment_lookup','driver_ledger_lookup','cash_reconciliation_lookup','customer_account_lookup','other')),
  case_id uuid references public.support_conversations(id) on delete set null,
  reference_value text not null,
  reason text not null check (length(trim(reason)) between 8 and 1200),
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  admin_note text,
  approved_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists support_access_requests_status_idx on public.support_access_requests (status,created_at desc);
create index if not exists support_access_requests_agent_idx on public.support_access_requests (requested_by,created_at desc);

create table if not exists public.support_case_attachments (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  uploader_email text not null,
  case_id uuid references public.support_conversations(id) on delete set null,
  waybill text,
  bucket_id text not null default 'support-case-files',
  object_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);
create index if not exists support_case_attachments_case_idx on public.support_case_attachments (case_id,created_at desc);
create index if not exists support_case_attachments_waybill_idx on public.support_case_attachments (waybill,created_at desc);

create table if not exists public.support_workspace_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null,
  title text not null,
  body text not null,
  case_id uuid references public.support_conversations(id) on delete set null,
  related_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists support_workspace_notifications_recipient_idx on public.support_workspace_notifications (recipient_user_id,read_at,created_at desc);

alter table public.support_agent_sessions enable row level security;
alter table public.support_agent_activity enable row level security;
alter table public.support_internal_messages enable row level security;
alter table public.support_access_requests enable row level security;
alter table public.support_case_attachments enable row level security;
alter table public.support_workspace_notifications enable row level security;

revoke all on public.support_agent_sessions,public.support_agent_activity,public.support_internal_messages,
  public.support_access_requests,public.support_case_attachments,public.support_workspace_notifications
  from anon,authenticated;
grant all on public.support_agent_sessions,public.support_agent_activity,public.support_internal_messages,
  public.support_access_requests,public.support_case_attachments,public.support_workspace_notifications
  to service_role;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('support-case-files','support-case-files',false,10485760,
  array['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
