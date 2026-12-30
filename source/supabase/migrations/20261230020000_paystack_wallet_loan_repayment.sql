-- Paystack-only repayment for existing customer wallet loans.
-- This migration is proposed for review; it is not applied to staging or production.

create or replace function public.reserve_wallet_loan_paystack_payment(
  p_owner_hash text,
  p_loan_id uuid,
  p_reference text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_loan public.wallet_loans%rowtype;
  v_payment public.wallet_payments%rowtype;
begin
  if p_owner_hash is null or length(p_owner_hash) not between 1 and 128
     or p_loan_id is null or p_reference is null
     or p_reference !~ '^shwlr_[a-f0-9]{32}
    raise exception 'Invalid wallet repayment request' using errcode = '22023';
  end if;

  select * into v_loan
  from public.wallet_loans
  where id = p_loan_id and owner_hash = p_owner_hash
  for update;

  if not found or v_loan.paid_at is not null then
    raise exception 'Wallet loan is unavailable or already repaid' using errcode = 'P0002';
  end if;
  if v_loan.amount_cents < 100 or v_loan.amount_cents > 50000 then
    raise exception 'Wallet loan amount is invalid' using errcode = '22023';
  end if;

  select * into v_payment
  from public.wallet_payments
  where loan_id = v_loan.id and state = 'created'
  for update;

  if found then
    return jsonb_build_object(
      'reference', v_payment.reference,
      'amount_cents', v_payment.amount_cents,
      'checkout_url', v_payment.checkout_url,
      'state', v_payment.state,
      'reused', true
    );
  end if;

  insert into public.wallet_payments(reference, owner_hash, loan_id, amount_cents, state)
  values (p_reference, p_owner_hash, v_loan.id, v_loan.amount_cents, 'created')
  returning * into v_payment;

  return jsonb_build_object(
    'reference', v_payment.reference,
    'amount_cents', v_payment.amount_cents,
    'checkout_url', v_payment.checkout_url,
    'state', v_payment.state,
    'reused', false
  );
end;
$function$;

create or replace function public.supersede_wallet_loan_paystack_payment(
  p_owner_hash text,
  p_reference text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.wallet_payments%rowtype;
begin
  select * into v_payment
  from public.wallet_payments
  where reference = p_reference
    and owner_hash = p_owner_hash
    and loan_id is not null
  for update;

  if not found then return false; end if;
  if v_payment.state = 'superseded' then return true; end if;
  if v_payment.state <> 'created' then return false; end if;

  update public.wallet_payments
  set state = 'superseded'
  where reference = p_reference and state = 'created';
  return found;
end;
$function$;

create or replace function public.apply_wallet_loan_paystack_repayment(
  p_reference text,
  p_amount_cents bigint,
  p_payload jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.wallet_payments%rowtype;
  v_loan public.wallet_loans%rowtype;
  v_rows integer;
begin
  if p_reference is null or length(p_reference) not between 1 and 100
     or p_amount_cents is null or p_amount_cents < 100
     or coalesce(p_payload->>'verified', 'false') <> 'true'
     or p_payload->>'reference' <> p_reference
     or p_payload->>'currency' <> 'ZAR'
     or p_payload->>'amount_cents' is distinct from p_amount_cents::text then
    return false;
  end if;

  -- Read the payment's loan key first, then lock loan before payment.
  -- This matches the reservation function's lock order and avoids deadlocks.
  select * into v_payment
  from public.wallet_payments
  where reference = p_reference and loan_id is not null;

  if not found then return false; end if;

  select * into v_loan
  from public.wallet_loans
  where id = v_payment.loan_id and owner_hash = v_payment.owner_hash
  for update;

  if not found then return false; end if;

  select * into v_payment
  from public.wallet_payments
  where reference = p_reference and loan_id is not null
  for update;

  if not found then return false; end if;

  if v_payment.state = 'success' then
    return v_loan.paid_at is not null and exists (
      select 1 from public.wallet_ledger w
      where w.event_key = 'paystack-wallet-repayment:' || p_reference
        and w.owner_hash = v_payment.owner_hash
    );
  end if;

  if v_payment.state <> 'created' or v_payment.amount_cents <> p_amount_cents
     or v_loan.paid_at is not null or v_loan.amount_cents <> v_payment.amount_cents then
    return false;
  end if;

  update public.wallet_payments
  set state = 'success'
  where reference = p_reference and state = 'created';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then return false; end if;

  update public.wallet_loans
  set paid_at = now()
  where id = v_loan.id and owner_hash = v_payment.owner_hash and paid_at is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Wallet loan was not eligible for repayment';
  end if;

  insert into public.wallet_ledger(
    owner_hash, event_key, refund_delta, promo_delta, description, promo_debt_delta
  ) values (
    v_payment.owner_hash,
    'paystack-wallet-repayment:' || p_reference,
    0, 0,
    'Verified Paystack repayment received for pay-later loan ' || v_loan.waybill,
    0
  ) on conflict (event_key) do nothing;

  return true;
end;
$function$;

revoke all on function public.reserve_wallet_loan_paystack_payment(text, uuid, text) from public, anon, authenticated;
revoke all on function public.supersede_wallet_loan_paystack_payment(text, text) from public, anon, authenticated;
revoke all on function public.apply_wallet_loan_paystack_repayment(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_wallet_loan_paystack_payment(text, uuid, text) to service_role;
grant execute on function public.supersede_wallet_loan_paystack_payment(text, text) to service_role;
grant execute on function public.apply_wallet_loan_paystack_repayment(text, bigint, jsonb) to service_role;
 then
    raise exception 'Invalid wallet repayment request' using errcode = '22023';
  end if;

  select * into v_loan
  from public.wallet_loans
  where id = p_loan_id and owner_hash = p_owner_hash
  for update;

  if not found or v_loan.paid_at is not null then
    raise exception 'Wallet loan is unavailable or already repaid' using errcode = 'P0002';
  end if;
  if v_loan.amount_cents <= 0 or v_loan.amount_cents > 50000 then
    raise exception 'Wallet loan amount is invalid' using errcode = '22023';
  end if;

  select * into v_payment
  from public.wallet_payments
  where loan_id = v_loan.id and state = 'created'
  for update;

  if found then
    return jsonb_build_object(
      'reference', v_payment.reference,
      'amount_cents', v_payment.amount_cents,
      'checkout_url', v_payment.checkout_url,
      'state', v_payment.state,
      'reused', true
    );
  end if;

  insert into public.wallet_payments(reference, owner_hash, loan_id, amount_cents, state)
  values (p_reference, p_owner_hash, v_loan.id, v_loan.amount_cents, 'created')
  returning * into v_payment;

  return jsonb_build_object(
    'reference', v_payment.reference,
    'amount_cents', v_payment.amount_cents,
    'checkout_url', v_payment.checkout_url,
    'state', v_payment.state,
    'reused', false
  );
end;
$function$;

create or replace function public.supersede_wallet_loan_paystack_payment(
  p_owner_hash text,
  p_reference text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.wallet_payments%rowtype;
begin
  select * into v_payment
  from public.wallet_payments
  where reference = p_reference
    and owner_hash = p_owner_hash
    and loan_id is not null
  for update;

  if not found then return false; end if;
  if v_payment.state = 'superseded' then return true; end if;
  if v_payment.state <> 'created' then return false; end if;

  update public.wallet_payments
  set state = 'superseded'
  where reference = p_reference and state = 'created';
  return found;
end;
$function$;

create or replace function public.apply_wallet_loan_paystack_repayment(
  p_reference text,
  p_amount_cents bigint,
  p_payload jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.wallet_payments%rowtype;
  v_loan public.wallet_loans%rowtype;
  v_rows integer;
begin
  if p_reference is null or length(p_reference) not between 1 and 100
     or p_amount_cents is null or p_amount_cents < 1
     or coalesce(p_payload->>'verified', 'false') <> 'true'
     or p_payload->>'reference' <> p_reference
     or p_payload->>'currency' <> 'ZAR'
     or (p_payload->>'amount_cents')::bigint is distinct from p_amount_cents then
    return false;
  end if;

  select * into v_payment
  from public.wallet_payments
  where reference = p_reference and loan_id is not null
  for update;

  if not found then return false; end if;

  if v_payment.state = 'success' then
    return exists (
      select 1 from public.wallet_loans l
      where l.id = v_payment.loan_id
        and l.owner_hash = v_payment.owner_hash
        and l.paid_at is not null
    ) and exists (
      select 1 from public.wallet_ledger w
      where w.event_key = 'paystack-wallet-repayment:' || p_reference
        and w.owner_hash = v_payment.owner_hash
    );
  end if;

  if v_payment.state <> 'created' or v_payment.amount_cents <> p_amount_cents then
    return false;
  end if;

  select * into v_loan
  from public.wallet_loans
  where id = v_payment.loan_id and owner_hash = v_payment.owner_hash
  for update;

  if not found or v_loan.paid_at is not null
     or v_loan.amount_cents <> v_payment.amount_cents then
    return false;
  end if;

  update public.wallet_payments
  set state = 'success'
  where reference = p_reference and state = 'created';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then return false; end if;

  update public.wallet_loans
  set paid_at = now()
  where id = v_loan.id and owner_hash = v_payment.owner_hash and paid_at is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'Wallet loan was not eligible for repayment';
  end if;

  insert into public.wallet_ledger(
    owner_hash, event_key, refund_delta, promo_delta, description, promo_debt_delta
  ) values (
    v_payment.owner_hash,
    'paystack-wallet-repayment:' || p_reference,
    0, 0,
    'Verified Paystack repayment received for pay-later loan ' || v_loan.waybill,
    0
  ) on conflict (event_key) do nothing;

  return true;
end;
$function$;

revoke all on function public.reserve_wallet_loan_paystack_payment(text, uuid, text) from public, anon, authenticated;
revoke all on function public.supersede_wallet_loan_paystack_payment(text, text) from public, anon, authenticated;
revoke all on function public.apply_wallet_loan_paystack_repayment(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_wallet_loan_paystack_payment(text, uuid, text) to service_role;
grant execute on function public.supersede_wallet_loan_paystack_payment(text, text) to service_role;
grant execute on function public.apply_wallet_loan_paystack_repayment(text, bigint, jsonb) to service_role;
