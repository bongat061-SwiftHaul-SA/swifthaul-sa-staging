-- Harden legacy customer EFT SECURITY DEFINER functions.
-- Keep authenticated execution because both functions enforce customer/admin
-- identity and ownership checks internally; remove unsafe search_path entries.
begin;
alter function public.review_customer_eft_payment(uuid,text,text,text) set search_path = '';
alter function public.submit_customer_eft_proof(text,text,text) set search_path = '';
revoke all on function public.review_customer_eft_payment(uuid,text,text,text) from public, anon;
revoke all on function public.submit_customer_eft_proof(text,text,text) from public, anon;
grant execute on function public.review_customer_eft_payment(uuid,text,text,text) to authenticated;
grant execute on function public.submit_customer_eft_proof(text,text,text) to authenticated;
commit;
