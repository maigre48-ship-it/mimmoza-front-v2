#!/bin/bash
# RLS-PERF-1 (17/12/2026) — banc sur PostgreSQL JETABLE (jamais la production).
# Usage : createdb essai_r1 ; PGHOST=… PGPORT=… bash essai-rls-perf-1.sh
# Le socle recrée les 68 tables concernées et leurs 151 politiques à l'identique (texte relu en base le 17/12/2026) ;
# la sonde relève, pour A, B, un connecté sans identifiant et un anonyme, ce que chaque politique laisse lire,
# modifier, effacer et ajouter. Les relevés avant / après migration / après retour arrière doivent être identiques.
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
E="$M/essai"
MIG="$M/20261217140000_rls_perf_1_initplan.sql"
RB="$M/20261217140000_rls_perf_1_initplan_rollback.sql"
VER="$M/20261217140000_rls_perf_1_initplan.verification.sql"
P="psql -h ${PGHOST:-/tmp/pgr1} -p ${PGPORT:-54341} -U postgres -d ${PGDATABASE:-essai_r1} -v ON_ERROR_STOP=1 -q -X -A -t"
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
echoue(){ if $P -f "$2" >/tmp/rlsperf1_sortie 2>&1; then echo "ÉCHEC $1 : aurait dû échouer"; exit 1; else grep -q "$3" /tmp/rlsperf1_sortie && ok "$1" || { cat /tmp/rlsperf1_sortie; echo "ÉCHEC $1 : message attendu [$3]"; exit 1; }; fi; }
etat(){ $P -F' ' -f "$VER" | head -n -1 | awk '{print $1" "$2}' | tr '\n' ';'; }
A=aaaaaaaa-0000-0000-0000-00000000000a
B=bbbbbbbb-0000-0000-0000-00000000000b
sonde(){ # $1 = fichier de sortie
  : > "$1"
  for qui in "authenticated $A" "authenticated $B" "authenticated -" "anon -"; do
    set -- "$1" $qui
    if [ "$3" = "-" ]; then S="reset request.jwt.claim.sub;"; else S="set request.jwt.claim.sub = '$3';"; fi
    $P -F' ' -c "set role $2; $S select '$2 $3 ' || cle, val from public.essai_sonde()" >> "$1"
  done
}
T=$(mktemp -d)

echo "=== socle (68 tables, 151 politiques, 64 lignes générées par table)"
$P -f "$E/rls-perf-1-socle.sql"
$P -f "$E/rls-perf-1-donnees.sql"
$P -f "$E/rls-perf-1-sonde.sql"
eq "politiques recréées" "$($P -c "select count(*) from pg_policies where schemaname='public'")" "151"
eq "vérification avant" "$(etat)" "origine 125;"

echo "=== relevé des droits AVANT"
sonde "$T/avant"
eq "lignes du relevé (4 profils × 68 tables × 4 actions)" "$(wc -l < "$T/avant")" "1088"
eq "A ne voit que ses conversations" "$($P -c "set role authenticated; set request.jwt.claim.sub='$A'; select count(*) filter (where user_id = '$A') || '/' || count(*) from copilot_conversations")" "16/16"
eq "B ne voit que ses conversations" "$($P -c "set role authenticated; set request.jwt.claim.sub='$B'; select count(*) filter (where user_id = '$B') || '/' || count(*) from copilot_conversations")" "16/16"
eq "anonyme ne voit rien" "$($P -c "set role anon; reset request.jwt.claim.sub; select count(*) from copilot_conversations")" "0"
eq "plan AVANT : pas d'InitPlan" "$($P -c "set role authenticated; set request.jwt.claim.sub='$A'; explain select * from copilot_messages" | grep -c InitPlan || true)" "0"

echo "=== gardes : une politique différente du relevé → rien n'est fait"
$P -c "alter policy copilot_msg_owner_select on public.copilot_messages using ((auth.uid() = user_id) or false)"
echoue "texte modifié refusé" "$MIG" "différente du relevé"
eq "rien n'a été fait" "$(etat)" "autre 1;origine 124;"
echoue "retour arrière sans migration refusé" "$RB" "pas dans l'état"
$P -c "alter policy copilot_msg_owner_select on public.copilot_messages using (auth.uid() = user_id)"
eq "politique remise" "$(etat)" "origine 125;"

echo "=== migration"
$P -f "$MIG" > "$T/sortie_mig" 2>&1; grep -q "125 politiques réécrites" "$T/sortie_mig" && ok "migration appliquée (notice)" || { cat "$T/sortie_mig"; exit 1; }
eq "vérification après" "$(etat)" "réécrite 125;"
eq "toujours 151 politiques" "$($P -c "select count(*) from pg_policies where schemaname='public'")" "151"
eq "plus aucune alerte initplan sur le banc" "$($P -c "select count(*) from pg_policies where schemaname='public' and (coalesce(qual,'')||coalesce(with_check,'')) ~ 'auth\.uid\(\)' and replace(coalesce(qual,'')||coalesce(with_check,''), '( SELECT auth.uid() AS uid)', '') ~ 'auth\.uid\(\)'")" "0"
eq "plan APRÈS : InitPlan (auth.uid() calculé une fois)" "$($P -c "set role authenticated; set request.jwt.claim.sub='$A'; explain select * from copilot_messages" | grep -c InitPlan)" "1"
sonde "$T/apres"
if diff -q "$T/avant" "$T/apres" >/dev/null; then ok "droits identiques AVANT / APRÈS (1088 relevés)"; else diff "$T/avant" "$T/apres" | head; echo "ÉCHEC droits changés"; exit 1; fi
echoue "rejeu refusé" "$MIG" "différente du relevé"

echo "=== retour arrière"
$P -f "$RB" > "$T/sortie_rb" 2>&1; grep -q "remises au texte" "$T/sortie_rb" && ok "retour arrière appliqué (notice)" || { cat "$T/sortie_rb"; exit 1; }
eq "vérification après retour" "$(etat)" "origine 125;"
sonde "$T/retour"
if diff -q "$T/avant" "$T/retour" >/dev/null; then ok "droits identiques AVANT / RETOUR"; else diff "$T/avant" "$T/retour" | head; echo "ÉCHEC"; exit 1; fi
echoue "retour arrière rejoué refusé" "$RB" "pas dans l'état"

echo "=== fichiers ouverts sous Windows (fins de ligne CRLF)"
sed 's/$/\r/' "$MIG" > "$T/mig_crlf.sql"; sed 's/$/\r/' "$RB" > "$T/rb_crlf.sql"; sed 's/$/\r/' "$VER" > "$T/ver_crlf.sql"
eq "vérification CRLF avant" "$($P -F' ' -f "$T/ver_crlf.sql" | head -n 1 | awk '{print $1" "$2}')" "origine 125"
$P -f "$T/mig_crlf.sql" > /dev/null 2>&1 && ok "migration CRLF appliquée"
eq "vérification CRLF après" "$($P -F' ' -f "$T/ver_crlf.sql" | head -n 1 | awk '{print $1" "$2}')" "réécrite 125"
eq "vérification LF après" "$(etat)" "réécrite 125;"
sonde "$T/crlf"
if diff -q "$T/avant" "$T/crlf" >/dev/null; then ok "droits identiques AVANT / APRÈS (CRLF)"; else echo "ÉCHEC"; exit 1; fi
$P -f "$T/rb_crlf.sql" > /dev/null 2>&1 && ok "retour arrière CRLF appliqué"
eq "vérification après retour CRLF" "$(etat)" "origine 125;"

echo "=== mesure indicative (200 000 messages, utilisateur A, 5 lectures)"
$P -c "insert into public.copilot_messages (id, user_id, conversation_id) select gen_random_uuid(), case when g % 10 = 0 then '$A'::uuid else gen_random_uuid() end, gen_random_uuid() from generate_series(1, 200000) g; analyze public.copilot_messages"
mesure(){ $P -c "set role authenticated; set request.jwt.claim.sub='$A'; explain (analyze, format json) select count(*) from copilot_messages" | python3 -c "import json,sys; print(round(json.load(sys.stdin)[0]['Execution Time']))"; }
t1=$( for i in 1 2 3 4 5; do mesure; done | sort -n | sed -n 3p )
$P -f "$MIG" >/dev/null 2>&1
t2=$( for i in 1 2 3 4 5; do mesure; done | sort -n | sed -n 3p )
echo "INFO lecture de 200 000 messages : avant ${t1} ms, après ${t2} ms (médiane de 5)"
$P -f "$RB" >/dev/null 2>&1
echo "=== tout est passé"
rm -rf "$T"
