#!/bin/bash
# MISSION-CARTE-3 — exécution complète sur base JETABLE (PostgreSQL 16, utilisateur système postgres). Jamais sur Supabase.
# Exécuté le 07/12/2026 (espace de travail cloud). Lancer depuis la racine du dépôt : bash supabase/scripts/mc3_bouchon/run.sh
# Base : bouchon MC-0b + complément + agent_autonome + colonnes M6 + MC-0 + MC-0b ; puis scénarios AVANT (grille a),
# migration 2026-12-b ×2, scénarios APRÈS, retour arrière ×2 (schéma et données identiques), scénarios AVANT rejoués,
# re-migration + une mission sur b puis retour (b conservée inactive).
R="$(pwd)"; S=$R/supabase; D=$S/scripts/mc3_devis; B=$S/scripts/mc3_bouchon; W=$(mktemp -d); chmod 755 "$W"
M=$S/migrations_a_decider/20261207120000_mc3_grille_2026_12_b.sql; RB=$S/migrations_a_decider/20261207120000_mc3_grille_2026_12_b_rollback.sql
P="su postgres -c"
q() { $P "psql -q -At -v ON_ERROR_STOP=1 -d mc3 $*" 2>&1 | grep -v -E "^NOTICE|^$" || true; }
$P "psql -q -c 'drop database if exists mc3' -c 'create database mc3'" 2>/dev/null
cat $S/scripts/mc0b_bouchon/stub.sql $S/scripts/mc0b_bouchon/stub_fonctions.sql $S/scripts/mc0b_bouchon/stub_p0.sql > $W/bouchon.sql; chmod 644 $W/bouchon.sql
for f in $W/bouchon.sql $S/scripts/mc0b_bouchon/donnees.sql $B/stub_mc3.sql $S/migrations/20261030_agent_autonome.sql $B/stub_m6.sql \
         $S/migrations/20261201120000_mc0_catalogue_facturation.sql $S/migrations/20261201140000_mc0b_solde_unique.sql; do q "-f $f"; done
DUMP="pg_dump -d mc3 --data-only -t public.billing_catalogue -t public.billing_catalogue_versions -t public.credit_accounts -t public.credit_transactions -t public.agent_missions -t public.agent_mission_modules"
$P "pg_dump -s -d mc3" > $W/avant_schema.sql; $P "$DUMP" > $W/avant_donnees.sql
avant() { q "-v devis_force=\"\$(cat $D/devis_a_m17_force.json)\" -v devis_b=\"\$(cat $D/devis_b_dossier_banque.json)\" -f $S/scripts/mc3_scenarios_avant.sql" | grep -E "MC3|ECHEC|ERROR"; }
echo "== 1. scénarios AVANT (grille 2026-12-a active)"; avant
echo "== 2. migration 2026-12-b"; q "-f $M"; echo "== 3. migration rejouée"; q "-f $M"
q "-c \"select version_grille, empreinte, active from billing_catalogue_versions order by 1\""
echo "== 4. scénarios APRÈS"; q "-v devis_db=\"\$(cat $D/devis_b_dossier_banque.json)\" -v devis_br=\"\$(cat $D/devis_b_brochure.json)\" -v devis_a=\"\$(cat $S/scripts/mc0_devis/devis_faisabilite.json)\" -f $S/scripts/mc3_scenarios.sql" | grep -E "MC3|ECHEC|ERROR"
echo "== 5. retour arrière ×2"; q "-f $RB"; q "-f $RB"
$P "pg_dump -s -d mc3" > $W/retour_schema.sql; $P "$DUMP" > $W/retour_donnees.sql
diff <(grep -v '^\\\(un\)\?restrict' $W/avant_schema.sql) <(grep -v '^\\\(un\)\?restrict' $W/retour_schema.sql) >/dev/null && [ -s $W/avant_schema.sql ] && echo "schéma identique à l'avant" || echo "SCHÉMA DIFFÉRENT"
diff <(grep -v '^\\\(un\)\?restrict' $W/avant_donnees.sql) <(grep -v '^\\\(un\)\?restrict' $W/retour_donnees.sql) >/dev/null && [ -s $W/avant_donnees.sql ] && echo "données identiques (catalogue, soldes, missions)" || echo "DONNÉES DIFFÉRENTES"
echo "== 6. scénarios AVANT rejoués après retour"; avant
echo "== 7. re-migration, une mission enregistrée sur 2026-12-b, retour : 2026-12-b conservée INACTIVE"
q "-f $M"
q "-c \"insert into auth.users(id) values ('00000000-0000-4000-8000-0000000003b0'); insert into credit_accounts(user_id,current_credits) values ('00000000-0000-4000-8000-0000000003b0',2000) on conflict (user_id) do update set current_credits=2000; insert into agent_missions(id,user_id,type,objectif,statut) values ('00000000-0000-4000-8000-0000000003b1','00000000-0000-4000-8000-0000000003b0','mission_carte','x','devis');\""
$P "psql -q -At -d mc3 -v d=\"\$(cat $D/devis_b_brochure.json)\"" <<'SQL' 2>&1 | grep -v NOTICE
select set_config('role','service_role',false);
select public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-0000000003b1', jsonb_set(:'d'::jsonb,'{expire_le}',to_jsonb((now()+interval '1 hour')::text)))->>'total_jetons';
SQL
q "-f $RB"
q "-c \"select version_grille, active from billing_catalogue_versions order by 1\" -c \"select count(*) from agent_mission_modules where version_grille='2026-12-b'\""
echo FIN_RUN
