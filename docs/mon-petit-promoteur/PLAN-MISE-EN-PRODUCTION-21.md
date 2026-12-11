# Plan de mise en production n° 21 (10/12/2026)

Branche : site `mpp-integration-21` (dépôt `mimmoza-front-v2`), base **4fec9857** (« Mise en production 20 », en
production). Studio non concerné. **Aucune migration.**

Contenu :
- **NETTOYAGE-LINT-2** (f1aaafef) : ESLint 0 sur `MarchePage.tsx`, `CarteScenarioFilm.tsx`, `AppShell.tsx` (sans
  changement de comportement ; `spaceSections` en `useMemo`).
- **DVF-FORMAT-2** (ba47233c) : `besoin-logements-sociaux` ramène un arrondissement PLM à sa commune (SRU tenu à la ville)
  et accepte 2A/2B ; `smartscore-enriched-v4` : code postal sans zéro de tête pour la RPC DVF, commune parente pour
  `insee_communes_stats`, clé `commune_insee` lue.
- **MARCHE-DONNEES-1** (d29e4b5a) : études de marché investisseur (1.5.3) et promoteur (1.3.26) : Overpass en `out body`
  (l'ancien `out tags` n'avait pas de coordonnées → 0 arrêt partout) + arrêts internes `mobility_stops` ; transport non
  mesuré = `null` (plus 0) ; DVF lu en entier par pages (plus de `limit(500)`), nombre total déclaré.

À redéployer : **le site** et **4 fonctions** (toutes `verify_jwt = true`, comme en production) :
`besoin-logements-sociaux` (30 430 o), `smartscore-enriched-v4` (38 895 o), `market-study-investisseur-v1` (199 951 o),
`market-study-promoteur-v1` (131 525 o). Aucun fichier `_shared` modifié. copilot-chat inchangé.

## Étape 0 — `powershell -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\_mimmoza-agents\etape0-integ21.ps1`
Attendu : npm test avec les 3 échecs connus d'environnement ; tsc -b 0 ; ESLint des 3 fichiers 0 ; tests neufs
DVF-FORMAT-2 19/19 et MARCHE-DONNEES-1 12/12 ; commune-resolution 24/24 ; goldens 53/53 ; tailles ci-dessus.

## Étapes 2-3 — Pousser et site
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-21
git checkout main
git pull --ff-only origin main
git log --oneline -1
$M = "Mise en production 21 : transport mesuré et DVF complet dans les études de marché, logement social aux arrondissements, smartscore v4, nettoyage ESLint"
git merge --no-ff mpp-integration-21 -m $M
git push origin main
```

## Étape 4 — Fonctions
```powershell
npx supabase functions deploy market-study-investisseur-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy market-study-promoteur-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy besoin-logements-sociaux --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy smartscore-enriched-v4 --project-ref fwvrqngbafqdaekbdfnm --yes
```
Versions attendues : investisseur 149, promoteur 150, besoin-logements-sociaux 89, smartscore-enriched-v4 153.
Retour arrière (message SÉPARÉ, seulement si besoin) : redéployer la fonction en cause depuis
`C:\Users\maigr\Dev\mimmoza-front-v2-integ20` (état MEP-20).

## Étape 5 — Essais
1. Étude investisseur 29 av. Georges Mandel : DVF ≈ 1 960 ventes (médiane ≈ 10 927 €/m², plus « au moins 500 ») ;
   transport mesuré (arrêt le plus proche < 300 m), plus 0/100.
2. Étude promoteur au même point : même DVF ; pilier transport mesuré.
3. Chat : « logement social à Lyon 6e » → données SRU de Lyon (69123) avec l'avertissement d'arrondissement.
4. Étude investisseur Lyon 6e : transport = vrai score ou « non mesuré », jamais 0.

## Récapitulatif pour Codex
```
MEP-21 Mimmoza (10/12/2026) — mpp-integration-21 (base 4fec9857 = MEP-20) = nettoyage-lint-2 (f1aaafef) + dvf-format-2
(ba47233c) + marche-donnees-1 (d29e4b5a). Aucune migration. Déployer : site + market-study-investisseur-v1,
market-study-promoteur-v1, besoin-logements-sociaux, smartscore-enriched-v4. copilot-chat, _shared, Studio inchangés.
Restes : bpe-proxy (OpenDataSoft renvoie 0 élément → repli à faire sur bpe_equipements) ; vue dvf arrêtée au 30/06/2025 ;
fonctions orphelines à défauts signalés (banque-market-v1, promoteur-v1, smartscore-ultra-v1, populate-commune-cp-map-v1).
```
