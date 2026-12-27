-- 0018: portada sin contadores de votos, directorio por sector y medición anónima del embudo.

-- ---------------------------------------------------------------------------
-- 1. Directorio por sector (empresas del directorio, no provisionales)
-- ---------------------------------------------------------------------------
create or replace function app.get_sector_overview(p_country char(2) default null)
returns table (sector text, companies bigint)
language sql stable security definer set search_path = '' as $$
  select left(c.sector_code, 1), count(*)
  from app.companies c
  where not c.is_provisional
    and (p_country is null or c.country_iso2 = p_country)
  group by 1
  order by 2 desc
$$;

create or replace function app.list_directory(
  p_sector text, p_country char(2) default null, p_limit int default 20, p_offset int default 0
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  join app.companies c on c.id = pc.id
  where not c.is_provisional
    and c.sector_code like p_sector || '%'
    and (p_country is null or c.country_iso2 = p_country)
  order by pc.bayes_score desc nulls last, pc.display_name
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$$;

grant execute on function app.get_sector_overview(char) to anon, authenticated;
grant execute on function app.list_directory(text, char, int, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Embudo anónimo: solo día, paso, origen y un contador. Sin IP, sin cookies,
--    sin usuario: no se puede saber quién hizo qué.
-- ---------------------------------------------------------------------------
create table if not exists private.funnel_counts (
  day date not null,
  step text not null,
  origin text not null,
  n integer not null default 0,
  primary key (day, step, origin)
);
alter table private.funnel_counts enable row level security;

create or replace function private.funnel_steps()
returns text[] language sql immutable as $$
  select array['visit','search','company','rate_start','code_requested','code_ok','vote_sent','proof_added','share']
$$;

create or replace function app.log_funnel(p_step text, p_origin text default 'directo')
returns void language plpgsql security definer set search_path = '' as $$
declare
  o text := lower(coalesce(nullif(p_origin, ''), 'directo'));
begin
  if not (p_step = any(private.funnel_steps())) then return; end if;
  if o !~ '^[a-z0-9-]{1,40}$' then o := 'otros'; end if;
  insert into private.funnel_counts as f (day, step, origin, n)
  values ((now() at time zone 'Europe/Madrid')::date, p_step, o, 1)
  on conflict (day, step, origin) do update set n = f.n + 1;
end $$;
revoke execute on function app.log_funnel(text, text) from public;
grant execute on function app.log_funnel(text, text) to anon, authenticated;

-- Quién puede ver el panel
create table if not exists private.admins (user_id uuid primary key);
alter table private.admins enable row level security;

create or replace function app.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = auth.uid())
$$;
grant execute on function app.is_admin() to authenticated;

create or replace function app.get_funnel(p_days int default 7)
returns table (day date, step text, origin text, n integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.admins where user_id = auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select f.day, f.step, f.origin, f.n from private.funnel_counts f
    where f.day > (now() at time zone 'Europe/Madrid')::date - least(greatest(p_days, 1), 90)
    order by f.day desc, f.origin, f.step;
end $$;
revoke execute on function app.get_funnel(int) from public, anon;
grant execute on function app.get_funnel(int) to authenticated;
