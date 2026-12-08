-- Steve Connect server-side per-email signup and confirmation resend guard.
-- This migration was applied to project ovfkhwkpvlxlqigpvdwx as version 20261208223424.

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
  if p_email is null or length(pg_catalog.btrim(p_email)) < 5
     or length(p_email) > 320
     or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid email address is required.';
  end if;
  v_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.lower(pg_catalog.btrim(p_email)), 'sha256'), 'hex'
  );
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_hash));
  insert into private.steve_email_rate_limits
    (bucket_type,key_hash,attempts,cooldown_until,updated_at)
  values ('email',v_hash,0,null,v_now)
  on conflict (bucket_type,key_hash) do nothing;
  select attempts,cooldown_until into v_attempts,v_until
  from private.steve_email_rate_limits
  where bucket_type='email' and key_hash=v_hash for update;

  if v_until is not null and v_until <= v_now then
    v_attempts := 0;
    v_until := null;
  end if;
  if v_until is not null and v_until > v_now then
    return pg_catalog.jsonb_build_object(
      'allowed',false,'attempts_remaining',0,'cooldown_until',v_until
    );
  end if;

  v_attempts := v_attempts + 1;
  v_until := case when v_attempts >= 3 then v_now + interval '15 minutes' else null end;
  update private.steve_email_rate_limits
  set attempts=v_attempts,cooldown_until=v_until,updated_at=v_now
  where bucket_type='email' and key_hash=v_hash;
  return pg_catalog.jsonb_build_object(
    'allowed',true,'attempts_remaining',greatest(0,3-v_attempts),'cooldown_until',v_until
  );
end;
$$;

create or replace function public.steve_email_rate_release(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_hash text;
begin
  if p_email is null then return; end if;
  v_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.lower(pg_catalog.btrim(p_email)), 'sha256'), 'hex'
  );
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
