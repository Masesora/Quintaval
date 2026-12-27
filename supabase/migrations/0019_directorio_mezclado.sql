-- 0019: «Mejor posicionadas» mezcla sectores: primero las que tienen nota; el resto se intercala
-- por sector para que la lista no sea solo de un tipo de empresa. p_sector null = todos.
create or replace function app.list_directory(
  p_sector text, p_country char(2) default null, p_limit int default 20, p_offset int default 0
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  with base as (
    select pc.*, row_number() over (partition by left(c.sector_code, 1) order by pc.bayes_score desc nulls last, c.id) as rn
    from app.public_companies pc
    join app.companies c on c.id = pc.id
    where not c.is_provisional
      and (p_sector is null or c.sector_code like p_sector || '%')
      and (p_country is null or c.country_iso2 = p_country)
  )
  select id, slug, display_name, country_iso2, sector_code, votes_count, unlock_remaining, score_pending,
         avg_overall, bayes_score, published_at, updated_at, in_ranking, proof_work_email, proof_official_record,
         proof_employer_document, unproven_count, is_provisional, trend_7d
  from base
  order by bayes_score desc nulls last, rn, sector_code, display_name
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$$;
