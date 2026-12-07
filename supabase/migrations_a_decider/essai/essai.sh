#!/bin/bash
# SÉCURITÉ-NETTOYAGE-1 — banc sur PostgreSQL 16 JETABLE (jamais la production) : socle.sql puis ce script.
# Usage : createdb essai ; psql -d essai -f socle.sql ; PGHOST=… PGPORT=… bash essai.sh
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
P="psql -h ${PGHOST:-/tmp/pgsecu} -p ${PGPORT:-54329} -U postgres -d essai -v ON_ERROR_STOP=1 -q -X -A -t"
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
U1=11111111-1111-4111-8111-111111111111; U2=22222222-2222-4222-8222-222222222222
echo "=== 1. Balayage des réservations"
$P <<SQL
insert into auth.users values ('$U1'), ('$U2');
insert into credit_accounts values ('$U1', 100);
insert into copilot_reservations (id, user_id, amount, status, created_at) values
 ('00000000-0000-4000-8000-000000000001','$U1',10,'reserved',now()-interval '3 hours'),
 ('00000000-0000-4000-8000-000000000002','$U1',20,'reserved',now()-interval '3 hours'),
 ('00000000-0000-4000-8000-000000000003','$U1',30,'reserved',now()-interval '1 hour'),
 ('00000000-0000-4000-8000-000000000004','$U1',40,'reserved',now()-interval '3 hours'),
 ('00000000-0000-4000-8000-000000000005','$U1',50,'settled', now()-interval '3 hours'),
 ('00000000-0000-4000-8000-000000000006','$U1',60,'reserved',now()-interval '3 hours'),
 ('00000000-0000-4000-8000-000000000007','$U1',70,'reserved',now()-interval '3 hours'),
 ('00000000-0000-4000-8000-000000000008','$U1',80,'reserved',now()-interval '3 hours');
insert into agent_missions (user_id, reservation_id, statut) values ('$U1','00000000-0000-4000-8000-000000000002','en_cours');
insert into studio_jobs (user_id, reservation_id, statut) values ('$U1','00000000-0000-4000-8000-000000000004','termine');
insert into rendu_commandes (user_id, reservation_id, statut) values ('$U1','00000000-0000-4000-8000-000000000006','soumise');
insert into moteur_jobs (user_id, reservation_id, statut) values ('$U1','00000000-0000-4000-8000-000000000007','en_attente');
insert into agent_missions (user_id, reservation_id, statut) values ('$U1','00000000-0000-4000-8000-000000000008','annulee');
SQL
$P -f $M/20261207150000_audit1_balayage_reservations_copilot.sql >/dev/null
$P -f $M/20261207150000_audit1_balayage_reservations_copilot.sql >/dev/null   # rejeu
eq "tâche cron unique après deux applications" "$($P -c "select count(*) from cron.job where jobname='copilot-reservations-orphelines'")" 1
eq "EXECUTE anon / authenticated / service_role" "$($P -c "select has_function_privilege('anon','public.copilot_reservations_balayer_orphelines(interval,integer)','execute')||'/'||has_function_privilege('authenticated','public.copilot_reservations_balayer_orphelines(interval,integer)','execute')||'/'||has_function_privilege('service_role','public.copilot_reservations_balayer_orphelines(interval,integer)','execute')")" "false/false/true"
eq "1er passage : rembourse r1 (libre), r4 (studio terminé), r8 (mission annulée)" "$($P -c "select public.copilot_reservations_balayer_orphelines()")" 3
eq "statuts r1..r8" "$($P -c "select string_agg(status, ',' order by id) from copilot_reservations")" "refunded,reserved,reserved,refunded,settled,reserved,reserved,refunded"
eq "solde 100 + 10 + 40 + 80" "$($P -c "select current_credits from credit_accounts")" 230
eq "journal copilot_refund" "$($P -c "select count(*)||':'||sum(amount) from credit_transactions where type='copilot_refund'")" "3:130"
eq "2e passage : idempotent" "$($P -c "select public.copilot_reservations_balayer_orphelines()")" 0
eq "délai plancher 30 min (p_delai = 1 min) : r3 (1 h) remboursée" "$($P -c "select public.copilot_reservations_balayer_orphelines(interval '1 minute')")" 1
eq "commande de la tâche" "$($P -c "select command from cron.job where jobname='copilot-reservations-orphelines'")" "select public.copilot_reservations_balayer_orphelines()"
$P -f $M/20261207150000_audit1_balayage_reservations_copilot.rollback.sql >/dev/null
eq "retour arrière : fonction et tâche supprimées" "$($P -c "select (select count(*) from pg_proc where proname='copilot_reservations_balayer_orphelines')||'/'||(select count(*) from cron.job where jobname='copilot-reservations-orphelines')")" "0/0"
$P -f $M/20261207150000_audit1_balayage_reservations_copilot.rollback.sql >/dev/null && ok "retour arrière rejouable"

echo "=== 2. Index en double"
L="'admin_users_email_idx','agent_missions_projet_idx','idx_api_cache_expires','idx_dvf_geo_geom_gist','insee_socioeco_communes_dept_idx','idx_insee_socioeco_code_commune','idx_socioeco_code_commune','insee_socioeco_communes_code_idx','insee_socioeco_communes_uk','listings_canonical_canonical_key_idx','idx_sne_departement','org_member_unique','plu_zonages_geom_gix','plu_zone_rules_normalized_commune_zone_idx','plu_zone_rules_normalized_document_id_idx','ux_plu_zone_rules_norm_document_zone','projects_organisation_id_idx'"
eq "avant : 17 index visés" "$($P -c "select count(*) from pg_class where relkind='i' and relname in ($L)")" 17
NC=$($P -c "select count(*) from pg_constraint where connamespace='public'::regnamespace")
$P -f $M/20261207150100_audit1_index_doublons.sql >/dev/null
eq "après : 0" "$($P -c "select count(*) from pg_class where relkind='i' and relname in ($L)")" 0
eq "contraintes intactes" "$($P -c "select count(*) from pg_constraint where connamespace='public'::regnamespace")" "$NC"
eq "index gardés présents (10)" "$($P -c "select count(*) from pg_class where relkind='i' and relname in ('admin_users_email_key','agent_missions_projet_id_idx','api_cache_expires_at_idx','dvf_geo_geom_gist','idx_socioeco_departement','idx_insee_socioeco_communes_code','insee_socioeco_communes_pkey','listings_canonical_canonical_key_key','idx_sne_dept','organisation_members_organisation_id_user_id_key')")" 10
$P -c "insert into listings_canonical values (1,'k') on conflict (canonical_key) do nothing; insert into listings_canonical values (2,'k') on conflict (canonical_key) do nothing; insert into insee_socioeco_communes values ('75056',2024) on conflict (code_commune, annee) do nothing; insert into plu_zone_rules_normalized values (gen_random_uuid(),'UA','75056') on conflict (document_id, zone_code) do nothing;" && ok "ON CONFLICT toujours servi par l'index unique restant"
$P -f $M/20261207150100_audit1_index_doublons.sql >/dev/null && ok "migration rejouable (if exists)"
$P -f $M/20261207150100_audit1_index_doublons.rollback.sql >/dev/null
eq "retour arrière : 17 recréés" "$($P -c "select count(*) from pg_class where relkind='i' and relname in ($L)")" 17

echo "=== 3. Bucket visites"
$P -f $M/20261207150200_audit1_bucket_visites_limite.sql >/dev/null
eq "limite visites / autre bucket inchangé" "$($P -c "select string_agg(id||'='||coalesce(file_size_limit::text,'null'), ',' order by id) from storage.buckets")" "autre=52428800,visites=20971520"
$P -f $M/20261207150200_audit1_bucket_visites_limite.rollback.sql >/dev/null
eq "retour arrière" "$($P -c "select coalesce(file_size_limit::text,'null') from storage.buckets where id='visites'")" "null"

echo "=== 4. maires_rne sans anon"
eq "avant : anon lit" "$($P -c "set role anon; select count(*) from maires_rne")" 1
$P -c "begin; set local role anon; truncate maires_rne; rollback;" && ok "avant : anon a TRUNCATE (RLS ne s'applique pas à TRUNCATE)"
$P -f $M/20261207150300_audit1_maires_rne_sans_anon.sql >/dev/null
if $P -c "set role anon; select count(*) from maires_rne" 2>/dev/null; then echo "ÉCHEC anon lit encore"; exit 1; else ok "après : anon refusé (permission denied)"; fi
if $P -c "begin; set local role anon; truncate maires_rne; rollback;" 2>/dev/null; then echo "ÉCHEC truncate anon"; exit 1; else ok "après : TRUNCATE anon refusé"; fi
eq "après : compte connecté lit" "$($P -c "set role authenticated; select count(*) from maires_rne")" 1
eq "après : politique pour authenticated seul" "$($P -c "select array_to_string(array(select rolname from pg_roles where oid = any(polroles) order by 1),',') from pg_policy where polname='maires_rne_read_all'")" "authenticated"
$P -f $M/20261207150300_audit1_maires_rne_sans_anon.sql >/dev/null && ok "migration rejouable"
$P -f $M/20261207150300_audit1_maires_rne_sans_anon.rollback.sql >/dev/null
eq "retour arrière : anon lit, politique anon+authenticated" "$($P -c "set role anon; select count(*) from maires_rne")/$($P -c "select array_to_string(array(select rolname from pg_roles where oid = any(polroles) order by 1),',') from pg_policy where polname='maires_rne_read_all'")" "1/anon,authenticated"
eq "retour arrière : 7 privilèges anon" "$($P -c "select count(*) from information_schema.role_table_grants where grantee='anon' and table_name='maires_rne'")" 7

echo "=== 5. Dossiers de parcelle"
eq "AVANT (vérification)" "$($P -f $M/20261207160000_securite1_copilot_parcel_dossiers.verification.sql | head -1)" "0|0|0"
$P -f $M/20261207160000_securite1_copilot_parcel_dossiers.sql >/dev/null
eq "APRÈS (vérification)" "$($P -f $M/20261207160000_securite1_copilot_parcel_dossiers.verification.sql | tail -1)" "2|5|1|t|t|f|t|t"
$P <<SQL
insert into copilot_conversations (id, user_id) values ('aaaaaaaa-0000-4000-8000-000000000001','$U1'), ('aaaaaaaa-0000-4000-8000-000000000002','$U2');
insert into copilot_messages (id, conversation_id, user_id) values ('bbbbbbbb-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001','$U1'),('bbbbbbbb-0000-4000-8000-000000000002','aaaaaaaa-0000-4000-8000-000000000002','$U2');
SQL
D=$($P -c "set role authenticated; set request.jwt.claim.sub='$U1'; insert into copilot_parcel_dossiers (user_id, conversation_id, source_message_id, selected_parcels) values ('$U1','aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','[]') returning id" | tail -1)
[ -n "$D" ] && ok "propriétaire : insertion sur sa conversation"
if $P -c "set role authenticated; set request.jwt.claim.sub='$U1'; insert into copilot_parcel_dossiers (user_id, conversation_id, source_message_id) values ('$U1','aaaaaaaa-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002')" 2>/dev/null; then echo "ÉCHEC insertion sur conversation d'autrui"; exit 1; else ok "insertion sur la conversation d'un autre compte refusée (RLS)"; fi
eq "un autre compte ne voit pas le dossier" "$($P -c "set role authenticated; set request.jwt.claim.sub='$U2'; select count(*) from copilot_parcel_dossiers" | tail -1)" 0
$P -c "insert into copilot_parcel_dossier_events (dossier_id, user_id, event_hash, changes) values ('$D','$U1','h1','[{\"field\":\"zonage\"}]')"
eq "jointure d'alertes-accueil-v1 (événements non lus + dossier suivi)" "$($P -c "update copilot_parcel_dossiers set watch_enabled = true; set role authenticated; set request.jwt.claim.sub='$U1'; select count(*) from copilot_parcel_dossier_events e join copilot_parcel_dossiers d on d.id = e.dossier_id where d.watch_enabled and not e.is_read" | tail -1)" 1
$P -c "set role authenticated; set request.jwt.claim.sub='$U2'; select public.mark_copilot_parcel_dossier_events_read('$D')" >/dev/null
eq "marquage par un autre compte : sans effet" "$($P -c "select is_read from copilot_parcel_dossier_events")" f
$P -c "set role authenticated; set request.jwt.claim.sub='$U1'; select public.mark_copilot_parcel_dossier_events_read('$D')" >/dev/null
eq "marquage par le propriétaire" "$($P -c "select is_read from copilot_parcel_dossier_events")" t
if $P -f $M/20261207160000_securite1_copilot_parcel_dossiers.sql >/dev/null 2>&1; then echo "rejeu passé ?"; else ok "rejeu refusé (policy already exists) : à n'appliquer qu'une fois"; fi
$P -f $M/20261207160000_securite1_copilot_parcel_dossiers.rollback.sql >/dev/null
eq "retour arrière : tout supprimé" "$($P -f $M/20261207160000_securite1_copilot_parcel_dossiers.verification.sql | head -1)" "0|0|0"
$P -f $M/20261207160000_securite1_copilot_parcel_dossiers.sql >/dev/null && ok "ré-application après retour arrière"
echo "=== FIN : tout est passé"
