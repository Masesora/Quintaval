-- Pruebas de 0006_quintaval_v5.sql: nota ponderada, huella de email, tendencia y campeonas.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- 1. Ponderación: un voto con prueba pesa 10 veces más que uno sin prueba --------
do $$
declare cid uuid; r record; w numeric;
begin
  select id into cid from app.companies where display_name = 'Ebro Foods';
  -- 1 voto con prueba a 5 y 1 sin prueba a 1 → (5·1 + 1·0,1) / 1,1 = 4,64
  perform private.submit_rating(extensions.digest('w-1', 'sha256'), cid, 5, 5, 5, 5, 5, 'lt1', null, 'official_record', null);
  perform private.submit_rating(extensions.digest('ACCOUNT:x@mail.com|Ebro', 'sha256'), cid, 1, 1, 1, 1, 1, 'lt1', null, 'none', extensions.digest('tok-w', 'sha256'));
  select * into r from app.public_companies where id = cid;
  select weight_total into w from app.companies where id = cid;
  assert r.votes_count = 2 and w = 1.1, 'deben contar 2 votos con peso 1,1, hay ' || r.votes_count || ' / ' || w;
  assert r.avg_overall = 4.64, 'la nota ponderada debería ser 4,64, es ' || r.avg_overall;
  -- al recibir prueba, el voto a 1 pasa a pesar 1 → (5 + 1) / 2 = 3,00
  perform private.upgrade_rating(extensions.digest('tok-w', 'sha256'), cid, extensions.digest('w-2', 'sha256'), 'employer_document');
  select * into r from app.public_companies where id = cid;
  assert r.avg_overall = 3.00 and r.unproven_count = 0 and r.proof_employer_document = 1,
    'con la prueba la nota debería ser 3,00, es ' || r.avg_overall;
  raise notice 'OK 1 · con prueba pesa 10 veces más; la mejora recalcula la nota';
end $$;

-- 2. Sin prueba también exige huella: el mismo email no vota dos veces ------------
do $$
declare cid uuid; ok boolean := false;
begin
  select id into cid from app.companies where display_name = 'Ebro Foods';
  begin
    perform private.submit_rating(extensions.digest('ACCOUNT:x@mail.com|Ebro', 'sha256'), cid, 3, 3, 3, 3, 3, 'lt1', null, 'none', extensions.digest('tok-w2', 'sha256'));
  exception when unique_violation then ok := true;
  end;
  assert ok, 'el mismo email no puede votar dos veces la misma empresa';
  ok := false;
  begin
    perform private.submit_rating(null, cid, 3, 3, 3, 3, 3, 'lt1', null, 'none', extensions.digest('tok-w3', 'sha256'));
  exception when sqlstate '22023' then ok := true;
  end;
  assert ok, 'un voto sin huella debe rechazarse';
  raise notice 'OK 2 · un voto por email y empresa; sin huella no hay voto';
end $$;

-- 3. Tendencia: foto de hace 8 días → trend_7d --------------------------------
do $$
declare cid uuid; r record;
begin
  select id into cid from app.companies where display_name = 'Ebro Foods';
  insert into app.company_daily(company_id, day, avg_overall, votes_count) values (cid, current_date - 8, 2.50, 1);
  select * into r from app.public_companies where id = cid;
  assert r.trend_7d = 0.50, 'la tendencia debería ser +0,50, es ' || coalesce(r.trend_7d::text, 'null');
  raise notice 'OK 3 · tendencia a 7 días';
end $$;

-- 4. Campeonas: solo empresas en la Bolsa, una por pilar ---------------------------
set role anon;
do $$
declare j jsonb; ok boolean := false;
begin
  j := app.get_pillar_champions('ES');
  assert jsonb_array_length(j) = 5, 'debería haber 5 campeonas, hay ' || jsonb_array_length(j) || ': ' || j::text;
  assert j -> 0 ->> 'pillar' = 'compensation', 'el orden de los pilares debe ser el canónico';
  assert not exists (select 1 from jsonb_array_elements(j) e where e -> 'company' ->> 'name' = 'Ebro Foods'),
    'una empresa con menos de 5 votos no puede ser campeona';
  begin perform private.recompute_company(null); exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon no puede recalcular agregados';
  raise notice 'OK 4 · campeonas por pilar (anon) y recompute privado';
end $$;
reset role;

-- 5. (0007) Logo: solo https y aparece en Mejor posicionadas ----------------------
do $$
declare ok boolean := false; j jsonb; leader text;
begin
  leader := app.get_pillar_champions('ES') -> 0 -> 'company' ->> 'slug';
  update app.companies set logo_url = 'https://cdn.quintaval.example/logos/x.svg' where slug = leader;
  j := app.get_pillar_champions('ES');
  assert j -> 0 -> 'company' ->> 'logo' = 'https://cdn.quintaval.example/logos/x.svg', 'el logo debería salir: ' || (j -> 0)::text;
  begin update app.companies set logo_url = 'javascript:alert(1)' where slug = leader;
  exception when check_violation then ok := true; end;
  assert ok, 'solo se admiten logos https';
  raise notice 'OK 5 · logo de empresa (https) en Mejor posicionadas';
end $$;
