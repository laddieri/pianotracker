-- v2 phone sync, part 1: stars and "learning" ticks (SPEC §10, teaching plan "Dad stars from his phone").
--
-- No Supabase Auth: each linked device holds a long random token (made here, shown to it once,
-- stored only as a SHA-256 hash). The tables live in the `private` schema, which the REST API
-- doesn't expose; the app reaches them only through the `public` functions below, and each
-- function finds the caller's family from its token. Nothing about the student is stored:
-- only item IDs (e.g. "primer-c.u3.toucan-twist"), true/false and timestamps.
--
-- Merge rule, one owner per field, so no change can undo another by accident:
--   learning: her "I'm learning it" tick. The newer learning_at wins.
--   starred:  Dad's star (phone or tablet Dad mode). The newer star_at wins.
-- A missing time is '-infinity' and loses to any real one.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.families (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table private.devices (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references private.families (id) on delete cascade,
  token_hash bytea not null unique,
  kind text not null check (kind in ('tablet', 'phone')),
  label text not null default '' check (length(label) <= 40),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index on private.devices (family_id);

create table private.pairing_codes (
  code_hash bytea primary key,
  family_id uuid not null references private.families (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table private.progress (
  family_id uuid not null references private.families (id) on delete cascade,
  item_id text not null check (length(item_id) between 1 and 200),
  learning boolean not null default false,
  learning_at timestamptz not null default '-infinity',
  starred boolean not null default false,
  -- When the star was given (shown in the app); null when not starred.
  starred_at timestamptz,
  -- When the star was last given or taken away (decides the merge).
  star_at timestamptz not null default '-infinity',
  updated_at timestamptz not null default now(),
  primary key (family_id, item_id)
);

alter table private.families enable row level security;
alter table private.devices enable row level security;
alter table private.pairing_codes enable row level security;
alter table private.progress enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- ---------- helpers (not callable through the API) ----------

create function private.hash_secret(p text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(convert_to(p, 'UTF8'), 'sha256')
$$;

create function private.new_token() returns text
language sql volatile set search_path = '' as $$
  select encode(extensions.gen_random_bytes(32), 'hex')
$$;

-- The calling device, or an error the app reads as "this device was unlinked".
create function private.device_for(p_token text) returns private.devices
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices;
begin
  if p_token is null or length(p_token) <> 64 then
    raise exception 'unknown device' using errcode = 'P0401';
  end if;
  update private.devices set last_seen_at = now()
    where token_hash = private.hash_secret(p_token)
    returning * into d;
  if d.id is null then
    raise exception 'unknown device' using errcode = 'P0401';
  end if;
  return d;
end
$$;

create function private.add_device(p_family uuid, p_kind text, p_label text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t text := private.new_token();
  v_id uuid;
begin
  if p_kind not in ('tablet', 'phone') then
    raise exception 'bad device kind' using errcode = 'P0400';
  end if;
  insert into private.devices (family_id, token_hash, kind, label)
    values (p_family, private.hash_secret(t), p_kind, left(coalesce(p_label, ''), 40))
    returning devices.id into v_id;
  return jsonb_build_object('token', t, 'device_id', v_id);
end
$$;

-- ---------- API ----------

-- Start syncing: a new family with this device as its first member. Families are capped so
-- the public key can't be used to fill the database (this app has one).
create function public.create_family(p_kind text, p_label text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f uuid;
begin
  if (select count(*) from private.families) >= 10 then
    raise exception 'too many families' using errcode = 'P0429';
  end if;
  insert into private.families default values returning id into f;
  return private.add_device(f, p_kind, p_label);
end
$$;

-- A one-time code (8 letters and digits, 15 minutes) that links another device to this family.
create function public.create_pairing_code(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O or 1/I
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
  v_exp timestamptz := now() + interval '15 minutes';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  delete from private.pairing_codes where expires_at < now() - interval '1 day';
  insert into private.pairing_codes (code_hash, family_id, expires_at)
    values (private.hash_secret(code), d.family_id, v_exp);
  return jsonb_build_object('code', code, 'expires_at', v_exp);
end
$$;

-- Join a family with a code from one of its devices. Spaces, dashes and case are ignored.
create function public.redeem_pairing_code(p_code text, p_kind text, p_label text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f uuid;
begin
  update private.pairing_codes set used_at = now()
    where code_hash = private.hash_secret(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')))
      and used_at is null and expires_at > now()
    returning family_id into f;
  if f is null then
    raise exception 'bad code' using errcode = 'P0404';
  end if;
  return private.add_device(f, p_kind, p_label);
end
$$;

-- The family's devices, for the list in the app (this one is marked).
create function public.list_devices(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', x.id, 'kind', x.kind, 'label', x.label, 'created_at', x.created_at,
      'last_seen_at', x.last_seen_at, 'this', x.id = d.id) order by x.created_at)
    from private.devices x where x.family_id = d.family_id), '[]'::jsonb);
end
$$;

-- Unlink a device (this one, or another of the family's, e.g. a lost phone). Removing the last
-- device deletes the family and its progress from the server; the devices keep their own copy.
create function public.remove_device(p_token text, p_device_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
begin
  delete from private.devices where id = p_device_id and family_id = d.family_id;
  if not exists (select 1 from private.devices where family_id = d.family_id) then
    delete from private.families where id = d.family_id;
  end if;
end
$$;

-- Push this device's changes and get every row back (a family has a few hundred at most).
-- p_changes: [{item_id, learning, learning_at, starred, starred_at, star_at}, ...]
create function public.sync_progress(p_token text, p_changes jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
begin
  if jsonb_typeof(coalesce(p_changes, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_changes, '[]'::jsonb)) > 2000 then
    raise exception 'bad changes' using errcode = 'P0400';
  end if;

  insert into private.progress as p (family_id, item_id, learning, learning_at, starred, starred_at, star_at)
  select distinct on (c.item_id)
    d.family_id, c.item_id,
    coalesce(c.learning, false), coalesce(c.learning_at, '-infinity'),
    coalesce(c.starred, false), case when c.starred then c.starred_at end, coalesce(c.star_at, '-infinity')
  from jsonb_to_recordset(coalesce(p_changes, '[]'::jsonb))
    as c(item_id text, learning boolean, learning_at timestamptz, starred boolean, starred_at timestamptz, star_at timestamptz)
  where c.item_id is not null
  order by c.item_id
  on conflict (family_id, item_id) do update set
    learning    = case when excluded.learning_at > p.learning_at then excluded.learning else p.learning end,
    learning_at = greatest(p.learning_at, excluded.learning_at),
    starred     = case when excluded.star_at > p.star_at then excluded.starred else p.starred end,
    starred_at  = case when excluded.star_at > p.star_at then excluded.starred_at else p.starred_at end,
    star_at     = greatest(p.star_at, excluded.star_at),
    updated_at  = case when excluded.learning_at > p.learning_at or excluded.star_at > p.star_at
                       then now() else p.updated_at end;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'item_id', p.item_id, 'learning', p.learning,
      'learning_at', case when p.learning_at = '-infinity' then null else p.learning_at end,
      'starred', p.starred, 'starred_at', p.starred_at,
      'star_at', case when p.star_at = '-infinity' then null else p.star_at end))
    from private.progress p where p.family_id = d.family_id), '[]'::jsonb);
end
$$;

-- Only the API functions are callable, and only through these roles.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function public.create_family(text, text), public.create_pairing_code(text),
  public.redeem_pairing_code(text, text, text), public.list_devices(text),
  public.remove_device(text, uuid), public.sync_progress(text, jsonb) from public;
grant execute on function public.create_family(text, text), public.create_pairing_code(text),
  public.redeem_pairing_code(text, text, text), public.list_devices(text),
  public.remove_device(text, uuid), public.sync_progress(text, jsonb) to anon, authenticated;
