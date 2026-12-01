#!/bin/bash
# Exécution complète MC-0b sur base jetable : bouchon, données, migration x2, scénarios, vérification, retour arrière.
set -e
# Copier dans un même dossier : bouchon (stub*.sql, donnees.sql), migration, retour arrière, mc0b_scenarios.sql, mc0b_verification.sql.
# Exécuté le 01/12/2026 sous Linux (PostgreSQL 16 jetable, utilisateur système postgres). Jamais sur Supabase.
D="$(cd "$(dirname "$0")" && pwd)"; cd "$D"
P="su postgres -c"
$P "psql -q -c 'drop database if exists mc0b' -c 'create database mc0b'" 2>/dev/null
cat stub.sql stub_fonctions.sql stub_p0.sql > bouchon.sql
$P "psql -q -v ON_ERROR_STOP=1 -d mc0b -f $D/bouchon.sql"
$P "psql -q -v ON_ERROR_STOP=1 -d mc0b -f $D/donnees.sql"
$P "pg_dump -s -d mc0b" > avant.sql
$P "psql -At -d mc0b -c \"select md5(string_agg(user_id||':'||current_credits, ',' order by user_id)) from credit_accounts\"" > soldes_avant.txt
$P "psql -At -d mc0b -c \"select md5(string_agg(user_id||':'||token_balance, ',' order by user_id)) from billing_profiles\"" > tb_avant.txt
echo "== verification AVANT migration"; $P "psql -q -At -d mc0b -f $D/mc0b_verification.sql" | grep -c ECHEC || true
$P "psql -q -v ON_ERROR_STOP=1 -d mc0b -f $D/20261201140000_mc0b_solde_unique.sql" 2>&1 | grep -v NOTICE || true
echo "== migration 1 OK"
$P "psql -q -v ON_ERROR_STOP=1 -d mc0b -f $D/20261201140000_mc0b_solde_unique.sql" 2>&1 | grep -v NOTICE || true
echo "== migration 2 (rejouée) OK"
$P "psql -At -d mc0b -c \"select md5(string_agg(user_id||':'||current_credits, ',' order by user_id)) from credit_accounts\"" > soldes_apres.txt
$P "psql -At -d mc0b -c \"select md5(string_agg(user_id||':'||token_balance, ',' order by user_id)) from billing_profiles\"" > tb_apres.txt
cmp soldes_avant.txt soldes_apres.txt && echo "== soldes credit_accounts identiques après migration"
cmp tb_avant.txt tb_apres.txt && echo "== token_balance identiques après migration"
echo "== scenarios"; $P "psql -q -At -v ON_ERROR_STOP=1 -d mc0b -f $D/mc0b_scenarios.sql" 2>&1 | grep -E "MC0B|ECHEC|ERROR"
echo "== verification APRES migration"; $P "psql -q -At -d mc0b -f $D/mc0b_verification.sql" > verif_apres.txt; cat verif_apres.txt
$P "psql -q -v ON_ERROR_STOP=1 -d mc0b -f $D/20261201140000_mc0b_solde_unique_rollback.sql" 2>&1 | grep -v NOTICE || true
echo "== retour arriere OK"
$P "psql -q -v ON_ERROR_STOP=1 -d mc0b -f $D/20261201140000_mc0b_solde_unique_rollback.sql" 2>&1 | grep -v NOTICE || true
echo "== retour arriere rejoue OK"
$P "pg_dump -s -d mc0b" > retour.sql
diff <(grep -v '^\\\(un\)\?restrict' avant.sql | sort) <(grep -v '^\\\(un\)\?restrict' retour.sql | sort) && echo "== schema identique a l'avant (lignes triees)"
$P "psql -At -d mc0b -c \"select md5(string_agg(user_id||':'||current_credits, ',' order by user_id)) from credit_accounts\"" > soldes_retour.txt
cmp soldes_avant.txt soldes_retour.txt && echo "== soldes identiques apres retour arriere"
echo FIN_RUN
