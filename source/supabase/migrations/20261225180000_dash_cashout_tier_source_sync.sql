-- Reconcile the tracked Dash Rewards cash-out rules with the live staging contract.
-- 15,000 available points unlock R150; 25,000 or more unlock R500.
alter table public.customer_dash_cashouts
  drop constraint if exists customer_dash_cashouts_points_snapshot_check,
  drop constraint if exists customer_dash_cashouts_amount_cents_check;
alter table public.customer_dash_cashouts
  add constraint customer_dash_cashouts_points_snapshot_check
    check (points_snapshot >= 15000),
  add constraint customer_dash_cashouts_amount_cents_check
    check (amount_cents in (15000, 50000));

create or replace function public.customer_dash_request_cashout(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  p public.customer_dash_rewards%rowtype;
  c public.customer_dash_cashouts%rowtype;
  v_amount_cents integer;
  v_amount_text text;
begin
  select * into p
  from public.customer_dash_rewards
  where user_id = p_user_id
  for update;

  if not found or p.available_points < 15000 then
    raise exception 'cashout_threshold_not_met';
  end if;

  v_amount_cents := case when p.available_points >= 25000 then 50000 else 15000 end;
  v_amount_text := 'R' || (v_amount_cents / 100)::text;

  insert into public.customer_dash_cashouts(user_id, points_snapshot, amount_cents)
  values (p_user_id, p.available_points, v_amount_cents)
  returning * into c;

  insert into public.customer_dash_admin_notifications(
    notification_type, title, message, customer_user_id, related_id
  ) values (
    'cashout_request',
    'Customer requested ' || v_amount_text || ' Dash Rewards cash-out',
    'A customer requested a ' || v_amount_text || ' cash-out using ' ||
      p.available_points::text || ' unused points. Review and process the request in Admin.',
    p_user_id,
    c.id
  );

  return jsonb_build_object(
    'ok', true,
    'cashout_id', c.id,
    'status', c.status,
    'amount_cents', c.amount_cents,
    'points_snapshot', c.points_snapshot
  );
exception when unique_violation then
  raise exception 'cashout_already_pending';
end
$function$;

revoke all on function public.customer_dash_request_cashout(uuid) from public, anon, authenticated;
grant execute on function public.customer_dash_request_cashout(uuid) to service_role;

create or replace function public.customer_dash_review_cashout(
  p_cashout_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_payout_reference text,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  c public.customer_dash_cashouts%rowtype;
  forfeited_count integer := 0;
begin
  if p_decision not in ('paid','reject') then
    raise exception 'invalid_cashout_decision';
  end if;

  select * into c
  from public.customer_dash_cashouts
  where id=p_cashout_id
  for update;

  if not found or c.status<>'pending' then
    raise exception 'cashout_not_pending';
  end if;

  if p_decision='paid' then
    if nullif(trim(coalesce(p_payout_reference,'')),'') is null then
      raise exception 'payout_reference_required';
    end if;

    update public.customer_dash_cashouts
    set status='paid',
        admin_user_id=p_admin_id,
        payout_reference=left(p_payout_reference,120),
        admin_note=nullif(left(coalesce(p_note,''),500),''),
        reviewed_at=now()
    where id=p_cashout_id;

    update public.customer_dash_admin_notifications n
    set resolved_at=now()
    where n.notification_type='voucher_claim'
      and n.resolved_at is null
      and n.related_id in (
        select m.id
        from public.customer_dash_milestones m
        where m.user_id=c.user_id
          and m.status in ('pending','approved')
      );

    update public.customer_dash_milestones
    set status='forfeited',
        claim_status=case when claim_status='pending' then 'forfeited' else claim_status end,
        claim_reviewed_by=case when claim_status='pending' then p_admin_id else claim_reviewed_by end,
        claim_reviewed_at=case when claim_status='pending' then now() else claim_reviewed_at end,
        claim_admin_note=case when claim_status='pending'
          then 'Closed because the cash-out was paid; unused points were forfeited'
          else claim_admin_note end,
        admin_note=concat_ws(' · ',nullif(admin_note,''),'Unused points forfeited after cash-out'),
        reviewed_at=coalesce(reviewed_at,now())
    where user_id=c.user_id
      and status in ('pending','approved');
    get diagnostics forfeited_count = row_count;

    update public.customer_dash_rewards
    set available_points=0,
        cycle_points=0,
        cycle_number=cycle_number+1,
        updated_at=now()
    where user_id=c.user_id;
  else
    update public.customer_dash_cashouts
    set status='rejected',
        admin_user_id=p_admin_id,
        admin_note=nullif(left(coalesce(p_note,''),500),''),
        reviewed_at=now()
    where id=p_cashout_id;
  end if;

  return jsonb_build_object(
    'ok',true,
    'status',case when p_decision='paid' then 'paid' else 'rejected' end,
    'forfeited_milestones',forfeited_count
  );
end
$function$;

revoke all on function public.customer_dash_review_cashout(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.customer_dash_review_cashout(uuid,uuid,text,text,text) to service_role;
