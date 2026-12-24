-- Reconcile Dash Rewards voucher RPCs with the live Customer game and booking checkout.
-- These functions are called by customer-dash-rewards and customer-portal using service_role.

alter table public.customer_dash_milestones
  add column if not exists claim_status text,
  add column if not exists claim_requested_at timestamptz,
  add column if not exists claim_reviewed_by uuid references auth.users(id),
  add column if not exists claim_reviewed_at timestamptz,
  add column if not exists claim_admin_note text;

create index if not exists customer_dash_milestones_pending_claim_idx
  on public.customer_dash_milestones(claim_requested_at)
  where claim_status = 'pending';

create or replace function public.customer_dash_request_voucher_claim(
  p_user_id uuid,
  p_milestone_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  m public.customer_dash_milestones%rowtype;
  p public.customer_dash_rewards%rowtype;
  code text;
begin
  if p_user_id is null or p_milestone_id is null then
    raise exception 'invalid_voucher_request';
  end if;

  select * into m
  from public.customer_dash_milestones
  where id = p_milestone_id
    and user_id = p_user_id
  for update;

  if not found or m.status not in ('approved', 'pending') then
    raise exception 'milestone_not_available';
  end if;

  if m.claim_status in ('pending', 'approved') or m.status = 'redeemed' then
    raise exception 'claim_already_submitted';
  end if;

  select * into p
  from public.customer_dash_rewards
  where user_id = p_user_id
  for update;

  if not found or p.available_points < m.milestone_points then
    raise exception 'insufficient_available_points';
  end if;

  if exists (
    select 1
    from public.customer_dash_cashouts
    where user_id = p_user_id
      and status = 'pending'
  ) then
    raise exception 'cashout_pending';
  end if;

  code := coalesce(
    nullif(m.voucher_code, ''),
    'DASH-' || upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 10))
  );

  update public.customer_dash_rewards
  set available_points = available_points - m.milestone_points,
      points_spent = points_spent + m.milestone_points,
      updated_at = pg_catalog.now()
  where user_id = p_user_id
  returning * into p;

  update public.customer_dash_milestones
  set status = 'redeemed',
      claim_status = 'approved',
      claim_requested_at = coalesce(claim_requested_at, pg_catalog.now()),
      claim_reviewed_by = null,
      claim_reviewed_at = pg_catalog.now(),
      claim_admin_note = 'Issued automatically after customer accepted Dash Rewards terms',
      voucher_code = code,
      reviewed_at = coalesce(reviewed_at, pg_catalog.now())
  where id = p_milestone_id;

  insert into public.customer_dash_admin_notifications(
    notification_type, title, message, customer_user_id, related_id
  )
  values (
    'voucher_claim',
    'Dash Rewards voucher issued automatically',
    'A customer accepted the Dash Rewards terms and received voucher ' || code ||
      ' for R' || (m.reward_cents / 100)::text || '. Admin approval was not required.',
    p_user_id,
    p_milestone_id
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'redeemed',
    'voucher_code', code,
    'discount_cents', m.reward_cents,
    'milestone_points', m.milestone_points,
    'available_points', p.available_points,
    'points_spent', p.points_spent
  );
end;
$function$;

create or replace function public.customer_dash_claim_voucher(
  p_user_id uuid,
  p_voucher_code text,
  p_booking_waybill text,
  p_gross_cents bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  m public.customer_dash_milestones%rowtype;
  discount bigint;
  payable bigint;
begin
  if p_gross_cents < 20000 then
    raise exception 'voucher_requires_quote_of_at_least_R200';
  end if;

  if length(trim(coalesce(p_voucher_code, ''))) < 4
     or length(p_booking_waybill) > 100 then
    raise exception 'invalid_voucher_request';
  end if;

  select * into m
  from public.customer_dash_milestones
  where user_id = p_user_id
    and upper(voucher_code) = upper(trim(p_voucher_code))
    and status = 'redeemed'
    and (
      voucher_applied_booking_waybill is null
      or (
        voucher_applied_at < pg_catalog.now() - interval '15 minutes'
        and not exists (
          select 1
          from public.customer_bookings b
          where b.waybill = voucher_applied_booking_waybill
        )
      )
    )
  for update;

  if not found then
    raise exception 'voucher_invalid_already_used_or_not_redeemed';
  end if;

  discount := least(m.reward_cents::bigint, greatest(0, p_gross_cents - 100));
  if discount <= 0 then
    raise exception 'voucher_not_applicable';
  end if;

  -- The R60 platform fee remains payable; the voucher discounts the delivery fare only.
  payable := p_gross_cents + 6000 - discount;

  update public.customer_dash_milestones
  set voucher_applied_booking_waybill = p_booking_waybill,
      voucher_applied_at = pg_catalog.now()
  where id = m.id;

  return jsonb_build_object(
    'ok', true,
    'milestone_id', m.id,
    'voucher_code', m.voucher_code,
    'discount_cents', discount,
    'gross_cents', p_gross_cents,
    'platform_fee_cents', 6000,
    'customer_total_cents', payable
  );
end;
$function$;

create or replace function public.customer_dash_release_voucher_claim(
  p_user_id uuid,
  p_voucher_code text,
  p_booking_waybill text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.customer_dash_milestones
  set voucher_applied_booking_waybill = null,
      voucher_applied_at = null
  where user_id = p_user_id
    and upper(voucher_code) = upper(trim(p_voucher_code))
    and status = 'redeemed'
    and voucher_applied_booking_waybill = p_booking_waybill;

  return found;
end;
$function$;

revoke all on function public.customer_dash_request_voucher_claim(uuid, uuid) from public, anon, authenticated;
revoke all on function public.customer_dash_claim_voucher(uuid, text, text, bigint) from public, anon, authenticated;
revoke all on function public.customer_dash_release_voucher_claim(uuid, text, text) from public, anon, authenticated;

grant execute on function public.customer_dash_request_voucher_claim(uuid, uuid) to service_role;
grant execute on function public.customer_dash_claim_voucher(uuid, text, text, bigint) to service_role;
grant execute on function public.customer_dash_release_voucher_claim(uuid, text, text) to service_role;
