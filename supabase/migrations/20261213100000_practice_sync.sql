-- Phone sync, part 2: practice time, so Dad can see her practice habits on his phone.
--
-- One row per family and day (the tablet's local date). Holds minutes practised, the goal in
-- force that day, whether it was met, and seconds per song (item ID). Like the paper practice
-- log: no names, only dates, numbers and item IDs. Book files still never leave the tablet.
--
-- Merge rule: time only grows. The longer time wins, "met" stays met, and each song keeps its
-- longer time, so copies from two devices (or a re-sent day) can never lose practice.

create table private.practice_days (
  family_id uuid not null references private.families (id) on delete cascade,
  day date not null,
  seconds integer not null default 0 check (seconds between 0 and 86400),
  goal_minutes integer not null default 0 check (goal_minutes between 0 and 600),
  met boolean not null default false,
  items jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (family_id, day)
);
alter table private.practice_days enable row level security;
revoke all on private.practice_days from public, anon, authenticated;

-- Keep only {"item id": whole seconds 0..86400}, at most 500 songs.
create function private.clean_items(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key, least(greatest(round((e.value)::numeric), 0), 86400)::integer), '{}'::jsonb)
  from (
    select key, value from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end)
    where jsonb_typeof(value) = 'number' and length(key) between 1 and 200
    limit 500
  ) e
$$;

-- Each song's larger count from two copies of a day.
create function private.max_items(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, greatest(coalesce((a ->> k)::integer, 0), coalesce((b ->> k)::integer, 0))), '{}'::jsonb)
  from (select jsonb_object_keys(a) as k union select jsonb_object_keys(b)) keys
$$;

-- Push this device's newer days and get the family's last 400 days back, newest first.
-- p_days: [{date: "YYYY-MM-DD", seconds, goal_minutes, met, items: {itemId: seconds}}, ...]
create function public.sync_practice(p_token text, p_days jsonb default '[]'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.devices := private.device_for(p_token);
begin
  if jsonb_typeof(coalesce(p_days, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_days, '[]'::jsonb)) > 1000 then
    raise exception 'bad days' using errcode = 'P0400';
  end if;

  insert into private.practice_days as p (family_id, day, seconds, goal_minutes, met, items)
  select distinct on (c.date)
    d.family_id, c.date::date,
    least(greatest(coalesce(c.seconds, 0), 0), 86400),
    least(greatest(coalesce(c.goal_minutes, 0), 0), 600),
    coalesce(c.met, false),
    private.clean_items(c.items)
  from jsonb_to_recordset(coalesce(p_days, '[]'::jsonb))
    as c(date text, seconds integer, goal_minutes integer, met boolean, items jsonb)
  where c.date ~ '^\d{4}-\d{2}-\d{2}$'
  order by c.date
  on conflict (family_id, day) do update set
    goal_minutes = case when excluded.seconds > p.seconds then excluded.goal_minutes else p.goal_minutes end,
    seconds      = greatest(p.seconds, excluded.seconds),
    met          = p.met or excluded.met,
    items        = private.max_items(p.items, excluded.items),
    updated_at   = case when excluded.seconds > p.seconds or (excluded.met and not p.met)
                          or private.max_items(p.items, excluded.items) <> p.items
                        then now() else p.updated_at end;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'date', to_char(x.day, 'YYYY-MM-DD'), 'seconds', x.seconds, 'goal_minutes', x.goal_minutes,
      'met', x.met, 'items', x.items, 'updated_at', x.updated_at) order by x.day desc)
    from (
      select * from private.practice_days where family_id = d.family_id order by day desc limit 400
    ) x), '[]'::jsonb);
end
$$;

revoke all on function private.clean_items(jsonb), private.max_items(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.sync_practice(text, jsonb) from public;
grant execute on function public.sync_practice(text, jsonb) to anon, authenticated;
