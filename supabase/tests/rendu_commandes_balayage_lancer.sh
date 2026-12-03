#!/bin/bash
# IMAGES-2 — balayage des commandes orphelines : migration IMAGES-1 puis IMAGES-2 (deux fois), scénarios (dont une
# confirmation concurrente qui verrouille une commande), tâche planifiée, retour arrière (deux fois), sur une base
# PostgreSQL 16 JETABLE. Jamais sur Supabase.
#   bash supabase/tests/rendu_commandes_balayage_lancer.sh   (depuis la racine du dépôt ; psql et un serveur local requis)
# Avec l'extension pg_cron installée sur le serveur de test, la planification est vérifiée ; sans elle, l'avis
# « pg_cron absent » est vérifié.
set -e
# Contrôle strict (un « test … && echo » ne ferait pas échouer le script sous set -e).
verifie() { if [ "$1" != "$2" ]; then echo "ECHEC : $3 (obtenu « $1 », attendu « $2 »)"; exit 1; fi; echo "== $3"; }
R="$(cd "$(dirname "$0")/.." && pwd)"
P="${PSQL:-psql}"
B=images2
M1="$R/migrations/20261203120000_images1_rendu_commandes.sql"
M2="$R/migrations/20261203130000_images2_balayage_commandes_orphelines.sql"
AVIS="$(mktemp)"
M2R="$R/migrations_rollback/20261203130000_images2_balayage_commandes_orphelines_rollback.sql"
$P -q -c "drop database if exists $B" -c "create database $B"
cat "$R/scripts/mc0b_bouchon/stub.sql" "$R/scripts/mc0b_bouchon/stub_fonctions.sql" | $P -q -v ON_ERROR_STOP=1 -d $B -f -
if $P -q -v ON_ERROR_STOP=1 -d $B -f "$M2" 2>/dev/null; then echo "ECHEC : IMAGES-2 acceptée sans IMAGES-1"; exit 1; fi
test -z "$($P -At -d $B -c "select to_regprocedure('public.rendu_commandes_balayer_orphelines(interval, integer)')")"
echo "== IMAGES-2 refusée tant qu'IMAGES-1 n'est pas appliquée"
if [ -n "${AVEC_PG_CRON:-}" ]; then $P -q -v ON_ERROR_STOP=1 -d $B -c 'create extension if not exists pg_cron'; fi
$P -q -v ON_ERROR_STOP=1 -d $B -f "$M1"
$P -q -v ON_ERROR_STOP=1 -d $B -f "$M2" 2>"$AVIS"
$P -q -v ON_ERROR_STOP=1 -d $B -f "$M2" 2>>"$AVIS"
echo "== migration IMAGES-2 appliquée deux fois"
if [ -n "${AVEC_PG_CRON:-}" ]; then
  verifie "$($P -At -d $B -c "select count(*) || '|' || max(schedule) || '|' || max(command) from cron.job where jobname = 'rendu-commandes-orphelines'")" \
    "1|*/5 * * * *|select public.rendu_commandes_balayer_orphelines()" "tâche planifiée : une seule, toutes les 5 min"
else
  verifie "$(grep -c "pg_cron absent" "$AVIS")" "2" "sans pg_cron : avis affiché (à chaque application), rien planifié"
fi
rm -f "$AVIS"
$P -q -At -v ON_ERROR_STOP=1 -d $B -f "$R/tests/rendu_commandes_balayage.test.sql"
# Une « confirmation en cours » verrouille A4 pendant 6 s.
$P -q -d $B -c "begin; select id from public.rendu_commandes where cle_idempotence = 'bal-cle-a4' for update; select pg_sleep(6); commit;" >/dev/null &
VERROU=$!
sleep 2
$P -q -At -v ON_ERROR_STOP=1 -d $B -f "$R/tests/rendu_commandes_balayage_suite.test.sql"
wait $VERROU
verifie "$($P -At -d $B -c "select public.rendu_commandes_balayer_orphelines()")" "1" "A4 libérée : remboursée au passage suivant"
$P -q -v ON_ERROR_STOP=1 -d $B -f "$M2R"
$P -q -v ON_ERROR_STOP=1 -d $B -f "$M2R"
verifie "$($P -At -d $B -c "select (to_regprocedure('public.rendu_commandes_balayer_orphelines(interval, integer)') is null)::text || '|' || (select count(*) from public.rendu_commandes)")" \
  "true|4" "retour arrière appliqué deux fois : fonction retirée, commandes intactes"
if [ -n "${AVEC_PG_CRON:-}" ]; then
  verifie "$($P -At -d $B -c "select count(*) from cron.job where jobname = 'rendu-commandes-orphelines'")" "0" "tâche planifiée retirée"
fi
$P -q -c "drop database $B"
echo "IMAGES2 : OK"
