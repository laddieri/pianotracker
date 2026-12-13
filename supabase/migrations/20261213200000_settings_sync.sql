-- Phone sync, part 3: a few of the tablet's settings from Dad's phone, and instant updates.
--
-- Settings: one row per family and setting. Only three settings, each with a fixed type:
--   currentBook  the book she's working through (a book ID such as "primer-c")
--   goalMinutes  the daily practice goal, 0 (none) to 180
--   lockTracks   keep the recordings locked until half the goal is practised
-- Merge rule, as for stars: the newer change wins (changed_at, the device's clock when Dad
-- changed it). A tablet's settings from before sync go up as changed at the epoch, so any real
-- change made on any device wins over them.
--
-- Instant updates: each family gets a random channel name. Devices listen on that Supabase
-- Realtime broadcast channel and, after sending a change, post a "poke" on it, which makes the
-- others sync at once. A poke carries no data (it only says "sync now"), and the channel name
-- comes only from these functions, so only the family's linked devices know it.

create table private.settings (
  family_id uuid not null references private.families (id) on delete cascade,
  key text not null check (key in ('currentBook', 'goalMinutes', 'lockTracks')),
  value jsonb not null,
  changed_at timestamptz not null,
  primary key (family_id, key)
);
alter table private.settings enable row level security;
revoke all on private.settings from public, anon, authenticated;

-- Volatile default: every family, old and new, gets its own random channel.
alter table private.families
  add column channel text not null default encode(extensions.gen_random_bytes(16), 'hex');

-- Is this a value the setting can hold?
create function private.valid_setting(p_key text, p_value jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case p_key
    when 'currentBook' then jsonb_typeof(p_value) = 'string' and (p_value #>> '{}') ~ '^[a-z0-9-]{1,60}$'
    when 'goalMinutes' then jsonb_typeof(p_value) = 'number' and (p_value #>> '{}') ~ '^\d{1,3}$'
                            and (p_value #>> '{}')::integer between 0 and 180
    when 'lockTracks'  then jsonb_typeof(p_value) = 'boolean'
    else false
  end
$$;

-- Push this device's changed settings; get the family's settings and its channel back.
-- p_changes: [{key, value, changed_at}, ...]. Unknown keys and bad values are skipped.
-- Returns {settings: [{key, value, changed_at}], channel}.
create function public.sync_settings(p_token text, p_changes jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
begin
  if jsonb_typeof(coalesce(p_changes, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_changes, '[]'::jsonb)) > 20 then
    raise exception 'bad settings' using errcode = 'P0400';
  end if;

  insert into private.settings as s (family_id, key, value, changed_at)
  select distinct on (c.key) d.family_id, c.key, c.value, c.changed_at
  from jsonb_to_recordset(coalesce(p_changes, '[]'::jsonb)) as c(key text, value jsonb, changed_at timestamptz)
  where c.changed_at is not null and c.changed_at < now() + interval '1 day' and private.valid_setting(c.key, c.value)
  order by c.key, c.changed_at desc
  on conflict (family_id, key) do update set value = excluded.value, changed_at = excluded.changed_at
    where excluded.changed_at > s.changed_at;

  return jsonb_build_object(
    'settings', coalesce((
      select jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value, 'changed_at', s.changed_at) order by s.key)
      from private.settings s where s.family_id = d.family_id), '[]'::jsonb),
    'channel', (select f.channel from private.families f where f.id = d.family_id));
end
$$;

revoke all on function private.valid_setting(text, jsonb) from public, anon, authenticated;
revoke all on function public.sync_settings(text, jsonb) from public;
grant execute on function public.sync_settings(text, jsonb) to anon, authenticated;
