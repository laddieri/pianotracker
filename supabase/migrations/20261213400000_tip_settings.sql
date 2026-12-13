-- Phone sync: two more settings Dad can change from his phone, for the technique tips.
--   tipEvery  minutes of practice between tips, 0 (off) to 60
--   tipsOn    which tips are on: a list of tip IDs (from src/lib/tips.ts), each once
-- Same table and function as the other settings (20261213200000_settings_sync.sql): newest
-- change wins.

alter table private.settings drop constraint settings_key_check;
alter table private.settings add constraint settings_key_check
  check (key in ('currentBook', 'goalMinutes', 'lockTracks', 'tipEvery', 'tipsOn'));

create or replace function private.valid_setting(p_key text, p_value jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case p_key
    when 'currentBook' then jsonb_typeof(p_value) = 'string' and (p_value #>> '{}') ~ '^[a-z0-9-]{1,60}$'
    when 'goalMinutes' then jsonb_typeof(p_value) = 'number' and (p_value #>> '{}') ~ '^\d{1,3}$'
                            and (p_value #>> '{}')::integer between 0 and 180
    when 'lockTracks'  then jsonb_typeof(p_value) = 'boolean'
    when 'tipEvery'    then jsonb_typeof(p_value) = 'number' and (p_value #>> '{}') ~ '^\d{1,2}$'
                            and (p_value #>> '{}')::integer between 0 and 60
    when 'tipsOn'      then jsonb_typeof(p_value) = 'array' and jsonb_array_length(p_value) <= 100
                            and coalesce((select bool_and(jsonb_typeof(e) = 'string' and (e #>> '{}') ~ '^[a-z0-9-]{1,40}$')
                                          from jsonb_array_elements(p_value) as e), true)
                            and (select count(*) = count(distinct e) from jsonb_array_elements(p_value) as e)
    else false
  end
$$;

revoke all on function private.valid_setting(text, jsonb) from public, anon, authenticated;
