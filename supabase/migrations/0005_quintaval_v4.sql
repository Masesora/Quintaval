-- =============================================================================
-- QUINTAVAL · 0005 · Fase 4
--   1. Voto visible desde el primero. Se retira la publicación por lotes
--      (las columnas pending_* se conservan como histórico, siempre a 0).
--   2. Ranking general solo con 5 votos o más (min_public_votes).
--   3. Prueba de empleo por voto (proof_kind). Los votos 'none' se guardan
--      pero no cuentan; pasan a contar si llega la prueba (token de un solo uso).
--   4. Identificadores DOMAIN, LINKEDIN y GMAPS y resolución de empresas
--      a partir de un enlace. Las personas físicas nunca se publican.
--   5. Dominios verificados para la prueba por email corporativo.
-- =============================================================================
begin;

-- ---------------------------------------------------------------------------
-- 1. Fin de la publicación por lotes
-- ---------------------------------------------------------------------------
do $$ begin
  perform cron.unschedule('quintaval-publicacion');
exception when others then null;  -- pg_cron no instalado o tarea inexistente
end $$;

-- Publica lo que quedase en cola. Desde aquí, pending_* queda siempre a 0.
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
where c.pending_count > 0;

-- Se conserva el nombre por compatibilidad con despliegues que aún la llamen.
create or replace function app.publish_pending_aggregates()
returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform app.refresh_global_mean();
  return 0;
end $$;
revoke execute on function app.publish_pending_aggregates() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Prueba de empleo por voto
-- ---------------------------------------------------------------------------
alter table private.ratings
  add column if not exists proof_kind text not null default 'official_record'
    check (proof_kind in ('work_email', 'official_record', 'employer_document', 'none')),
  -- sha256 de un token aleatorio que solo guarda el dispositivo. Solo en votos 'none'.
  add column if not exists upgrade_token_hash bytea unique
    check (upgrade_token_hash is null or octet_length(upgrade_token_hash) = 32);

alter table private.ratings add constraint ratings_upgrade_only_unproven
  check (upgrade_token_hash is null or proof_kind = 'none');

alter table app.companies
  add column if not exists proof_work_email        integer not null default 0,
  add column if not exists proof_official_record   integer not null default 0,
  add column if not exists proof_employer_document integer not null default 0,
  add column if not exists unproven_count          integer not null default 0;

-- Hasta ahora todos los votos venían de un documento oficial
update app.companies set proof_official_record = published_count where published_count > 0;
update app.companies set votes_count = published_count where votes_count <> published_count;

/**
 * Agregados en vivo. votes_count = published_count = votos con prueba.
 * Un voto 'none' solo suma a unproven_count. Si después recibe prueba
 * (UPDATE de proof_kind), pasa a contar.
 */
create or replace function private.apply_rating_aggregate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m numeric := private.setting('bayes_prior_votes');
  c numeric := private.setting('global_mean');
  s numeric := new.compensation + new.balance + new.leadership + new.culture + new.growth;
begin
  if tg_op = 'UPDATE' and not (old.proof_kind = 'none' and new.proof_kind <> 'none') then
    return null;
  end if;

  if new.proof_kind = 'none' then
    update app.companies set unproven_count = unproven_count + 1, updated_at = now()
     where id = new.company_id;
    return null;
  end if;

  update app.companies co set
    unproven_count   = co.unproven_count - (case when tg_op = 'UPDATE' then 1 else 0 end),
    votes_count      = co.votes_count + 1,
    published_count  = co.published_count + 1,
    sum_compensation = co.sum_compensation + new.compensation,
    sum_balance      = co.sum_balance      + new.balance,
    sum_leadership   = co.sum_leadership   + new.leadership,
    sum_culture      = co.sum_culture      + new.culture,
    sum_growth       = co.sum_growth       + new.growth,
    proof_work_email        = co.proof_work_email        + (new.proof_kind = 'work_email')::int,
    proof_official_record   = co.proof_official_record   + (new.proof_kind = 'official_record')::int,
    proof_employer_document = co.proof_employer_document + (new.proof_kind = 'employer_document')::int,
    bayes_score = round((c * m + (co.sum_compensation + co.sum_balance + co.sum_leadership
                                  + co.sum_culture + co.sum_growth + s) / 5.0)
                        / (m + co.published_count + 1), 3),
    published_at = now(),
    updated_at   = now()
  where co.id = new.company_id;
  return null;
end $$;

drop trigger if exists ratings_aggregate_au on private.ratings;
create trigger ratings_aggregate_au
  after update of proof_kind on private.ratings
  for each row execute function private.apply_rating_aggregate();

/**
 * Único punto de escritura de votos a partir de la fase 4 (service_role).
 *   - Con prueba: p_hash obligatorio (anti-duplicado). 23505 si ya votó.
 *   - Sin prueba: p_hash nulo y p_upgrade_token_hash obligatorio.
 */
create or replace function private.submit_rating(
  p_hash bytea, p_company_id uuid,
  p_compensation numeric, p_balance numeric, p_leadership numeric, p_culture numeric, p_growth numeric,
  p_tenure_bucket text, p_end_year smallint,
  p_proof_kind text, p_upgrade_token_hash bytea
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_proof_kind = 'none' then
    if p_hash is not null or p_upgrade_token_hash is null then
      raise exception 'unproven votes need an upgrade token and no hash' using errcode = '22023';
    end if;
  else
    if p_hash is null or p_upgrade_token_hash is not null then
      raise exception 'proven votes need a hash' using errcode = '22023';
    end if;
    insert into private.verified_hashes(hash) values (p_hash);
  end if;

  insert into private.ratings(company_id, compensation, balance, leadership, culture, growth,
                              tenure_bucket, employment_end_year, proof_kind, upgrade_token_hash)
  values (p_company_id, p_compensation, p_balance, p_leadership, p_culture, p_growth,
          p_tenure_bucket, p_end_year, p_proof_kind, p_upgrade_token_hash);
end $$;
revoke all on function private.submit_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint, text, bytea) from public, anon, authenticated;
grant execute on function private.submit_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint, text, bytea) to service_role;

/**
 * Un voto sin prueba recibe su prueba. Devuelve false si el token no
 * corresponde a un voto 'none' de esa empresa. 23505 si la prueba ya se usó.
 */
create or replace function private.upgrade_rating(
  p_upgrade_token_hash bytea, p_company_id uuid, p_hash bytea, p_proof_kind text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_proof_kind not in ('work_email', 'official_record', 'employer_document') or p_hash is null then
    raise exception 'invalid proof' using errcode = '22023';
  end if;
  select id into v_id from private.ratings
   where upgrade_token_hash = p_upgrade_token_hash and company_id = p_company_id and proof_kind = 'none'
   for update;
  if v_id is null then return false; end if;

  insert into private.verified_hashes(hash) values (p_hash);
  update private.ratings set proof_kind = p_proof_kind, upgrade_token_hash = null where id = v_id;
  return true;
end $$;
revoke all on function private.upgrade_rating(bytea, uuid, bytea, text) from public, anon, authenticated;
grant execute on function private.upgrade_rating(bytea, uuid, bytea, text) to service_role;

-- La función anterior sigue disponible para Edge Functions sin actualizar.
-- Sus votos entran como 'official_record' por el valor por defecto.

-- ---------------------------------------------------------------------------
-- 3. Identificadores de enlace y dominios verificados
-- ---------------------------------------------------------------------------
alter table private.company_identifiers drop constraint if exists company_identifiers_kind_check;
alter table private.company_identifiers add constraint company_identifiers_kind_check
  check (kind in ('CIF','CCC','EIN','RFC','CUIT','NIT','NIPC','UTR','STNR','ALIAS','DOMAIN','LINKEDIN','GMAPS'));

-- Solo un dominio verificado (revisión manual o carga inicial) sirve para la
-- prueba por email: un dominio que llega en un enlace podría ser de un tercero.
alter table private.company_identifiers
  add column if not exists verified boolean not null default false;
update private.company_identifiers set verified = true where kind in ('CIF', 'CCC', 'ALIAS');

-- Dominios que nunca identifican a una empresa: correo gratuito, redes y portales.
create table if not exists private.generic_domains (domain text primary key);
alter table private.generic_domains enable row level security;
insert into private.generic_domains(domain) values
  ('gmail.com'), ('googlemail.com'), ('hotmail.com'), ('hotmail.es'), ('outlook.com'), ('outlook.es'),
  ('live.com'), ('msn.com'), ('yahoo.com'), ('yahoo.es'), ('icloud.com'), ('me.com'), ('aol.com'),
  ('proton.me'), ('protonmail.com'), ('gmx.com'), ('gmx.es'), ('telefonica.net'), ('movistar.es'),
  ('google.com'), ('google.es'), ('goo.gl'), ('maps.app.goo.gl'), ('linkedin.com'), ('lnkd.in'),
  ('infojobs.net'), ('indeed.com'), ('indeed.es'), ('glassdoor.com'), ('glassdoor.es'), ('facebook.com'),
  ('instagram.com'), ('x.com'), ('twitter.com'), ('tiktok.com'), ('youtube.com'), ('wikipedia.org'),
  ('quintaval.com'), ('quintaval.es'), ('wixsite.com'), ('blogspot.com'), ('wordpress.com'),
  ('sites.google.com'), ('business.site'), ('linktr.ee')
on conflict do nothing;

create or replace function app.normalize_domain(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select nullif(regexp_replace(regexp_replace(lower(btrim(coalesce(p, ''))),
           '^(https?://)?(www\.)?', ''), '[/:?#].*$', ''), '')
$$;

-- ---------------------------------------------------------------------------
-- 4. Personas físicas: nunca se publican
-- ---------------------------------------------------------------------------
create table if not exists private.given_names (name text primary key);
alter table private.given_names enable row level security;
insert into private.given_names(name) values
  ('ADRIAN'),('AGUSTIN'),('AINHOA'),('ALBA'),('ALBERTO'),('ALEJANDRA'),('ALEJANDRO'),('ALFONSO'),('ALFREDO'),
  ('ALICIA'),('ALVARO'),('AMPARO'),('ANA'),('ANDREA'),('ANDRES'),('ANGEL'),('ANGELA'),('ANGELES'),('ANTONIA'),
  ('ANTONIO'),('ARTURO'),('BEATRIZ'),('BEGONA'),('BLANCA'),('CARLOS'),('CARMEN'),('CAROLINA'),('CELIA'),
  ('CONCEPCION'),('CONCHA'),('CRISTIAN'),('CRISTINA'),('DANIEL'),('DAVID'),('DIEGO'),('DOLORES'),('EDUARDO'),
  ('ELENA'),('ELISA'),('EMILIO'),('ENCARNACION'),('ENRIQUE'),('ESTHER'),('EVA'),('FATIMA'),('FELIPE'),
  ('FERNANDO'),('FRANCISCA'),('FRANCISCO'),('GABRIEL'),('GLORIA'),('GONZALO'),('GREGORIO'),('GUILLERMO'),
  ('HUGO'),('IGNACIO'),('INES'),('INMACULADA'),('IRENE'),('ISAAC'),('ISABEL'),('ISMAEL'),('IVAN'),('JAIME'),
  ('JAVIER'),('JESUS'),('JOAQUIN'),('JORDI'),('JORGE'),('JOSE'),('JOSEFA'),('JUAN'),('JUANA'),('JULIA'),
  ('JULIAN'),('JULIO'),('LAURA'),('LEONOR'),('LIDIA'),('LORENA'),('LORENZO'),('LOURDES'),('LUCIA'),('LUIS'),
  ('LUISA'),('MANOLI'),('MANOLO'),('MANUEL'),('MANUELA'),('MARC'),('MARCOS'),('MARGARITA'),('MARIA'),('MARIANO'),
  ('MARINA'),('MARIO'),('MARISA'),('MARTA'),('MARTIN'),('MERCEDES'),('MIGUEL'),('MIRIAM'),('MONICA'),('MONTSERRAT'),
  ('NATALIA'),('NEREA'),('NICOLAS'),('NOELIA'),('NURIA'),('OLGA'),('OSCAR'),('PABLO'),('PACO'),('PALOMA'),
  ('PATRICIA'),('PAULA'),('PEDRO'),('PEPE'),('PILAR'),('RAFAEL'),('RAMON'),('RAQUEL'),('RICARDO'),('ROBERTO'),
  ('ROCIO'),('RODRIGO'),('ROSA'),('ROSARIO'),('RUBEN'),('SALVADOR'),('SAMUEL'),('SANDRA'),('SANTIAGO'),('SARA'),
  ('SERGIO'),('SILVIA'),('SOFIA'),('SONIA'),('SUSANA'),('TERESA'),('TOMAS'),('VERONICA'),('VICENTE'),('VICTOR'),
  ('VICTORIA'),('XAVIER'),('YOLANDA')
on conflict do nothing;

/**
 * true si el nombre o el NIF corresponden previsiblemente a una persona física:
 *   - NIF de persona (DNI: 8 cifras + letra; NIE: X/Y/Z + 7 cifras + letra), o
 *   - nombre sin forma societaria, de 2 a 4 palabras, que empieza por un nombre de pila.
 * Ante la duda, mejor no publicar: la ficha queda pendiente de revisión manual.
 */
create or replace function private.looks_like_person(p_name text, p_tax_id text default null)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_tax  text := upper(regexp_replace(coalesce(p_tax_id, ''), '[^A-Za-z0-9]', '', 'g'));
  v_raw  text := upper(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_name, '')));
  v_flat text := btrim(regexp_replace(regexp_replace(v_raw, '[^A-Z0-9 ]', ' ', 'g'), '\s+', ' ', 'g'));
  v_tok  text[] := string_to_array(v_flat, ' ');
begin
  if v_tax ~ '^[0-9]{8}[A-Z]$' or v_tax ~ '^[XYZ][0-9]{7}[A-Z]$' then return true; end if;
  if v_flat = '' then return false; end if;
  -- Forma societaria al final: S.A., S.L., S.L.U., S.A.U., S.COOP., SLL, SLP, SOCIEDAD…
  if v_flat ~ '(\s|^)(S A|SA|S L|SL|S L U|SLU|S A U|SAU|S COOP|SCOOP|SLL|SLP|S L L|S L P|SOCIEDAD [A-Z ]+|COOPERATIVA)$' then
    return false;
  end if;
  if array_length(v_tok, 1) between 2 and 4
     and exists (select 1 from private.given_names g where g.name = v_tok[1]) then
    return true;
  end if;
  return false;
end $$;
revoke all on function private.looks_like_person(text, text) from public, anon, authenticated;
grant execute on function private.looks_like_person(text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Resolución de empresas a partir de un enlace
-- ---------------------------------------------------------------------------
alter table app.companies
  add column if not exists created_from text not null default 'directory'
    check (created_from in ('directory', 'document', 'link'));
update app.companies set created_from = 'document' where is_provisional;

/**
 * Resuelve las señales extraídas de un enlace (las extrae la Edge Function
 * resolve-link) a una ficha. Orden:
 *   1. Identificador conocido: DOMAIN, LINKEDIN o GMAPS
 *   2. Nombre = alias de una empresa del país (o empieza por alias + espacio)
 *   3. Similitud ≥ 0,85 con el nombre o la razón social de una empresa del país
 *   4. Ficha provisional nueva, salvo que parezca una persona física
 * Devuelve (company_id, status): 'found' | 'created' | 'person' | 'invalid'.
 */
create or replace function private.resolve_company_from_link(
  p_country char(2), p_name text, p_domain text, p_linkedin text, p_gmaps text
) returns table (company_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_domain   text := app.normalize_domain(p_domain);
  v_linkedin text := nullif(lower(btrim(coalesce(p_linkedin, ''))), '');
  v_gmaps    text := nullif(btrim(coalesce(p_gmaps, '')), '');
  v_name     text := app.normalize_employer(p_name);
  v_id       uuid;
  v_best     uuid;
  v_sim      real;
  v_status   text := 'found';
begin
  if v_domain is not null and exists (select 1 from private.generic_domains g
                                       where v_domain = g.domain or v_domain like '%.' || g.domain) then
    v_domain := null;
  end if;
  if not exists (select 1 from app.countries where iso2 = p_country) then
    return query select null::uuid, 'invalid'::text; return;
  end if;

  select ci.company_id into v_id from private.company_identifiers ci
   where (ci.kind = 'DOMAIN'   and ci.value = v_domain)
      or (ci.kind = 'LINKEDIN' and ci.value = v_linkedin)
      or (ci.kind = 'GMAPS'    and ci.value = v_gmaps)
   order by case ci.kind when 'DOMAIN' then 1 when 'LINKEDIN' then 2 else 3 end
   limit 1;

  if v_id is null and coalesce(v_name, '') <> '' then
    select ci.company_id into v_id
      from private.company_identifiers ci
     where ci.country_iso2 = p_country and ci.kind = 'ALIAS'
       and (v_name = ci.value or v_name like ci.value || ' %')
     order by length(ci.value) desc
     limit 1;
  end if;

  if v_id is null and coalesce(v_name, '') <> '' then
    select c.id, greatest(extensions.similarity(app.normalize_employer(c.legal_name), v_name),
                          extensions.similarity(app.normalize_employer(c.display_name), v_name))
      into v_best, v_sim
      from app.companies c
     where c.country_iso2 = p_country
     order by 2 desc
     limit 1;
    if v_sim >= 0.85 then v_id := v_best; end if;
  end if;

  if v_id is null then
    if coalesce(v_name, '') = '' then
      return query select null::uuid, 'invalid'::text; return;
    end if;
    if private.looks_like_person(p_name) then
      return query select null::uuid, 'person'::text; return;
    end if;
    insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug,
                              is_provisional, created_from)
    values (p_country,
            'LINK:' || upper(substr(md5(coalesce(v_domain, v_linkedin, v_gmaps, v_name)), 1, 16)),
            btrim(p_name), btrim(p_name), 'S',
            lower(p_country) || '-' || btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g'), '-')
              || '-' || substr(md5(coalesce(v_domain, v_linkedin, v_gmaps, v_name)), 1, 6),
            true, 'link')
    on conflict (country_iso2, tax_id) do update set updated_at = now()
    returning id into v_id;
    insert into private.pending_company_matches(company_id, raw_name, best_candidate, similarity)
    values (v_id, btrim(p_name), v_best, v_sim)
    on conflict (company_id) do nothing;
    v_status := 'created';
  end if;

  insert into private.company_identifiers(country_iso2, kind, value, company_id)
  select p_country, k, v, v_id
    from (values ('DOMAIN', v_domain), ('LINKEDIN', v_linkedin), ('GMAPS', v_gmaps)) s(k, v)
   where v is not null
  on conflict do nothing;

  return query select v_id, v_status;
end $$;
revoke all on function private.resolve_company_from_link(char, text, text, text, text) from public, anon, authenticated;
grant execute on function private.resolve_company_from_link(char, text, text, text, text) to service_role;

-- resolve_employer (documentos) tampoco crea fichas de personas físicas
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
    if private.looks_like_person(p_name, case when p_kind = 'CIF' then v_value end) then
      raise exception 'natural person employer' using errcode = 'P0002';
    end if;
    insert into app.companies(country_iso2, tax_id, legal_name, display_name, sector_code, slug,
                              is_provisional, created_from)
    values (p_country, p_kind || ':' || v_value, p_name, initcap(lower(v_name)),
            case when p_sector ~ '^[A-U]$' then p_sector else 'S' end,
            lower(p_country) || '-' || regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')
              || '-' || substr(md5(p_kind || v_value), 1, 6),
            true, 'document')
    on conflict (country_iso2, tax_id) do update set updated_at = now()
    returning id into v_id;

    insert into private.pending_company_matches(company_id, raw_name, best_candidate, similarity)
    values (v_id, p_name, v_best, v_sim)
    on conflict (company_id) do nothing;
  end if;

  insert into private.company_identifiers(country_iso2, kind, value, company_id, verified)
  values (p_country, p_kind, v_value, v_id, true)
  on conflict do nothing;
  return v_id;
end $$;
revoke all on function private.resolve_employer(char, text, text, text, text) from public, anon, authenticated;
grant execute on function private.resolve_employer(char, text, text, text, text) to service_role;

-- Dominios verificados de una empresa (para la prueba por email corporativo)
create or replace function private.company_email_domains(p_company_id uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(value order by value), '{}')
    from private.company_identifiers
   where company_id = p_company_id and kind = 'DOMAIN' and verified
$$;
revoke all on function private.company_email_domains(uuid) from public, anon, authenticated;
grant execute on function private.company_email_domains(uuid) to service_role;

-- Revisión manual: dominios llegados por enlace pendientes de verificar
create or replace view private.pending_domains as
select ci.value as domain, c.display_name, c.slug, ci.company_id, ci.created_on
  from private.company_identifiers ci join app.companies c on c.id = ci.company_id
 where ci.kind = 'DOMAIN' and not ci.verified;

-- Fusión: también suma los contadores por tipo de prueba
create or replace function private.merge_companies(p_from uuid, p_into uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.company_identifiers set company_id = p_into
   where company_id = p_from
     and not exists (select 1 from private.company_identifiers x
                      where x.company_id = p_into and x.country_iso2 = company_identifiers.country_iso2
                        and x.kind = company_identifiers.kind and x.value = company_identifiers.value);
  update private.ratings set company_id = p_into where company_id = p_from;
  update app.companies t set
    votes_count      = t.votes_count      + f.votes_count,
    published_count  = t.published_count  + f.published_count,
    sum_compensation = t.sum_compensation + f.sum_compensation,
    sum_balance      = t.sum_balance      + f.sum_balance,
    sum_leadership   = t.sum_leadership   + f.sum_leadership,
    sum_culture      = t.sum_culture      + f.sum_culture,
    sum_growth       = t.sum_growth       + f.sum_growth,
    proof_work_email        = t.proof_work_email        + f.proof_work_email,
    proof_official_record   = t.proof_official_record   + f.proof_official_record,
    proof_employer_document = t.proof_employer_document + f.proof_employer_document,
    unproven_count          = t.unproven_count          + f.unproven_count
  from app.companies f where t.id = p_into and f.id = p_from;
  delete from app.companies where id = p_from;
  perform app.refresh_global_mean();
end $$;
revoke all on function private.merge_companies(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Lectura pública: nota desde el primer voto, ranking desde 5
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
  c.is_provisional
from app.companies c;
revoke select on app.public_companies from anon, authenticated;

drop index if exists app.companies_rank_global_idx;
drop index if exists app.companies_rank_country_idx;
drop index if exists app.companies_rank_sector_idx;
drop index if exists app.companies_rank_cs_idx;
drop index if exists app.companies_unlock_idx;
create index companies_rank_global_idx  on app.companies (bayes_score desc) where votes_count >= 5;
create index companies_rank_country_idx on app.companies (country_iso2, bayes_score desc) where votes_count >= 5;
create index companies_rank_sector_idx  on app.companies (sector_code, bayes_score desc) where votes_count >= 5;
create index companies_rank_cs_idx      on app.companies (country_iso2, sector_code, bayes_score desc) where votes_count >= 5;
create index companies_unlock_idx       on app.companies (country_iso2, votes_count desc) where votes_count < 5;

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

/** Empresas más cerca de entrar en el ranking. */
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

/** Pilares: con al menos un voto, solo para contribuyentes. */
create or replace function app.get_company_detail(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r app.companies;
begin
  select * into r from app.companies where slug = p_slug;
  if not found then return null; end if;
  if r.votes_count = 0 then
    return jsonb_build_object('locked', false, 'scores', null);
  end if;
  if not app.is_contributor() then
    return jsonb_build_object('locked', true, 'scores', null);
  end if;
  return jsonb_build_object('locked', false, 'scores', jsonb_build_object(
    'compensation', r.avg_compensation, 'balance', r.avg_balance, 'leadership', r.avg_leadership,
    'culture', r.avg_culture, 'growth', r.avg_growth));
end $$;

/** ¿Admite la empresa prueba por email corporativo? Sin revelar nada más. */
create or replace function app.company_accepts_work_email(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from app.companies c join private.company_identifiers ci on ci.company_id = c.id
     where c.slug = p_slug and ci.kind = 'DOMAIN' and ci.verified)
$$;

create or replace function app.get_stats()
returns table (companies bigint, votes bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from app.companies where votes_count >= private.setting('min_public_votes')),
    (select coalesce(sum(votes_count), 0) from app.companies)::bigint
$$;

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

-- Realtime: la nota ya es pública desde el primer voto
create or replace function private.broadcast_company_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('id', new.id, 'votes_count', new.votes_count,
                                           'avg_overall', new.avg_overall),
                        'company_updated', 'rankings', false);
  return null;
exception when others then
  return null;
end $$;

grant execute on function app.get_ranking(char, text, text, int, int)   to anon, authenticated;
grant execute on function app.search_companies(text, char, text, int)    to anon, authenticated;
grant execute on function app.get_company_public(text)                   to anon, authenticated;
grant execute on function app.get_companies_public(text[])               to anon, authenticated;
grant execute on function app.get_company_detail(text)                   to anon, authenticated;
grant execute on function app.get_unlock_candidates(char, int)           to anon, authenticated;
grant execute on function app.company_accepts_work_email(text)           to anon, authenticated;
grant execute on function app.get_stats()                                to anon, authenticated;
grant execute on function app.company_rank(uuid)                         to anon, authenticated, service_role;
grant execute on function app.normalize_domain(text)                     to anon, authenticated, service_role;

select app.refresh_global_mean();

commit;
