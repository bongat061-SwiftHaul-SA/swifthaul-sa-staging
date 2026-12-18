create table if not exists public.admin_operations_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique check (length(event_key) between 6 and 180),
  category text not null check (category in ('driver','cargo','dispatch','payments','support','system')),
  severity text not null check (severity in ('critical','attention','info')),
  status text not null default 'new' check (status in ('new','acknowledged','resolved')),
  source text not null check (length(source) between 2 and 80),
  title text not null check (length(title) between 2 and 140),
  message text not null check (length(message) between 2 and 1000),
  related_waybill text references public.customer_bookings(waybill) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists admin_operations_events_inbox_idx
  on public.admin_operations_events (status, severity, created_at desc);
create index if not exists admin_operations_events_category_idx
  on public.admin_operations_events (category, created_at desc);
alter table public.admin_operations_events enable row level security;
revoke all on public.admin_operations_events from public, anon, authenticated;
grant all on public.admin_operations_events to service_role;

create table if not exists public.admin_automation_settings (
  setting_key text primary key check (length(setting_key) between 3 and 80),
  enabled boolean not null default false,
  label text not null,
  description text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.admin_automation_settings enable row level security;
revoke all on public.admin_automation_settings from public, anon, authenticated;
grant all on public.admin_automation_settings to service_role;

insert into public.admin_automation_settings (setting_key, enabled, label, description) values
 ('push_critical', true, 'Critical push alerts', 'Send immediate push notifications for critical payment, safety and security events.'),
 ('push_attention', true, 'Attention push alerts', 'Send push notifications for important operational exceptions.'),
 ('push_info', false, 'Informational push alerts', 'Send push notifications for routine successful events. Off by default to prevent alert fatigue.'),
 ('automation_driver_eligibility', false, 'Driver eligibility checks', 'Check active approval and valid PrDP status; never approve documents automatically.'),
 ('automation_cargo_validation', false, 'Cargo validation', 'Check booking item details and compare declared cargo with Driver measurements.'),
 ('automation_dispatch_offers', false, 'Route-aware dispatch offers', 'Prepare eligible Driver offers; Driver acceptance and physical space confirmation remain mandatory.'),
 ('automation_cash_reconciliation', false, 'Cash reconciliation assistance', 'Match deposit references and amounts; Admin confirmation remains mandatory before clearing liability.'),
 ('automation_delivery_payouts', false, 'Verified delivery payout preparation', 'Prepare eligible payout batches; existing manual approval and staging transfer safeguards remain in force.'),
 ('automation_support_triage', false, 'Support request triage', 'Categorise support conversations and flag cases needing a human agent.'),
 ('automation_daily_digest', false, 'Daily operations digest', 'Prepare a daily summary of completed work and unresolved exceptions.')
on conflict (setting_key) do nothing;
