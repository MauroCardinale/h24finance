-- h24finance — "sveglie" automatiche (cron) dentro Supabase
--
-- PRIMA di eseguire questo file, salva due segreti nel Vault di Supabase
-- (SQL Editor, sostituisci i valori tra virgolette):
--
--   select vault.create_secret('https://TUO-PROGETTO.vercel.app', 'app_url');
--   select vault.create_secret('LA-STESSA-CRON_SECRET-DI-VERCEL', 'cron_secret');
--
-- Poi esegui tutto questo file.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function h24_call(path text) returns bigint
language sql security definer as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'app_url') || path,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
$$;

-- Rimuove versioni precedenti dei job, così il file si può rieseguire
select cron.unschedule(jobname) from cron.job where jobname in ('h24-ingest', 'h24-morning-brief');

-- Raccolta notizie ogni 30 minuti (al minuto 0 e 30)
select cron.schedule('h24-ingest', '0,30 * * * *', $$ select h24_call('/api/cron/ingest') $$);

-- Controllo del brief mattutino ogni 15 minuti (5 minuti dopo l'ingestion).
-- L'app genera il brief solo se è passato il tuo orario (default 07:00 ora italiana)
-- e quello di oggi non esiste ancora.
select cron.schedule('h24-morning-brief', '5,20,35,50 * * * *', $$ select h24_call('/api/cron/morning-brief') $$);
