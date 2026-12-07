-- Pruebas de 0005_quintaval_v4.sql. Cada bloque falla con un mensaje claro.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- 1. Maps, LinkedIn y dominio resuelven a la misma empresa ---------------------
do $$
declare a record; b record; c record; d record; n int;
begin
  select * into a from private.resolve_company_from_link('ES', 'Construcciones Poniente S.L.', null, null, 'ChIJpOnIeNtE123');
  assert a.status = 'created', 'Maps debería crear la ficha: ' || a.status;
  select * into b from private.resolve_company_from_link('ES', 'Construcciones Poniente', null, 'construcciones-poniente', null);
  assert b.status = 'found' and b.company_id = a.company_id, 'LinkedIn debería encontrar la misma ficha';
  select * into c from private.resolve_company_from_link('ES', 'CONSTRUCCIONES PONIENTE', 'https://www.construccionesponiente.es/contacto', null, null);
  assert c.company_id = a.company_id, 'el dominio debería encontrar la misma ficha';
  select * into d from private.resolve_company_from_link('ES', null, 'construccionesponiente.es', null, null);
  assert d.status = 'found' and d.company_id = a.company_id, 'el dominio solo, sin nombre, debería bastar';
  select count(*) into n from private.company_identifiers where company_id = a.company_id;
  assert n = 3, 'deberían quedar 3 identificadores (GMAPS, LINKEDIN, DOMAIN), hay ' || n;
  assert not exists (select 1 from private.company_identifiers where company_id = a.company_id and verified),
    'un dominio llegado por enlace no puede quedar verificado';
  raise notice 'OK 1 · Maps, LinkedIn y dominio → misma ficha';
end $$;

-- 1b. Un enlace de Zara llega a Inditex; los dominios genéricos se ignoran -------
do $$
declare z record; g record;
begin
  select * into z from private.resolve_company_from_link('ES', 'ZARA Gran Vía', null, null, 'ChIJzaraGV');
  assert z.status = 'found' and z.company_id = (select id from app.companies where display_name = 'Inditex'),
    'ZARA debería resolver a Inditex por alias';
  select * into g from private.resolve_company_from_link('ES', 'Panadería La Espiga S.L.', 'https://gmail.com', null, null);
  assert not exists (select 1 from private.company_identifiers where kind = 'DOMAIN' and value = 'gmail.com'),
    'gmail.com nunca puede guardarse como dominio de empresa';
  raise notice 'OK 1b · alias Zara → Inditex; gmail.com ignorado';
end $$;

-- 2. Las personas físicas no se publican --------------------------------------
do $$
declare p record; q record; before int; after int; ok boolean := false;
begin
  select count(*) into before from app.companies;
  select * into p from private.resolve_company_from_link('ES', 'Manoli Torres', null, null, 'ChIJmanoli');
  select * into q from private.resolve_company_from_link('ES', 'María José García López', null, null, null);
  select count(*) into after from app.companies;
  assert p.status = 'person' and q.status = 'person', 'un nombre de persona debería devolver person';
  assert before = after, 'no se debe crear ninguna ficha de persona física';
  assert not private.looks_like_person('Construcciones Poniente S.L.'), 'una S.L. no es persona';
  assert not private.looks_like_person('Manuel Torres S.L.'), 'una S.L. con nombre de persona sigue siendo sociedad';
  begin
    perform private.resolve_employer('ES', 'CIF', '12345678Z', 'Pedro Pérez Gómez', 'F');
  exception when sqlstate 'P0002' then ok := true;
  end;
  assert ok, 'un DNI como empleador debería rechazarse';
  raise notice 'OK 2 · personas físicas fuera';
end $$;

-- 3. Voto sin prueba (desde 0006): cuenta con peso 0,1; con la prueba pasa a 1 ---
do $$
declare cid uuid; r record;
begin
  select id into cid from app.companies where display_name = 'Acerinox';
  perform private.submit_rating(extensions.digest('ACCOUNT:ana@mail.com|Acerinox', 'sha256'), cid, 4, 4, 4, 4, 4, '1to3', null, 'none', extensions.digest('tok-1', 'sha256'));
  select * into r from app.public_companies where id = cid;
  assert r.votes_count = 1 and r.unproven_count = 1 and r.avg_overall = 4.00, 'un voto none cuenta (peso 0,1)';
  assert private.upgrade_rating(extensions.digest('tok-1', 'sha256'), cid, extensions.digest('h-upg', 'sha256'), 'work_email'),
    'el token debería mejorar el voto';
  select * into r from app.public_companies where id = cid;
  assert r.votes_count = 1 and r.unproven_count = 0 and r.avg_overall = 4.00 and r.proof_work_email = 1,
    'tras la prueba el voto sigue siendo uno, ahora work_email';
  assert not private.upgrade_rating(extensions.digest('tok-1', 'sha256'), cid, extensions.digest('h-upg2', 'sha256'), 'work_email'),
    'un token ya usado no sirve dos veces';
  raise notice 'OK 3 · voto none cuenta y recibe su prueba';
end $$;

-- 4. El primer voto se ve al momento; 5. el ranking exige 5 votos ---------------
do $$
declare cid uuid; r record; i int;
begin
  select id into cid from app.companies where display_name = 'Viscofan';
  perform private.submit_rating(extensions.digest('v-1', 'sha256'), cid, 3.5, 4, 3, 4, 3.5, 'lt1', null, 'official_record', null);
  select * into r from app.public_companies where id = cid;
  assert r.votes_count = 1 and r.avg_overall = 3.60, 'la nota debe verse con 1 voto, es ' || coalesce(r.avg_overall::text, 'null');
  assert not r.in_ranking and r.unlock_remaining = 4, 'con 1 voto no entra en el ranking';
  assert not exists (select 1 from app.get_ranking('ES') where id = cid), 'get_ranking no debe incluirla con 1 voto';
  for i in 2..5 loop
    perform private.submit_rating(extensions.digest('v-' || i, 'sha256'), cid, 4, 4, 4, 4, 4, '1to3', null, 'official_record', null);
  end loop;
  assert exists (select 1 from app.get_ranking('ES') where id = cid), 'con 5 votos debe entrar en el ranking';
  raise notice 'OK 4-5 · nota visible desde el primer voto; ranking desde 5';
end $$;

-- 6. El mismo email corporativo no vota dos veces la misma empresa --------------
do $$
declare cid uuid; ok boolean := false;
begin
  select id into cid from app.companies where display_name = 'Elecnor';
  perform private.submit_rating(extensions.digest('EMAIL:ana@elecnor.com|DOMAIN:elecnor.com', 'sha256'), cid, 4, 4, 4, 4, 4, 'lt1', null, 'work_email', null);
  begin
    perform private.submit_rating(extensions.digest('EMAIL:ana@elecnor.com|DOMAIN:elecnor.com', 'sha256'), cid, 1, 1, 1, 1, 1, 'lt1', null, 'work_email', null);
  exception when unique_violation then ok := true;
  end;
  assert ok, 'el segundo voto con el mismo email debería rechazarse';
  raise notice 'OK 6 · email corporativo, un voto por empresa';
end $$;

-- 7. Give-to-Get: el contribuyente ve los pilares desde el primer voto ----------
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'x@example.com');
select private.mark_contributor('00000000-0000-0000-0000-0000000000a1');
set role authenticated;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert (app.get_company_detail((select slug from app.get_ranking('ES') limit 1)) ->> 'locked')::boolean,
    'sin sesión de contribuyente el detalle debe estar bloqueado';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare j jsonb;
begin
  j := app.get_company_detail((select slug from app.get_companies_public(array[
         (select slug from app.search_companies('Elecnor') limit 1)])));
  assert j -> 'scores' ->> 'compensation' is not null, 'el contribuyente debe ver pilares con 1 voto: ' || j::text;
  raise notice 'OK 7 · Give-to-Get con 1 voto';
end $$;
reset role;

-- 8. Permisos: anon no ejecuta funciones privadas ni de mantenimiento -----------
set role anon;
do $$
declare fn text; ok boolean;
begin
  foreach fn in array array[
    'select private.submit_rating(null, null, 1,1,1,1,1, ''lt1'', null, ''none'', null)',
    'select private.resolve_company_from_link(''ES'', ''x'', null, null, null)',
    'select app.publish_pending_aggregates()',
    'select app.refresh_global_mean()'] loop
    ok := false;
    begin execute fn; exception when insufficient_privilege then ok := true; end;
    assert ok, 'anon no debería poder ejecutar: ' || fn;
  end loop;
  assert app.company_accepts_work_email((select slug from app.search_companies('Elecnor') limit 1)) = false,
    'Elecnor no tiene dominio verificado';
  raise notice 'OK 8 · permisos';
end $$;
reset role;
