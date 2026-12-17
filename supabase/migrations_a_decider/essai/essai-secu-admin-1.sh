#!/bin/bash
# SECU-ADMIN-1 (17/12/2026) — banc sur PostgreSQL JETABLE (jamais la production).
# Usage : PGHOST=… PGPORT=… bash essai-secu-admin-1.sh   (base essai_sa recréée à chaque passage)
# 1) socle RLS-PERF-1 (68 tables, politiques d'origine) ; RLS-PERF-1 appliquée → retour arrière RÉÉCRIT (1 bloc DO)
#    → réappliquée : état de la production au 17/12/2026 après 15 h 03 ;
# 2) complément (logements_sociaux_*, sources_donnees_reference, admin_users.is_active NOT NULL) et données maîtrisées :
#    A, B (utilisateurs), C (administrateur actif), D (administrateur inactif), anonyme ;
# 3) relevé des droits (sonde : lire / modifier / effacer / ajouter, 5 profils × 11 tables) AVANT, après chaque
#    migration, après chaque retour arrière ; seules les cases voulues doivent changer.
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
E="$M/essai"
H=${PGHOST:-/tmp/pgsa}; PT=${PGPORT:-54361}; DB=${PGDATABASE:-essai_sa}
P="psql -h $H -p $PT -U postgres -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
R1="$M/20261217140000_rls_perf_1_initplan.sql"; R1RB="$M/20261217140000_rls_perf_1_initplan_rollback.sql"; R1V="$M/20261217140000_rls_perf_1_initplan.verification.sql"
S="$M/20261217150000_secu_admin_1_admin_users"; F="$M/20261217150100_factures_admin_1_regle_stricte"; D2="$M/20261217150200_rls_perf_2_doublons"
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
echoue(){ if $P -f "$2" >/tmp/secuadm_sortie 2>&1; then echo "ÉCHEC $1 : aurait dû échouer"; exit 1; else grep -q "$3" /tmp/secuadm_sortie && ok "$1" || { cat /tmp/secuadm_sortie; echo "ÉCHEC $1 : message attendu [$3]"; exit 1; }; fi; }
passe(){ $P -f "$2" > /tmp/secuadm_sortie 2>&1 && grep -q "$3" /tmp/secuadm_sortie && ok "$1" || { cat /tmp/secuadm_sortie; echo "ÉCHEC $1"; exit 1; }; }
verif(){ $P -F'|' -f "$1" | cut -d'|' -f"${2:-1-4}"; }
A=aaaaaaaa-0000-0000-0000-00000000000a; B=bbbbbbbb-0000-0000-0000-00000000000b
C=cccccccc-0000-0000-0000-00000000000c; D=dddddddd-0000-0000-0000-00000000000d
sonde(){ # $1 = fichier de sortie
  : > "$1"
  for qui in "authenticated A $A" "authenticated B $B" "authenticated C-admin-actif $C" "authenticated D-admin-inactif $D" "anon anonyme -"; do
    set -- "$1" $qui
    if [ "$4" = "-" ]; then Sx="reset request.jwt.claim.sub;"; else Sx="set request.jwt.claim.sub = '$4';"; fi
    $P -F' ' -c "set role $2; $Sx select '$3 ' || cle, val from public.essai_sonde()" >> "$1"
  done
}
T=$(mktemp -d)
psql -h $H -p $PT -U postgres -d postgres -q -X -c "drop database if exists $DB" -c "create database $DB"

echo "=== socle RLS-PERF-1 (politiques d'origine)"
$P -f "$E/rls-perf-1-socle.sql"
eq "vérification RLS-PERF-1 (1 seule requête) avant" "$(verif "$R1V" 1-2 | tr '\n' ';')" "origine|125;"
$P -f "$R1" > /dev/null 2>&1 && ok "RLS-PERF-1 appliquée"
eq "vérification RLS-PERF-1 après" "$(verif "$R1V" 1-2 | tr '\n' ';')" "réécrite|125;"
echo "=== lot 1 : retour arrière RLS-PERF-1 réécrit en UN bloc DO"
eq "le retour arrière ne crée aucune table temporaire" "$(grep -ci 'create temp' "$R1RB" || true)" "0"
eq "le retour arrière est un seul bloc DO" "$(grep -c '^do \$do\$$' "$R1RB")" "1"
passe "retour arrière RLS-PERF-1 appliqué (notice)" "$R1RB" "125 politiques remises au texte"
eq "vérification après retour" "$(verif "$R1V" 1-2 | tr '\n' ';')" "origine|125;"
echoue "retour arrière rejoué refusé" "$R1RB" "pas dans l'état"
sed 's/$/\r/' "$R1RB" > "$T/r1rb_crlf.sql"
$P -f "$R1" > /dev/null 2>&1 && ok "RLS-PERF-1 réappliquée"
passe "retour arrière CRLF (Windows) appliqué" "$T/r1rb_crlf.sql" "125 politiques remises"
$P -f "$R1" > /dev/null 2>&1 && ok "RLS-PERF-1 réappliquée (état de la production)"
eq "vérification" "$(verif "$R1V" 1-2 | tr '\n' ';')" "réécrite|125;"

echo "=== complément du socle + données (A, B, C admin actif, D admin inactif, anonyme)"
$P -f "$E/secu-admin-1-socle.sql"
$P -f "$E/secu-admin-1-donnees.sql"
$P -f "$E/rls-perf-1-sonde.sql"
N0=$($P -c "select count(*) from pg_policies where schemaname='public'")
eq "politiques du banc" "$N0" "159"
eq "vérification SECU-ADMIN-1 avant" "$(verif "$S.verification.sql" 1-4)" "AVANT (non appliquée)|13|5|t"
eq "vérification FACTURES-ADMIN-1 avant" "$(verif "$F.verification.sql" 1-3)" "AVANT (non appliquée)|12|16"
eq "vérification RLS-PERF-2 avant" "$(verif "$D2.verification.sql" 1-3)" "AVANT (non appliquée)|16|15"

echo "=== relevé des droits AVANT"
sonde "$T/avant"
eq "lignes du relevé (5 profils × 11 tables × 4 actions)" "$(wc -l < "$T/avant")" "220"
cp "$T/avant" /tmp/secuadm_avant.txt

echo "=== gardes : retours arrière refusés tant que la migration n'est pas passée"
echoue "retour SECU-ADMIN-1 sans migration refusé" "$S"_rollback.sql "différentes du relevé"
echoue "retour FACTURES-ADMIN-1 sans migration refusé" "$F"_rollback.sql "différentes du relevé"
echoue "retour RLS-PERF-2 sans migration refusé" "$D2"_rollback.sql "différentes du relevé"
$P -c "alter policy \"admin_users_no_delete\" on public.admin_users using (1 = 0)"
echoue "SECU-ADMIN-1 : politique modifiée → refusée" "$S.sql" "différentes du relevé"
eq "rien n'a été fait" "$($P -c "select count(*) from pg_policies where schemaname='public'")" "$N0"
$P -c "alter policy \"admin_users_no_delete\" on public.admin_users using (false)"

echo "=== migration 1 : SECU-ADMIN-1"
passe "SECU-ADMIN-1 appliquée (notice)" "$S.sql" "13 politiques → 1"
grep -o "Alertes.*" /tmp/secuadm_sortie
eq "vérification SECU-ADMIN-1 après" "$(verif "$S.verification.sql" 1-4)" "APRÈS (appliquée)|1|0|f"
echoue "SECU-ADMIN-1 rejouée refusée" "$S.sql" "différentes du relevé"
sonde "$T/s1"; diff "$T/avant" "$T/s1" > "$T/d_s1" || true; cp "$T/s1" /tmp/secuadm_s1.txt; cp "$T/d_s1" /tmp/secuadm_d_s1.txt
eq "cases changées : seulement admin_users modifier / effacer / ajouter" "$(grep '^[<>]' "$T/d_s1" | grep -vc ' admin_users \(modifier\|effacer\|ajouter\) ' || true)" "0"
eq "lecture de admin_users inchangée pour les 5 profils" "$(grep '^[<>]' "$T/d_s1" | grep -c ' admin_users lire ' || true)" "0"
eq "C (admin actif) ne peut plus modifier / effacer / ajouter dans admin_users" "$(grep '^C-admin-actif admin_users \(modifier\|effacer\|ajouter\)' "$T/s1" | awk '{print $3" "$4}' | tr '\n' ';')" "modifier erreur;effacer erreur;ajouter 0;"

echo "=== migration 2 : FACTURES-ADMIN-1"
passe "FACTURES-ADMIN-1 appliquée (notice)" "$F.sql" "admin full"
grep -o "Alertes.*" /tmp/secuadm_sortie
eq "vérification FACTURES-ADMIN-1 après" "$(verif "$F.verification.sql" 1-3)" "APRÈS (appliquée)|8|4"
echoue "FACTURES-ADMIN-1 rejouée refusée" "$F.sql" "différentes du relevé"
sonde "$T/f1"; cp "$T/f1" /tmp/secuadm_f1.txt
if diff -q "$T/s1" "$T/f1" >/dev/null; then ok "droits identiques (factures / devis : aucune case ne change)"; else diff "$T/s1" "$T/f1"; echo "ÉCHEC"; exit 1; fi
eq "D (admin inactif) : seulement SA facture et SON devis, comme client (avant comme après)" "$(grep '^D-admin-inactif \(invoices\|quotes\) lire' "$T/f1" | awk '{print $4}' | tr '\n' ';')" "1;1;"
eq "C (admin actif) : lit et modifie toutes les factures / devis" "$(grep '^C-admin-actif \(invoices\|quotes\) \(lire\|modifier\)' "$T/f1" | awk '{print $4}' | tr '\n' ';')" "4;4;4;4;"

echo "=== migration 3 : RLS-PERF-2"
passe "RLS-PERF-2 appliquée (notice)" "$D2.sql" "6 politiques en double"
grep -o "Alertes.*" /tmp/secuadm_sortie
eq "vérification RLS-PERF-2 après" "$(verif "$D2.verification.sql" 1-3)" "APRÈS (appliquée)|10|4"
echoue "RLS-PERF-2 rejouée refusée" "$D2.sql" "différentes du relevé"
sonde "$T/p2"; cp "$T/p2" /tmp/secuadm_p2.txt
if diff -q "$T/f1" "$T/p2" >/dev/null; then ok "droits identiques (doublons : aucune case ne change)"; else diff "$T/f1" "$T/p2"; echo "ÉCHEC"; exit 1; fi
eq "politiques du banc après les trois" "$($P -c "select count(*) from pg_policies where schemaname='public'")" "$((N0 - 22))"
eq "vérification RLS-PERF-1 après les trois (absente = supprimée, attendu)" "$(verif "$R1V" 1-2 | tr '\n' ';')" "absente|10;réécrite|115;"

echo "=== retours arrière, ordre inverse"
passe "retour RLS-PERF-2" "$D2"_rollback.sql "remises"
sonde "$T/r3"; diff -q "$T/f1" "$T/r3" >/dev/null && ok "droits = après factures" || { echo ÉCHEC; exit 1; }
eq "vérification RLS-PERF-2" "$(verif "$D2.verification.sql" 1-3)" "AVANT (non appliquée)|16|15"
passe "retour FACTURES-ADMIN-1" "$F"_rollback.sql "remises"
eq "vérification FACTURES-ADMIN-1" "$(verif "$F.verification.sql" 1-3)" "AVANT (non appliquée)|12|16"
passe "retour SECU-ADMIN-1" "$S"_rollback.sql "remis"
eq "vérification SECU-ADMIN-1" "$(verif "$S.verification.sql" 1-4)" "AVANT (non appliquée)|13|5|t"
sonde "$T/retour"
if diff -q "$T/avant" "$T/retour" >/dev/null; then ok "droits identiques AVANT / après les 3 retours (220 relevés)"; else diff "$T/avant" "$T/retour" | head; echo "ÉCHEC"; exit 1; fi
eq "politiques du banc" "$($P -c "select count(*) from pg_policies where schemaname='public'")" "$N0"
eq "droits de table admin_users revenus" "$($P -c "select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_schema='public' and table_name='admin_users' and grantee='authenticated'")" "DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE"
echoue "retour SECU-ADMIN-1 rejoué refusé" "$S"_rollback.sql "différentes du relevé"
passe "RLS-PERF-1 retour possible après les 3 retours" "$R1RB" "125 politiques remises"
$P -f "$R1" > /dev/null 2>&1 && ok "RLS-PERF-1 réappliquée"

echo "=== fichiers ouverts sous Windows (fins de ligne CRLF), les trois migrations puis retours"
for f in "$S" "$F" "$D2"; do
  sed 's/$/\r/' "$f.sql" > "$T/m.sql"; sed 's/$/\r/' "${f}_rollback.sql" > "$T/rb.sql"; sed 's/$/\r/' "$f.verification.sql" > "$T/v.sql"
  $P -f "$T/m.sql" > /dev/null 2>&1 && ok "$(basename "$f") CRLF appliquée"
  eq "vérification CRLF" "$(verif "$T/v.sql" 1)" "APRÈS (appliquée)"
done
sonde "$T/crlf"; diff -q "$T/p2" "$T/crlf" >/dev/null && ok "droits CRLF = droits LF" || { echo ÉCHEC; exit 1; }
for f in "$D2" "$F" "$S"; do sed 's/$/\r/' "${f}_rollback.sql" > "$T/rb.sql"; $P -f "$T/rb.sql" > /dev/null 2>&1 && ok "$(basename "$f") retour CRLF"; done
sonde "$T/crlf2"; diff -q "$T/avant" "$T/crlf2" >/dev/null && ok "droits revenus (CRLF)" || { echo ÉCHEC; exit 1; }

echo "=== garde des droits de table, et sonde intégrée : un droit inattendu → tout est annulé"
$P -c "revoke insert on public.admin_users from anon"
echoue "SECU-ADMIN-1 refusée si les droits de table diffèrent du relevé" "$S.sql" "droits INSERT"
$P -c "grant insert on public.admin_users to anon"
$P -c "create or replace function public.is_current_user_admin() returns boolean language sql stable security definer set search_path to 'public' as \$x\$ select false \$x\$"
echoue "SECU-ADMIN-1 annulée si un administrateur actif ne lit plus toute la table (sonde)" "$S.sql" "droits effectifs inattendus"
eq "rien n'a été fait" "$($P -c "select count(*) from pg_policies where schemaname='public'")" "$N0"
eq "droits d'écriture toujours là (tout annulé)" "$($P -c "select has_table_privilege('authenticated','public.admin_users','INSERT')")" "t"
echoue "FACTURES-ADMIN-1 refusée si is_current_user_admin() a changé" "$F.sql" "is_current_user_admin() a changé"
$P -c "create or replace function public.is_current_user_admin() returns boolean language sql stable security definer set search_path to 'public' as \$x\$
  select exists (
    select 1
    from public.admin_users a
    where a.user_id = auth.uid()
      and a.is_active = true
  );
\$x\$"
passe "SECU-ADMIN-1 passe de nouveau (fonction remise)" "$S.sql" "13 politiques → 1"
echo "=== tout est passé"
rm -rf "$T"
