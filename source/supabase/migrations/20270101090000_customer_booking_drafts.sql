create table if not exists public.customer_booking_drafts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  draft jsonb not null default '{}'::jsonb,
  wizard_step smallint not null default 0 check (wizard_step between 0 and 3),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

alter table public.customer_booking_drafts enable row level security;
drop policy if exists "Customers manage own booking draft" on public.customer_booking_drafts;
create policy "Customers manage own booking draft"
  on public.customer_booking_drafts
  for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create index if not exists customer_booking_drafts_expiry
  on public.customer_booking_drafts (expires_at);
