-- 0015: el sitemap incluye todo el directorio, también las fichas sin votos.
-- Las fichas son la puerta de entrada desde Google («cómo es trabajar en…»).
-- Las fichas provisionales (creadas por enlace o documento) siguen fuera hasta su primer voto.
create or replace function app.get_sitemap_companies(p_offset int default 0, p_limit int default 50000)
returns table (slug text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.slug, c.updated_at from app.companies c
   where c.votes_count > 0 or not c.is_provisional
   order by c.votes_count desc, c.slug
   limit least(greatest(p_limit, 1), 50000) offset greatest(p_offset, 0)
$$;
grant execute on function app.get_sitemap_companies(int, int) to anon, authenticated;
