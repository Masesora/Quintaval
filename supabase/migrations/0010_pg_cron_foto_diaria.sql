-- 0010 · Activa pg_cron y programa la foto diaria que alimenta la tendencia a 7 días.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
do $$ begin
  perform cron.unschedule('quintaval-foto-diaria');
exception when others then null;
end $$;
select cron.schedule('quintaval-foto-diaria', '55 23 * * *', 'select private.snapshot_daily()');
