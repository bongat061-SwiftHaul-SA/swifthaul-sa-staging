alter table public.legal_acceptance_register
  add column if not exists document_type text not null default 'terms'
  check (document_type in ('terms','privacy'));

alter table public.legal_acceptance_register
  drop constraint if exists legal_acceptance_register_source_unique;
create unique index legal_acceptance_register_source_unique
  on public.legal_acceptance_register (source_table, source_record_id, document_type);

comment on column public.legal_acceptance_register.document_type is
  'The accepted legal document: terms (Terms and Conditions) or privacy (POPIA Privacy Policy).';

create or replace function public.capture_signup_legal_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_party_type text;
  v_terms_version text;
  v_privacy_version text;
  v_terms_accepted_at timestamptz;
  v_privacy_accepted_at timestamptz;
begin
  v_party_type := case new.raw_user_meta_data ->> 'app_type'
    when 'customer' then 'customer'
    when 'driver' then 'driver'
    else null
  end;

  if v_party_type is null then
    return new;
  end if;

  v_terms_version := nullif(btrim(new.raw_user_meta_data ->> 'terms_version'), '');
  v_privacy_version := nullif(btrim(new.raw_user_meta_data ->> 'privacy_policy_version'), '');

  v_terms_accepted_at := new.created_at;
  begin
    v_terms_accepted_at := coalesce(
      nullif(new.raw_user_meta_data ->> 'terms_accepted_at', '')::timestamptz,
      new.created_at
    );
  exception when others then
    v_terms_accepted_at := new.created_at;
  end;

  v_privacy_accepted_at := new.created_at;
  begin
    v_privacy_accepted_at := coalesce(
      nullif(new.raw_user_meta_data ->> 'privacy_policy_accepted_at', '')::timestamptz,
      new.created_at
    );
  exception when others then
    v_privacy_accepted_at := new.created_at;
  end;

  if new.raw_user_meta_data ->> 'terms_accepted' = 'true'
     and v_terms_version is not null then
    insert into public.legal_acceptance_register (
      party_type, user_id, reference_type, reference_id, document_type,
      terms_version, accepted_at, acceptance_method, source_table, source_record_id
    ) values (
      v_party_type, new.id, 'account_registration', null, 'terms',
      v_terms_version, v_terms_accepted_at, 'checkbox', 'auth.users', new.id
    )
    on conflict (source_table, source_record_id, document_type) do nothing;
  end if;

  if new.raw_user_meta_data ->> 'privacy_policy_accepted' = 'true'
     and v_privacy_version is not null then
    insert into public.legal_acceptance_register (
      party_type, user_id, reference_type, reference_id, document_type,
      terms_version, accepted_at, acceptance_method, source_table, source_record_id
    ) values (
      v_party_type, new.id, 'account_registration', null, 'privacy',
      v_privacy_version, v_privacy_accepted_at, 'checkbox', 'auth.users', new.id
    )
    on conflict (source_table, source_record_id, document_type) do nothing;
  end if;

  return new;
end;
$function$;

revoke all on function public.capture_signup_legal_acceptance() from public, anon, authenticated;

drop trigger if exists legal_acceptance_register_signup_capture on auth.users;
create trigger legal_acceptance_register_signup_capture
after insert on auth.users
for each row execute function public.capture_signup_legal_acceptance();

insert into public.legal_acceptance_register (
  party_type, user_id, reference_type, reference_id, document_type,
  terms_version, accepted_at, acceptance_method, source_table, source_record_id
)
select
  case u.raw_user_meta_data ->> 'app_type'
    when 'customer' then 'customer'
    when 'driver' then 'driver'
  end,
  u.id,
  'account_registration',
  null,
  accepted.document_type,
  accepted.document_version,
  u.created_at,
  'signup_metadata_backfill',
  'auth.users',
  u.id
from auth.users u
cross join lateral (
  select 'terms'::text as document_type,
         nullif(btrim(u.raw_user_meta_data ->> 'terms_version'), '') as document_version
  where u.raw_user_meta_data ->> 'terms_accepted' = 'true'
  union all
  select 'privacy'::text,
         nullif(btrim(u.raw_user_meta_data ->> 'privacy_policy_version'), '')
  where u.raw_user_meta_data ->> 'privacy_policy_accepted' = 'true'
) accepted
where u.raw_user_meta_data ->> 'app_type' in ('customer','driver')
  and accepted.document_version is not null
on conflict (source_table, source_record_id, document_type) do nothing;
