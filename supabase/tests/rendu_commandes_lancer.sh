#!/bin/bash
# IMAGES-1 — migration (deux fois), scénarios, retour arrière (deux fois) sur une base PostgreSQL 16 JETABLE.
# Exécuté le 03/12/2026 sous Linux (base « images1 » créée puis supprimée). Jamais sur Supabase.
#   bash supabase/tests/rendu_commandes_lancer.sh   (depuis la racine du dépôt ; psql et un serveur local requis)
set -e
R="$(cd "$(dirname "$0")/.." && pwd)"
P="${PSQL:-psql}"
$P -q -c 'drop database if exists images1' -c 'create database images1'
cat "$R/scripts/mc0b_bouchon/stub.sql" "$R/scripts/mc0b_bouchon/stub_fonctions.sql" | $P -q -v ON_ERROR_STOP=1 -d images1 -f -
$P -q -v ON_ERROR_STOP=1 -d images1 -f "$R/migrations/20261203120000_images1_rendu_commandes.sql"
$P -q -v ON_ERROR_STOP=1 -d images1 -f "$R/migrations/20261203120000_images1_rendu_commandes.sql"
echo "== migration appliquée deux fois"
$P -q -At -v ON_ERROR_STOP=1 -d images1 -f "$R/tests/rendu_commandes.test.sql"
if $P -q -v ON_ERROR_STOP=1 -d images1 -c "update public.rendu_commandes set regle_le = null where cle_idempotence = 'img-cle-0001'" \
   && $P -q -v ON_ERROR_STOP=1 -d images1 -f "$R/migrations_rollback/20261203120000_images1_rendu_commandes_rollback.sql" 2>/dev/null; then
  echo "ECHEC : retour arrière accepté avec une commande non réglée"; exit 1
fi
echo "== retour arrière refusé tant qu'une commande n'est pas réglée"
$P -q -v ON_ERROR_STOP=1 -d images1 -c "update public.rendu_commandes set regle_le = now()"
$P -q -v ON_ERROR_STOP=1 -d images1 -f "$R/migrations_rollback/20261203120000_images1_rendu_commandes_rollback.sql"
$P -q -v ON_ERROR_STOP=1 -d images1 -f "$R/migrations_rollback/20261203120000_images1_rendu_commandes_rollback.sql"
test -z "$($P -At -d images1 -c "select to_regclass('public.rendu_commandes')")" && echo "== retour arrière appliqué deux fois, table retirée"
$P -q -c 'drop database images1'
