-- Training session scheduling and attendance. Access is mediated by employee-training Edge Function.
create table if not exists public.employee_training_sessions (
 id uuid primary key default gen_random_uuid(),
 course_id uuid not null references public.employee_training_courses(id) on delete restrict,
 session_title text not null,
 starts_at timestamptz not null,
 ends_at timestamptz,
 location text,
 facilitator text,
 notes text,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 check(ends_at is null or ends_at >= starts_at)
);
create table if not exists public.employee_training_attendance (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.employee_training_sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 attendance_status text not null default 'present' check(attendance_status in ('present','late','absent','excused')),
 recorded_by uuid not null references auth.users(id) on delete restrict,
 note text,
 recorded_at timestamptz not null default now(),
 unique(session_id,user_id)
);
alter table public.employee_training_sessions enable row level security;
alter table public.employee_training_attendance enable row level security;
revoke all on public.employee_training_sessions,public.employee_training_attendance from anon,authenticated;
grant all on public.employee_training_sessions,public.employee_training_attendance to service_role;
create index if not exists employee_training_sessions_starts_at_idx on public.employee_training_sessions(starts_at desc);
create index if not exists employee_training_attendance_user_idx on public.employee_training_attendance(user_id,recorded_at desc);