-- Rights of the app's own role (created with: npm run db:password).
-- It reads and writes the mivadounuu tables, and nothing else in the project.

grant usage on schema mivadounuu to mivadounuu_app;
grant select, insert, update, delete on all tables in schema mivadounuu to mivadounuu_app;
grant usage, select on all sequences in schema mivadounuu to mivadounuu_app;

-- Row level security is on for every table: the app's role gets every row, nobody else any.
do $$
declare t text;
begin
  foreach t in array array['users','sessions','events','participants','comments','reports','chat_messages','organizer_requests','boosts','admin_sessions'] loop
    execute format('drop policy if exists app_all on mivadounuu.%I', t);
    execute format('create policy app_all on mivadounuu.%I for all to mivadounuu_app using (true) with check (true)', t);
  end loop;
end $$;

-- Sensible limits so the app can never slow the rest of the project down.
alter role mivadounuu_app set search_path = mivadounuu;
alter role mivadounuu_app set statement_timeout = '10s';
alter role mivadounuu_app set idle_in_transaction_session_timeout = '30s';
alter role mivadounuu_app connection limit 20;
