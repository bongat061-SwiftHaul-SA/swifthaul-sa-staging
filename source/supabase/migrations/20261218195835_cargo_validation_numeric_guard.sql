create or replace function public.emit_admin_cargo_validation_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_load jsonb := coalesce(new.load,'{}'::jsonb);
  v_missing text[] := array[]::text[];
  v_weight numeric;
  v_length numeric;
  v_width numeric;
  v_height numeric;
  v_waybill text := new.waybill;
  v_event_key text := 'cargo-details-incomplete:'||new.waybill;
begin
  begin v_weight := (v_load->>'weight')::numeric; exception when others then v_weight := null; end;
  begin v_length := (v_load->>'length')::numeric; exception when others then v_length := null; end;
  begin v_width := (v_load->>'width')::numeric; exception when others then v_width := null; end;
  begin v_height := (v_load->>'height')::numeric; exception when others then v_height := null; end;
  if coalesce(v_weight,0)<=0 then v_missing := array_append(v_missing,'weight'); end if;
  if coalesce(v_length,0)<=0 then v_missing := array_append(v_missing,'length'); end if;
  if coalesce(v_width,0)<=0 then v_missing := array_append(v_missing,'width'); end if;
  if coalesce(v_height,0)<=0 then v_missing := array_append(v_missing,'height'); end if;
  if cardinality(v_missing)>0 then
    insert into public.admin_operations_events(event_key,category,severity,source,title,message,related_waybill,payload)
    values(v_event_key,'cargo','attention','cargo-validation','Cargo details need completion',
      'The Customer booking is missing valid parcel weight or dimensions ('||array_to_string(v_missing,', ')||'). Confirm the item details before vehicle suitability or multi-delivery capacity decisions.',
      v_waybill,jsonb_build_object('missing_fields',to_jsonb(v_missing),'load',v_load))
    on conflict(event_key) do update set
      status='new',severity='attention',message=excluded.message,payload=excluded.payload,
      acknowledged_at=null,acknowledged_by=null,resolved_at=null,resolved_by=null,updated_at=now();
  else
    update public.admin_operations_events set status='resolved',
      resolved_at=coalesce(resolved_at,now()),updated_at=now()
    where event_key=v_event_key and status<>'resolved';
  end if;
  return new;
end
$function$;
