-- Pasos nuevos del embudo: búsquedas sin resultado, empresa elegida dentro de la valoración
-- y pantalla del correo, para ver exactamente dónde se va la gente.
create or replace function private.funnel_steps()
returns text[] language sql immutable as $$
  select array['visit','search','search_empty','company','rate_start','flow_company','email_screen',
               'code_requested','code_ok','vote_sent','proof_added','share']
$$;
