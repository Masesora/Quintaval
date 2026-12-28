-- 0020: empresas creadas desde una vida laboral: nombre con tildes habituales y sector deducido del nombre.

create or replace function private.pretty_employer_name(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
         regexp_replace(regexp_replace(initcap(lower(p)),
         'cion\M', 'ción', 'g'), 'sion\M', 'sión', 'g'), 'tion\M', 'tión', 'g'),
         '\mLogistica', 'Logística', 'g'), '\mInformatica', 'Informática', 'g'), '\mEnergia', 'Energía', 'g'),
         '\mTecnologia', 'Tecnología', 'g'), '\mAutomocion', 'Automoción', 'g'), '\mGeneros', 'Géneros', 'g')
$$;

create or replace function private.guess_sector(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when n ~ '(HOTEL|HOSTAL|HOSTEL|RESTAURA|CAFETER|CATERING|APARTAMENTO|CAMPING|TURISM|PARADOR|\mBAR\M|CERVECER|PIZZER|MARISQUER)' then 'I'
    when n ~ '(SUPERMERCADO|HIPERMERCADO|ALIMENTACION|COMERCIAL|DISTRIBU|TIENDA|ALMACENES|FARMACIA)' then 'G'
    when n ~ '(CONSTRUC|\mOBRAS|EDIFICA|REFORMAS)' then 'F'
    when n ~ '(TRANSPORT|LOGISTIC|MUDANZAS|AUTOBUS|TAXI)' then 'H'
    when n ~ '(CLINICA|HOSPITAL|SANITARI|\mSALUD|RESIDENCIA|DENTAL|GERIATR)' then 'Q'
    when n ~ '(COLEGIO|ACADEMIA|EDUCA|ESCUELA|FORMACION)' then 'P'
    when n ~ '(\mBANCO|SEGUROS|\mCAJA\M|FINANC)' then 'K'
    when n ~ '(LIMPIEZA|SEGURIDAD|VIGILANCIA|EMPLEO TEMPORAL|\mETT\M|JARDINER)' then 'N'
    when n ~ '(INFORMATIC|SOFTWARE|TELECOM|SISTEMAS)' then 'J'
    else 'S' end
  from (select upper(translate(coalesce(p, ''), 'áéíóúÁÉÍÓÚñÑ', 'aeiouAEIOUnN')) n) x
$$;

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
    values (p_country, p_kind || ':' || v_value, p_name, private.pretty_employer_name(v_name),
            case when p_sector ~ '^[A-U]$' then p_sector else private.guess_sector(v_name) end,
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



-- Fichas ya creadas desde una vida laboral, aún sin votos que fusionar ni revisar a mano
update app.companies set
  display_name = private.pretty_employer_name(app.normalize_employer(legal_name)),
  sector_code = case when sector_code = 'S' then private.guess_sector(legal_name) else sector_code end
where is_provisional and created_from = 'document';
