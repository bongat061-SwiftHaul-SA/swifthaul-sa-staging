create table if not exists public.customer_dash_game_boost_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  benefit text not null check (benefit in ('extra_life','continue_run','bonus_score','skip_stage')),
  points_spent integer not null check (points_spent in (100,150,300)),
  balance_after integer not null check (balance_after >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);
alter table public.customer_dash_game_boost_transactions enable row level security;
revoke all on public.customer_dash_game_boost_transactions from public, anon, authenticated;

create or replace function public.customer_dash_spend_game_boost(p_user_id uuid,p_benefit text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_cost integer; v_balance integer; v_existing public.customer_dash_game_boost_transactions%rowtype;
begin
 if p_user_id is null or p_request_id is null then raise exception 'invalid_game_boost_spend_request'; end if;
 v_cost:=case p_benefit when 'extra_life' then 100 when 'continue_run' then 150 when 'bonus_score' then 100 when 'skip_stage' then 300 else null end;
 if v_cost is null then raise exception 'unknown_game_boost_benefit'; end if;
 select * into v_existing from public.customer_dash_game_boost_transactions where user_id=p_user_id and request_id=p_request_id;
 if found then return jsonb_build_object('ok',true,'benefit',v_existing.benefit,'points_spent',v_existing.points_spent,'balance_after',v_existing.balance_after,'duplicate',true); end if;
 select game_boost_points into v_balance from public.customer_dash_rewards where user_id=p_user_id for update;
 if not found then raise exception 'game_boost_wallet_not_found'; end if;
 if coalesce(v_balance,0)<v_cost then raise exception 'insufficient_game_boost_points'; end if;
 update public.customer_dash_rewards set game_boost_points=game_boost_points-v_cost,updated_at=now() where user_id=p_user_id returning game_boost_points into v_balance;
 insert into public.customer_dash_game_boost_transactions(user_id,request_id,benefit,points_spent,balance_after) values(p_user_id,p_request_id,p_benefit,v_cost,v_balance);
 return jsonb_build_object('ok',true,'benefit',p_benefit,'points_spent',v_cost,'balance_after',v_balance,'duplicate',false);
end; $$;
revoke all on function public.customer_dash_spend_game_boost(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.customer_dash_spend_game_boost(uuid,text,uuid) to service_role;