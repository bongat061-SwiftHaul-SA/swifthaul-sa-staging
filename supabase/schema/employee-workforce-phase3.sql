-- SwiftHaul Workforce Hub Phase 3: schedules, attendance, timesheets and leave.
-- Access is mediated by the employee-workforce Edge Function; browser roles have no table access.
create table if not exists public.employee_shifts (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.employee_profiles(id) on delete restrict,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 break_minutes integer not null default 0 check (break_minutes between 0 and 240),
 work_location text,
 notes text,
 status text not null default 'published' check (status in ('draft','published','cancelled')),
 created_by uuid references auth.users(id) on delete set null,
 updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (ends_at > starts_at)
);
create index if not exists employee_shifts_employee_start_idx on public.employee_shifts(employee_id,starts_at);
create index if not exists employee_shifts_status_start_idx on public.employee_shifts(status,starts_at);

create table if not exists public.employee_attendance (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.employee_profiles(id) on delete restrict,
 shift_id uuid references public.employee_shifts(id) on delete set null,
 clocked_in_at timestamptz not null default now(),
 clocked_out_at timestamptz,
 break_minutes integer not null default 0 check (break_minutes between 0 and 360),
 employee_note text,
 correction_requested boolean not null default false,
 correction_reason text,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 review_note text,
 created_at timestamptz not null default now(),
 check (clocked_out_at is null or clocked_out_at > clocked_in_at)
);
create index if not exists employee_attendance_employee_clock_idx on public.employee_attendance(employee_id,clocked_in_at desc);
create unique index if not exists employee_attendance_one_open_per_employee on public.employee_attendance(employee_id) where clocked_out_at is null;

create table if not exists public.employee_timesheets (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.employee_profiles(id) on delete restrict,
 week_start date not null,
 week_end date not null,
 total_hours numeric(7,2) not null default 0 check (total_hours between 0 and 168),
 overtime_requested_hours numeric(7,2) not null default 0 check (overtime_requested_hours between 0 and 168),
 status text not null default 'submitted' check (status in ('submitted','approved','returned')),
 employee_note text,
 reviewer_id uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 reviewer_note text,
 submitted_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(employee_id,week_start),
 check (week_end >= week_start)
);
create index if not exists employee_timesheets_queue_idx on public.employee_timesheets(status,week_start desc);

create table if not exists public.employee_leave_requests (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.employee_profiles(id) on delete restrict,
 leave_type text not null check (leave_type in ('annual','sick','family_responsibility','unpaid','other')),
 starts_on date not null,
 ends_on date not null,
 requested_days numeric(5,2) not null check (requested_days > 0 and requested_days <= 366),
 reason text,
 status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 reviewer_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (ends_on >= starts_on)
);
create index if not exists employee_leave_queue_idx on public.employee_leave_requests(status,starts_on);

alter table public.employee_shifts enable row level security;
alter table public.employee_attendance enable row level security;
alter table public.employee_timesheets enable row level security;
alter table public.employee_leave_requests enable row level security;
revoke all on public.employee_shifts,public.employee_attendance,public.employee_timesheets,public.employee_leave_requests from anon,authenticated;
grant all on public.employee_shifts,public.employee_attendance,public.employee_timesheets,public.employee_leave_requests to service_role;
