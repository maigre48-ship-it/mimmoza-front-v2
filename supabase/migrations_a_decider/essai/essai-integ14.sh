#!/bin/bash
# INTÉGRATION 14 — banc sur PostgreSQL 16 JETABLE (jamais la production) : migrations à décider dans l'ORDRE DE
# PRODUCTION du plan n° 14 sur le socle de SÉCURITÉ-NETTOYAGE-1, puis la révocation de TRUNCATE, ses contrôles et son
# retour arrière. (La grille MC-3 se teste sur son propre bouchon : supabase/scripts/mc3_bouchon/run.sh.)
# Usage : createdb essai14 ; psql -d essai14 -f socle.sql ; PGHOST=… PGPORT=… bash essai-integ14.sh
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
P="psql -h ${PGHOST:-/tmp/pgsecu} -p ${PGPORT:-54329} -U postgres -d ${PGDB:-essai14} -v ON_ERROR_STOP=1 -q -X -A -t"
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
refuse(){ if $P -c "$2" >/dev/null 2>&1; then echo "ÉCHEC $1 (accepté)"; exit 1; else ok "$1"; fi; }
accepte(){ $P -c "$2" >/dev/null && ok "$1"; }
U1=11111111-1111-4111-8111-111111111111
ACL="select string_agg(c.relname||'='||coalesce(array_to_string(c.relacl,' '),'-'), E'\n' order by c.relname) from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','m')"
DEF="select coalesce(array_to_string(defaclacl,' '),'-') from pg_default_acl where defaclnamespace='public'::regnamespace and defaclobjtype='r'"

echo "=== 1. Migrations dans l'ordre de production (sans la grille MC-3)"
$P -c "insert into auth.users values ('$U1') on conflict do nothing"
$P -c "create view public.v_essai as select 1 as x; create materialized view public.mv_essai as select 1 as x;"
$P -f $M/20261207160000_securite1_copilot_parcel_dossiers.sql >/dev/null && ok "dossiers de parcelle"
$P -f $M/20261207150000_audit1_balayage_reservations_copilot.sql >/dev/null && ok "balayage des réservations"
$P -f $M/20261207150100_audit1_index_doublons.sql >/dev/null && ok "index en double"
$P -f $M/20261207150200_audit1_bucket_visites_limite.sql >/dev/null && ok "bucket visites"
$P -f $M/20261207150300_audit1_maires_rne_sans_anon.sql >/dev/null && ok "maires_rne sans anon"

echo "=== 2. TRUNCATE : avant"
accepte "avant : anon peut TRUNCATE copilot_reservations (RLS ne s'applique pas)" "begin; set local role anon; truncate public.copilot_reservations; rollback;"
accepte "avant : authenticated peut TRUNCATE credit_accounts" "begin; set local role authenticated; truncate public.credit_accounts; rollback;"
eq "avant : vérification (instantané absent, défaut avec TRUNCATE)" "$($P -f $M/20261207170000_integ14_revoquer_truncate.verification.sql | awk -F'|' '{print $3"|"$5"|"$6}')" "$($P -c "select count(*) from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid=a.grantee where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m','f') and a.privilege_type='TRUNCATE' and g.rolname in ('anon','authenticated')")|t|absent"
ACL_AVANT=$($P -c "$ACL"); DEF_AVANT=$($P -c "$DEF")
N_AVANT=$($P -c "select count(*) from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid=a.grantee where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v','m','f') and a.privilege_type='TRUNCATE' and g.rolname in ('anon','authenticated')")
SEL_AVANT=$($P -c "select count(*) from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid=a.grantee where c.relnamespace='public'::regnamespace and a.privilege_type<>'TRUNCATE' and g.rolname in ('anon','authenticated')")

echo "=== 3. Migration TRUNCATE (×2)"
$P -f $M/20261207170000_integ14_revoquer_truncate.sql >/dev/null && ok "migration appliquée"
$P -f $M/20261207170000_integ14_revoquer_truncate.sql >/dev/null && ok "migration rejouée (aucun effet)"
eq "après : vérification (0 accordé par postgres, aucun hors portée, défaut sans TRUNCATE, instantané = droits révoqués)" "$($P -f $M/20261207170000_integ14_revoquer_truncate.verification.sql | awk -F'|' '{print $3"|"$4"|"$5"|"$6}')" "0||f|$N_AVANT"
refuse "après : TRUNCATE anon refusé" "begin; set local role anon; truncate public.copilot_reservations; rollback;"
refuse "après : TRUNCATE authenticated refusé" "begin; set local role authenticated; truncate public.credit_accounts; rollback;"
accepte "après : service_role garde TRUNCATE" "begin; set local role service_role; truncate public.copilot_reservations; rollback;"
eq "après : les autres droits d'anon / authenticated sont intacts" "$($P -c "select count(*) from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid=a.grantee where c.relnamespace='public'::regnamespace and a.privilege_type<>'TRUNCATE' and g.rolname in ('anon','authenticated')")" "$SEL_AVANT"
eq "après : maires_rne toujours sans anon" "$($P -c "select has_table_privilege('anon','public.maires_rne','select')")" f
$P -c "create table public.t_apres (id int); create table public.t_apres_tmp (id int);"
eq "nouvelle table : anon/authenticated SELECT oui, TRUNCATE non ; service_role TRUNCATE oui" "$($P -c "select has_table_privilege('anon','public.t_apres','select')||'/'||has_table_privilege('anon','public.t_apres','truncate')||'/'||has_table_privilege('authenticated','public.t_apres','truncate')||'/'||has_table_privilege('service_role','public.t_apres','truncate')")" "true/false/false/true"
eq "schéma de sauvegarde : aucun droit pour anon / authenticated" "$($P -c "select has_schema_privilege('anon','sauvegardes_securite','usage')||'/'||has_schema_privilege('authenticated','sauvegardes_securite','usage')")" "false/false"
D=$($P -c "set role authenticated; set request.jwt.claim.sub='$U1'; insert into copilot_conversations (id, user_id) values ('aaaaaaaa-0000-4000-8000-0000000000a1','$U1') returning id" 2>/dev/null | tail -1 || true)
$P -c "insert into copilot_conversations (id, user_id) values ('aaaaaaaa-0000-4000-8000-0000000000a1','$U1') on conflict do nothing; insert into copilot_messages (id, conversation_id, user_id) values ('bbbbbbbb-0000-4000-8000-0000000000a1','aaaaaaaa-0000-4000-8000-0000000000a1','$U1') on conflict do nothing"
accepte "parcours applicatif inchangé : un compte crée son dossier de parcelle (INSERT sous RLS)" "set role authenticated; set request.jwt.claim.sub='$U1'; insert into copilot_parcel_dossiers (user_id, conversation_id, source_message_id, selected_parcels) values ('$U1','aaaaaaaa-0000-4000-8000-0000000000a1','bbbbbbbb-0000-4000-8000-0000000000a1','[]')"
eq "balayage des réservations (service) inchangé" "$($P -c "set role service_role; select public.copilot_reservations_balayer_orphelines()")" 0

echo "=== 4. Retour arrière (×2)"
$P -f $M/20261207170000_integ14_revoquer_truncate.rollback.sql >/dev/null && ok "retour arrière"
$P -f $M/20261207170000_integ14_revoquer_truncate.rollback.sql >/dev/null && ok "retour arrière rejoué (rien à restaurer)"
$P -c "drop table public.t_apres, public.t_apres_tmp"
eq "ACL de toutes les tables / vues : identiques à l'avant" "$($P -c "$ACL" | md5sum)" "$(echo "$ACL_AVANT" | md5sum)"
eq "privilèges par défaut identiques à l'avant" "$($P -c "$DEF")" "$DEF_AVANT"
eq "schéma de sauvegarde supprimé" "$($P -c "select count(*) from pg_namespace where nspname='sauvegardes_securite'")" 0
accepte "TRUNCATE anon de nouveau possible (état d'origine)" "begin; set local role anon; truncate public.copilot_reservations; rollback;"
$P -f $M/20261207170000_integ14_revoquer_truncate.sql >/dev/null && ok "ré-application après retour arrière"
eq "ré-application : vérification" "$($P -f $M/20261207170000_integ14_revoquer_truncate.verification.sql | awk -F'|' '{print $3"|"$5"|"$6}')" "0|f|$N_AVANT"
echo "=== FIN : tout est passé"
