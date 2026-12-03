-- =============================================================================
-- QUINTAVAL · 0002 · Funciones de lectura para el cliente + Portugal
-- =============================================================================
begin;

insert into app.countries(iso2, names, default_locale, doc_types) values
  ('PT', '{"es":"Portugal","en":"Portugal","pt":"Portugal"}', 'pt', '{PT_EXTRATO_SS}')
on conflict (iso2) do nothing;

-- Contadores globales del pie del ranking (solo agregados)
create or replace function app.get_stats()
returns table (companies bigint, votes bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from app.companies where votes_count >= private.setting('min_public_votes')),
    (select coalesce(sum(votes_count), 0) from app.companies)::bigint
$$;

-- Posición de una empresa (global y nacional). null si no supera el umbral k.
create or replace function app.company_rank(p_company_id uuid)
returns table (global bigint, country bigint)
language sql stable security definer set search_path = '' as $$
  with me as (
    select id, country_iso2, bayes_score from app.companies
    where id = p_company_id and votes_count >= private.setting('min_public_votes')
  )
  select
    (select count(*) + 1 from app.companies c, me
      where c.votes_count >= private.setting('min_public_votes') and c.bayes_score > me.bayes_score),
    (select count(*) + 1 from app.companies c, me
      where c.votes_count >= private.setting('min_public_votes') and c.bayes_score > me.bayes_score
        and c.country_iso2 = me.country_iso2)
  from me
$$;

-- PostgreSQL concede EXECUTE a PUBLIC por defecto. Cierre explícito:
-- recalcular la media global es una operación de mantenimiento (pg_cron), no pública.
revoke execute on function app.refresh_global_mean() from public, anon, authenticated;

grant execute on function app.get_stats() to anon, authenticated;
grant execute on function app.company_rank(uuid) to anon, authenticated, service_role;

commit;
