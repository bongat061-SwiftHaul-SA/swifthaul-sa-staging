create or replace function public.emit_admin_cargo_validation_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  v_load jsonb := coalesce(new.load,'{}'::jsonb);
  v_missing text[] := array[]::text[];
  v_waybill text := new.waybill;
  v_event_key text := 'cargo-details-incomplete:'||new.waybill;
begin
  if coalesce(nullif(btrim(v_load->>'weight'),''),'') !~ '^[0-9]+([.][0-9]+)?$'
     or (v_load->>'weight')::numeric <= 0 then
    v_missing := array_append(v_missing,'weight');
  end if;
  if coalesce(nullif(btrim(v_load->>'length'),''),'') !~ '^[0-9]+([.][0-9]+)?$'
     or (v_load->>'length')::numeric <= 0 then
    v_missing := array_append(v_missing,'length');
  end if;
  if coalesce(nullif(btrim(v_load->>'width'),''),'') !~ '^[0-9]+([.][0-9]+)?$'
     or (v_load->>'width')::numeric <= 0 then
    v_missing := array_append(v_missing,'width');
  end if;
  if coalesce(nullif(btrim(v_load->>'height'),''),'') !~ '^[0-9]+([.][0-9]+)?$'
     or (v_load->>'height')::numeric <= 0 then
    v_missing := array_append(v_missing,'height');
  end if;

  if cardinality(v_missing)>0 then
    insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
    values(
      v_event_key,'cargo','attention','cargo-validation',
      'Cargo details need completion',
      'The Customer booking is missing valid parcel weight or dimensions ('||array_to_string(v_missing,', ')||'). Confirm the item details before vehicle suitability or multi-delivery capacity decisions.',
      v_waybill,jsonb_build_object('missing_fields',to_jsonb(v_missing),'load',v_load)
    )
    on conflict(event_key) do update set
      status='new',severity='attention',message=excluded.message,payload=excluded.payload,
      acknowledged_at=null,acknowledged_by=null,resolved_at=null,resolved_by=null,updated_at=now();
  else
    update public.admin_operations_events
       set status='resolved',resolved_at=coalesce(resolved_at,now()),updated_at=now()
     where event_key=v_event_key and status<>'resolved';
  end if;
  return new;
end $$;
revoke all on function public.emit_admin_cargo_validation_event() from public,anon,authenticated;
drop trigger if exists admin_cargo_validation_event on public.customer_bookings;
create trigger admin_cargo_validation_event after insert or update of load on public.customer_bookings
for each row execute function public.emit_admin_cargo_validation_event();
