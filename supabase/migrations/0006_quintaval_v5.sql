-- Quintaval · Migración 0006 (fase 5): nota ponderada, tendencia y campeonas por pilar
--
--   1. Votar sin prueba cuenta. Para votar hace falta un email verificado; su
--      huella HMAC (email + empresa) impide votar dos veces la misma empresa.
--   2. Nota ponderada: un voto con prueba (email del trabajo o documento) pesa 1;
--      uno sin prueba pesa 0,1. La prueba vale 10 veces más.
--      avg_* = Σ(peso × puntuación) / Σ peso. bayes_score usa el peso como n.
--   3. La Bolsa QUIVEX5 exige min_public_votes votos (con o sin prueba).
--   4. Tendencia: foto diaria de la nota; trend_7d = nota actual − nota de hace 7 días.
--   5. Campeonas por pilar: la mejor empresa de la Bolsa en cada pilar.
--
-- Los agregados se recalculan desde private.ratings: el trigger recompone la
-- empresa afectada entera, así un voto que recibe su prueba cambia de peso sin
-- descuadres.

-- ---------------------------------------------------------------------------
-- 1. Pesos y columnas
-- ---------------------------------------------------------------------------
insert into private.settings(key, value) values ('proven_weight', 1), ('unproven_weight', 0.1)
on conflict (key) do update set value = excluded.value;

alter table app.companies
  drop column if exists avg_compensation, drop column if exists avg_balance,
  drop column if exists avg_leadership,   drop column if exists avg_culture,
  drop column if exists avg_growth,       drop column if exists avg_overall cascade;

alter table app.companies
  alter column sum_compensation type numeric(14,2),
  alter column sum_balance      type numeric(14,2),
  alter column sum_leadership   type numeric(14,2),
  alter column sum_culture      type numeric(14,2),
  alter column sum_growth       type numeric(14,2),
  add column if not exists weight_total numeric(12,1) not null default 0;

alter table app.companies
  add column avg_compensation numeric(3,2) generated always as (case when weight_total > 0 then round(sum_compensation / weight_total, 2) end) stored,
  add column avg_balance      numeric(3,2) generated always as (case when weight_total > 0 then round(sum_balance      / weight_total, 2) end) stored,
  add column avg_leadership   numeric(3,2) generated always as (case when weight_total > 0 then round(sum_leadership   / weight_total, 2) end) stored,
  add column avg_culture      numeric(3,2) generated always as (case when weight_total > 0 then round(sum_culture      / weight_total, 2) end) stored,
  add column avg_growth       numeric(3,2) generated always as (case when weight_total > 0 then round(sum_growth       / weight_total, 2) end) stored,
  add column avg_overall      numeric(3,2) generated always as (
    case when weight_total > 0 then round(
      (sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth) / (5.0 * weight_total), 2) end) stored;

create or replace function private.rating_weight(p_proof text)
returns numeric language sql stable security definer set search_path = '' as $$
  select case when p_proof = 'none' then private.setting('unproven_weight') else private.setting('proven_weight') end
$$;

-- ---------------------------------------------------------------------------
-- 2. Agregados recompuestos desde los votos
-- ---------------------------------------------------------------------------
create or replace function private.recompute_company(p_company_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m numeric := private.setting('bayes_prior_votes');
  c numeric := private.setting('global_mean');
begin
  with agg as (
    select
      count(*)::int                                                   as n,
      coalesce(sum(private.rating_weight(r.proof_kind)), 0)           as w,
      coalesce(sum(private.rating_weight(r.proof_kind) * r.compensation), 0) as s_comp,
      coalesce(sum(private.rating_weight(r.proof_kind) * r.balance), 0)      as s_bal,
      coalesce(sum(private.rating_weight(r.proof_kind) * r.leadership), 0)   as s_lead,
      coalesce(sum(private.rating_weight(r.proof_kind) * r.culture), 0)      as s_cult,
      coalesce(sum(private.rating_weight(r.proof_kind) * r.growth), 0)       as s_grow,
      count(*) filter (where r.proof_kind = 'work_email')::int        as p_email,
      count(*) filter (where r.proof_kind = 'official_record')::int   as p_record,
      count(*) filter (where r.proof_kind = 'employer_document')::int as p_doc,
      count(*) filter (where r.proof_kind = 'none')::int              as p_none
    from private.ratings r where r.company_id = p_company_id
  )
  update app.companies co set
    votes_count      = agg.n,
    published_count  = agg.n,
    weight_total     = agg.w,
    sum_compensation = agg.s_comp,
    sum_balance      = agg.s_bal,
    sum_leadership   = agg.s_lead,
    sum_culture      = agg.s_cult,
    sum_growth       = agg.s_grow,
    proof_work_email        = agg.p_email,
    proof_official_record   = agg.p_record,
    proof_employer_document = agg.p_doc,
    unproven_count          = agg.p_none,
    bayes_score = case when agg.w > 0 then round(
      (c * m + (agg.s_comp + agg.s_bal + agg.s_lead + agg.s_cult + agg.s_grow) / 5.0) / (m + agg.w), 3) else 0 end,
    published_at = now(),
    updated_at   = now()
  from agg
  where co.id = p_company_id;
end $$;
revoke all on function private.recompute_company(uuid) from public, anon, authenticated;

create or replace function private.apply_rating_aggregate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.recompute_company(new.company_id);
  return null;
end $$;

-- Media global ponderada
create or replace function app.refresh_global_mean()
returns void language plpgsql security definer set search_path = '' as $$
declare
  c numeric;
  m numeric := private.setting('bayes_prior_votes');
begin
  select coalesce(sum(sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth)
                  / nullif(5.0 * sum(weight_total), 0), 3.0)
    into c from app.companies;
  update private.settings set value = round(c, 3) where key = 'global_mean';
  update app.companies set bayes_score = round(
    (c * m + (sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth) / 5.0)
    / (m + weight_total), 3)
  where weight_total > 0;
end $$;
revoke execute on function app.refresh_global_mean() from public, anon, authenticated;

-- Recalcular todo con los pesos nuevos
do $$
declare r record;
begin
  for r in select id from app.companies loop
    perform private.recompute_company(r.id);
  end loop;
  perform app.refresh_global_mean();
end $$;

-- Realtime: también cuando un voto recibe su prueba (cambia la nota, no el nº de votos)
drop trigger if exists companies_broadcast_au on app.companies;
create trigger companies_broadcast_au
  after update on app.companies
  for each row
  when (old.votes_count is distinct from new.votes_count or old.avg_overall is distinct from new.avg_overall)
  execute function private.broadcast_company_update();

-- ---------------------------------------------------------------------------
-- 3. Escritura de votos: sin prueba exige huella de email verificado
-- ---------------------------------------------------------------------------
create or replace function private.submit_rating(
  p_hash bytea, p_company_id uuid,
  p_compensation numeric, p_balance numeric, p_leadership numeric, p_culture numeric, p_growth numeric,
  p_tenure_bucket text, p_end_year smallint,
  p_proof_kind text, p_upgrade_token_hash bytea
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_hash is null then
    raise exception 'every vote needs a hash (verified email or proof)' using errcode = '22023';
  end if;
  if p_proof_kind = 'none' then
    if p_upgrade_token_hash is null then
      raise exception 'unproven votes need an upgrade token' using errcode = '22023';
    end if;
  elsif p_upgrade_token_hash is not null then
    raise exception 'proven votes take no upgrade token' using errcode = '22023';
  end if;
  insert into private.verified_hashes(hash) values (p_hash);

  insert into private.ratings(company_id, compensation, balance, leadership, culture, growth,
                              tenure_bucket, employment_end_year, proof_kind, upgrade_token_hash)
  values (p_company_id, p_compensation, p_balance, p_leadership, p_culture, p_growth,
          p_tenure_bucket, p_end_year, p_proof_kind, p_upgrade_token_hash);
end $$;
revoke all on function private.submit_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint, text, bytea) from public, anon, authenticated;
grant execute on function private.submit_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint, text, bytea) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Tendencia: foto diaria de la nota
-- ---------------------------------------------------------------------------
create table if not exists app.company_daily (
  company_id  uuid not null references app.companies(id) on delete cascade,
  day         date not null,
  avg_overall numeric(3,2),
  votes_count integer not null,
  primary key (company_id, day)
);
alter table app.company_daily enable row level security;
revoke all on app.company_daily from anon, authenticated;

create or replace function private.snapshot_daily()
returns void language sql security definer set search_path = '' as $$
  insert into app.company_daily(company_id, day, avg_overall, votes_count)
  select id, current_date, avg_overall, votes_count from app.companies where votes_count > 0
  on conflict (company_id, day) do update set avg_overall = excluded.avg_overall, votes_count = excluded.votes_count
$$;
revoke all on function private.snapshot_daily() from public, anon, authenticated;
select private.snapshot_daily();

do $$
begin
  perform cron.schedule('quintaval-foto-diaria', '55 23 * * *', 'select private.snapshot_daily()');
exception when others then null;  -- pg_cron no instalado: programar la foto a mano
end $$;

-- ---------------------------------------------------------------------------
-- 5. Vista pública con tendencia
-- ---------------------------------------------------------------------------
drop view if exists app.public_companies cascade;
create view app.public_companies with (security_invoker = true) as
select
  c.id, c.slug, c.display_name, c.country_iso2, c.sector_code,
  c.votes_count,
  greatest(0, private.setting('min_public_votes')::int - c.votes_count) as unlock_remaining,
  false as score_pending,
  c.avg_overall,
  case when c.votes_count >= private.setting('min_public_votes') then c.bayes_score end as bayes_score,
  c.published_at,
  c.updated_at,
  (c.votes_count >= private.setting('min_public_votes')) as in_ranking,
  c.proof_work_email, c.proof_official_record, c.proof_employer_document, c.unproven_count,
  c.is_provisional,
  (select round(c.avg_overall - d.avg_overall, 2) from app.company_daily d
    where d.company_id = c.id and d.day <= current_date - 7
    order by d.day desc limit 1) as trend_7d
from app.companies c;
revoke select on app.public_companies from anon, authenticated;

-- Las funciones que devuelven setof app.public_companies se borraron con la vista (cascade)
create or replace function app.get_ranking(
  p_country char(2) default null, p_sector text default null, p_order text default 'best',
  p_limit int default 20, p_offset int default 0
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  where pc.in_ranking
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
  where (not c.is_provisional or c.votes_count > 0 or c.created_from = 'link')
    and (c.name_normalized operator(extensions.%) app.normalize_name(p_query)
         or c.name_normalized like '%' || app.normalize_name(p_query) || '%'
         or upper(c.tax_id) = upper(regexp_replace(p_query, '[^A-Za-z0-9]', '', 'g')))
    and (p_country is null or c.country_iso2 = p_country)
    and (p_sector  is null or c.sector_code like p_sector || '%')
  order by extensions.similarity(c.name_normalized, app.normalize_name(p_query)) desc, c.votes_count desc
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

create or replace function app.get_unlock_candidates(p_country char(2) default null, p_limit int default 8)
returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  join app.companies c on c.id = pc.id
  where not pc.in_ranking
    and not c.is_provisional
    and (p_country is null or pc.country_iso2 = p_country)
  order by pc.votes_count desc, pc.display_name
  limit least(greatest(p_limit, 1), 50)
$$;

-- ---------------------------------------------------------------------------
-- 6. Campeonas por pilar (solo revela el pilar que lidera cada una)
-- ---------------------------------------------------------------------------
create or replace function app.get_pillar_champions(p_country char(2) default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with pool as (
    select c.slug, c.display_name, c.country_iso2, c.votes_count,
           c.avg_compensation, c.avg_balance, c.avg_leadership, c.avg_culture, c.avg_growth
      from app.companies c
     where c.votes_count >= private.setting('min_public_votes')
       and (p_country is null or c.country_iso2 = p_country)
  ),
  pillars(key, ord) as (values ('compensation', 1), ('balance', 2), ('leadership', 3), ('culture', 4), ('growth', 5)),
  scored as (
    select p.key, p.ord, pool.slug, pool.display_name, pool.country_iso2, pool.votes_count,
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
           'company', jsonb_build_object('slug', slug, 'name', display_name, 'country', country_iso2))
         order by ord), '[]'::jsonb)
    from best
$$;

grant execute on function app.get_ranking(char, text, text, int, int)   to anon, authenticated;
grant execute on function app.search_companies(text, char, text, int)    to anon, authenticated;
grant execute on function app.get_company_public(text)                   to anon, authenticated;
grant execute on function app.get_companies_public(text[])               to anon, authenticated;
grant execute on function app.get_unlock_candidates(char, int)           to anon, authenticated;
grant execute on function app.get_pillar_champions(char)                 to anon, authenticated;
