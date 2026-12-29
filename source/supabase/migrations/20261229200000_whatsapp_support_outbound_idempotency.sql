alter table public.support_messages
  add column if not exists idempotency_key text;

create unique index if not exists support_messages_idempotency_key_uidx
  on public.support_messages (idempotency_key)
  where idempotency_key is not null;

comment on column public.support_messages.idempotency_key is
  'Server-generated or client-supplied idempotency key for outbound support messages; prevents duplicate provider sends on request retries.';
