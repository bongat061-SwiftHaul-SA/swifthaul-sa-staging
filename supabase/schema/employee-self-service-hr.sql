-- SwiftHaul employee self-service and HR request foundation (Phase 1-2).
-- Private records are only accessed through the employee-workspace Edge Function.
create sequence if not exists public.employee_number_seq start 1;
create sequence if not exists public.hr_request_number_seq start 1;

create table if not exists public.employee_profiles (
  id uuid primary key default gen_random_uuid(),
  employee_number text not null unique default ('SH-EMP-' || lpad(nextval('public.employee_number_seq')::text, 5, '0')),
  email text not null unique check (email = lower(trim(email)) and email <> ''),
  user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  department text not null default 'Customer Support',
  job_title text not null default 'Support Agent',
  employment_type text check (employment_type is null or employment_type in ('permanent','fixed_term','part_time','temporary','intern')),
  work_arrangement text check (work_arrangement is null or work_arrangement in ('office','hybrid','remote','field')),
  work_location text,
  manager_name text,
  start_date date,
  employee_status text not null default 'invited' check (employee_status in ('invited','active','on_leave','suspended','terminated')),
  onboarding_completed boolean not null default false,
  invited_at timestamptz not null default now(),
  activated_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists employee_profiles_status_idx on public.employee_profiles(employee_status, department);
create index if not exists employee_profiles_user_idx on public.employee_profiles(user_id);

-- Existing authorised support agents receive employee profiles without changing
-- their existing Auth credentials or Customer/Driver account roles.
insert into public.employee_profiles (email,user_id,full_name,department,job_title,employee_status,activated_at)
select lower(sa.email),au.id,coalesce(nullif(trim(sa.display_name),''),lower(sa.email)),
       'Customer Support','Support Agent',case when sa.is_active then 'active' else 'suspended' end,
       case when sa.is_active then coalesce(sa.created_at,now()) else null end
from public.support_agents sa
left join auth.users au on lower(au.email)=lower(sa.email)
where sa.support_role='agent'
on conflict (email) do nothing;

create table if not exists public.hr_staff (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(trim(email)) and email <> ''),
  user_id uuid unique references auth.users(id) on delete set null,
  hr_role text not null default 'hr_officer' check (hr_role in ('hr_admin','hr_officer')),
  is_active boolean not null default true,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence if not exists public.hr_request_number_seq start 1;
create table if not exists public.hr_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique default ('SH-HR-' || lpad(nextval('public.hr_request_number_seq')::text, 6, '0')),
  employee_id uuid not null references public.employee_profiles(id) on delete restrict,
  category text not null check (category in ('salary_review','personal_details','banking_details','employment_contract','working_hours','overtime','payslip','leave','grievance','other')),
  subject text not null check (length(trim(subject)) between 3 and 160),
  description text not null check (length(trim(description)) between 8 and 4000),
  status text not null default 'open' check (status in ('open','in_review','awaiting_employee','resolved','closed')),
  assigned_to uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists hr_requests_employee_idx on public.hr_requests(employee_id, created_at desc);
create index if not exists hr_requests_queue_idx on public.hr_requests(status, created_at desc);

create table if not exists public.hr_request_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.hr_requests(id) on delete cascade,
  sender_user_id uuid not null references auth.users(id) on delete restrict,
  sender_role text not null check (sender_role in ('employee','hr')),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists hr_request_messages_thread_idx on public.hr_request_messages(request_id, created_at asc);

create table if not exists public.employee_profile_audit (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employee_profiles(id) on delete restrict,
  changed_by uuid references auth.users(id) on delete set null,
  change_type text not null,
  changed_fields jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists employee_profile_audit_employee_idx on public.employee_profile_audit(employee_id, created_at desc);

alter table public.employee_profiles enable row level security;
alter table public.hr_staff enable row level security;
alter table public.hr_requests enable row level security;
alter table public.hr_request_messages enable row level security;
alter table public.employee_profile_audit enable row level security;

revoke all on public.employee_profiles, public.hr_staff, public.hr_requests, public.hr_request_messages, public.employee_profile_audit from anon, authenticated;
grant all on public.employee_profiles, public.hr_staff, public.hr_requests, public.hr_request_messages, public.employee_profile_audit to service_role;
grant usage, select on sequence public.employee_number_seq, public.hr_request_number_seq to service_role;
