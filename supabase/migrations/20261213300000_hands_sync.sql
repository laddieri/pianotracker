-- Phone sync, part 4: hand positions (which key each finger starts on, per song), so Dad can
-- enter them from his phone as well as on the tablet.
--
-- One row per family and song. position is {lh: [5], rh: [5]}: MIDI note numbers (21–108) or
-- null, thumb first; a null position means Dad cleared it (kept, so the clearing syncs too).
-- Merge rule, as for stars and settings: the newer change wins (changed_at, the device's clock
-- when Dad changed it). A tablet's positions from before sync go up as changed at the epoch,
-- so any real change made on any device wins over them.

create table private.hand_positions (
  family_id uuid not null references private.families (id) on delete cascade,
  item_id text not null check (length(item_id) between 1 and 200),
  position jsonb,
  changed_at timestamptz not null,
  primary key (family_id, item_id)
);
alter table private.hand_positions enable row level security;
revoke all on private.hand_positions from public, anon, authenticated;

-- One hand: five slots, each a piano key (MIDI 21–108) or null, no key twice.
create function private.valid_fingers(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    jsonb_typeof(p) = 'array' and jsonb_array_length(p) = 5
    and (select bool_and(
          jsonb_typeof(e) = 'null'
          or (jsonb_typeof(e) = 'number' and (e #>> '{}') ~ '^\d{2,3}$' and (e #>> '{}')::integer between 21 and 108))
        from jsonb_array_elements(p) as e)
    and (select count(*) = count(distinct e) from jsonb_array_elements(p) as e where jsonb_typeof(e) <> 'null'),
    false)
$$;

-- A position to store: null (cleared), or both hands valid with at least one finger set.
create function private.valid_position(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or jsonb_typeof(p) = 'null' or coalesce(
    jsonb_typeof(p) = 'object'
    and (select count(*) from jsonb_object_keys(p)) = 2
    and private.valid_fingers(p -> 'lh') and private.valid_fingers(p -> 'rh')
    and exists (select 1 from jsonb_array_elements((p -> 'lh') || (p -> 'rh')) as e where jsonb_typeof(e) <> 'null'),
    false)
$$;

-- Push this device's changed positions; get every position the family has back.
-- p_changes: [{item_id, position, changed_at}, ...]. Bad entries are skipped.
-- Returns [{item_id, position, changed_at}] (position null: cleared).
create function public.sync_hands(p_token text, p_changes jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
begin
  if jsonb_typeof(coalesce(p_changes, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_changes, '[]'::jsonb)) > 2000 then
    raise exception 'bad hands' using errcode = 'P0400';
  end if;

  insert into private.hand_positions as h (family_id, item_id, position, changed_at)
  select distinct on (c.item_id) d.family_id, c.item_id, nullif(c.position, 'null'::jsonb), c.changed_at
  from jsonb_to_recordset(coalesce(p_changes, '[]'::jsonb)) as c(item_id text, position jsonb, changed_at timestamptz)
  where c.item_id is not null and length(c.item_id) between 1 and 200
    and c.changed_at is not null and c.changed_at < now() + interval '1 day'
    and private.valid_position(c.position)
  order by c.item_id, c.changed_at desc
  on conflict (family_id, item_id) do update set position = excluded.position, changed_at = excluded.changed_at
    where excluded.changed_at > h.changed_at;

  return coalesce((
    select jsonb_agg(jsonb_build_object('item_id', h.item_id, 'position', h.position, 'changed_at', h.changed_at) order by h.item_id)
    from private.hand_positions h where h.family_id = d.family_id), '[]'::jsonb);
end
$$;

revoke all on function private.valid_fingers(jsonb) from public, anon, authenticated;
revoke all on function private.valid_position(jsonb) from public, anon, authenticated;
revoke all on function public.sync_hands(text, jsonb) from public;
grant execute on function public.sync_hands(text, jsonb) to anon, authenticated;
