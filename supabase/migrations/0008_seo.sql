-- Quintaval · Migración 0008: fichas indexables para el sitemap
-- Solo fichas con al menos un voto: las vacías llevan noindex.

create or replace function app.get_sitemap_companies(p_offset int default 0, p_limit int default 50000)
returns table (slug text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.slug, c.updated_at from app.companies c
   where c.votes_count > 0
   order by c.votes_count desc, c.slug
   limit least(greatest(p_limit, 1), 50000) offset greatest(p_offset, 0)
$$;
grant execute on function app.get_sitemap_companies(int, int) to anon, authenticated;
