create or replace function public.process_driver_document_expiry()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_today date := timezone('Africa/Johannesburg', now())::date;
  v_expired integer := 0;
  v_30 integer := 0;
  v_7 integer := 0;
  r record;
begin
  for r in
    select d.id,d.driver_user_id,d.document_type,d.expiry_date
      from public.driver_documents d
     where d.expiry_date is not null
       and d.verification_status in ('pending','approved','rejected')
  loop
    if r.expiry_date <= v_today then
      update public.driver_documents
         set verification_status='expired',
             review_status='rejected',
             rejection_reason='Document expired on '||r.expiry_date::text,
             review_note='Document expired automatically'
       where id=r.id and verification_status<>'expired';
      if found then
        v_expired := v_expired + 1;
        perform public.refresh_driver_online_eligibility(r.driver_user_id);
        insert into public.driver_verification_audit(driver_user_id,document_id,event_type,details)
        values(r.driver_user_id,r.id,'document_expired',
          jsonb_build_object('document_type',r.document_type,'expiry_date',r.expiry_date));
        insert into public.driver_onboarding_notifications(driver_user_id,document_id,notification_type,title,message)
        values(r.driver_user_id,r.id,'document_expired','Document expired',
          'Your '||replace(r.document_type,'_',' ')||' has expired. Upload a current document to restore driver eligibility.')
        on conflict(document_id,notification_type) do nothing;
        if r.document_type='prdp' then
          insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
          values (
            'prdp-expired:'||r.id::text||':'||r.expiry_date::text,
            'driver','critical','driver-document-expiry','Driver PrDP expired',
            'A Driver PrDP has expired. The Driver must be kept ineligible for new delivery work until a current PrDP is reviewed and approved.',
            jsonb_build_object('driver_user_id',r.driver_user_id,'document_id',r.id,'expiry_date',r.expiry_date)
          ) on conflict(event_key) do nothing;
        end if;
      end if;
    elsif r.document_type='prdp' and r.expiry_date=v_today+30 then
      insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
      values (
        'prdp-expiry-30:'||r.id::text||':'||r.expiry_date::text,
        'driver','attention','driver-document-expiry','Driver PrDP expires in 30 days',
        'A Driver PrDP is due to expire in 30 days. Request renewal and monitor approval before expiry.',
        jsonb_build_object('driver_user_id',r.driver_user_id,'document_id',r.id,'expiry_date',r.expiry_date)
      ) on conflict(event_key) do nothing;
      insert into public.driver_onboarding_notifications(driver_user_id,document_id,notification_type,title,message)
      values(r.driver_user_id,r.id,'expiry_30_day','Document expires in 30 days',
        'Your PrDP expires in 30 days. Upload a renewed document before it expires.')
      on conflict(document_id,notification_type) do nothing;
      update public.driver_documents set alert_30_sent_at=coalesce(alert_30_sent_at,now()) where id=r.id;
      v_30 := v_30 + 1;
    elsif r.document_type='prdp' and r.expiry_date=v_today+7 then
      insert into public.admin_operations_events(event_key,category,severity,source,title,message,payload)
      values (
        'prdp-expiry-7:'||r.id::text||':'||r.expiry_date::text,
        'driver','attention','driver-document-expiry','Driver PrDP expires in 7 days',
        'A Driver PrDP is due to expire in 7 days. Follow up urgently so the Driver is not left eligible after the document expires.',
        jsonb_build_object('driver_user_id',r.driver_user_id,'document_id',r.id,'expiry_date',r.expiry_date)
      ) on conflict(event_key) do nothing;
      insert into public.driver_onboarding_notifications(driver_user_id,document_id,notification_type,title,message)
      values(r.driver_user_id,r.id,'expiry_7_day','Document expires in 7 days',
        'Your PrDP expires in 7 days. Upload a renewed document now.')
      on conflict(document_id,notification_type) do nothing;
      update public.driver_documents set alert_7_sent_at=coalesce(alert_7_sent_at,now()) where id=r.id;
      v_7 := v_7 + 1;
    elsif r.expiry_date=v_today+30 then
      insert into public.driver_onboarding_notifications(driver_user_id,document_id,notification_type,title,message)
      values(r.driver_user_id,r.id,'expiry_30_day','Document expires in 30 days',
        'Your '||replace(r.document_type,'_',' ')||' expires in 30 days. Upload a renewed document before it expires.')
      on conflict(document_id,notification_type) do nothing;
      update public.driver_documents set alert_30_sent_at=coalesce(alert_30_sent_at,now()) where id=r.id;
      v_30 := v_30 + 1;
    elsif r.expiry_date=v_today+7 then
      insert into public.driver_onboarding_notifications(driver_user_id,document_id,notification_type,title,message)
      values(r.driver_user_id,r.id,'expiry_7_day','Document expires in 7 days',
        'Your '||replace(r.document_type,'_',' ')||' expires in 7 days. Upload a renewed document now.')
      on conflict(document_id,notification_type) do nothing;
      update public.driver_documents set alert_7_sent_at=coalesce(alert_7_sent_at,now()) where id=r.id;
      v_7 := v_7 + 1;
    end if;
  end loop;
  return jsonb_build_object('expired',v_expired,'warning_30_day',v_30,'warning_7_day',v_7);
end
$function$;
