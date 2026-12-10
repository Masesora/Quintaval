-- 0011 · El buscador también encuentra por marca o nombre alternativo (alias):
-- «Zara» o «Bershka» llevan a Inditex, «Movistar» a Telefónica, «Vueling» a IAG.
-- Las coincidencias exactas de alias salen primero.
create or replace function app.search_companies(
  p_query text, p_country char(2) default null, p_sector text default null, p_limit int default 10
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  with q as (
    select app.normalize_name(p_query) as n, app.normalize_employer(p_query) as e
  )
  select pc.* from app.public_companies pc
  join app.companies c on c.id = pc.id
  cross join q
  where (not c.is_provisional or c.votes_count > 0 or c.created_from = 'link')
    and (c.name_normalized operator(extensions.%) q.n
         or c.name_normalized like '%' || q.n || '%'
         or upper(c.tax_id) = upper(regexp_replace(p_query, '[^A-Za-z0-9]', '', 'g'))
         or (length(q.e) >= 2 and exists (
               select 1 from private.company_identifiers ci
                where ci.company_id = c.id and ci.kind = 'ALIAS'
                  and (ci.value = q.e or ci.value like q.e || ' %' or (length(q.e) >= 3 and ci.value like q.e || '%')))))
    and (p_country is null or c.country_iso2 = p_country)
    and (p_sector  is null or c.sector_code like p_sector || '%')
  order by
    exists (select 1 from private.company_identifiers ci
             where ci.company_id = c.id and ci.kind = 'ALIAS' and ci.value = q.e) desc,
    extensions.similarity(c.name_normalized, q.n) desc,
    c.votes_count desc
  limit least(greatest(p_limit, 1), 50)
$$;
grant execute on function app.search_companies(text, char, text, int) to anon, authenticated;
