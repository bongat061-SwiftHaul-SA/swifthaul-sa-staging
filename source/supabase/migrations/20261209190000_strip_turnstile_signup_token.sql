create or replace function public.strip_turnstile_signup_token()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_user_meta_data ? 'turnstile_token' then
    new.raw_user_meta_data := new.raw_user_meta_data - 'turnstile_token';
  end if;
  return new;
end;
$$;

revoke all on function public.strip_turnstile_signup_token() from public, anon, authenticated;

drop trigger if exists strip_turnstile_signup_token_before_insert on auth.users;
create trigger strip_turnstile_signup_token_before_insert
before insert on auth.users
for each row
execute function public.strip_turnstile_signup_token();
