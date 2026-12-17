#!/bin/bash
# ANALYSE-RAPIDE-SERVEUR-1 (18/12/2026) — banc sur PostgreSQL JETABLE (jamais la production).
# Usage : PGHOST=… PGPORT=… bash essai-analyse-rapide-serveur-1.sh   (base essai_ars1 recréée à chaque passage)
# Les migrations sont jouées avec `prod_postgres` (non superutilisateur, propriétaire des objets, comme `postgres`
# chez Supabase). « Navigateur » = rôle authenticated + request.jwt.claim.sub ; « serveur » = rôle service_role.
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
E="$M/essai"
H=${PGHOST:-/tmp/pgars1}; PT=${PGPORT:-54391}; DB=${PGDATABASE:-essai_ars1}
P="psql -h $H -p $PT -U postgres -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
PP="psql -h $H -p $PT -U prod_postgres -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
M1="$M/20261218110000_analyse_rapide_serveur_1_cloture"
M2="$M/20261218110100_analyse_rapide_serveur_2_fermer_remboursement"
A=aaaaaaaa-0000-0000-0000-00000000000a; B=bbbbbbbb-0000-0000-0000-00000000000b
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
echoue(){ if $PP -f "$2" >/tmp/ars1_sortie 2>&1; then echo "ÉCHEC $1 : aurait dû échouer"; exit 1; else grep -q "$3" /tmp/ars1_sortie && ok "$1" || { cat /tmp/ars1_sortie; echo "ÉCHEC $1 : message attendu [$3]"; exit 1; }; fi; }
passe(){ $PP -f "$2" > /tmp/ars1_sortie 2>&1 && grep -q "$3" /tmp/ars1_sortie && ok "$1" || { cat /tmp/ars1_sortie; echo "ÉCHEC $1"; exit 1; }; }
verif(){ $P -F'|' -f "$1"; }
# navigateur <uuid> <sql> : exécute en rôle authenticated pour ce compte ; erreurs renvoyées en texte « ERREUR:<code> »
navigateur(){ $P -c "set role authenticated; set request.jwt.claim.sub = '$1'; $2" 2>&1 | sed -n 's/.*permission denied.*/ERREUR:42501/p;t;p' | tail -1; }
serveur(){ $P -c "set role service_role; reset request.jwt.claim.sub; $1"; }
quota(){ $P -c "select coalesce(sum(nb),0) from public.free_quick_analysis_usage where user_id = '$1'"; }
solde(){ $P -c "select current_credits from public.credit_accounts where user_id = '$1'"; }
ticket_gratuit(){ navigateur "$1" "select public.consume_free_quick_analysis() ->> 'ticket'"; }
ticket_jetons(){ navigateur "$1" "select public.debit_quick_analysis('essai') ->> 'ticket'"; }
remise_a_zero(){ $P -c "delete from public.quick_analysis_tickets; delete from public.free_quick_analysis_usage; delete from public.credit_transactions; update public.credit_accounts set current_credits = 100"; }

psql -h $H -p $PT -U postgres -d postgres -q -X -c "drop database if exists $DB" -c "create database $DB"
echo "=== socle (état de la production au 17/12/2026)"
$P -f "$E/analyse-rapide-serveur-1-socle.sql"
eq "prod_postgres non superutilisateur, propriétaire des tickets" "$($P -c "select rolsuper::text || ' ' || (select pg_get_userbyid(relowner) from pg_class where oid='public.quick_analysis_tickets'::regclass) from pg_roles where rolname='prod_postgres'")" "false prod_postgres"

echo "=== vérifications AVANT (mêmes résultats qu'en production le 17/12/2026)"
eq "1 AVANT" "$(verif "$M1.verification.sql")" "AVANT (non appliquée)|f|f|f|f|f"
eq "2 AVANT" "$(verif "$M2.verification.sql")" "AVANT (non appliquée)|t|f|t|f"

echo "=== FAILLE reproduite : le navigateur se rembourse une analyse RÉUSSIE"
T=$(ticket_gratuit $A); eq "quota consommé" "$(quota $A)" "1"
eq "navigateur appelle refund_quick_analysis après une analyse réussie" "$(navigateur $A "select public.refund_quick_analysis('$T') ->> 'rembourse'")" "true"
eq "quota rendu : analyse gratuite obtenue" "$(quota $A)" "0"
remise_a_zero

echo "=== gardes"
echoue "2 avant 1 → refusée" "$M2.sql" "appliquez d'abord la migration 1/2"
echoue "retour 1 sans migration" "${M1}_rollback.sql" "absente"
echoue "retour 2 sans migration" "${M2}_rollback.sql" "déjà exécutable par authenticated"
eq "rien n'a changé" "$(verif "$M1.verification.sql")|$(verif "$M2.verification.sql")" "AVANT (non appliquée)|f|f|f|f|f|AVANT (non appliquée)|t|f|t|f"

echo "=== migration 1 : cloturer_analyse_rapide_serveur (jouée par prod_postgres)"
passe "1 appliquée (notice)" "$M1.sql" "cloturer_analyse_rapide_serveur créée"
eq "1 APRÈS" "$(verif "$M1.verification.sql")" "APRÈS (appliquée)|t|t|f|f|t"
eq "2 encore AVANT (variante « 1 appliquée »)" "$(verif "$M2.verification.sql")" "AVANT (non appliquée)|t|f|t|t"
echoue "1 rejouée refusée" "$M1.sql" "existe déjà"
eq "navigateur ne peut PAS appeler cloturer_analyse_rapide_serveur" "$(navigateur $A "select public.cloturer_analyse_rapide_serveur(gen_random_uuid(), '$A', false)")" "ERREUR:42501"
eq "anon ne peut PAS l'appeler" "$($P -c "set role anon; select public.cloturer_analyse_rapide_serveur(gen_random_uuid(), '$A', false)" 2>&1 | grep -c 'permission denied')" "1"
# serveur : échec constaté → remboursement (quota gratuit)
T=$(ticket_gratuit $A); eq "quota consommé" "$(quota $A)" "1"
eq "serveur : ticket d'un AUTRE compte → TICKET_INCONNU" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$B', false) ->> 'raison'")" "TICKET_INCONNU"
eq "serveur : échec → remboursé" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', false)::text")" '{"raison": null, "statut": "rembourse", "rembourse": true}'
eq "quota rendu" "$(quota $A)" "0"
eq "serveur : 2e clôture → DEJA_CLOS" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', false) ->> 'raison'")" "DEJA_CLOS"
# serveur : échec constaté → remboursement (jetons)
T=$(ticket_jetons $A); eq "10 jetons débités" "$(solde $A)" "90"
eq "serveur : échec → jetons recrédités" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', false) ->> 'rembourse'")" "true"
eq "solde rendu + ligne quick_analysis_refund" "$(solde $A) $($P -c "select count(*) from public.credit_transactions where user_id='$A' and type='quick_analysis_refund' and amount=10")" "100 1"
# serveur : réussite → ticket clos, plus aucun remboursement possible (ni serveur ni navigateur)
T=$(ticket_gratuit $A)
eq "serveur : réussite → termine" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', true) ->> 'statut'")" "termine"
eq "puis serveur échec → DEJA_CLOS" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', false) ->> 'raison'")" "DEJA_CLOS"
eq "puis navigateur refund → DEJA_CLOS" "$(navigateur $A "select public.refund_quick_analysis('$T') ->> 'raison'")" "DEJA_CLOS"
eq "quota non rendu (analyse réussie payée)" "$(quota $A)" "1"
# délai de 15 minutes et plafond 10 / 24 h : mêmes règles que refund_quick_analysis
T=$(ticket_gratuit $A); $P -c "update public.quick_analysis_tickets set created_at = now() - interval '16 minutes' where id = '$T'"
eq "serveur : ticket de plus de 15 min → DELAI_DEPASSE" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', false) ->> 'raison'")" "DELAI_DEPASSE"
eq "… mais une réussite tardive se clôt" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', true) ->> 'statut'")" "termine"
$P -c "insert into public.quick_analysis_tickets (user_id, source, statut, closed_at) select '$B', 'admin', 'rembourse', now() from generate_series(1,10)"
T=$(ticket_gratuit $B)
eq "serveur : 11e remboursement en 24 h → TROP_DE_REMBOURSEMENTS" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$B', false) ->> 'raison'")" "TROP_DE_REMBOURSEMENTS"
eq "paramètres vides → PARAMETRES" "$(serveur "select public.cloturer_analyse_rapide_serveur(null, '$A', false) ->> 'raison'")" "PARAMETRES"
remise_a_zero
# entre la migration 1 et la migration 2, l'ancien site (navigateur) rembourse toujours : aucune coupure
T=$(ticket_gratuit $A)
eq "ancien site entre 1 et 2 : remboursement navigateur toujours possible" "$(navigateur $A "select public.refund_quick_analysis('$T') ->> 'rembourse'")" "true"
remise_a_zero

echo "=== migration 2 : refund_quick_analysis fermée au navigateur"
passe "2 appliquée (notice)" "$M2.sql" "fermée au navigateur"
eq "2 APRÈS" "$(verif "$M2.verification.sql")" "APRÈS (appliquée)|f|f|t|t"
echoue "2 rejouée refusée" "$M2.sql" "déjà plus EXECUTE"
echoue "retour 1 refusé tant que 2 est appliquée" "${M1}_rollback.sql" "faites d'abord son retour arrière"
T=$(ticket_gratuit $A)
eq "PREUVE : appel navigateur au remboursement REFUSÉ (42501)" "$(navigateur $A "select public.refund_quick_analysis('$T')")" "ERREUR:42501"
eq "le ticket reste en cours, le quota reste consommé" "$($P -c "select statut from public.quick_analysis_tickets where id='$T'") $(quota $A)" "en_cours 1"
eq "le serveur, lui, rembourse un échec constaté" "$(serveur "select public.cloturer_analyse_rapide_serveur('$T', '$A', false) ->> 'rembourse'") $(quota $A)" "true 0"
eq "le navigateur réserve toujours (gratuit)" "$(navigateur $A "select public.consume_free_quick_analysis() ->> 'accorde'")" "true"
eq "le navigateur réserve toujours (jetons)" "$(navigateur $A "select (public.debit_quick_analysis('x') ->> 'montant')")" "10"
eq "anon refusé sur le remboursement" "$($P -c "set role anon; select public.refund_quick_analysis(gen_random_uuid())" 2>&1 | grep -c 'permission denied')" "1"
remise_a_zero

echo "=== retours arrière (ordre inverse)"
passe "retour 2" "${M2}_rollback.sql" "EXECUTE rendu à authenticated"
eq "2 de nouveau AVANT (1 appliquée)" "$(verif "$M2.verification.sql")" "AVANT (non appliquée)|t|f|t|t"
T=$(ticket_gratuit $A)
eq "navigateur rembourse de nouveau" "$(navigateur $A "select public.refund_quick_analysis('$T') ->> 'rembourse'")" "true"
passe "retour 1" "${M1}_rollback.sql" "supprimée"
eq "1 de nouveau AVANT" "$(verif "$M1.verification.sql")" "AVANT (non appliquée)|f|f|f|f|f"
eq "2 de nouveau AVANT (production)" "$(verif "$M2.verification.sql")" "AVANT (non appliquée)|t|f|t|f"
remise_a_zero

echo "=== fichiers CRLF (Windows / éditeur SQL)"
C=$(mktemp -d)
for f in "$M1.sql" "$M2.sql" "${M2}_rollback.sql" "${M1}_rollback.sql"; do sed 's/$/\r/' "$f" > "$C/$(basename "$f")"; done
passe "1 CRLF" "$C/$(basename "$M1").sql" "créée"
passe "2 CRLF" "$C/$(basename "$M2").sql" "fermée au navigateur"
eq "APRÈS en CRLF" "$(verif "$M1.verification.sql")|$(verif "$M2.verification.sql")" "APRÈS (appliquée)|t|t|f|f|t|APRÈS (appliquée)|f|f|t|t"
T=$(ticket_gratuit $A)
eq "CRLF : navigateur refusé" "$(navigateur $A "select public.refund_quick_analysis('$T')")" "ERREUR:42501"
passe "retour 2 CRLF" "$C/$(basename "$M2")_rollback.sql" "rendu"
passe "retour 1 CRLF" "$C/$(basename "$M1")_rollback.sql" "supprimée"
eq "retour complet" "$(verif "$M1.verification.sql")|$(verif "$M2.verification.sql")" "AVANT (non appliquée)|f|f|f|f|f|AVANT (non appliquée)|t|f|t|f"

echo "=== sonde intégrée : si service_role ne peut pas exécuter, la migration 1 est annulée en entier"
# service_role privé de USAGE sur public : la sonde (appel en service_role) échoue → tout est annulé.
$P -c "revoke usage on schema public from public, service_role"
echoue "1 annulée (service_role ne peut pas appeler)" "$M1.sql" "Tout est annulé"
eq "rien d'écrit" "$(verif "$M1.verification.sql")" "AVANT (non appliquée)|f|f|f|f|f"
$P -c "grant usage on schema public to public, service_role"

echo "TOUT EST PASSÉ"
