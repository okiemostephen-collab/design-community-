-- Steve Connect profile details
-- Adds member-controlled profile information in a separate table so profile editing
-- does not grant access to privileged columns on public.profiles.
begin;
create table if not exists public.profile_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  headline text not null default '' check (char_length(headline) <= 100),
  bio text not null default '' check (char_length(bio) <= 600),
  location text not null default '' check (char_length(location) <= 80),
  website text not null default '' check (char_length(website) <= 240),
  skills text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.profile_details enable row level security;
drop policy if exists "Approved members can view profile details" on public.profile_details;
create policy "Approved members can view profile details" on public.profile_details
for select to authenticated
using (user_id = (select auth.uid()) or (select private.is_admin()) or (select private.is_approved_member()));
drop policy if exists "Members can create their own profile details" on public.profile_details;
create policy "Members can create their own profile details" on public.profile_details
for insert to authenticated
with check (user_id = (select auth.uid()) and (select private.is_approved_member()));
drop policy if exists "Members can update their own profile details" on public.profile_details;
create policy "Members can update their own profile details" on public.profile_details
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
grant select, insert, update on public.profile_details to authenticated;
create index if not exists profile_details_updated_at_idx on public.profile_details (updated_at desc);
commit;
