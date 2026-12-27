-- SwiftHaul Workforce Hub Phase 5: HR-configurable leave policies and employee allocations.
-- No statutory or company entitlement is assumed; HR must configure each policy and allocation.
create table if not exists public.employee_leave_policies (
  leave_type text primary key check (leave_type in ('annual','sick','family_responsibility','unpaid','other')),
  annual_entitlement_days numeric(7,2) not null default 0 check (annual_entitlement_days between 0 and 366),
  carryover_limit_days numeric(7,2) not null default 0 check (carryover_limit_days between 0 and 366),
  requires_evidence boolean not null default false,
  enabled boolean not null default true,
  policy_notes text,
  effective_from date not null default current_date,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.employee_leave_policies (leave_type, annual_entitlement_days, carryover_limit_days, enabled, effective_from)
values
  ('annual',0,0,true,current_date),
  ('sick',0,0,true,current_date),
  ('family_responsibility',0,0,true,current_date),
  ('unpaid',0,0,true,current_date),
  ('other',0,0,true,current_date)
on conflict (leave_type) do nothing;

create index if not exists employee_leave_requests_employee_period_idx
  on public.employee_leave_requests(employee_id, starts_on, ends_on, status);

alter table public.employee_leave_policies enable row level security;
revoke all on public.employee_leave_policies from anon, authenticated;
grant all on public.employee_leave_policies to service_role;

comment on table public.employee_leave_policies is
  'Company-configured leave policy values. Zero entitlements are intentional until HR configures approved company policy.';
