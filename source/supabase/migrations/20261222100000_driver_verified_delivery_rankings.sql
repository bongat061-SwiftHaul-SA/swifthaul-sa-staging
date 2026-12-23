-- Publicly display only a Driver's rank and verified performance summary.
-- The view is server-only; Customer and Driver apps receive scoped rows via service-role Edge Functions.
create or replace view public.driver_verified_rankings as
with verified_deliveries as (
  select b.driver_user_id, count(*)::integer as verified_deliveries
  from public.customer_bookings b
  join public.proof_of_delivery pod
    on pod.waybill=b.waybill
   and pod.driver_user_id=b.driver_user_id
   and pod.recipient_pin_verified_at is not null
  where b.status='delivered'
    and b.completed_at is not null
    and b.driver_user_id is not null
  group by b.driver_user_id
),
rating_summary as (
  select driver_id,
         round(avg(stars)::numeric,2) as average_rating,
         count(*)::integer as total_ratings
  from public.delivery_ratings
  where driver_id is not null
  group by driver_id
)
select
  rank() over (
    order by dp.performance_score desc,
             coalesce(rs.average_rating,dp.average_rating) desc,
             vd.verified_deliveries desc,
             dp.on_time_percentage desc,
             dp.user_id
  )::integer as rank_position,
  dp.user_id,
  vd.verified_deliveries,
  coalesce(rs.average_rating,dp.average_rating)::numeric(3,2) as average_rating,
  coalesce(rs.total_ratings,dp.total_ratings)::integer as total_ratings,
  dp.performance_score,
  dp.performance_tier,
  dp.on_time_percentage,
  dp.completion_percentage
from public.driver_profiles dp
join public.user_profiles up on up.id=dp.user_id
join verified_deliveries vd on vd.driver_user_id=dp.user_id
left join rating_summary rs on rs.driver_id=dp.user_id
where dp.verification_status='approved'
  and up.role='driver'
  and up.account_status='active';

revoke all on public.driver_verified_rankings from public,anon,authenticated;
grant select on public.driver_verified_rankings to service_role;
