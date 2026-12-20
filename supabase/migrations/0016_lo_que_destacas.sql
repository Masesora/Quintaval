-- «Lo que destacas»: insignias en positivo marcadas al votar (opcional, sin texto libre).
-- No cambian la nota. Se publica el porcentaje ponderado (con prueba 1, sin prueba 0,1)
-- de votos que marca cada una, solo para quien ve el desglose y con 5 votos o más.

create or replace function private.highlight_codes() returns text[]
language sql immutable set search_path = '' as $$
  select array['r1','r2','r3','r4','r5','r6','r7','r8',
               'c1','c2','c3','c4','c5','c6','c7','c8',
               'l1','l2','l3','l4','l5','l6','l7','l8',
               'u1','u2','u3','u4','u5','u6','u7','u8',
               'p1','p2','p3','p4','p5','p6','p7','p8']::text[]
$$;

alter table private.ratings add column if not exists highlights text[] not null default '{}';
alter table private.ratings drop constraint if exists ratings_highlights_valid;
alter table private.ratings add constraint ratings_highlights_valid
  check (highlights <@ private.highlight_codes() and cardinality(highlights) <= 40);

-- Nueva firma con las insignias. La de 11 argumentos se mantiene (llama a esta con '{}')
-- para que la función desplegada siga funcionando hasta su redespliegue.
create or replace function private.submit_rating(p_hash bytea, p_company_id uuid,
  p_compensation numeric, p_balance numeric, p_leadership numeric, p_culture numeric, p_growth numeric,
  p_tenure_bucket text, p_end_year smallint, p_proof_kind text, p_upgrade_token_hash bytea, p_highlights text[])
returns void language plpgsql security definer set search_path = '' as $$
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
                              tenure_bucket, employment_end_year, proof_kind, upgrade_token_hash, highlights)
  values (p_company_id, p_compensation, p_balance, p_leadership, p_culture, p_growth,
          p_tenure_bucket, p_end_year, p_proof_kind, p_upgrade_token_hash,
          coalesce((select array_agg(distinct h order by h) from unnest(p_highlights) h), '{}'));
end $$;

create or replace function private.submit_rating(p_hash bytea, p_company_id uuid,
  p_compensation numeric, p_balance numeric, p_leadership numeric, p_culture numeric, p_growth numeric,
  p_tenure_bucket text, p_end_year smallint, p_proof_kind text, p_upgrade_token_hash bytea)
returns void language sql security definer set search_path = '' as $$
  select private.submit_rating(p_hash, p_company_id, p_compensation, p_balance, p_leadership, p_culture, p_growth,
    p_tenure_bucket, p_end_year, p_proof_kind, p_upgrade_token_hash, '{}'::text[])
$$;

revoke all on function private.submit_rating(bytea, uuid, numeric, numeric, numeric, numeric, numeric, text, smallint, text, bytea, text[]) from public, anon, authenticated;
revoke all on function private.highlight_codes() from public, anon, authenticated;

-- Desglose: añade el porcentaje de cada insignia (0–100) con 5 votos o más.
create or replace function app.get_company_detail(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r app.companies; hl jsonb;
begin
  select * into r from app.companies where slug = p_slug;
  if not found then return null; end if;
  if r.votes_count = 0 then
    return jsonb_build_object('locked', false, 'scores', null, 'highlights', null);
  end if;
  if not app.is_contributor() then
    return jsonb_build_object('locked', true, 'scores', null, 'highlights', null);
  end if;
  if (select count(*) from private.ratings where company_id = r.id) >= 5 then
    with w as (
      select highlights, case when proof_kind = 'none' then 0.1 else 1 end as wt
      from private.ratings where company_id = r.id
    ), tot as (select sum(wt) s from w)
    select jsonb_object_agg(code, round(100 * coalesce((select sum(wt) from w where code = any(w.highlights)), 0) / tot.s))
      into hl
    from unnest(private.highlight_codes()) code, tot;
  end if;
  return jsonb_build_object('locked', false, 'highlights', hl, 'scores', jsonb_build_object(
    'compensation', r.avg_compensation, 'balance', r.avg_balance, 'leadership', r.avg_leadership,
    'culture', r.avg_culture, 'growth', r.avg_growth));
end $$;
