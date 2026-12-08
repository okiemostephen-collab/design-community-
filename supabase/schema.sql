-- DESIGN COMMUNITY: PHASE 1 DATABASE
-- Run this in the SQL Editor of your NEW Supabase project.

create extension if not exists pgcrypto;

-- 1. USER PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'member'
    check (role in ('member', 'designer', 'client', 'admin')),
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

-- 2. PROJECTS
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text default '',
  created_at timestamptz not null default now()
);

-- 3. PROJECT MEMBERS
create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role text not null default 'member'
    check (member_role in ('designer', 'client', 'member')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- 4. ADMIN CHECK FUNCTION
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and approval_status = 'approved'
  );
$$;

-- 5. APPROVED MEMBER CHECK FUNCTION
create or replace function public.is_approved_member()
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and approval_status = 'approved'
  );
$$;

-- 6. CREATE A PROFILE AUTOMATICALLY AFTER SIGN-UP
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- 7. ENABLE ROW LEVEL SECURITY
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;

-- 8. PROFILE POLICIES
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or public.is_approved_member()
);

drop policy if exists "Admins can update profiles" on public.profiles;
create policy "Admins can update profiles"
on public.profiles
for update
to authenticated
using (public.is_admin())
with check (public.is_admin());

-- 9. PROJECT POLICIES
drop policy if exists "Approved users can view projects" on public.projects;
create policy "Approved users can view projects"
on public.projects
for select
to authenticated
using (public.is_approved_member());

drop policy if exists "Designers can create projects" on public.projects;
create policy "Designers can create projects"
on public.projects
for insert
to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('designer', 'admin')
      and approval_status = 'approved'
  )
);

drop policy if exists "Project owners can update projects" on public.projects;
create policy "Project owners can update projects"
on public.projects
for update
to authenticated
using (
  owner_id = (select auth.uid())
  or public.is_admin()
)
with check (
  owner_id = (select auth.uid())
  or public.is_admin()
);

drop policy if exists "Project owners can delete projects" on public.projects;
create policy "Project owners can delete projects"
on public.projects
for delete
to authenticated
using (
  owner_id = (select auth.uid())
  or public.is_admin()
);

-- 10. PROJECT MEMBER POLICIES
drop policy if exists "Users can view their project memberships" on public.project_members;
create policy "Users can view their project memberships"
on public.project_members
for select
to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1
    from public.projects
    where projects.id = project_members.project_id
      and projects.owner_id = (select auth.uid())
  )
  or public.is_admin()
);

drop policy if exists "Project owners can add members" on public.project_members;
create policy "Project owners can add members"
on public.project_members
for insert
to authenticated
with check (
  exists (
    select 1
    from public.projects
    where projects.id = project_members.project_id
      and projects.owner_id = (select auth.uid())
  )
  and exists (
    select 1
    from public.profiles
    where profiles.id = project_members.user_id
      and profiles.approval_status = 'approved'
  )
);

drop policy if exists "Project owners can remove members" on public.project_members;
create policy "Project owners can remove members"
on public.project_members
for delete
to authenticated
using (
  exists (
    select 1
    from public.projects
    where projects.id = project_members.project_id
      and projects.owner_id = (select auth.uid())
  )
  or public.is_admin()
);

-- 11. GRANT BASIC TABLE ACCESS
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant update on public.profiles to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, delete on public.project_members to authenticated;

-- Steve Connect server-side email retry protection
-- This migration is already applied to Supabase project ovfkhwkpvlxlqigpvdwx.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table if not exists private.steve_email_rate_limits (
  bucket_type text not null check (bucket_type in ('email','ip')),
  key_hash text not null,
  attempts integer not null default 0 check (attempts >= 0),
  cooldown_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (bucket_type, key_hash)
);
alter table private.steve_email_rate_limits enable row level security;
revoke all on private.steve_email_rate_limits from public, anon, authenticated, service_role;
grant all on private.steve_email_rate_limits to service_role;

create or replace function public.steve_email_rate_reserve(p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
  v_attempts integer;
  v_until timestamptz;
  v_now timestamptz := pg_catalog.now();
begin
  if p_email is null or length(pg_catalog.btrim(p_email)) < 5 or length(p_email) > 320 then
    raise exception 'A valid email address is required.';
  end if;
  v_hash := pg_catalog.encode(extensions.digest(pg_catalog.lower(pg_catalog.btrim(p_email)), 'sha256'), 'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_hash));
  insert into private.steve_email_rate_limits(bucket_type,key_hash,attempts,cooldown_until,updated_at)
  values ('email',v_hash,0,null,v_now)
  on conflict (bucket_type,key_hash) do nothing;
  select attempts,cooldown_until into v_attempts,v_until
  from private.steve_email_rate_limits where bucket_type='email' and key_hash=v_hash for update;
  if v_until is not null and v_until <= v_now then v_attempts := 0; v_until := null; end if;
  if v_until is not null and v_until > v_now then
    return pg_catalog.jsonb_build_object('allowed',false,'attempts_remaining',0,'cooldown_until',v_until);
  end if;
  v_attempts := v_attempts + 1;
  v_until := case when v_attempts >= 3 then v_now + interval '15 minutes' else null end;
  update private.steve_email_rate_limits set attempts=v_attempts,cooldown_until=v_until,updated_at=v_now
  where bucket_type='email' and key_hash=v_hash;
  return pg_catalog.jsonb_build_object('allowed',true,'attempts_remaining',greatest(0,3-v_attempts),'cooldown_until',v_until);
end;
$$;

create or replace function public.steve_email_rate_release(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_hash text;
begin
  if p_email is null then return; end if;
  v_hash := pg_catalog.encode(extensions.digest(pg_catalog.lower(pg_catalog.btrim(p_email)), 'sha256'), 'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_hash));
  update private.steve_email_rate_limits
  set attempts=greatest(0,attempts-1),
      cooldown_until=case when attempts-1 < 3 then null else cooldown_until end,
      updated_at=pg_catalog.now()
  where bucket_type='email' and key_hash=v_hash;
end;
$$;

revoke all on function public.steve_email_rate_reserve(text) from public, anon, authenticated;
revoke all on function public.steve_email_rate_release(text) from public, anon, authenticated;
grant execute on function public.steve_email_rate_reserve(text) to service_role;
grant execute on function public.steve_email_rate_release(text) to service_role;



create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
create table if not exists private.steve_email_rate_limits (
 bucket_type text not null check(bucket_type in ('email','ip')),
 key_hash text not null,
 attempts integer not null default 0 check(attempts>=0),
 cooldown_until timestamptz,
 updated_at timestamptz not null default now(),
 primary key(bucket_type,key_hash)
);
alter table private.steve_email_rate_limits enable row level security;
revoke all on private.steve_email_rate_limits from public,anon,authenticated,service_role;
grant all on private.steve_email_rate_limits to service_role;
create or replace function public.steve_email_rate_reserve(p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_hash text; v_attempts integer; v_until timestamptz; v_now timestamptz:=pg_catalog.now();
begin
 if p_email is null or length(pg_catalog.btrim(p_email))<5 or length(p_email)>320 then raise exception 'A valid email address is required.'; end if;
 v_hash:=pg_catalog.encode(extensions.digest(pg_catalog.lower(pg_catalog.btrim(p_email)),'sha256'),'hex');
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_hash));
 insert into private.steve_email_rate_limits(bucket_type,key_hash,attempts,cooldown_until,updated_at) values('email',v_hash,0,null,v_now) on conflict(bucket_type,key_hash) do nothing;
 select attempts,cooldown_until into v_attempts,v_until from private.steve_email_rate_limits where bucket_type='email' and key_hash=v_hash for update;
 if v_until is not null and v_until<=v_now then v_attempts:=0; v_until:=null; end if;
 if v_until is not null and v_until>v_now then return pg_catalog.jsonb_build_object('allowed',false,'attempts_remaining',0,'cooldown_until',v_until); end if;
 v_attempts:=v_attempts+1;
 v_until:=case when v_attempts>=3 then v_now+interval '15 minutes' else null end;
 update private.steve_email_rate_limits set attempts=v_attempts,cooldown_until=v_until,updated_at=v_now where bucket_type='email' and key_hash=v_hash;
 return pg_catalog.jsonb_build_object('allowed',true,'attempts_remaining',greatest(0,3-v_attempts),'cooldown_until',v_until);
end; $$;
create or replace function public.steve_email_rate_release(p_email text)
returns void language plpgsql security definer set search_path='' as $$
declare v_hash text;
begin
 if p_email is null then return; end if;
 v_hash:=pg_catalog.encode(extensions.digest(pg_catalog.lower(pg_catalog.btrim(p_email)),'sha256'),'hex');
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_hash));
 update private.steve_email_rate_limits set attempts=greatest(0,attempts-1),cooldown_until=case when attempts-1<3 then null else cooldown_until end,updated_at=pg_catalog.now() where bucket_type='email' and key_hash=v_hash;
end; $$;
revoke all on function public.steve_email_rate_reserve(text) from public,anon,authenticated;
revoke all on function public.steve_email_rate_release(text) from public,anon,authenticated;
grant execute on function public.steve_email_rate_reserve(text) to service_role;
grant execute on function public.steve_email_rate_release(text) to service_role;
