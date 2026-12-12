# BPE-PROXY-1 — journal (10/12/2026)

Branche `bpe-proxy-1`, partie de `4fec9857`. Fichiers : `supabase/functions/bpe-proxy/index.ts` (v4.5 → v4.6),
`supabase/functions/bpe-proxy/bpe-proxy-1.test.ts` (neuf). Aucune migration, aucune RPC, copilot-chat non modifié.

## Constat
- 10/12/2026 12:26:09 et 12:26:15 UTC : copilot-chat (`get_equipements_proches`) appelle bpe-proxy autour de
  48.863185, 2.283408 (Paris 16e), rayons 800 m puis 1 500 m, limit 500 → HTTP 200, 0 élément ; le chat dit
  « BPE géolocalisée indisponible ».
- Base interne `bpe_equipements` (colonnes réelles : depcom, typequ, nomrs, latitude, longitude, libcom, dep) :
  353 équipements à 800 m, 743 à 1 500 m (haversine SQL, 10/12/2026 ; 742 annoncé avant, écart d'arrondi au bord).

## Diagnostic
PROUVÉ (journaux Supabase, fonction 75cbc126…) :
- les deux appels ont abouti en 200, sans aucune ligne `bpe-proxy error` ni exception : ODS n'a PAS répondu en
  erreur HTTP (sinon `success:false, error:"ODS HTTP …"`), et aucune exception réseau (sinon 500) ;
- durées 880 ms (démarrage à froid compris) et 551 ms : compatible avec UNE seule requête ODS. Le code ne s'arrête
  après la 1re page que si `records.length < 100` ou `nhits <= 100`. Autour d'un point de Paris 16e à 1 500 m,
  la BPE réelle compte ~740 équipements : un ODS « sain » aurait déclenché plusieurs pages (≥ 2-3 s).
SUPPOSÉ (non vérifiable : opendatasoft.com bloqué depuis la VM et depuis le conteneur) :
- ODS a renvoyé `nhits` ≈ 0 / `records` vide pour ce `geofilter.distance` (jeu `buildingref-france-bpe-all-geolocated`
  vidé, déplacé, ou API v1 `records/1.0/search` dégradée), plutôt qu'un changement de nom de champ
  (`equipment_code`, `geo_point_2d`) qui aurait, lui, fait paginer.
- Le texte « indisponible » vient du modèle (copilot-chat renvoie `empty:true` + « via OpenDataSoft »).
Désormais chaque appel journalise `ODS error=… nhits=… records=… pages=… items=…` puis, en cas de repli,
`REPLI motif=… lignesBoite=… items=…` : le prochain incident sera prouvé par les journaux.

## Correction (bpe-proxy v4.6)
- Exception ODS (réseau, délai, JSON) → plus d'erreur 500, traitée comme « ODS en erreur ».
- ODS en erreur OU 0 équipement → repli `fetchBpeFromBase` sur `bpe_equipements` (clé de service) :
  boîte englobante lat/lon (gte/lte), filtre `type_codes` (`in typequ`), pagination `range` par 1 000
  (on suit `count: exact`, pas d'arrêt sur page courte), haversine en code, tri par distance, `limit`.
  Boîte > 20 000 lignes (grand rayon en ville) : rayon resserré, `source.tronque = true`, `rayon_effectif_m`.
- Même forme d'élément que la voie ODS : type_code, nom (libellé du type via `bpe_typequ_mapping`, sinon nomrs),
  commune, code_commune, category (domaine INSEE : A Services aux particuliers, B Commerces, C Enseignement,
  D Santé et action sociale, E Transports et déplacements, F Sports, loisirs et culture, G Tourisme),
  latitude, longitude, distance_m ; + `raison_sociale` (nomrs).
- `source` : `{ provider: "mimmoza-bpe_equipements", repli: true, motif_repli: "ods_zero"|"ods_erreur", ods_error, … }`.
  Voie ODS non vide : réponse strictement inchangée.
- « 0 trouvé » ≠ « panne » : `success:true, count:0` seulement si la base interne CONFIRME (table non vide, rien dans
  le rayon). Base en erreur ou table vide → `success:false, indisponible:true, error:"BPE indisponible", details`
  (même si ODS a dit 0 : un 0 d'ODS seul n'est plus cru).
- Requête mesurée en production (EXPLAIN ANALYZE, boîte 1 500 m Paris 16e) : 25 ms en parcours séquentiel
  (pas d'index lat/lon ; inutile à ce volume, à reconsidérer si la table grossit).

## Vérifications
- Tests neufs `bpe-proxy-1.test.ts` (banc `_shared/commune/__banc__`) : 8 rouges / 1 vert (ODS ok) sur 4fec9857 ;
  9/9 verts après (ODS 0 → 353 ; ODS 503 et ODS réseau → repli ; ODS ok inchangé, base non interrogée ;
  panne + base vide → indisponible ; ODS 0 + base en erreur → indisponible ; zéro confirmé ; pagination 3 pages
  + type_codes ; boîte 30 000 lignes → tronque).
- `_shared/auth/appelant.test.ts` : 7/7 (contrôle de l'appelant avant lecture du corps, clé ODS masquée).
- Taille : 15 673 → 24 423 octets (`scripts/taille-fonction.mjs bpe-proxy --max 4000000`).

## Appelants de bpe-proxy
- copilot-chat (`get_equipements_proches`, via `COPILOT_FN_BPE`, `summarizeBpe`) ;
- market-study-v1 (`data/fetchBpe.ts`, bucket par `category` puis préfixe du code) ;
- front : aucun appel direct (`bpeProvider.ts` est un bouchon ; `bpeMarket.ts` ne passe pas par bpe-proxy).

## À signaler (non modifié)
- copilot-chat `summarizeBpe` écrit en dur « Base Permanente des Équipements (INSEE) via OpenDataSoft » : quand
  `source.repli === true`, il devrait dire « BPE INSEE (base interne Mimmoza, repli) » et relayer `source.tronque`.
  Son cas `success:false` lit `details` → message « momentanément indisponible » correct.

## Déploiement (non fait)
verify_jwt : `false` dans `supabase/config.toml` ET en production (v134) ; contrôle de l'appelant dans le code.
`npx supabase functions deploy bpe-proxy --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt`
