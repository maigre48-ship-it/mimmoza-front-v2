# RISQUES-2 — Géorisques v1 réparé dans les quatre fonctions restantes (03/12/2026)

Branche `risques-2` (partie de `mpp-integration-5` a7ae8850), fusionnée en avance rapide dans `mpp-integration-5`. Rien n'a été déployé.

## Pourquoi
Essai réel du 02/12 (Ascain AI 0001), outil `get_risks_georisques` = `risk-study-v1` : argiles « non renvoyées », cavités et mouvements de terrain « couverture en erreur », PPR et SIS absents.
Le journal URBA-3 (§ 3) listait déjà les adresses mortes, non corrigées dans ces fonctions :
- `/api/v1/gaspar/ppr` et `/api/v1/ppr` ;
- `/api/v1/sis` ;
- `/api/v1/argiles` ;
- et des recherches par `bbox` ou `lon=&lat=`, alors que l'API attend `latlon=lon,lat&rayon=m`.

## Correctifs (AVANT → APRÈS)
- **Nouveau module pur** `risk-study-v1/georisques.ts` (aucun réseau) :
  - `urlsRiskStudy` : PPR = `gaspar/pprn|pprt|pprm?codeInsee` (pages à partir de 1) ; SIS = `ssp/conclusions_sis?latlon&rayon` ; argiles = `rga?latlon` ; cavités, mouvements de terrain et ICPE = `?latlon&rayon` ;
  - lecteurs : `listeV1` (`data`, `content` ou tableau), `pprDepuisGaspar` (fusion des familles, dédoublonnage par idGaspar, « révision en cours »), `alea_rga` (objet ou liste).
- **`risk-study-v1`** : `fetchGaspar` (PPR), `fetchSis`, `fetchCavites`, `fetchMouvementsTerrain`, `fetchIcpe` et `fetchArgiles` passent sur ces adresses. Le SIS se cherche désormais dans un rayon de 1 km autour du point, et non plus sur toute la commune.
- **`marchand-risques-v1`** : mêmes remplacements (PPR, argiles, ICPE, SIS, cavités, mouvements de terrain). La famille est portée dans `type`, ce qui garde `hasPprn` / `hasPprt`.
- **`risks-refresh-v1`** : `ppr_latlon` et `ppr_code_insee` gardent les mêmes clés, mais chacune est maintenant la fusion des trois familles GASPAR (`fusionnerPpr` de `risques-v1`).
- **`banque-risques-v1`** :
  - une clé `ppr_<portée>_<famille>` par appel ;
  - le scoring relit toutes les clés `ppr_*` en 2xx, lit `content` et dédoublonne ;
  - « PPRN-I » ou « PPRi » est compté comme inondation, « PPRT » comme technologique.

## Tests (VM)
- `risk-study-v1/georisques.test.ts` 3/3, avec les réponses réelles GASPAR Ascain et SSP Paris 11e enregistrées le 02/12 :
  - aucune adresse morte, aucun bbox, aucun `page=0` ;
  - Ascain renvoie bien deux PPR, dont la révision 64DDTM20160015.
- Non-régression : `ppr-detail-v1` 3/3, `risques-v1` 2/2, `_shared/urbanisme/risques` 6/6, `rejeu` 4/4.
- tsc des quatre fonctions : 0 nouvelle erreur. Une erreur existait déjà dans `risks-refresh-v1` (`res.error` sur une union), elle est hors périmètre.
- **Non vérifié** : format réel des réponses `/rga`, `/cavites`, `/mvt`, `/installations_classees`. Ni la VM ni le conteneur n'accèdent à Géorisques ; la lecture est tolérante. Il faut le confirmer dans les journaux après le déploiement.

## Render (constat, aucun changement de code)
- Seules `plu-ingest-from-storage` et `plu-ingest-rulesets` appellent https://mimmoza-plu-parser.onrender.com.
- Leur seul appelant côté site est `components/PluUploaderPanel.tsx`, affiché uniquement par `pages/PluFaisabilite.tsx`. Or cette page n'est plus accessible : `/promoteur/plu-faisabilite` redirige vers `/promoteur/foncier` (`App.tsx`, l. 688).
- La page Foncier importe ses PDF par l'Edge Function `plu-parser`, qui ne dépend pas de Render.
- Arrêter Render ne casse donc rien. À archiver plus tard : `PluFaisabilite.tsx`, `components/PluUploaderPanel.tsx`, `plu-ingest-from-storage`, `plu-ingest-rulesets`.

## Déploiement (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ5
git reset --hard mpp-integration-5
foreach ($f in "risk-study-v1","marchand-risques-v1","risks-refresh-v1","banque-risques-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
Essai : dans le chat, « Et les risques naturels sur la parcelle AI 0001 à Ascain ? ». Attendu : argiles renseignées, cavités et mouvements de terrain lus, PPR listés.
