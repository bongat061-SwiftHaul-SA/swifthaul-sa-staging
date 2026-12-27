-- SwiftHaul Workforce Hub Phase 4: reviewed overtime values for payroll-input exports.
alter table public.employee_timesheets
  add column if not exists approved_overtime_hours numeric(7,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'employee_timesheets_approved_overtime_lte_requested'
      and conrelid = 'public.employee_timesheets'::regclass
  ) then
    alter table public.employee_timesheets
      add constraint employee_timesheets_approved_overtime_lte_requested
      check (approved_overtime_hours >= 0 and approved_overtime_hours <= overtime_requested_hours);
  end if;
end $$;

comment on column public.employee_timesheets.approved_overtime_hours is
  'Overtime hours explicitly approved by authorised HR or Company Admin; not a wage calculation.';
