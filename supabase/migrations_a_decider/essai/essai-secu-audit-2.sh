#!/bin/bash
# SECU-AUDIT-2 (17/12/2026) — banc sur PostgreSQL JETABLE (jamais la production).
# Usage : PGHOST=… PGPORT=… bash essai-secu-audit-2.sh   (base essai_sa2 recréée à chaque passage)
# 1) état de la production pour les tables touchées : socle RLS-PERF-1 + RLS-PERF-1 + SECU-ADMIN-1 + FACTURES-ADMIN-1
#    + RLS-PERF-2 (toutes appliquées en production le 17/12/2026), puis secu-audit-2-socle.sql ;
# 2) relevé des droits (sonde essai_sonde_sa2 : 5 profils × 18 actions) AVANT, après chaque migration, après chaque
#    retour ; seules les cases voulues doivent changer ;
# 3) la migration 1 (spatial_ref_sys) est jouée avec `prod_postgres`, rôle NON superutilisateur, non propriétaire de
#    la table (comme `postgres` chez Supabase) ; les autres avec le propriétaire des tables.
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
E="$M/essai"
H=${PGHOST:-/tmp/pgsaud2}; PT=${PGPORT:-54371}; DB=${PGDATABASE:-essai_sa2}
P="psql -h $H -p $PT -U postgres -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
PP="psql -h $H -p $PT -U prod_postgres -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
R1="$M/20261217140000_rls_perf_1_initplan.sql"
S="$M/20261217150000_secu_admin_1_admin_users"; F="$M/20261217150100_factures_admin_1_regle_stricte"; D2="$M/20261217150200_rls_perf_2_doublons"
M1="$M/20261218090000_secu_audit_2_spatial_ref_sys"; M2="$M/20261218090100_secu_audit_2_anon_ecritures"
M3="$M/20261218090200_secu_audit_2_dvf_anon"; M4="$M/20261218090300_rls_perf_3_fusion_lecture"
ok(){ echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
echoue(){ local Q="${4:-$P}"; if $Q -f "$2" >/tmp/sa2_sortie 2>&1; then echo "ÉCHEC $1 : aurait dû échouer"; exit 1; else grep -q "$3" /tmp/sa2_sortie && ok "$1" || { cat /tmp/sa2_sortie; echo "ÉCHEC $1 : message attendu [$3]"; exit 1; }; fi; }
passe(){ local Q="${4:-$P}"; $Q -f "$2" > /tmp/sa2_sortie 2>&1 && grep -q "$3" /tmp/sa2_sortie && ok "$1" || { cat /tmp/sa2_sortie; echo "ÉCHEC $1"; exit 1; }; }
verif(){ $P -F'|' -f "$1" | cut -d'|' -f"${2:-1-6}"; }
A=aaaaaaaa-0000-0000-0000-00000000000a; B=bbbbbbbb-0000-0000-0000-00000000000b
C=cccccccc-0000-0000-0000-00000000000c
sonde(){ # $1 = fichier de sortie
  : > "$1"
  for qui in "authenticated A $A" "authenticated B $B" "authenticated C-admin $C" "anon anonyme -" "service_role service -"; do
    set -- "$1" $qui
    if [ "$4" = "-" ]; then Sx="reset request.jwt.claim.sub;"; else Sx="set request.jwt.claim.sub = '$4';"; fi
    $P -F' ' -c "set role $2; $Sx select '$3 ' || cle, val from public.essai_sonde_sa2()" >> "$1"
  done
}
cases(){ diff "$1" "$2" | grep '^>' | sed 's/^> //' | sort | tr '\n' ';'; }
T=$(mktemp -d)
psql -h $H -p $PT -U postgres -d postgres -q -X -c "drop database if exists $DB" -c "create database $DB"
psql -h $H -p $PT -U postgres -d postgres -q -X -c "do \$\$ begin create role prod_postgres login; exception when duplicate_object then null; end \$\$" 2>/dev/null || true

echo "=== état de la production (17/12/2026) pour les tables touchées"
$P -f "$E/rls-perf-1-socle.sql"
$P -f "$R1" > /dev/null 2>&1 && ok "RLS-PERF-1 appliquée"
$P -f "$E/secu-admin-1-socle.sql"; $P -f "$E/secu-admin-1-donnees.sql"
for f in "$S" "$F" "$D2"; do $P -f "$f.sql" > /dev/null 2>&1 && ok "$(basename "$f") appliquée"; done
$P -f "$E/secu-audit-2-socle.sql"
eq "prod_postgres n'est pas superutilisateur ni propriétaire de spatial_ref_sys" \
   "$($P -c "select rolsuper::text || ' ' || (select pg_get_userbyid(relowner) from pg_class where oid='public.spatial_ref_sys'::regclass) from pg_roles where rolname='prod_postgres'")" "false supabase_admin"

echo "=== vérifications AVANT (mêmes résultats qu'en production le 17/12/2026)"
eq "1 spatial_ref_sys" "$(verif "$M1.verification.sql" 1-5)" "AVANT (non appliquée)|0|f|t|t"
eq "2 anon écritures" "$(verif "$M2.verification.sql")" "AVANT (non appliquée)|9|1|t|t|2"
eq "3 dvf anon" "$(verif "$M3.verification.sql" 1-5)" "AVANT (non appliquée)|4|4|4|3"
eq "4 RLS-PERF-3" "$(verif "$M4.verification.sql" 1-4)" "AVANT (non appliquée)|6|0|13"

echo "=== relevé des droits AVANT"
sonde "$T/avant"; cp "$T/avant" /tmp/sa2_avant.txt
eq "lignes du relevé (5 profils × 18 actions)" "$(wc -l < "$T/avant")" "90"
eq "FAILLE : anonyme peut modifier / effacer / ajouter / vider spatial_ref_sys" "$(grep '^anonyme srs \(modifier\|effacer\|ajouter\|vider\)' "$T/avant" | awk '{print $4}' | tr '\n' ';')" "1;1;ok;ok;"
eq "FAILLE : anonyme peut ajouter dans sourcing_items et analyses" "$(grep '^anonyme \(sourcing\|analyses\) ajouter-sans-proprio' "$T/avant" | awk '{print $4}' | tr '\n' ';')" "ok;ok;"

echo "=== gardes : retours arrière refusés avant migration"
echoue "retour 1 sans migration" "${M1}_rollback.sql" "absente"
echoue "retour 2 sans migration" "${M2}_rollback.sql" "différentes"
echoue "retour 3 sans migration" "${M3}_rollback.sql" "déjà exécutable par anon"
echoue "retour 4 sans migration" "${M4}_rollback.sql" "pas dans l'état"
$P -c "alter policy \"Users can view their own items\" on public.sourcing_items using (true)"
echoue "2 : politique modifiée → refusée" "$M2.sql" "différentes du relevé"
$P -c "alter policy \"Users can view their own items\" on public.sourcing_items using (user_id = (select auth.uid()))"
$P -c "alter policy usage_couts_select_admin on public.usage_couts using (true)"
echoue "4 : politique modifiée → refusée" "$M4.sql" "différentes du relevé"
$P -c "alter policy usage_couts_select_admin on public.usage_couts using ((select is_current_user_admin()))"
$P -c "revoke truncate on public.spatial_ref_sys from public" 2>/dev/null || true
psql -h $H -p $PT -U postgres -d $DB -q -X -c "set role supabase_admin; revoke trigger on public.spatial_ref_sys from prod_postgres, anon, authenticated, service_role"
echoue "1 : sans droit TRIGGER → refusée" "$M1.sql" "droit TRIGGER" "$PP"
psql -h $H -p $PT -U postgres -d $DB -q -X -c "set role supabase_admin; grant trigger on public.spatial_ref_sys to prod_postgres, anon, authenticated, service_role"
sonde "$T/avant2"; diff -q "$T/avant" "$T/avant2" >/dev/null && ok "gardes : rien n'a changé" || { diff "$T/avant" "$T/avant2"; echo ÉCHEC; exit 1; }

echo "=== migration 1 : spatial_ref_sys (jouée par prod_postgres, non superutilisateur, non propriétaire)"
passe "1 appliquée (notice)" "$M1.sql" "lecture seule pour anon et authenticated" "$PP"
eq "vérification 1 après" "$(verif "$M1.verification.sql" 1-6)" "APRÈS (appliquée)|2|t|t|t|3"
echoue "1 rejouée refusée" "$M1.sql" "a déjà 2 déclencheur" "$PP"
echoue "constat : prod_postgres (non propriétaire) ne peut PAS supprimer le déclencheur" <(echo "drop trigger spatial_ref_sys_lecture_seule_ligne on public.spatial_ref_sys;") "must be owner" "$PP"
sonde "$T/m1"
eq "cases changées par 1 (seulement anon / authenticated sur srs modifier/effacer/ajouter/vider)" "$(cases "$T/avant" "$T/m1")" \
   "A srs ajouter refus;A srs effacer refus;A srs modifier refus;A srs vider refus;B srs ajouter refus;B srs effacer refus;B srs modifier refus;B srs vider refus;C-admin srs ajouter refus;C-admin srs effacer refus;C-admin srs modifier refus;C-admin srs vider refus;anonyme srs ajouter refus;anonyme srs effacer refus;anonyme srs modifier refus;anonyme srs vider refus;"
eq "lecture inchangée, service_role écrit toujours" "$(grep '^\(anonyme\|service\) srs \(lire\|modifier\)' "$T/m1" | awk '{print $1":"$3":"$4}' | tr '\n' ';')" "anonyme:lire:3;anonyme:modifier:refus;service:lire:3;service:modifier:1;"
eq "prod_postgres écrit toujours (mises à jour PostGIS / éditeur SQL)" "$($PP -c "update public.spatial_ref_sys set proj4text = proj4text where srid = 2154 returning srid")" "2154"
# fonction appelée hors déclencheur : impossible (et EXECUTE retiré)
eq "EXECUTE retiré à anon / authenticated sur la fonction" "$($P -c "select has_function_privilege('anon','public._spatial_ref_sys_lecture_seule()','EXECUTE')::text || has_function_privilege('authenticated','public._spatial_ref_sys_lecture_seule()','EXECUTE')::text")" "falsefalse"

echo "=== migration 2 : sourcing_items / analyses fermées à anon"
passe "2 appliquée (notice)" "$M2.sql" "fermées à anon"
eq "vérification 2 après" "$(verif "$M2.verification.sql")" "APRÈS (appliquée)|8|0|f|f|0"
echoue "2 rejouée refusée" "$M2.sql" "différentes du relevé"
sonde "$T/m2"
eq "cases changées par 2" "$(cases "$T/m1" "$T/m2")" \
   "A analyses ajouter-sans-proprio refus;A sourcing ajouter-sans-proprio refus;B analyses ajouter-sans-proprio refus;B sourcing ajouter-sans-proprio refus;C-admin analyses ajouter-sans-proprio refus;C-admin sourcing ajouter-sans-proprio refus;anonyme analyses ajouter-sa-ligne refus;anonyme analyses ajouter-sans-proprio refus;anonyme sourcing ajouter-sa-ligne refus;anonyme sourcing ajouter-sans-proprio refus;anonyme sourcing lire refus;"
eq "un compte écrit toujours SA ligne ; service_role tout" "$(grep '^\(A\|service\) \(sourcing\|analyses\) ajouter-sa-ligne\|^service sourcing ajouter-sans-proprio' "$T/m2" | awk '{print $1":"$2":"$4}' | tr '\n' ';')" "A:sourcing:ok;A:analyses:ok;service:sourcing:ok;service:sourcing:ok;service:analyses:ok;"

echo "=== migration 3 : fonctions DVF fermées à anon"
passe "3 appliquée (notice)" "$M3.sql" "fermées à anon"
eq "vérification 3 après" "$(verif "$M3.verification.sql" 1-5)" "APRÈS (appliquée)|0|4|4|0"
echoue "3 rejouée refusée" "$M3.sql" "déjà plus EXECUTE"
sonde "$T/m3"
eq "cases changées par 3 (seulement anonyme sur les 4 fonctions)" "$(cases "$T/m2" "$T/m3")" \
   "anonyme dvf_date_max refus;anonyme dvf_market_kpis refus;anonyme dvf_market_trend_commune refus;anonyme dvf_market_trend_depcom refus;"
eq "comptes connectés : les 4 fonctions + get_dvf_estimate_v3 donnent la date" "$(grep '^A \(dvf\|get_dvf\)' "$T/m3" | awk '{print $3}' | sort -u | tr '\n' ';')" "2025-06-30;"

echo "=== migration 4 : RLS-PERF-3 (fusion lecture, aucun droit ne change)"
passe "4 appliquée (notice)" "$M4.sql" "6 politiques de lecture → 3"
eq "vérification 4 après" "$(verif "$M4.verification.sql" 1-4)" "APRÈS (appliquée)|3|3|0"
echoue "4 rejouée refusée" "$M4.sql" "différentes du relevé"
sonde "$T/m4"
diff -q "$T/m3" "$T/m4" >/dev/null && ok "droits identiques (90 relevés)" || { diff "$T/m3" "$T/m4"; echo ÉCHEC; exit 1; }
eq "A / C-admin / anonyme : crédits et coûts lus" "$(grep '^\(A\|C-admin\|anonyme\) \(credit_accounts\|credit_transactions\|usage_couts\) lire' "$T/m4" | awk '{print $1":"$4}' | tr '\n' ';')" \
   "$(grep '^\(A\|C-admin\|anonyme\) \(credit_accounts\|credit_transactions\|usage_couts\) lire' "$T/avant" | awk '{print $1":"$4}' | tr '\n' ';')"
echo "    (détail : $(grep '\(credit_accounts\|usage_couts\) lire' "$T/m4" | awk '{print $1"/"$2"="$4}' | tr '\n' ' '))"

echo "=== retours arrière, ordre inverse"
passe "retour 4" "${M4}_rollback.sql" "remises"
eq "vérification 4" "$(verif "$M4.verification.sql" 1-4)" "AVANT (non appliquée)|6|0|13"
passe "retour 3" "${M3}_rollback.sql" "rendu à anon"
eq "vérification 3" "$(verif "$M3.verification.sql" 1-5)" "AVANT (non appliquée)|4|4|4|3"
passe "retour 2" "${M2}_rollback.sql" "remis"
eq "vérification 2" "$(verif "$M2.verification.sql")" "AVANT (non appliquée)|9|1|t|t|2"
passe "retour 1 (prod_postgres) : fonction neutralisée" "${M1}_rollback.sql" "neutralisée" "$PP"
eq "vérification 1" "$(verif "$M1.verification.sql" 1-5)" "RETOUR (déclencheurs neutralisés)|2|f|t|t"
sonde "$T/retour"
diff -q "$T/avant" "$T/retour" >/dev/null && ok "droits identiques AVANT / après les 4 retours (90 relevés)" || { diff "$T/avant" "$T/retour"; echo ÉCHEC; exit 1; }
eq "droits d'anon sur analyses revenus" "$($P -c "select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_schema='public' and table_name='analyses' and grantee='anon'")" "DELETE,INSERT,REFERENCES,SELECT,TRIGGER,UPDATE"
echoue "retour 1 rejoué refusé" "${M1}_rollback.sql" "déjà neutralisée" "$PP"
passe "1 réappliquée après retour (départ : neutralisée)" "$M1.sql" "départ : neutralisee" "$PP"
sonde "$T/m1bis"; [ "$(cases "$T/avant" "$T/m1bis")" = "$(cases "$T/avant" "$T/m1")" ] && ok "mêmes droits qu'après la 1re application" || { echo ÉCHEC; exit 1; }
passe "retour 1 de nouveau" "${M1}_rollback.sql" "neutralisée" "$PP"

echo "=== fichiers ouverts sous Windows (CRLF) : les 4 migrations puis les 4 retours"
for f in "$M1" "$M2" "$M3" "$M4"; do
  sed 's/$/\r/' "$f.sql" > "$T/m.sql"; sed 's/$/\r/' "$f.verification.sql" > "$T/v.sql"
  if [ "$f" = "$M1" ]; then Q="$PP"; else Q="$P"; fi
  $Q -f "$T/m.sql" > /tmp/sa2_sortie 2>&1 && ok "$(basename "$f") CRLF appliquée" || { cat /tmp/sa2_sortie; echo ÉCHEC; exit 1; }
  eq "vérification CRLF" "$(verif "$T/v.sql" 1)" "APRÈS (appliquée)"
done
sonde "$T/crlf"; diff -q "$T/m4" "$T/crlf" >/dev/null && ok "droits CRLF = droits LF" || { diff "$T/m4" "$T/crlf"; echo ÉCHEC; exit 1; }
for f in "$M4" "$M3" "$M2" "$M1"; do
  sed 's/$/\r/' "${f}_rollback.sql" > "$T/rb.sql"
  if [ "$f" = "$M1" ]; then Q="$PP"; else Q="$P"; fi
  $Q -f "$T/rb.sql" > /tmp/sa2_sortie 2>&1 && ok "$(basename "$f") retour CRLF" || { cat /tmp/sa2_sortie; echo ÉCHEC; exit 1; }
done
sonde "$T/crlf2"; diff -q "$T/avant" "$T/crlf2" >/dev/null && ok "droits revenus (CRLF)" || { echo ÉCHEC; exit 1; }

echo "=== sonde intégrée : un déclencheur inopérant → migration 1 annulée en entier (départ neutralisé, puis base neuve)"
sed 's/if current_user in (.anon., .authenticated.) then/if false then/' "$M1.sql" > "$T/m1_casse.sql"
echoue "1 avec déclencheur cassé : annulée (sonde)" "$T/m1_casse.sql" "droits effectifs inattendus" "$PP"
eq "rien n'a été fait" "$(verif "$M1.verification.sql" 1)" "RETOUR (déclencheurs neutralisés)"
eq "aucune ligne écrite par la sonde" "$($P -c "select count(*) from public.spatial_ref_sys")" "3"
$P -c "set role supabase_admin; drop trigger spatial_ref_sys_lecture_seule_ligne on public.spatial_ref_sys; drop trigger spatial_ref_sys_lecture_seule_truncate on public.spatial_ref_sys; reset role; drop function public._spatial_ref_sys_lecture_seule()"
eq "base remise à neuf (propriétaire)" "$(verif "$M1.verification.sql" 1)" "AVANT (non appliquée)"
echoue "1 avec déclencheur cassé sur base neuve : annulée (sonde)" "$T/m1_casse.sql" "droits effectifs inattendus" "$PP"
eq "rien n'a été fait (ni fonction ni déclencheur)" "$(verif "$M1.verification.sql" 1-3)" "AVANT (non appliquée)|0|f"
echo "TOUT EST PASSÉ"
