#!/bin/bash
# MENAGE-3 (17/12/2026) — banc sur PostgreSQL 16 JETABLE (jamais la production).
# Usage : createdb essai_m3 ; PGHOST=… PGPORT=… bash essai-menage3.sh
# pg_cron n'est pas installé sur le banc : un schéma « cron » factice imite cron.job, cron.job_run_details,
# cron.schedule et cron.unschedule ; la garde « extension pg_cron présente » est lue sur une table factice.
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
P="psql -h ${PGHOST:-/tmp/pgm3} -p ${PGPORT:-54333} -U postgres -d ${PGDATABASE:-essai_m3} -v ON_ERROR_STOP=1 -q -X -A -t"
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
echoue(){ if $P -f "$2" >/tmp/menage3_sortie 2>&1; then echo "ÉCHEC $1 : aurait dû échouer"; exit 1; else grep -q "$3" /tmp/menage3_sortie && ok "$1" || { cat /tmp/menage3_sortie; echo "ÉCHEC $1 : message attendu [$3]"; exit 1; }; fi; }
T=$(mktemp -d)
sed "s/from pg_extension where extname = 'pg_cron'/from essai_extensions where extname = 'pg_cron'/" \
  "$M/20261217100000_menage3_purge_cron_historique.sql" > "$T/purge.sql"

echo "=== socle"
$P <<'SQL'
drop schema if exists cron cascade; drop table if exists essai_extensions;
drop table if exists public.copilot_tool_calls, public.copilot_messages, public.mobility_stops, public.gtfs_datasets cascade;
create table essai_extensions (extname text); insert into essai_extensions values ('pg_cron');
create schema cron;
create table cron.job (jobid bigserial primary key, schedule text, command text, nodename text default 'localhost',
  nodeport int default 5432, database text default 'postgres', username text default 'postgres', active boolean default true, jobname text);
create table cron.job_run_details (jobid bigint, runid bigserial primary key, job_pid int, database text, username text,
  command text, status text, return_message text, start_time timestamptz, end_time timestamptz);
create function cron.schedule(n text, s text, c text) returns bigint language sql as
  $$ insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid $$;
create function cron.unschedule(n text) returns boolean language sql as
  $$ delete from cron.job where jobname = n returning true $$;
insert into cron.job (jobname, schedule, command) values ('agent-missions-tick', '* * * * *', 'select 1');
insert into cron.job_run_details (jobid, status, start_time, end_time)
  select 1, 'succeeded', now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval + interval '1 second'
    from generate_series(1, 20160) g;               -- 14 jours, une par minute
insert into cron.job_run_details (jobid, status, start_time, end_time) values
  (1, 'running', now() - interval '30 days', null),   -- vieille, sans fin : purgée (début > 7 j)
  (1, 'starting', null, null);                         -- sans aucune heure : jamais purgée
create table public.gtfs_datasets (id uuid primary key);
create table public.mobility_stops (id bigserial primary key, stop_id text, dataset_id uuid,
  constraint mobility_stops_dataset_id_fkey foreign key (dataset_id) references public.gtfs_datasets(id),
  constraint mobility_stops_unique_per_dataset unique (stop_id, dataset_id));
create table public.copilot_messages (id uuid primary key);
create table public.copilot_tool_calls (id uuid primary key, message_id uuid, user_id uuid,
  constraint copilot_tool_calls_message_id_fkey foreign key (message_id) references public.copilot_messages(id),
  constraint copilot_tool_calls_user_id_fkey foreign key (user_id) references public.gtfs_datasets(id));
SQL
eq "historique avant" "$($P -c "select count(*) from cron.job_run_details")" "20162"

echo "=== 1. purge de l'historique cron"
eq "plus de 7 jours avant" "$($P -c "select count(*) from cron.job_run_details where coalesce(end_time,start_time) < now()-interval '7 days'")" "10081"
$P -f "$T/purge.sql" >/dev/null
eq "tâche créée" "$($P -c "select jobname||' '||schedule||' '||active from cron.job where jobname='menage3-purge-historique-cron'")" "menage3-purge-historique-cron 23 4 * * * true"
eq "plus de 7 jours après" "$($P -c "select count(*) from cron.job_run_details where coalesce(end_time,start_time) < now()-interval '7 days'")" "0"
eq "lignes gardées (7 jours + sans heure)" "$($P -c "select count(*) from cron.job_run_details")" "10081"
eq "ligne sans heure gardée" "$($P -c "select count(*) from cron.job_run_details where start_time is null")" "1"
echoue "rejeu refusé" "$T/purge.sql" "existe déjà"
$P -c "insert into cron.job_run_details (jobid,status,start_time,end_time) values (1,'succeeded',now()-interval '9 days',now()-interval '9 days')"
CMD=$($P -c "select command from cron.job where jobname='menage3-purge-historique-cron'")
$P -c "$CMD"
eq "commande de la tâche purge" "$($P -c "select count(*) from cron.job_run_details where coalesce(end_time,start_time) < now()-interval '7 days'")" "0"
$P -f "$M/20261217100000_menage3_purge_cron_historique_rollback.sql" >/dev/null
eq "retour arrière" "$($P -c "select count(*) from cron.job where jobname='menage3-purge-historique-cron'")" "0"
echoue "retour arrière rejoué refusé" "$M/20261217100000_menage3_purge_cron_historique_rollback.sql" "absente"
$P -c "select cron.schedule('purge-maison', '0 1 * * *', 'delete from cron.job_run_details where end_time < now() - interval ''3 days''')" >/dev/null
echoue "purge existante : pas de doublon" "$T/purge.sql" "purgent déjà"
$P -c "select cron.unschedule('purge-maison')" >/dev/null
$P -c "update essai_extensions set extname='autre'"
echoue "pg_cron absent refusé" "$T/purge.sql" "pg_cron absente"
$P -c "update essai_extensions set extname='pg_cron'"
$P -c "alter table cron.job_run_details rename column end_time to fin"
echoue "colonne end_time absente refusée" "$T/purge.sql" "start_time / end_time"
$P -c "alter table cron.job_run_details rename column fin to end_time"
$P -f "$T/purge.sql" >/dev/null && ok "application après remise en état"
$P -f "$M/20261217100000_menage3_purge_cron_historique.verification.sql" >/dev/null && ok "vérification lisible"

echo "=== 2. index des clés étrangères"
$P -f "$M/20261217100100_menage3_index_cles_etrangeres.verification.sql" >/dev/null && ok "vérification lisible avant"
$P -f "$M/20261217100100_menage3_index_cles_etrangeres.sql" >/dev/null
eq "3 index valides" "$($P -c "select count(*) from pg_index i join pg_class c on c.oid=i.indexrelid where c.relname in ('mobility_stops_dataset_id_idx','copilot_tool_calls_message_id_idx','copilot_tool_calls_user_id_idx') and i.indisvalid")" "3"
echoue "rejeu refusé" "$M/20261217100100_menage3_index_cles_etrangeres.sql" "existe déjà"
$P -f "$M/20261217100100_menage3_index_cles_etrangeres_rollback.sql" >/dev/null
eq "retour arrière" "$($P -c "select count(*) from pg_class where relname in ('mobility_stops_dataset_id_idx','copilot_tool_calls_message_id_idx','copilot_tool_calls_user_id_idx')")" "0"
$P -c "create index autre_idx on public.copilot_tool_calls (message_id, id)"
echoue "index équivalent déjà là refusé" "$M/20261217100100_menage3_index_cles_etrangeres.sql" "commençant par"
$P -c "drop index autre_idx; alter table public.copilot_tool_calls drop constraint copilot_tool_calls_user_id_fkey"
echoue "clé étrangère absente refusée" "$M/20261217100100_menage3_index_cles_etrangeres.sql" "absente ou différente"
eq "aucun index laissé par un échec" "$($P -c "select count(*) from pg_class where relname in ('mobility_stops_dataset_id_idx','copilot_tool_calls_message_id_idx','copilot_tool_calls_user_id_idx')")" "0"
echo "=== tout est passé"
rm -rf "$T"
