-- =============================================================================
-- QUINTAVAL · 0003 · Fase 3
--   1. Identificación de empleadores por CCC / razón social (no por CIF)
--   2. Contribuyentes (Give-to-Get) sin vínculo con votos
--   3. Publicación de notas por lotes (anti ataque por diferencias)
--   4. Lectura pública sin pilares; detalle por pilares solo para contribuyentes
--   5. Candidatas a desbloquearse
-- La carga del directorio real va en 0004_seed_companies_es.sql (generada desde CSV).
-- =============================================================================
begin;

insert into private.settings(key, value) values
  ('min_batch_votes', 3),       -- votos nuevos mínimos para republicar una nota ya pública
  ('contributor_months', 12)    -- validez del acceso Give-to-Get
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 1. Empleadores
-- ---------------------------------------------------------------------------
alter table app.companies
  add column if not exists is_provisional boolean not null default false;

-- Nombre normalizado para emparejar razones sociales: sin tildes, sin puntuación,
-- sin forma jurídica final (S.A., S.L., SAU, SLU, S.M.E., INC, LLC…).
create or replace function app.normalize_employer(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(
           upper(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p, ''))),
           '[^A-Z0-9 ]', ' ', 'g'),
           '(\s+(S\s*A\s*U|S\s*L\s*U|S\s*A|S\s*L|S\s*M\s*E|SOCIEDAD ANONIMA|SOCIEDAD LIMITADA|INC|LLC|LTD|GMBH|SA DE CV))+\s*$', '', 'g'),
           '\s+', ' ', 'g'))
$$;

create table if not exists private.company_identifiers (
  country_iso2 char(2) not null,
  kind         text    not null check (kind in ('CIF','CCC','EIN','RFC','CUIT','NIT','NIPC','UTR','STNR','ALIAS')),
  value        text    not null,
  company_id   uuid    not null references app.companies(id) on delete cascade,
  created_on   date    not null default current_date,
  primary key (country_iso2, kind, value)
);
create index if not exists company_identifiers_company_idx on private.company_identifiers(company_id);

-- Coincidencias dudosas para revisión manual (datos de empresa, no personales)
create table if not exists private.pending_company_matches (
  company_id     uuid primary key references app.companies(id) on delete cascade,
  raw_name       text not null,
  best_candidate uuid references app.companies(id) on delete set null,
  similarity     real,
  created_on     date not null default current_date
);

/**
 * Resuelve un empleador extraído de un documento a una ficha de empresa.
 *   1. Identificador ya conocido (CCC, CIF…)            → esa empresa
 *   2. Razón social = nombre o alias de una empresa       → esa empresa (+ guarda el identificador)
 *      Razón social que empieza por un alias + espacio    → esa empresa (el alias más largo gana)
 *   3. Similitud trigram ≥ 0,85 con una empresa del país  → esa empresa
 *   4. Sin coincidencia                                    → empresa provisional + revisión manual
 */
create or replace function private.resolve_employer(
  p_country char(2), p_kind text, p_value text, p_name text, p_sector text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_value text := upper(regexp_replace(coalesce(p_value, ''), '[^A-Za-z0-9]', '', 'g'));
  v_name  text := app.normalize_employer(p_name);
  v_id    uuid;
  v_best  uuid;
  v_sim   real;
begin
  if v_value = '' or v_name = '' then
    raise exception 'employer identifier and name are required' using errcode = '22023';
  end if;

  select company_id into v_id from private.company_identifiers
   where country_iso2 = p_country and kind = p_kind and value = v_value;
  if v_id is not null then return v_id; end if;

  select ci.company_id into v_id
    from private.company_identifiers ci
   where ci.country_iso2 = p_country and ci.kind = 'ALIAS'
     and (v_name = ci.value or v_name like ci.value || ' %')
   order by length(ci.value) desc
   limit 1;

  if v_id is null then
    select c.id, extensions.similarity(app.normalize_employer(c.legal_name), v_name)
      into v_best, v_sim
      from app.companies c
     where c.country_iso2 = p_country and not c.is_provisional
     order by extensions.similarity(app.normalize_employer(c.legal_name), v_name) desc
     limit 1;
    if v_sim >= 0.85 then v_id := v_best; end if;
  end if;

  if v_id is null then
    insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug, is_provisional)
    values (p_country, p_kind || ':' || v_value, p_name, initcap(lower(v_name)),
            case when p_sector ~ '^[A-U]$' then p_sector else 'S' end,
            lower(p_country) || '-' || regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')
              || '-' || substr(md5(p_kind || v_value), 1, 6),
            true)
    on conflict (country_iso2, tax_id) do update set updated_at = now()
    returning id into v_id;

    insert into private.pending_company_matches(company_id, raw_name, best_candidate, similarity)
    values (v_id, p_name, v_best, v_sim)
    on conflict (company_id) do nothing;
  end if;

  insert into private.company_identifiers(country_iso2, kind, value, company_id)
  values (p_country, p_kind, v_value, v_id)
  on conflict do nothing;
  return v_id;
end $$;
revoke all on function private.resolve_employer(char, text, text, text, text) from public, anon, authenticated;
grant execute on function private.resolve_employer(char, text, text, text, text) to service_role;

-- Fusión manual tras revisión: mueve identificadores, votos y agregados a la empresa destino.
create or replace function private.merge_companies(p_from uuid, p_into uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.company_identifiers set company_id = p_into where company_id = p_from;
  update private.ratings set company_id = p_into where company_id = p_from;
  update app.companies t set
    votes_count = t.votes_count + f.votes_count,
    pending_count = t.pending_count + f.published_count + f.pending_count,
    pending_sum_compensation = t.pending_sum_compensation + f.sum_compensation + f.pending_sum_compensation,
    pending_sum_balance      = t.pending_sum_balance      + f.sum_balance      + f.pending_sum_balance,
    pending_sum_leadership   = t.pending_sum_leadership   + f.sum_leadership   + f.pending_sum_leadership,
    pending_sum_culture      = t.pending_sum_culture      + f.sum_culture      + f.pending_sum_culture,
    pending_sum_growth       = t.pending_sum_growth       + f.sum_growth       + f.pending_sum_growth
  from app.companies f where t.id = p_into and f.id = p_from;
  delete from app.companies where id = p_from;
end $$;
revoke all on function private.merge_companies(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Contribuyentes (Give-to-Get). Sin empresa, mes como máxima precisión.
-- ---------------------------------------------------------------------------
create table if not exists private.contributors (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  since_month date not null
);
alter table private.contributors enable row level security;

create or replace function private.mark_contributor(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  insert into private.contributors(user_id, since_month)
  values (p_user, date_trunc('month', now())::date)
  on conflict (user_id) do update set since_month = excluded.since_month
$$;
revoke all on function private.mark_contributor(uuid) from public, anon, authenticated;
grant execute on function private.mark_contributor(uuid) to service_role;

create or replace function app.is_contributor()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.contributors
     where user_id = auth.uid()
       and since_month >= (date_trunc('month', now())
                           - make_interval(months => private.setting('contributor_months')::int))::date)
$$;

-- ---------------------------------------------------------------------------
-- 3. Publicación por lotes
-- ---------------------------------------------------------------------------
-- votes_count     = votos verificados totales (contador público en vivo)
-- published_count = votos incluidos en la nota publicada
-- sum_*           = sumas publicadas;  pending_* = votos aún no publicados
drop view if exists app.public_companies cascade;

alter table app.companies
  drop column if exists avg_compensation, drop column if exists avg_balance,
  drop column if exists avg_leadership,   drop column if exists avg_culture,
  drop column if exists avg_growth,       drop column if exists avg_overall;

alter table app.companies
  add column if not exists published_count integer not null default 0,
  add column if not exists pending_count   integer not null default 0,
  add column if not exists pending_sum_compensation numeric(12,1) not null default 0,
  add column if not exists pending_sum_balance      numeric(12,1) not null default 0,
  add column if not exists pending_sum_leadership   numeric(12,1) not null default 0,
  add column if not exists pending_sum_culture      numeric(12,1) not null default 0,
  add column if not exists pending_sum_growth       numeric(12,1) not null default 0,
  add column if not exists published_at timestamptz;

-- Los votos que existían antes de 0003 ya estaban publicados en vivo
update app.companies set published_count = votes_count, published_at = updated_at where votes_count > 0;

alter table app.companies
  add column avg_compensation numeric(3,2) generated always as (case when published_count > 0 then round(sum_compensation / published_count, 2) end) stored,
  add column avg_balance      numeric(3,2) generated always as (case when published_count > 0 then round(sum_balance      / published_count, 2) end) stored,
  add column avg_leadership   numeric(3,2) generated always as (case when published_count > 0 then round(sum_leadership   / published_count, 2) end) stored,
  add column avg_culture      numeric(3,2) generated always as (case when published_count > 0 then round(sum_culture      / published_count, 2) end) stored,
  add column avg_growth       numeric(3,2) generated always as (case when published_count > 0 then round(sum_growth       / published_count, 2) end) stored,
  add column avg_overall      numeric(3,2) generated always as (
    case when published_count > 0 then round(
      (sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth) / (5.0 * published_count), 2) end) stored;

drop index if exists app.companies_rank_global_idx;
drop index if exists app.companies_rank_country_idx;
drop index if exists app.companies_rank_sector_idx;
drop index if exists app.companies_rank_cs_idx;
create index companies_rank_global_idx  on app.companies (bayes_score desc) where published_count >= 5;
create index companies_rank_country_idx on app.companies (country_iso2, bayes_score desc) where published_count >= 5;
create index companies_rank_sector_idx  on app.companies (sector_code, bayes_score desc) where published_count >= 5;
create index companies_rank_cs_idx      on app.companies (country_iso2, sector_code, bayes_score desc) where published_count >= 5;
create index if not exists companies_unlock_idx on app.companies (country_iso2, votes_count desc) where published_count < 5;

-- Un voto nuevo solo suma al contador y a la cola: la nota pública no cambia.
create or replace function private.apply_rating_aggregate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.companies co set
    votes_count              = co.votes_count + 1,
    pending_count            = co.pending_count + 1,
    pending_sum_compensation = co.pending_sum_compensation + new.compensation,
    pending_sum_balance      = co.pending_sum_balance      + new.balance,
    pending_sum_leadership   = co.pending_sum_leadership   + new.leadership,
    pending_sum_culture      = co.pending_sum_culture      + new.culture,
    pending_sum_growth       = co.pending_sum_growth       + new.growth,
    updated_at               = now()
  where co.id = new.company_id;
  return null;
end $$;

-- Media global sobre votos publicados
create or replace function app.refresh_global_mean()
returns void language plpgsql security definer set search_path = '' as $$
declare
  c numeric;
  m numeric := private.setting('bayes_prior_votes');
begin
  select coalesce(sum(sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth)
                  / nullif(5.0 * sum(published_count), 0), 3.0)
    into c from app.companies;
  update private.settings set value = round(c, 3) where key = 'global_mean';
  update app.companies set bayes_score = round(
    (c * m + (sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth) / 5.0)
    / (m + published_count), 3)
  where published_count > 0;
end $$;
revoke execute on function app.refresh_global_mean() from public, anon, authenticated;

/**
 * Lote diario. Una empresa publica su cola si:
 *   - acumula al menos min_batch_votes votos nuevos, o
 *   - alcanza por primera vez el umbral k (la primera nota ya cubre ≥ k votos).
 * Si no, sus votos esperan al siguiente lote: así nunca cambia la nota por un único voto.
 */
create or replace function app.publish_pending_aggregates()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  k  int := private.setting('min_public_votes');
  b  int := private.setting('min_batch_votes');
  n  int;
begin
  with due as (
    select id from app.companies
     where pending_count > 0
       and (pending_count >= b or (published_count < k and votes_count >= k))
     for update
  )
  update app.companies c set
    sum_compensation = c.sum_compensation + c.pending_sum_compensation,
    sum_balance      = c.sum_balance      + c.pending_sum_balance,
    sum_leadership   = c.sum_leadership   + c.pending_sum_leadership,
    sum_culture      = c.sum_culture      + c.pending_sum_culture,
    sum_growth       = c.sum_growth       + c.pending_sum_growth,
    published_count  = c.published_count  + c.pending_count,
    pending_count = 0,
    pending_sum_compensation = 0, pending_sum_balance = 0, pending_sum_leadership = 0,
    pending_sum_culture = 0, pending_sum_growth = 0,
    published_at = now()
  from due where c.id = due.id;
  get diagnostics n = row_count;

  perform app.refresh_global_mean();
  if n > 0 then
    begin
      perform realtime.send(jsonb_build_object('published', n), 'ranking_published', 'rankings', false);
    exception when others then null;
    end;
  end if;
  return n;
end $$;
revoke execute on function app.publish_pending_aggregates() from public, anon, authenticated;

-- Realtime: solo el contador de votos, nunca medias
create or replace function private.broadcast_company_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('id', new.id, 'votes_count', new.votes_count),
                        'company_updated', 'rankings', false);
  return null;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Lectura pública: SIN pilares. Los pilares solo por get_company_detail.
-- ---------------------------------------------------------------------------
create view app.public_companies with (security_invoker = true) as
select
  c.id, c.slug, c.display_name, c.country_iso2, c.sector_code,
  c.votes_count,
  greatest(0, private.setting('min_public_votes')::int - c.votes_count) as unlock_remaining,
  (c.votes_count >= private.setting('min_public_votes') and c.published_count < private.setting('min_public_votes')) as score_pending,
  case when c.published_count >= private.setting('min_public_votes') then c.avg_overall end as avg_overall,
  case when c.published_count >= private.setting('min_public_votes') then c.bayes_score end as bayes_score,
  c.published_at,
  c.updated_at
from app.companies c;

revoke select on app.public_companies from anon, authenticated;

create or replace function app.get_ranking(
  p_country char(2) default null, p_sector text default null, p_order text default 'best',
  p_limit int default 20, p_offset int default 0
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  where pc.bayes_score is not null
    and (p_country is null or pc.country_iso2 = p_country)
    and (p_sector  is null or pc.sector_code like p_sector || '%')
  order by
    case when p_order = 'worst' then pc.bayes_score end asc,
    case when p_order <> 'worst' then pc.bayes_score end desc,
    pc.votes_count desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
$$;

create or replace function app.search_companies(
  p_query text, p_country char(2) default null, p_sector text default null, p_limit int default 10
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  join app.companies c on c.id = pc.id
  where (not c.is_provisional or c.votes_count > 0)
    and (c.name_normalized operator(extensions.%) app.normalize_name(p_query)
         or c.name_normalized like '%' || app.normalize_name(p_query) || '%'
         or upper(c.tax_id) = upper(regexp_replace(p_query, '[^A-Za-z0-9]', '', 'g')))
    and (p_country is null or c.country_iso2 = p_country)
    and (p_sector  is null or c.sector_code like p_sector || '%')
  order by extensions.similarity(c.name_normalized, app.normalize_name(p_query)) desc
  limit least(greatest(p_limit, 1), 50)
$$;

create or replace function app.get_company_public(p_slug text)
returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select * from app.public_companies where slug = p_slug
$$;

create or replace function app.get_companies_public(p_slugs text[])
returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select * from app.public_companies where slug = any(p_slugs[1:4])
$$;

/** Pilares de una empresa. Solo con sesión de contribuyente y nota publicada. */
create or replace function app.get_company_detail(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  r app.companies;
  k int := private.setting('min_public_votes');
begin
  select * into r from app.companies where slug = p_slug;
  if not found then return null; end if;
  if r.published_count < k then
    return jsonb_build_object('locked', false, 'scores', null);
  end if;
  if not app.is_contributor() then
    return jsonb_build_object('locked', true, 'scores', null);
  end if;
  return jsonb_build_object('locked', false, 'scores', jsonb_build_object(
    'compensation', r.avg_compensation, 'balance', r.avg_balance, 'leadership', r.avg_leadership,
    'culture', r.avg_culture, 'growth', r.avg_growth));
end $$;

/** Empresas más cerca de publicar su nota (fase de lanzamiento). */
create or replace function app.get_unlock_candidates(p_country char(2) default null, p_limit int default 8)
returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  join app.companies c on c.id = pc.id
  where c.published_count < private.setting('min_public_votes')
    and not c.is_provisional
    and (p_country is null or pc.country_iso2 = p_country)
  order by pc.votes_count desc, pc.display_name
  limit least(greatest(p_limit, 1), 50)
$$;

-- Estadísticas y posición: solo notas publicadas
create or replace function app.get_stats()
returns table (companies bigint, votes bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from app.companies where published_count >= private.setting('min_public_votes')),
    (select coalesce(sum(votes_count), 0) from app.companies)::bigint
$$;

create or replace function app.company_rank(p_company_id uuid)
returns table (global bigint, country bigint)
language sql stable security definer set search_path = '' as $$
  with me as (
    select id, country_iso2, bayes_score from app.companies
    where id = p_company_id and published_count >= private.setting('min_public_votes')
  )
  select
    (select count(*) + 1 from app.companies c, me
      where c.published_count >= private.setting('min_public_votes') and c.bayes_score > me.bayes_score),
    (select count(*) + 1 from app.companies c, me
      where c.published_count >= private.setting('min_public_votes') and c.bayes_score > me.bayes_score
        and c.country_iso2 = me.country_iso2)
  from me
$$;

grant execute on function app.get_ranking(char, text, text, int, int)   to anon, authenticated;
grant execute on function app.search_companies(text, char, text, int)    to anon, authenticated;
grant execute on function app.get_company_public(text)                   to anon, authenticated;
grant execute on function app.get_companies_public(text[])               to anon, authenticated;
grant execute on function app.get_company_detail(text)                   to anon, authenticated;
grant execute on function app.get_unlock_candidates(char, int)           to anon, authenticated;
grant execute on function app.get_stats()                                to anon, authenticated;
grant execute on function app.company_rank(uuid)                         to anon, authenticated, service_role;
grant execute on function app.normalize_employer(text)                   to anon, authenticated, service_role;
revoke execute on function app.is_contributor() from public, anon;
grant  execute on function app.is_contributor() to authenticated;

commit;
