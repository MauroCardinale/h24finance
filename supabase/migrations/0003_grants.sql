-- h24finance — permessi per il server dell'app
-- I progetti Supabase recenti non danno più accesso automatico alle nuove tabelle.
-- Questo file permette SOLO al server dell'app (ruolo service_role) di leggere e scrivere.
-- Il browser (ruoli anon / authenticated) resta senza accesso diretto.

grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
