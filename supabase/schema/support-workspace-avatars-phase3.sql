-- Link authenticated Customer and Driver accounts to their Human Support conversations.
-- Anonymous browser support conversations remain supported with a NULL customer_user_id.
alter table public.support_conversations
  add column if not exists customer_user_id uuid references auth.users(id) on delete set null;

create index if not exists support_conversations_customer_user_id_idx
  on public.support_conversations(customer_user_id, last_message_at desc)
  where customer_user_id is not null;

comment on column public.support_conversations.customer_user_id is
  'Authenticated Customer or Driver account associated with this visitor-token-protected support conversation.';
