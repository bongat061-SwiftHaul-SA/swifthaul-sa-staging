create or replace function public.customer_dash_review_voucher_claim(
 p_milestone_id uuid,
 p_admin_id uuid,
 p_decision text,
 p_note text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
 m public.customer_dash_milestones%rowtype;
 p public.customer_dash_rewards%rowtype;
 code text;
 actor_email text;
 clean_note text := nullif(left(trim(coalesce(p_note,'')),500),'');
begin
 if p_decision not in ('approve','reject') then
   raise exception 'invalid_decision';
 end if;

 if not exists (
   select 1 from public.user_profiles
   where id=p_admin_id and role='admin' and account_status='active'
 ) then
   raise exception 'active_administrator_required';
 end if;

 select email into actor_email from auth.users where id=p_admin_id;

 select * into m
 from public.customer_dash_milestones
 where id=p_milestone_id
 for update;

 if not found or m.claim_status<>'pending' then
   raise exception 'claim_not_pending';
 end if;

 if p_decision='reject' then
   update public.customer_dash_milestones
   set claim_status='rejected',
       claim_reviewed_by=p_admin_id,
       claim_reviewed_at=now(),
       claim_admin_note=clean_note
   where id=p_milestone_id;

   insert into public.customer_admin_activity(
     customer_id,actor_id,actor_email,activity_type,title,note,metadata
   ) values (
     m.user_id,p_admin_id,coalesce(actor_email,''),'operational_decision',
     'Dash Rewards voucher claim rejected',
     concat_ws(' · ',
       'Rejected the R'||(m.reward_cents/100)::text||' voucher claim; the customer’s '||
       m.milestone_points::text||' points remain available',
       clean_note
     ),
     jsonb_build_object(
       'source','dash_rewards_voucher_claim',
       'milestone_id',p_milestone_id,
       'decision','rejected',
       'reward_cents',m.reward_cents,
       'points_retained',m.milestone_points
     )
   );

   update public.customer_dash_admin_notifications
   set resolved_at=now()
   where related_id=p_milestone_id
     and notification_type='voucher_claim'
     and resolved_at is null;

   return jsonb_build_object('ok',true,'status','rejected','points_retained',m.milestone_points);
 end if;

 select * into p
 from public.customer_dash_rewards
 where user_id=m.user_id
 for update;

 if not found or p.available_points<m.milestone_points then
   raise exception 'insufficient_available_points';
 end if;

 if exists(
   select 1 from public.customer_dash_cashouts
   where user_id=m.user_id and status='pending'
 ) then
   raise exception 'cashout_pending';
 end if;

 code:=coalesce(
   m.voucher_code,
   'DASH-'||upper(substr(encode(gen_random_bytes(6),'hex'),1,10))
 );

 update public.customer_dash_rewards
 set available_points=available_points-m.milestone_points,
     points_spent=points_spent+m.milestone_points,
     updated_at=now()
 where user_id=m.user_id
 returning * into p;

 update public.customer_dash_milestones
 set status='redeemed',
     claim_status='approved',
     voucher_code=code,
     claim_reviewed_by=p_admin_id,
     claim_reviewed_at=now(),
     claim_admin_note=clean_note,
     admin_user_id=p_admin_id,
     reviewed_at=now()
 where id=p_milestone_id;

 insert into public.customer_admin_activity(
   customer_id,actor_id,actor_email,activity_type,title,note,metadata
 ) values (
   m.user_id,p_admin_id,coalesce(actor_email,''),'operational_decision',
   'Dash Rewards voucher claim approved',
   concat_ws(' · ',
     'Approved and issued voucher '||code||' for R'||(m.reward_cents/100)::text||
     '; deducted '||m.milestone_points::text||' points',
     clean_note
   ),
   jsonb_build_object(
     'source','dash_rewards_voucher_claim',
     'milestone_id',p_milestone_id,
     'decision','approved',
     'voucher_code',code,
     'reward_cents',m.reward_cents,
     'points_deducted',m.milestone_points
   )
 );

 update public.customer_dash_admin_notifications
 set resolved_at=now()
 where related_id=p_milestone_id
   and notification_type='voucher_claim'
   and resolved_at is null;

 return jsonb_build_object(
   'ok',true,
   'status','approved',
   'voucher_code',code,
   'discount_cents',m.reward_cents,
   'available_points',p.available_points,
   'points_spent',p.points_spent
 );
end
$function$;