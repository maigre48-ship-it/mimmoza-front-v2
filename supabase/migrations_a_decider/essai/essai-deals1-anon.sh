#!/bin/bash
# DEALS-BASE-1 (bis) — banc du retrait des privilèges par défaut d'anon (PostgreSQL 16 JETABLE, jamais la production).
# Usage : initdb -U sup ; createdb -U sup essai_anon ; psql -U sup -d essai_anon -f deals1-anon-socle.sql ;
#         PGHOST=… PGPORT=… bash essai-deals1-anon.sh
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
F=$M/20261208190000_deals1_defauts_anon_tables
DB=${DB:-essai_anon}
B="-h ${PGHOST:-/tmp/pganon} -p ${PGPORT:-54331} -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
PG="psql $B -U postgres"; SUP="psql $B -U sup"
N=0
ok(){ N=$((N+1)); echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
defauts(){ $SUP -c "select coalesce(string_agg(defaclrole::regrole::text||':'||defaclacl::text, ' ' order by defaclrole::regrole::text), '-') from pg_default_acl where defaclnamespace='public'::regnamespace and defaclobjtype='r'"; }
anon_sur(){ $SUP -c "select coalesce(string_agg(privilege_type, ',' order by privilege_type), '-') from information_schema.role_table_grants where table_schema='public' and table_name='$1' and grantee='anon'"; }
auth_sur(){ $SUP -c "select coalesce(string_agg(privilege_type, ',' order by privilege_type), '-') from information_schema.role_table_grants where table_schema='public' and table_name='$1' and grantee='$2'"; }
TOUT_ANON="DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE"

echo "=== 0. Avant"
D0=$(defauts)
eq "vérification AVANT (postgres non membre de supabase_admin)" "$($PG -f $F.verification.sql | head -1)" "$TOUT_ANON|7|f|f"
$PG -c "create table public.t_existante (id int); create view public.v_existante as select 1 as x;"
eq "table existante : anon a tout (défauts actuels)" "$(anon_sur t_existante)" "$TOUT_ANON"
AMPLEUR0=$($PG -f $F.verification.sql | tail -n +3)

echo "=== 1. Migration (rôle postgres, comme l'éditeur SQL), deux fois"
OUT=$($PG -f $F.sql 2>&1)
echo "$OUT" | grep -q "supabase_admin non modifiables" && ok "avis : défauts de supabase_admin hors de portée"
$PG -f $F.sql >/dev/null 2>&1 && ok "rejouable (second passage sans erreur)"
eq "vérification APRÈS" "$($PG -f $F.verification.sql | sed -n 2p)" "|7|t|1"
eq "sauvegarde : 6 privilèges de postgres + 7 de supabase_admin" "$($SUP -c "select string_agg(proprietaire||'='||n, ' ' order by proprietaire) from (select proprietaire, count(*) n from sauvegardes_securite.deals1_defauts_anon_avant group by 1) s")" "postgres=6 supabase_admin=7"
eq "sauvegarde fermée à anon / authenticated" "$($SUP -c "select has_schema_privilege('anon','sauvegardes_securite','usage')||'/'||has_schema_privilege('authenticated','sauvegardes_securite','usage')||'/'||has_table_privilege('authenticated','sauvegardes_securite.deals1_defauts_anon_avant','select')")" "false/false/false"
eq "tables existantes NON modifiées (ampleur identique)" "$($PG -f $F.verification.sql | tail -n +3)" "$AMPLEUR0"
eq "table existante : anon garde ses droits" "$(anon_sur t_existante)" "$TOUT_ANON"
$PG -c "create table public.t_nouvelle (id int); create view public.v_nouvelle as select 1 as x;"
eq "nouvelle table : aucun droit pour anon" "$(anon_sur t_nouvelle)" "-"
eq "nouvelle vue : aucun droit pour anon" "$(anon_sur v_nouvelle)" "-"
eq "nouvelle table : authenticated inchangé" "$(auth_sur t_nouvelle authenticated)" "$TOUT_ANON"
eq "nouvelle table : service_role inchangé" "$(auth_sur t_nouvelle service_role)" "DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE"
E=$($PG -c "set role anon; select * from public.t_nouvelle" 2>&1 >/dev/null) && { echo "ÉCHEC anon lit"; exit 1; }; echo "$E" | grep -q "permission denied for table t_nouvelle" && ok "anon ne lit pas la nouvelle table — $(echo "$E" | grep -o 'permission denied.*')"
eq "ouverture explicite (grant select … to anon) possible" "$($PG -c "grant select on table public.t_nouvelle to anon; set role anon; select count(*) from public.t_nouvelle")" "0"
$SUP -c "set role supabase_admin; create table public.t_extension (id int);"
eq "table créée par supabase_admin : hors de portée, anon garde tout" "$(anon_sur t_extension)" "DELETE,INSERT,REFERENCES,SELECT,TRIGGER,TRUNCATE,UPDATE"

echo "=== 2. Retour arrière"
$PG -f $F.rollback.sql >/dev/null 2>&1
eq "privilèges par défaut IDENTIQUES à l'avant" "$(defauts)" "$D0"
eq "sauvegarde supprimée" "$($PG -f $F.verification.sql | head -1)" "$TOUT_ANON|7|f|f"
$PG -c "create table public.t_apres_retour (id int);"
eq "nouvelle table après retour arrière : anon a de nouveau tout" "$(anon_sur t_apres_retour)" "$TOUT_ANON"
eq "table créée pendant l'activation : reste fermée (documenté)" "$(anon_sur v_nouvelle)" "-"
$PG -f $F.rollback.sql >/dev/null 2>&1 && ok "retour arrière rejouable (sans sauvegarde : rien)"
eq "toujours identique" "$(defauts)" "$D0"

echo "=== 3. Ré-application"
$PG -f $F.sql >/dev/null 2>&1
eq "vérification APRÈS de nouveau" "$($PG -f $F.verification.sql | sed -n 2p)" "|7|t|1"
$PG -f $F.rollback.sql >/dev/null 2>&1
eq "second retour arrière : identique à l'avant" "$(defauts)" "$D0"

echo "=== 4. Si le rôle courant pouvait modifier supabase_admin (superutilisateur)"
$SUP -f $F.sql >/dev/null 2>&1
eq "APRÈS : postgres ET supabase_admin sans anon" "$($SUP -f $F.verification.sql | sed -n 2p)" "|0|t|1"
$SUP -c "set role supabase_admin; create table public.t_extension2 (id int);"
eq "table créée par supabase_admin : aucun droit anon" "$(anon_sur t_extension2)" "-"
$SUP -f $F.rollback.sql >/dev/null 2>&1
eq "retour arrière : les deux propriétaires identiques à l'avant" "$(defauts)" "$D0"
echo "TOTAL : $N OK"
