-- Quintaval · Migración 0007: logo de la empresa (perfil de empresa)
-- El logo solo lo sube la propia empresa al reclamar su ficha; nunca se toma de
-- su web. Lo valida y guarda la administración (service_role). No afecta a la nota.

alter table app.companies
  add column if not exists logo_url text
    check (logo_url is null or logo_url ~ '^https://[^\s]+$');

-- Mejor posicionadas: incluye el logo si existe
create or replace function app.get_pillar_champions(p_country char(2) default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with pool as (
    select c.slug, c.display_name, c.country_iso2, c.votes_count, c.logo_url,
           c.avg_compensation, c.avg_balance, c.avg_leadership, c.avg_culture, c.avg_growth
      from app.companies c
     where c.votes_count >= private.setting('min_public_votes')
       and (p_country is null or c.country_iso2 = p_country)
  ),
  pillars(key, ord) as (values ('compensation', 1), ('balance', 2), ('leadership', 3), ('culture', 4), ('growth', 5)),
  scored as (
    select p.key, p.ord, pool.slug, pool.display_name, pool.country_iso2, pool.votes_count, pool.logo_url,
           case p.key when 'compensation' then pool.avg_compensation when 'balance' then pool.avg_balance
                      when 'leadership' then pool.avg_leadership when 'culture' then pool.avg_culture
                      else pool.avg_growth end as value
      from pillars p cross join pool
  ),
  best as (
    select distinct on (key) * from scored order by key, value desc, votes_count desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'pillar', key, 'value', value,
           'company', jsonb_build_object('slug', slug, 'name', display_name, 'country', country_iso2, 'logo', logo_url))
         order by ord), '[]'::jsonb)
    from best
$$;
grant execute on function app.get_pillar_champions(char) to anon, authenticated;
