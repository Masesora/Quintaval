-- =============================================================================
-- QUINTAVAL · Esquema inicial (PostgreSQL 15+ / Supabase)
-- "El TripAdvisor del Empleo Verificado"
--
-- Principios aplicados:
--   1. Separación estricta identidad ↔ voto: ninguna tabla de votos contiene
--      user_id, email, hash ni timestamp preciso. No existe JOIN posible.
--   2. Escritura solo vía función SECURITY DEFINER invocable por service_role
--      (Edge Function). El cliente anónimo/autenticado solo lee agregados.
--   3. Agregados precalculados en companies (O(1) por voto) + puntuación
--      bayesiana para que una empresa con 1 voto no lidere el ranking.
--   4. k-anonimato: los agregados no se exponen hasta MIN_PUBLIC_VOTES votos.
-- =============================================================================

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm  with schema extensions;
create extension if not exists unaccent with schema extensions;

create schema if not exists app;      -- datos públicos (agregados)
create schema if not exists private;  -- datos que nunca salen por la API

-- ---------------------------------------------------------------------------
-- Configuración global
-- ---------------------------------------------------------------------------
create table private.settings (
  key   text primary key,
  value numeric not null
);

insert into private.settings(key, value) values
  ('min_public_votes', 5),     -- k-anonimato para mostrar una empresa
  ('bayes_prior_votes', 10),   -- peso del prior en la media bayesiana
  ('global_mean', 3.0);        -- se recalcula con app.refresh_global_mean()

create or replace function private.setting(p_key text)
returns numeric language sql stable as $$
  select value from private.settings where key = p_key
$$;

-- unaccent() no es IMMUTABLE; envoltorio inmutable para índices.
create or replace function app.normalize_name(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select regexp_replace(
           lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p, ''))),
           '\s+(s\.?l\.?u?|s\.?a\.?u?|inc\.?|llc|ltd\.?|gmbh|s\.?a\.? de c\.?v\.?)\.?$', '', 'g')
$$;

-- ---------------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------------
create table app.countries (
  iso2        char(2) primary key check (iso2 ~ '^[A-Z]{2}$'),
  names       jsonb   not null,                 -- {"es":"España","en":"Spain"}
  default_locale text not null default 'en',
  doc_types   text[]  not null default '{}',    -- {'ES_VIDA_LABORAL'}
  is_active   boolean not null default true
);

-- Clasificación ISIC Rev.4 (secciones A–U y divisiones de 2 dígitos)
create table app.sectors (
  code        text primary key check (code ~ '^[A-U]([0-9]{2})?$'),
  parent_code text references app.sectors(code),
  level       smallint not null check (level in (1, 2)),
  names       jsonb not null
);
create index sectors_parent_idx on app.sectors(parent_code);

-- ---------------------------------------------------------------------------
-- Empresas + agregados precalculados
-- ---------------------------------------------------------------------------
create table app.companies (
  id               uuid primary key default extensions.gen_random_uuid(),
  country_iso2     char(2) not null references app.countries(iso2),
  tax_id           text    not null,        -- CIF/EIN/RFC normalizado (sin guiones)
  legal_name       text    not null,
  display_name     text    not null,
  name_normalized  text generated always as (app.normalize_name(display_name)) stored,
  sector_code      text    not null references app.sectors(code),
  slug             text    not null unique,

  -- Agregados (mantenidos por trigger; nunca escritos por el cliente)
  votes_count      integer not null default 0,
  sum_compensation numeric(12,1) not null default 0,
  sum_balance      numeric(12,1) not null default 0,
  sum_leadership   numeric(12,1) not null default 0,
  sum_culture      numeric(12,1) not null default 0,
  sum_growth       numeric(12,1) not null default 0,

  avg_compensation numeric(3,2) generated always as (case when votes_count > 0 then round(sum_compensation / votes_count, 2) end) stored,
  avg_balance      numeric(3,2) generated always as (case when votes_count > 0 then round(sum_balance      / votes_count, 2) end) stored,
  avg_leadership   numeric(3,2) generated always as (case when votes_count > 0 then round(sum_leadership   / votes_count, 2) end) stored,
  avg_culture      numeric(3,2) generated always as (case when votes_count > 0 then round(sum_culture      / votes_count, 2) end) stored,
  avg_growth       numeric(3,2) generated always as (case when votes_count > 0 then round(sum_growth       / votes_count, 2) end) stored,
  avg_overall      numeric(3,2) generated always as (
                     case when votes_count > 0 then round(
                       (sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth)
                       / (5.0 * votes_count), 2) end) stored,

  -- Media bayesiana: (C·m + Σ) / (m + n). Recalculada en trigger.
  bayes_score      numeric(4,3) not null default 0,

  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint companies_country_tax_uq unique (country_iso2, tax_id)
);

-- Rankings: país + sector + score (cubre filtros combinados y "peores")
create index companies_rank_global_idx  on app.companies (bayes_score desc) where votes_count > 0;
create index companies_rank_country_idx on app.companies (country_iso2, bayes_score desc) where votes_count > 0;
create index companies_rank_sector_idx  on app.companies (sector_code, bayes_score desc) where votes_count > 0;
create index companies_rank_cs_idx      on app.companies (country_iso2, sector_code, bayes_score desc) where votes_count > 0;
-- Buscador instantáneo (fuzzy, tolerante a tildes)
create index companies_name_trgm_idx    on app.companies using gin (name_normalized extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Votos (ANÓNIMOS). Sin user_id, sin hash, sin timestamp exacto.
-- ---------------------------------------------------------------------------
create table private.ratings (
  id              uuid primary key default extensions.gen_random_uuid(),  -- aleatorio: no revela orden
  company_id      uuid not null references app.companies(id) on delete cascade,
  compensation    numeric(2,1) not null check (compensation between 1.0 and 5.0 and compensation * 2 = trunc(compensation * 2)),
  balance         numeric(2,1) not null check (balance      between 1.0 and 5.0 and balance      * 2 = trunc(balance      * 2)),
  leadership      numeric(2,1) not null check (leadership   between 1.0 and 5.0 and leadership   * 2 = trunc(leadership   * 2)),
  culture         numeric(2,1) not null check (culture      between 1.0 and 5.0 and culture      * 2 = trunc(culture      * 2)),
  growth          numeric(2,1) not null check (growth       between 1.0 and 5.0 and growth       * 2 = trunc(growth       * 2)),
  tenure_bucket   text not null check (tenure_bucket in ('lt1','1to3','3to5','gt5')),
  employment_end_year smallint check (employment_end_year between 1950 and 2100), -- null = empleo actual
  created_on      date not null default current_date            -- granularidad de día: anti-correlación
);
create index ratings_company_idx on private.ratings(company_id);

-- ---------------------------------------------------------------------------
-- Hashes de verificación (anti-duplicado). Sin vínculo a ratings ni a usuarios.
-- hash = HMAC-SHA256(PEPPER, worker_id | company_id | period) calculado en la
-- Edge Function. El pepper vive en Vault/secrets, nunca en la BD.
-- ---------------------------------------------------------------------------
create table private.verified_hashes (
  hash        bytea primary key check (octet_length(hash) = 32),
  created_on  date not null default current_date
);

-- Rate-limit de intentos de verificación (identidad SÍ, pero sin datos del voto)
create table private.verification_attempts (
  user_id     uuid not null references auth.users(id) on delete cascade,
  day         date not null default current_date,
  attempts    smallint not null default 0,
  primary key (user_id, day)
);

-- ---------------------------------------------------------------------------
-- Mantenimiento de agregados
-- ---------------------------------------------------------------------------
create or replace function private.apply_rating_aggregate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m numeric := private.setting('bayes_prior_votes');
  c numeric := private.setting('global_mean');
begin
  update app.companies co set
    votes_count      = co.votes_count + 1,
    sum_compensation = co.sum_compensation + new.compensation,
    sum_balance      = co.sum_balance      + new.balance,
    sum_leadership   = co.sum_leadership   + new.leadership,
    sum_culture      = co.sum_culture      + new.culture,
    sum_growth       = co.sum_growth       + new.growth,
    bayes_score      = round(
      (c * m + (co.sum_compensation + co.sum_balance + co.sum_leadership + co.sum_culture + co.sum_growth
                + new.compensation + new.balance + new.leadership + new.culture + new.growth) / 5.0)
      / (m + co.votes_count + 1), 3),
    updated_at       = now()
  where co.id = new.company_id;
  return null;
end $$;

create trigger ratings_aggregate_ai
  after insert on private.ratings
  for each row execute function private.apply_rating_aggregate();

-- Recalcular media global y scores (cron nocturno vía pg_cron)
create or replace function app.refresh_global_mean()
returns void language plpgsql security definer set search_path = '' as $$
declare
  c numeric;
  m numeric := private.setting('bayes_prior_votes');
begin
  select coalesce(avg((compensation + balance + leadership + culture + growth) / 5.0), 3.0)
    into c from private.ratings;
  update private.settings set value = round(c, 3) where key = 'global_mean';
  update app.companies set bayes_score = round(
    (c * m + (sum_compensation + sum_balance + sum_leadership + sum_culture + sum_growth) / 5.0)
    / (m + votes_count), 3);
end $$;

-- ---------------------------------------------------------------------------
-- Punto ÚNICO de escritura de votos. Atómico: hash + voto en la misma TX.
-- Solo ejecutable por service_role (Edge Function tras verificar documento).
-- ---------------------------------------------------------------------------
create or replace function private.submit_verified_rating(
  p_hash          bytea,
  p_company_id    uuid,
  p_compensation  numeric,
  p_balance       numeric,
  p_leadership    numeric,
  p_culture       numeric,
  p_growth        numeric,
  p_tenure_bucket text,
  p_end_year      smallint
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.verified_hashes(hash) values (p_hash);
  -- unique_violation (23505) se propaga => la API responde 409 "ya votado"

  insert into private.ratings(company_id, compensation, balance, leadership, culture, growth,
                              tenure_bucket, employment_end_year)
  values (p_company_id, p_compensation, p_balance, p_leadership, p_culture, p_growth,
          p_tenure_bucket, p_end_year);
end $$;

revoke all on function private.submit_verified_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint) from public, anon, authenticated;
grant execute on function private.submit_verified_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint) to service_role;

-- Alta/upsert de empresa detectada por el verificador (service_role)
create or replace function private.upsert_company(
  p_country char(2), p_tax_id text, p_legal_name text, p_display_name text, p_sector text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug)
  values (p_country, upper(regexp_replace(p_tax_id, '[^A-Za-z0-9]', '', 'g')), p_legal_name,
          p_display_name, p_sector,
          lower(p_country) || '-' || regexp_replace(app.normalize_name(p_display_name), '[^a-z0-9]+', '-', 'g')
            || '-' || substr(md5(p_country || p_tax_id), 1, 6))
  on conflict (country_iso2, tax_id) do update set updated_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke all on function private.upsert_company(char, text, text, text, text) from public, anon, authenticated;
grant execute on function private.upsert_company(char, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Lectura pública: vista con k-anonimato aplicado
-- ---------------------------------------------------------------------------
create or replace view app.public_companies
with (security_invoker = true) as
select
  c.id, c.slug, c.display_name, c.country_iso2, c.sector_code,
  c.votes_count,
  case when c.votes_count >= private.setting('min_public_votes') then c.avg_compensation end as avg_compensation,
  case when c.votes_count >= private.setting('min_public_votes') then c.avg_balance      end as avg_balance,
  case when c.votes_count >= private.setting('min_public_votes') then c.avg_leadership   end as avg_leadership,
  case when c.votes_count >= private.setting('min_public_votes') then c.avg_culture      end as avg_culture,
  case when c.votes_count >= private.setting('min_public_votes') then c.avg_growth       end as avg_growth,
  case when c.votes_count >= private.setting('min_public_votes') then c.avg_overall      end as avg_overall,
  case when c.votes_count >= private.setting('min_public_votes') then c.bayes_score      end as bayes_score,
  c.updated_at
from app.companies c;

-- Ranking parametrizable (usa los índices parciales anteriores)
create or replace function app.get_ranking(
  p_country char(2) default null,
  p_sector  text    default null,     -- sección (A) o división (A01)
  p_order   text    default 'best',   -- 'best' | 'worst'
  p_limit   int     default 20,
  p_offset  int     default 0
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  where pc.bayes_score is not null
    and (p_country is null or pc.country_iso2 = p_country)
    and (p_sector  is null or pc.sector_code = p_sector or pc.sector_code like p_sector || '%')
  order by
    case when p_order = 'worst' then pc.bayes_score end asc,
    case when p_order <> 'worst' then pc.bayes_score end desc,
    pc.votes_count desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
$$;

-- Buscador fuzzy
create or replace function app.search_companies(
  p_query text, p_country char(2) default null, p_sector text default null, p_limit int default 10
) returns setof app.public_companies
language sql stable security definer set search_path = '' as $$
  select pc.* from app.public_companies pc
  join app.companies c on c.id = pc.id
  where (c.name_normalized operator(extensions.%) app.normalize_name(p_query)
         or c.name_normalized like '%' || app.normalize_name(p_query) || '%')
    and (p_country is null or c.country_iso2 = p_country)
    and (p_sector  is null or c.sector_code like p_sector || '%')
  order by extensions.similarity(c.name_normalized, app.normalize_name(p_query)) desc
  limit least(greatest(p_limit, 1), 50)
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table app.countries              enable row level security;
alter table app.sectors                enable row level security;
alter table app.companies              enable row level security;
alter table private.ratings            enable row level security;
alter table private.verified_hashes    enable row level security;
alter table private.verification_attempts enable row level security;
alter table private.settings           enable row level security;

create policy countries_read on app.countries for select to anon, authenticated using (is_active);
create policy sectors_read   on app.sectors   for select to anon, authenticated using (true);
create policy companies_read on app.companies for select to anon, authenticated using (true);
-- private.*: sin políticas => denegado a anon/authenticated. Solo service_role (bypass RLS).

-- Permisos de esquema: private nunca expuesto por PostgREST
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
grant usage on schema app to anon, authenticated;
grant select on app.countries, app.sectors to anon, authenticated;
-- companies y public_companies: sin SELECT directo. La lectura pasa por
-- get_ranking/search_companies (SECURITY DEFINER), que aplican k-anonimato.
revoke select on app.companies, app.public_companies from anon, authenticated;
grant execute on function app.get_ranking(char, text, text, int, int)       to anon, authenticated;
grant execute on function app.search_companies(text, char, text, int)        to anon, authenticated;
grant execute on function app.normalize_name(text)                           to anon, authenticated;

-- Realtime: se emite un broadcast con agregados públicos (nunca el voto)
-- cuando la empresa supera el umbral k. Canal: 'rankings'.
create or replace function private.broadcast_company_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.votes_count >= private.setting('min_public_votes') then
    perform realtime.send(
      jsonb_build_object('id', new.id, 'votes_count', new.votes_count,
                         'avg_overall', new.avg_overall, 'bayes_score', new.bayes_score),
      'company_updated', 'rankings', false);
  end if;
  return null;
exception when others then
  return null; -- el broadcast nunca debe bloquear un voto
end $$;

create trigger companies_broadcast_au
  after update of votes_count on app.companies
  for each row execute function private.broadcast_company_update();

-- ---------------------------------------------------------------------------
-- Semillas mínimas
-- ---------------------------------------------------------------------------
insert into app.countries(iso2, names, default_locale, doc_types) values
  ('ES', '{"es":"España","en":"Spain"}',            'es', '{ES_VIDA_LABORAL}'),
  ('US', '{"es":"Estados Unidos","en":"United States"}', 'en', '{US_W2,US_PAYSTUB}'),
  ('MX', '{"es":"México","en":"Mexico"}',          'es', '{MX_IMSS_SEMANAS}'),
  ('AR', '{"es":"Argentina","en":"Argentina"}',     'es', '{AR_ANSES_HISTORIA}'),
  ('CO', '{"es":"Colombia","en":"Colombia"}',       'es', '{CO_PILA}'),
  ('DE', '{"es":"Alemania","en":"Germany"}',        'de', '{DE_RENTENVERLAUF}'),
  ('GB', '{"es":"Reino Unido","en":"United Kingdom"}', 'en', '{GB_P60}');

insert into app.sectors(code, parent_code, level, names) values
  ('A', null, 1, '{"es":"Agricultura, ganadería y pesca","en":"Agriculture, forestry and fishing"}'),
  ('B', null, 1, '{"es":"Industrias extractivas","en":"Mining and quarrying"}'),
  ('C', null, 1, '{"es":"Industria manufacturera","en":"Manufacturing"}'),
  ('D', null, 1, '{"es":"Energía","en":"Electricity, gas, steam"}'),
  ('E', null, 1, '{"es":"Agua y residuos","en":"Water supply and waste"}'),
  ('F', null, 1, '{"es":"Construcción","en":"Construction"}'),
  ('G', null, 1, '{"es":"Comercio","en":"Wholesale and retail trade"}'),
  ('H', null, 1, '{"es":"Transporte y logística","en":"Transportation and storage"}'),
  ('I', null, 1, '{"es":"Hostelería","en":"Accommodation and food service"}'),
  ('J', null, 1, '{"es":"Información y comunicaciones","en":"Information and communication"}'),
  ('K', null, 1, '{"es":"Finanzas y seguros","en":"Financial and insurance"}'),
  ('L', null, 1, '{"es":"Inmobiliaria","en":"Real estate"}'),
  ('M', null, 1, '{"es":"Actividades profesionales","en":"Professional, scientific, technical"}'),
  ('N', null, 1, '{"es":"Servicios administrativos","en":"Administrative and support"}'),
  ('O', null, 1, '{"es":"Administración pública","en":"Public administration"}'),
  ('P', null, 1, '{"es":"Educación","en":"Education"}'),
  ('Q', null, 1, '{"es":"Sanidad y servicios sociales","en":"Human health and social work"}'),
  ('R', null, 1, '{"es":"Ocio y cultura","en":"Arts, entertainment, recreation"}'),
  ('S', null, 1, '{"es":"Otros servicios","en":"Other service activities"}'),
  ('T', null, 1, '{"es":"Hogares como empleadores","en":"Households as employers"}'),
  ('U', null, 1, '{"es":"Organismos extraterritoriales","en":"Extraterritorial organizations"}');

commit;
