-- 0021: errores de la web en el navegador (solo mensaje técnico y ruta; sin datos de la persona)
create table if not exists private.client_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  path text not null,
  message text not null
);
alter table private.client_errors enable row level security;

create or replace function app.log_client_error(p_path text, p_message text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Tope: como mucho 500 errores por día, para que nadie pueda llenar la tabla
  if (select count(*) from private.client_errors where at > now() - interval '1 day') >= 500 then return; end if;
  insert into private.client_errors(path, message)
  values (left(regexp_replace(coalesce(p_path, ''), '[?#].*$', ''), 200), left(coalesce(p_message, ''), 600));
end $$;
revoke execute on function app.log_client_error(text, text) from public;
grant execute on function app.log_client_error(text, text) to anon, authenticated;
