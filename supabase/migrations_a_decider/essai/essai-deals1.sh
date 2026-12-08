#!/bin/bash
# DEALS-BASE-1 — banc sur PostgreSQL 16 JETABLE (jamais la production).
# Usage : createdb essai_deals1 ; psql -d essai_deals1 -f deals1-socle.sql ; PGHOST=… PGPORT=… bash essai-deals1.sh
set -e
M=${M:-$(cd "$(dirname "$0")/.." && pwd)}
F=$M/20261208180000_deals1_marchand_deals
DB=${DB:-essai_deals1}
P="psql -h ${PGHOST:-/tmp/pgdeals1} -p ${PGPORT:-54331} -U postgres -d $DB -v ON_ERROR_STOP=1 -q -X -A -t"
N=0
ok(){ N=$((N+1)); echo "OK  $1"; }
eq(){ [ "$2" = "$3" ] && ok "$1 ($2)" || { echo "ÉCHEC $1 : obtenu [$2] attendu [$3]"; exit 1; }; }
refus(){ local e; if e=$($P -c "$2" 2>&1 >/dev/null); then echo "ÉCHEC $1 : accepté"; exit 1; else ok "$1 : refusé — $(echo "$e" | grep -m1 -o 'ERROR: .*' | cut -c8-110)"; fi; }
U1=11111111-1111-4111-8111-111111111111; U2=22222222-2222-4222-8222-222222222222; U3=33333333-3333-4333-8333-333333333333
O1=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa
as(){ echo "set role authenticated; set request.jwt.claim.sub = '$1';"; }
AN="set role anon; set request.jwt.claim.sub = '';"
D(){ echo "jsonb_build_object('id','$1','title','$2','status','Nouveau','zipCode','75011','city','Paris','codeCommune','75111','createdAt','2026-12-01T10:00:00Z','updatedAt','2026-12-01T10:00:00Z')"; }

echo "=== 0. Vérification AVANT"
eq "AVANT" "$($P -f $F.verification.sql | head -1)" "0|0|0|f|t|t"
$P <<SQL
insert into auth.users values ('$U1'), ('$U2'), ('$U3');
insert into organisations values ('$O1', 'Agence');
insert into organisation_members (organisation_id, user_id, role) values ('$O1','$U1','owner'), ('$O1','$U2','member');
SQL

echo "=== 1. Migration"
$P -f $F.sql >/dev/null
$P -f $F.sql >/dev/null && ok "rejouable (second passage sans erreur)"
eq "APRÈS" "$($P -f $F.verification.sql | sed -n 2p)" "1|3|1|t|0|INSERT,SELECT,UPDATE|t|2|0"
eq "politiques" "$($P -f $F.verification.sql | tail -3 | tr '\n' ' ')" "marchand_deals_insert|INSERT|{authenticated} marchand_deals_select|SELECT|{authenticated} marchand_deals_update|UPDATE|{authenticated} "
eq "TRUNCATE / DELETE pour authenticated" "$($P -c "select has_table_privilege('authenticated','public.marchand_deals','truncate')||'/'||has_table_privilege('authenticated','public.marchand_deals','delete')")" "false/false"
eq "aucun privilège anon" "$($P -c "select bool_or(has_table_privilege('anon','public.marchand_deals',p)) from unnest(array['select','insert','update','delete','truncate','references','trigger']) p")" "f"

echo "=== 2. anon"
refus "anon lit" "$AN select count(*) from marchand_deals"
refus "anon insère" "$AN insert into marchand_deals (user_id, client_deal_id, deal) values ('$U1','D-x',$(D D-x X))"

echo "=== 3. Propriétaire"
$P -c "$(as $U1) insert into marchand_deals (client_deal_id, deal, rentabilite) values ('D-1-aaaa', $(D D-1-aaaa 'Deal A'), '{\"inputs\":{}}');" >/dev/null
eq "user_id par défaut = auth.uid(), colonnes générées" "$($P -c "$(as $U1) select user_id||'|'||titre||'|'||statut||'|'||code_commune||'|'||revision from marchand_deals")" "$U1|Deal A|Nouveau|75111|1"
refus "insertion pour un autre utilisateur" "$(as $U1) insert into marchand_deals (user_id, client_deal_id, deal) values ('$U2','D-2',$(D D-2 X))"
refus "deal->>id différent de client_deal_id" "$(as $U1) insert into marchand_deals (client_deal_id, deal) values ('D-3',$(D D-4 X))"
refus "titre vide" "$(as $U1) insert into marchand_deals (client_deal_id, deal) values ('D-5',$(D D-5 '  '))"
refus "section non objet" "$(as $U1) insert into marchand_deals (client_deal_id, deal, sortie) values ('D-6',$(D D-6 X),'[1]')"
refus "section trop grosse (> 2 Mo)" "$(as $U1) insert into marchand_deals (client_deal_id, deal, execution) values ('D-7',$(D D-7 X), jsonb_build_object('x', repeat('a', 2200000)))"
eq "reprise sans doublon : ON CONFLICT DO NOTHING ×2" "$($P -c "$(as $U1) insert into marchand_deals (client_deal_id, deal) values ('D-1-aaaa',$(D D-1-aaaa 'Autre titre')) on conflict (user_id, client_deal_id) do nothing; insert into marchand_deals (client_deal_id, deal) values ('D-1-aaaa',$(D D-1-aaaa 'Autre titre')) on conflict (user_id, client_deal_id) do nothing; select count(*)||'|'||min(titre) from marchand_deals")" "1|Deal A"
$P -c "$(as $U2) insert into marchand_deals (client_deal_id, deal) values ('D-1-aaaa',$(D D-1-aaaa 'Deal de U2'));" >/dev/null && ok "même client_deal_id chez un autre utilisateur : accepté"
eq "mise à jour : révision +1, maj_le avancé, cree_le figé" "$($P -c "$(as $U1) update marchand_deals set sortie='{\"holdingMensuel\":1}', cree_le = '2000-01-01' where client_deal_id='D-1-aaaa'; select revision||'|'||(maj_le >= cree_le)||'|'||(cree_le > '2001-01-01') from marchand_deals where user_id='$U1'")" "2|true|true"
eq "concurrence optimiste : update … where revision = 1 → 0 ligne" "$($P -c "$(as $U1) with u as (update marchand_deals set sortie='{}' where client_deal_id='D-1-aaaa' and revision=1 returning 1) select count(*) from u")" "0"
refus "user_id immuable" "$(as $U1) update marchand_deals set user_id='$U2' where client_deal_id='D-1-aaaa'"
refus "client_deal_id immuable" "$(as $U1) update marchand_deals set client_deal_id='D-9', deal=$(D D-9 X) where client_deal_id='D-1-aaaa'"
refus "DELETE physique" "$(as $U1) delete from marchand_deals"
refus "TRUNCATE" "$(as $U1) truncate marchand_deals"

echo "=== 4. Isolation entre utilisateurs (sans organisation)"
eq "U2 ne voit que son deal" "$($P -c "$(as $U2) select string_agg(titre, ',') from marchand_deals")" "Deal de U2"
eq "U3 ne voit rien" "$($P -c "$(as $U3) select count(*) from marchand_deals")" "0"
eq "U2 ne modifie pas le deal de U1" "$($P -c "$(as $U2) with u as (update marchand_deals set sortie='{}' where user_id='$U1' returning 1) select count(*) from u")" "0"

echo "=== 5. Partage par organisation"
refus "U3 (non membre) rattache un deal à l'organisation" "$(as $U3) insert into marchand_deals (client_deal_id, deal, organisation_id) values ('D-3-cccc',$(D D-3-cccc C),'$O1')"
$P -c "$(as $U1) update marchand_deals set organisation_id='$O1' where client_deal_id='D-1-aaaa';" >/dev/null && ok "U1 (owner) partage son deal avec l'organisation"
eq "U2 (member) lit le deal partagé" "$($P -c "$(as $U2) select string_agg(titre, ',' order by titre) from marchand_deals")" "Deal A,Deal de U2"
eq "U2 (member) ne le modifie pas" "$($P -c "$(as $U2) with u as (update marchand_deals set sortie='{}' where user_id='$U1' returning 1) select count(*) from u")" "0"
eq "U3 (hors organisation) ne voit rien" "$($P -c "$(as $U3) select count(*) from marchand_deals")" "0"
$P -c "update organisation_members set role='admin' where user_id='$U2'" >/dev/null
eq "U2 (admin) modifie le deal partagé" "$($P -c "$(as $U2) with u as (update marchand_deals set sortie='{\"par\":\"admin\"}' where user_id='$U1' returning 1) select count(*) from u")" "1"
refus "U2 (admin) retire le deal de l'organisation (réservé au propriétaire)" "$(as $U2) update marchand_deals set organisation_id=null where user_id='$U1'"

echo "=== 6. Suppression logique"
$P -c "$(as $U1) update marchand_deals set supprime_le=now() where client_deal_id='D-1-aaaa';" >/dev/null
eq "supprime_par renseigné par le déclencheur" "$($P -c "select supprime_par from marchand_deals where user_id='$U1'")" "$U1"
eq "le membre ne voit plus le deal supprimé" "$($P -c "$(as $U2) select count(*) from marchand_deals where user_id='$U1'")" "0"
eq "le propriétaire le voit (restauration possible)" "$($P -c "$(as $U1) select count(*) from marchand_deals where supprime_le is not null")" "1"
eq "reprise du navigateur : pas de résurrection (DO NOTHING)" "$($P -c "$(as $U1) insert into marchand_deals (client_deal_id, deal) values ('D-1-aaaa',$(D D-1-aaaa 'Deal A')) on conflict (user_id, client_deal_id) do nothing; select count(*)||'|'||count(supprime_le) from marchand_deals where user_id='$U1'")" "1|1"
$P -c "$(as $U1) update marchand_deals set supprime_le=null where client_deal_id='D-1-aaaa';" >/dev/null
eq "restauration : supprime_par remis à null" "$($P -c "select coalesce(supprime_par::text,'null') from marchand_deals where user_id='$U1'")" "null"

echo "=== 7. Index"
eq "plan : index partiel utilisé pour « mes deals »" "$($P -c "set enable_seqscan=off; explain (costs off) select id from marchand_deals where user_id='$U1' and supprime_le is null order by maj_le desc" | grep -c marchand_deals_user_maj_idx)" "1"

echo "=== 8. Retour arrière"
$P -f $F.rollback.sql >/dev/null 2>&1
eq "table et fonction supprimées" "$($P -c "select (to_regclass('public.marchand_deals') is null)||'/'||(select count(*) from pg_proc where proname='marchand_deals_avant_ecriture')")" "true/0"
eq "lignes sauvegardées (2) dans sauvegardes_securite, fermées à anon / authenticated" "$($P -c "select (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sauvegardes_securite' and c.relname like 'deals1_marchand_deals_%' and c.relkind='r')||'/'||has_schema_privilege('authenticated','sauvegardes_securite','usage')||'/'||has_schema_privilege('anon','sauvegardes_securite','usage')")" "1/false/false"
eq "contenu sauvegardé" "$($P -c "do \$\$ declare n bigint; t text; begin select relname into t from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='sauvegardes_securite' and relname like 'deals1_%'; execute format('select count(*) from sauvegardes_securite.%I', t) into n; raise notice '%', n; end \$\$" 2>&1 | grep -o '[0-9]*$')" "2"
$P -f $F.rollback.sql >/dev/null 2>&1 && ok "retour arrière rejouable"
eq "vérification AVANT de nouveau" "$($P -f $F.verification.sql | head -1)" "0|0|0|f|t|t"
$P -f $F.sql >/dev/null && ok "ré-application après retour arrière"
eq "APRÈS de nouveau" "$($P -f $F.verification.sql | sed -n 2p)" "1|3|1|t|0|INSERT,SELECT,UPDATE|t|2|0"
echo "TOTAL : $N OK"
