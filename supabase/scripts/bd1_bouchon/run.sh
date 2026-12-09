#!/bin/bash
# BANQUE-DECLENCHEMENT-1, phase 3 — mission_module_attendre sur base JETABLE (PostgreSQL 16, utilisateur postgres).
# Jamais sur Supabase. Lancer depuis la racine du dépôt : bash supabase/scripts/bd1_bouchon/run.sh
# Base : bouchon MC-0b + complément MC-3 + agent_autonome + MC-0 + MC-0b + grille 2026-12-b (MC-3) ; puis : scénarios
# AVANT la migration (fonction absente), migration ×2, vérification, scénarios, retour arrière ×2 (schéma identique),
# re-migration.
R="$(pwd)"; S=$R/supabase; W=$(mktemp -d); chmod 755 "$W"
M=$S/migrations_a_decider/20261209120000_bd1_mission_module_attendre.sql
RB=$S/migrations_a_decider/20261209120000_bd1_mission_module_attendre.rollback.sql
V=$S/migrations_a_decider/20261209120000_bd1_mission_module_attendre.verification.sql
P="su postgres -c"
q() { $P "psql -q -At -v ON_ERROR_STOP=1 -d bd1 $*" 2>&1 | grep -v -E "^NOTICE|^$" || true; }
$P "psql -q -c 'drop database if exists bd1' -c 'create database bd1'" 2>/dev/null
cat $S/scripts/mc0b_bouchon/stub.sql $S/scripts/mc0b_bouchon/stub_fonctions.sql $S/scripts/mc0b_bouchon/stub_p0.sql > $W/bouchon.sql; chmod 644 $W/bouchon.sql
for f in $W/bouchon.sql $S/scripts/mc0b_bouchon/donnees.sql $S/scripts/mc3_bouchon/stub_mc3.sql $S/migrations/20261030_agent_autonome.sql $S/scripts/mc3_bouchon/stub_m6.sql \
         $S/migrations/20261201120000_mc0_catalogue_facturation.sql $S/migrations/20261201140000_mc0b_solde_unique.sql \
         $S/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql; do q "-f $f"; done
q "-c \"select version_grille, active from billing_catalogue_versions order by 1\""
DEVIS="-v devis_db=\"\$(cat $S/scripts/mc3_devis/devis_b_dossier_banque.json)\""
echo "== 1. AVANT la migration : fonction absente"; q "-c \"select count(*) from pg_proc where proname = 'mission_module_attendre'\""
$P "pg_dump -s -d bd1" > $W/avant.sql
echo "== 2. migration ×2"; q "-f $M"; q "-f $M"
echo "== 3. vérification"; q "-f $V"
echo "== 4. scénarios"; q "$DEVIS -f $S/scripts/bd1_scenarios.sql" | grep -E "BD1|ECHEC|ERROR"
echo "== 5. retour arrière ×2"; q "-f $RB"; q "-f $RB"
$P "pg_dump -s -d bd1" > $W/retour.sql
diff <(grep -v '^\\\(un\)\?restrict' $W/avant.sql) <(grep -v '^\\\(un\)\?restrict' $W/retour.sql) >/dev/null && [ -s $W/avant.sql ] && echo "schéma identique à l'avant" || echo "SCHÉMA DIFFÉRENT"
echo "== 6. re-migration"; q "-f $M"; q "-c \"select count(*) from pg_proc where proname = 'mission_module_attendre'\""
echo FIN_RUN
