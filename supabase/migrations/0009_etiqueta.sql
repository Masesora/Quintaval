-- 0009 · Etiqueta insertable de Quintaval
-- Mide qué webs muestran la etiqueta de una empresa y qué consiguen: vistas,
-- clics hacia la ficha y votos. Solo se guarda el dominio de origen y el día:
-- ni IP, ni navegador, ni nada que identifique a una persona.

create table if not exists app.badge_events (
  id           bigint generated always as identity primary key,
  company_id   uuid not null references app.companies(id) on delete cascade,
  kind         text not null check (kind in ('view', 'click', 'vote')),
  source_host  text not null check (char_length(source_host) between 1 and 253),
  day          date not null default current_date
);
create index if not exists badge_events_company_day on app.badge_events (company_id, day);
alter table app.badge_events enable row level security;  -- sin políticas: solo vía funciones

create or replace function app.log_badge_event(p_slug text, p_kind text, p_host text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_kind not in ('view', 'click', 'vote') then return; end if;
  if p_host is null or p_host !~ '^[a-z0-9.-]{1,253}$' then p_host := 'directo'; end if;
  select id into v_id from app.companies where slug = p_slug;
  if v_id is null then return; end if;
  insert into app.badge_events (company_id, kind, source_host) values (v_id, p_kind, p_host);
end $$;

-- Resumen por web de origen de los últimos N días (para el panel de la empresa).
create or replace function app.badge_summary(p_slug text, p_days int default 30)
returns table (source_host text, views bigint, clicks bigint, votes bigint)
language sql stable security definer set search_path = '' as $$
  select e.source_host,
         count(*) filter (where e.kind = 'view'),
         count(*) filter (where e.kind = 'click'),
         count(*) filter (where e.kind = 'vote')
    from app.badge_events e join app.companies c on c.id = e.company_id
   where c.slug = p_slug and e.day >= current_date - greatest(1, least(p_days, 365))
   group by e.source_host
   order by 2 desc;
$$;

revoke all on function app.log_badge_event(text, text, text) from public;
grant execute on function app.log_badge_event(text, text, text) to anon, authenticated;
revoke all on function app.badge_summary(text, int) from public;
grant execute on function app.badge_summary(text, int) to service_role;

-- Pilar en el que destaca una empresa, para su etiqueta. Solo con los votos
-- mínimos de la Bolsa, como «Mejor posicionadas». El resto sigue siendo Give-to-Get.
create or replace function app.company_best_pillar(p_slug text)
returns table (pillar text, value numeric)
language sql stable security definer set search_path = '' as $$
  select v.key, v.value
    from app.companies c
    cross join lateral (values
      ('compensation', c.avg_compensation), ('balance', c.avg_balance),
      ('leadership', c.avg_leadership), ('culture', c.avg_culture), ('growth', c.avg_growth)
    ) as v(key, value)
   where c.slug = p_slug
     and c.votes_count >= private.setting('min_public_votes')
     and v.value is not null
   order by v.value desc
   limit 1
$$;
revoke all on function app.company_best_pillar(text) from public;
grant execute on function app.company_best_pillar(text) to anon, authenticated;
