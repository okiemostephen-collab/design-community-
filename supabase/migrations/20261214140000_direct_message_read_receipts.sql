-- Direct-message read receipts and unread inbox support.
begin;
alter table public.direct_messages add column if not exists read_at timestamptz;
create index if not exists direct_messages_unread_recipient_idx
on public.direct_messages(recipient_id, created_at desc)
where read_at is null;
drop policy if exists "Recipients can mark messages as read" on public.direct_messages;
create policy "Recipients can mark messages as read" on public.direct_messages
for update to authenticated
using (recipient_id = (select auth.uid()) and read_at is null)
with check (recipient_id = (select auth.uid()) and read_at is not null);
revoke update on public.direct_messages from authenticated;
grant update (read_at) on public.direct_messages to authenticated;
commit;
