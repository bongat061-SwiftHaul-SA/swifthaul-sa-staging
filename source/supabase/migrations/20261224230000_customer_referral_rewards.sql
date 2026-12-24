-- Capture Customer referral codes at signup and award the first eligible completed delivery.
-- Referral credits are isolated from the existing loyalty and driver reward ledgers.

create table if not exists public.referral_reward_events (
  customer_owner_hash text primary key,
  referrer_owner_hash text not null,
  waybill text not null unique,
  gross_credit_cents bigint not null check (gross_credit_cents > 0),
  customer_net_credit_cents bigint not null default 0,
  customer_debt_offset_cents bigint not null default 0,
  referrer_net_credit_cents bigint not null default 0,
  referrer_debt_offset_cents bigint not null default 0,
  created_at timestamptz not null default now(),
  reversed_at timestamptz
);

create index if not exists referral_reward_events_referrer_idx
  on public.referral_reward_events(referrer_owner_hash, created_at desc);

alter table public.referral_reward_events enable row level security;
revoke all on public.referral_reward_events from anon, authenticated;
grant all on public.referral_reward_events to service_role;

create or replace function public.apply_referral_promo_credit(
  p_owner_hash text,
  p_event_key text,
  p_gross_credit_cents bigint,
  p_description text
) returns table(net_credit_cents bigint, debt_offset_cents bigint)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_debt bigint;
  v_offset bigint;
  v_net bigint;
  v_inserted uuid;
begin
  select wa.promo_debt_cents into v_debt
  from public.wallet_accounts wa
  where wa.owner_hash = p_owner_hash
  for update;

  if not found then
    raise exception 'Referral wallet is missing for owner %', p_owner_hash;
  end if;

  v_offset := least(p_gross_credit_cents, greatest(0, v_debt));
  v_net := p_gross_credit_cents - v_offset;

  insert into public.wallet_ledger
    (id, owner_hash, event_key, refund_delta, promo_delta, description, promo_debt_delta)
  values
    (gen_random_uuid(), p_owner_hash, p_event_key, 0, v_net, p_description, -v_offset)
  on conflict (event_key) do nothing
  returning id into v_inserted;

  if v_inserted is not null then
    update public.wallet_accounts
    set promo_cents = promo_cents + v_net,
        promo_debt_cents = promo_debt_cents - v_offset
    where owner_hash = p_owner_hash;
  end if;

  return query select v_net, v_offset;
end;
$function$;

create or replace function public.reverse_referral_promo_credit(
  p_owner_hash text,
  p_event_key text,
  p_net_credit_cents bigint,
  p_debt_offset_cents bigint,
  p_description text
) returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_balance bigint;
  v_deduct bigint;
  v_debt_add bigint;
  v_inserted uuid;
begin
  select wa.promo_cents into v_balance
  from public.wallet_accounts wa
  where wa.owner_hash = p_owner_hash
  for update;

  if not found then
    raise exception 'Referral wallet is missing for owner %', p_owner_hash;
  end if;

  v_deduct := least(greatest(0, v_balance), p_net_credit_cents);
  v_debt_add := (p_net_credit_cents - v_deduct) + p_debt_offset_cents;

  insert into public.wallet_ledger
    (id, owner_hash, event_key, refund_delta, promo_delta, description, promo_debt_delta)
  values
    (gen_random_uuid(), p_owner_hash, p_event_key, 0, -v_deduct, p_description, v_debt_add)
  on conflict (event_key) do nothing
  returning id into v_inserted;

  if v_inserted is not null then
    update public.wallet_accounts
    set promo_cents = promo_cents - v_deduct,
        promo_debt_cents = promo_debt_cents + v_debt_add
    where owner_hash = p_owner_hash;
  end if;
end;
$function$;

create or replace function public.capture_customer_referral_at_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_code text;
  v_referrer text;
begin
  if coalesce(new.raw_user_meta_data->>'app_type', '') <> 'customer' then
    return new;
  end if;

  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'referral_code', '')));
  if v_code <> '' then
    select wa.owner_hash into v_referrer
    from public.wallet_accounts wa
    where upper(wa.referral_code) = v_code
      and wa.owner_hash <> new.id::text
    limit 1;
  end if;

  insert into public.wallet_accounts(owner_hash, referral_code, referred_by)
  values (
    new.id::text,
    'SH' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    v_referrer
  )
  on conflict (owner_hash) do update
    set referred_by = coalesce(public.wallet_accounts.referred_by, excluded.referred_by);

  return new;
end;
$function$;

-- Backfill wallets for existing Customer accounts as well. This preserves referral
-- attribution for customers created before the signup trigger was introduced.
insert into public.wallet_accounts(owner_hash, referral_code, referred_by)
select
  u.id::text,
  'SH' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  referrer.owner_hash
from auth.users u
join public.user_profiles p on p.id = u.id and p.role = 'customer'
left join public.wallet_accounts existing on existing.owner_hash = u.id::text
left join public.wallet_accounts referrer
  on upper(referrer.referral_code) = upper(trim(coalesce(u.raw_user_meta_data->>'referral_code', '')))
 and referrer.owner_hash <> u.id::text
where existing.owner_hash is null
on conflict (owner_hash) do nothing;

drop trigger if exists capture_customer_referral_at_signup on auth.users;
create trigger capture_customer_referral_at_signup
after insert on auth.users
for each row execute function public.capture_customer_referral_at_signup();

create or replace function public.process_customer_referral_reward()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner text := new.owner_hash;
  v_referral_code text;
  v_referrer text;
  v_gross bigint;
  v_customer_net bigint;
  v_customer_offset bigint;
  v_referrer_net bigint;
  v_referrer_offset bigint;
  v_inserted text;
  v_existing public.referral_reward_events%rowtype;
begin
  -- A later refund reverses any referral credit without making promo balances negative.
  if new.refunded_at is not null and old.refunded_at is distinct from new.refunded_at then
    select e.* into v_existing
    from public.referral_reward_events e
    where e.waybill = new.waybill
      and e.reversed_at is null
    for update;

    if found then
      perform pg_advisory_xact_lock(hashtextextended(v_existing.customer_owner_hash, 7712));
      perform public.reverse_referral_promo_credit(
        v_existing.customer_owner_hash,
        'referral-refund-customer:' || new.waybill,
        v_existing.customer_net_credit_cents,
        v_existing.customer_debt_offset_cents,
        'Reversal of referral credit after booking refund · ' || new.waybill
      );
      perform public.reverse_referral_promo_credit(
        v_existing.referrer_owner_hash,
        'referral-refund-inviter:' || new.waybill,
        v_existing.referrer_net_credit_cents,
        v_existing.referrer_debt_offset_cents,
        'Reversal of successful referral credit after booking refund · ' || new.waybill
      );
      update public.referral_reward_events
      set reversed_at = now()
      where waybill = new.waybill;
    end if;
    return new;
  end if;

  if new.status <> 'delivered'
     or new.paid_at is null
     or new.completed_at is null
     or new.refunded_at is not null
     or coalesce(new.price, 0) <= 0
     or not exists (
       select 1 from public.proof_of_delivery p
       where p.waybill = new.waybill
         and p.recipient_pin_verified_at is not null
     ) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_owner, 7712));

  -- The signup trigger normally creates this wallet. This fallback also covers
  -- pre-existing accounts that have not opened Wallet since referral launch.
  if not exists (
    select 1 from public.wallet_accounts wa where wa.owner_hash = v_owner
  ) then
    insert into public.wallet_accounts(owner_hash, referral_code, referred_by)
    values (
      v_owner,
      'SH' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
      null
    )
    on conflict (owner_hash) do nothing;
  end if;

  -- Backfill a referral relationship for existing Customer accounts from the
  -- signup metadata captured by the Customer app.
  select upper(trim(coalesce(u.raw_user_meta_data->>'referral_code', '')))
  into v_referral_code
  from auth.users u
  where u.id::text = v_owner;

  if coalesce(v_referral_code, '') <> '' then
    select wa.owner_hash into v_referrer
    from public.wallet_accounts wa
    where upper(wa.referral_code) = v_referral_code
      and wa.owner_hash <> v_owner
    limit 1;

    if v_referrer is not null then
      update public.wallet_accounts
      set referred_by = coalesce(referred_by, v_referrer)
      where owner_hash = v_owner;
    end if;
  end if;

  select wa.referred_by into v_referrer
  from public.wallet_accounts wa
  where wa.owner_hash = v_owner
  for update;

  if v_referrer is null or v_referrer = v_owner then
    return new;
  end if;

  -- One successful referral per referred customer, regardless of retries or
  -- repeated booking status updates.
  v_gross := round(new.price * 100 * 0.15)::bigint;
  if v_gross <= 0 then return new; end if;

  insert into public.referral_reward_events(
    customer_owner_hash, referrer_owner_hash, waybill, gross_credit_cents
  )
  values (v_owner, v_referrer, new.waybill, v_gross)
  on conflict do nothing
  returning customer_owner_hash into v_inserted;

  if v_inserted is null then
    return new;
  end if;

  -- Ensure an inviter's wallet exists even if it has not been opened recently.
  if not exists (
    select 1 from public.wallet_accounts wa where wa.owner_hash = v_referrer
  ) then
    raise exception 'Referrer wallet % is missing', v_referrer;
  end if;

  select c.net_credit_cents, c.debt_offset_cents
  into v_customer_net, v_customer_offset
  from public.apply_referral_promo_credit(
    v_owner,
    'referral-new:' || new.waybill,
    v_gross,
    '15% first completed delivery referral credit · ' || new.waybill
  ) c;

  select c.net_credit_cents, c.debt_offset_cents
  into v_referrer_net, v_referrer_offset
  from public.apply_referral_promo_credit(
    v_referrer,
    'referral-invite:' || new.waybill,
    v_gross,
    '15% successful referral credit · ' || new.waybill
  ) c;

  update public.referral_reward_events
  set customer_net_credit_cents = coalesce(v_customer_net, 0),
      customer_debt_offset_cents = coalesce(v_customer_offset, 0),
      referrer_net_credit_cents = coalesce(v_referrer_net, 0),
      referrer_debt_offset_cents = coalesce(v_referrer_offset, 0)
  where waybill = new.waybill;

  return new;
end;
$function$;

drop trigger if exists customer_referral_reward_after_booking_update on public.customer_bookings;
create trigger customer_referral_reward_after_booking_update
after update of status, paid_at, completed_at, refunded_at
on public.customer_bookings
for each row
execute function public.process_customer_referral_reward();

revoke all on function public.apply_referral_promo_credit(text, text, bigint, text) from public, anon, authenticated;
revoke all on function public.reverse_referral_promo_credit(text, text, bigint, bigint, text) from public, anon, authenticated;
revoke all on function public.capture_customer_referral_at_signup() from public, anon, authenticated;
revoke all on function public.process_customer_referral_reward() from public, anon, authenticated;
