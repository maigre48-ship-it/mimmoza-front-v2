# RISQUES-4 — Paris / Lyon / Marseille : GASPAR lu sur la commune, catégorie partielle sans note, PPR « au point » sans surinterprétation (04 → 07/12/2026)

Branche `risques-4`, partie de `main` (3011492e, MEP-9). Rien n'a été poussé ni déployé. `copilot-chat` n'est PAS modifié (un autre agent y travaille) : les changements à y faire sont décrits au § 6.

## 1. Constats réels (appels Géorisques du 04/12/2026, outil de lecture web ; ni la VM ni le conteneur n'atteignent georisques.gouv.fr)
Paris 16e, 29 avenue Georges Mandel (IDU 75116000DT0032), point approché 48.8638, 2.2797.

| Appel `https://georisques.gouv.fr/api/v1/…` | Réponse |
|---|---|
| `gaspar/pprn?codeInsee=75116&page=1&page_size=10` | `totalElements: 0`, `content: []` |
| `gaspar/pprn?codeInsee=75056&page=1&page_size=10` | 3 PPR : « R111.3 - Dissolution de gypse » (PPRN-Mvt), « R111.3 - Anciennes carrières » (PPRN-Mvt), **« PPRi de Paris - Révision » (75DGPR20130001, `modeleProcedure: "PPRN-I"`, bassin Seine, `etatRevision: true`)** |
| `gaspar/catnat?code_insee=75116&page=1&page_size=10` | `results: 0` |
| `gaspar/catnat?code_insee=75056&page=1&page_size=10` | `results: 20` (2 pages) : inondations 1992, 2001, 2003, 2005, **2016 (28/05–05/06)**, **2018 (15/01–05/02)**, 2017-2018 ; sécheresse 2003 |
| `gaspar/catnat?latlon=2.2797,48.8638&rayon=1000` | `results: 20`, tous `code_insee: 75056` (la recherche au point fonctionne) |
| `gaspar/risques?code_insee=75116` / `75056` | 0 / 1 (`risques_detail` : Inondation ; Transport de marchandises dangereuses) |
| `gaspar/risques?latlon=2.2797,48.8638&rayon=1000` | 1 (commune 75056, mêmes risques) |
| `gaspar/pprn?latitude=48.8638&longitude=2.2797` | 1 seul PPR : « Anciennes carrières » — **le PPRI n'est pas retourné au point** |
| `radon?code_insee=75116` / `75056` | classe 1 / **0 résultat** |
| `zonage_sismique?code_insee=75116` / `75056` | zone 1 « TRES FAIBLE » / **0 résultat** |

Lyon et Marseille (même jour) :
- `gaspar/catnat` : 69383 → 0 ; 69123 → 24.
- `gaspar/pprn` : 13208 → 0 ; 13055 → 5 (dont deux PPRN-I).
- `radon` : 69383 → classe 1, 69123 → 0 ; 13208 → classe 1, 13055 → 0.
- `zonage_sismique` : 69383 → 0, 69123 → zone 2 ; 13208 → 0, 13055 → zone 2.

**Ce qui change et ce qui ne change pas selon le code :**
- **GASPAR (CatNat, PPR, risques) est rattaché à la COMMUNE** (75056, 69123, 13055). Avec l'arrondissement, la réponse est vide.
- **Le radon est rattaché à l'ARRONDISSEMENT.** Avec le code de commune, la réponse est vide.
- **Le zonage sismique est MIXTE** : Paris par arrondissement, Lyon et Marseille par commune.
- Les recherches au point (`latlon`, `latitude/longitude`) ne dépendent pas du code INSEE. Elles ne changent pas.
- Une substitution aveugle « arrondissement → commune » aurait donc cassé le radon et le séisme de Paris.

Ascain AI 0001 : centre calculé sur le contour cadastral IGN (`apicarto.ign.fr/api/cadastre/parcelle?code_insee=64065&section=AI&numero=0001`, 04/12) = 43.34837, −1.62147.

| Appel | Réponse |
|---|---|
| `gaspar/pprn?codeInsee=64065` | 2 PPR : 64DDTM19870003 « PPR - ASCAIN » (PPRN-I) et 64DDTM20160015 « PPRi - ASCAIN (révision) » (révise le précédent) |
| `gaspar/pprn?latitude=43.34837&longitude=-1.62147` (centre de AI 0001) | **les DEUX**, 64DDTM19870003 et 64DDTM20160015 |
| `gaspar/pprn?latitude=43.3486&longitude=-1.6214` | les deux |
| `gaspar/pprn?latitude=43.3468&longitude=-1.6245` (AP 0350, point du journal URBA-3) | 64DDTM20160015 seul, comme le 02/12 |
| `gaspar/pprn?latitude=43.309&longitude=-1.635` | 0 |

## 2. Causes
1. **Inondation et CatNat de Paris.**
   - `risk-study-v1` envoyait `commune.code_insee` (75116) tel quel à `gaspar/catnat` et `gaspar/pprn|pprt|pprm`. Les réponses étaient vides mais valides (200), donc couverture `ok` et « 0 arrêté, aucun PPR ». `fetchInondations` en tirait `risk_level 'nul'`.
   - **Deuxième défaut, même avec 75056 :** le PPRI n'était reconnu que si le libellé contenait « inondation » ou l'identifiant « ppri ». Or « PPRi de Paris - Révision » / 75DGPR20130001 ne contient aucun des deux. `pprDepuisGaspar` remplaçait en plus le modèle « PPRN-I » par « révision en cours » dans `etat`.
   - Mêmes appels par code dans `marchand-risques-v1` (catnat, risques, PPR, radon, sismique), `risks-refresh-v1` (radon, PPR commune), `banque-risques-v1` (PPR commune) et `risques-v1` (PPR commune). Seule `ppr-detail-v1` avait déjà un repli PLM.
   - **`banque-risques-v1`** lisait `gaspar/risques` sur l'élément de commune, sans libellé. Les libellés sont dans `risques_detail[].libelle_risque_long`. Résultat : « Aucun risque typé détecté » même quand « Inondation » était renvoyé.
2. **« Géotechniques 100/100 — Nul ».** `aggregateRisk` faisait la moyenne des seuls critères mesurés.
   - Paris : argiles `inconnu` (corps vide `/rga`, RISQUES-3), cavités 0 → moyenne 0 → niveau « nul », sécurité 100, alors que la couverture était `partial`.
   - Même défaut pour un critère « faible » noyé dans des « nul » : naturels (0 + 0 + 0 + 25) / 4 = 6 → « nul ».
   - L'insight « N mouvements de terrain historiques » est classé `geotechnique`, alors que les mouvements de terrain sont notés dans « Naturels ».
3. **Ascain « formellement incluse dans deux périmètres PPR ».**
   - **La donnée n'est pas fausse.** Au centre de AI 0001, Géorisques retourne bien les deux PPR au point, 1997 compris. Le journal URBA-3 (« le PPR de 1997 n'a pas de périmètre numérisé ») a été établi au point de AP 0350, à environ 300 m, où seule la révision est retournée. Le brief en a tiré à tort « non_retourne » pour AI 0001.
   - `ppr-detail-v1` renvoyait `parcelle_dans_perimetre: true` pour les deux PPR et le résumé « La parcelle est DANS le périmètre de : PPR - ASCAIN, PPRi - ASCAIN (révision). » (déduit du code et de la réponse réelle ; les journaux de production n'ont pas été relus).
   - **Le défaut est la portée affirmée.** Le test porte sur UN point (le centre cadastral) et sur le périmètre numérisé du PPR. Il ne couvre ni toute la parcelle ni la zone réglementaire. Et le PPR de 1997 est en cours de révision.
   - `risk-study-v1` ne parle pas de périmètre (liste communale). La phrase vient donc du résumé de `ppr-detail-v1`, amplifié par le chat (« formellement »).

## 3. Correctifs (AVANT → APRÈS)

### Nouveau module `supabase/functions/_shared/georisques/insee.ts` (pur, seul module de conversion)
- `communeDeArrondissement(code)` : bornes réelles 75101–75120, 69381–69389, 13201–13216 → 75056 / 69123 / 13055, sinon null.
- `codeCommune`, `estArrondissementPlm`, `nomCommuneDeArrondissement`.
- `codesInseeGeorisques(code, jeu)` : ordre d'interrogation par jeu.
  - `gaspar` : commune puis arrondissement.
  - `radon` : arrondissement puis commune.
  - `sismique` : Paris par arrondissement d'abord, Lyon et Marseille par commune d'abord.
- `premierCodeNonVide(codes, essai, nonVide, repondu)` : garde la première réponse non vide, sinon la première réponse obtenue. Ne lève pas. Rend le code réellement interrogé.

### `risk-study-v1/index.ts` (v1.1.1 → 1.2.0)
```ts
// AVANT (fetchGaspar)
const catnatUrl = `${GEORISQUES_API}/gaspar/catnat?code_insee=${codeInsee}&page=1&page_size=${GASPAR_CATNAT_PAGE_SIZE}`;
const catnatLu = await lireGeorisques(catnatUrl, { timeoutMs: 10000 });
const pprReponses = await Promise.all(urlsRiskStudy.ppr(codeInsee, GASPAR_PPR_PAGE_SIZE).map(…));
// APRÈS
const codesGaspar = codesInseeGeorisques(codeInsee, 'gaspar');           // 75116 → ['75056', '75116']
const catnatEssai = await premierCodeNonVide(codesGaspar, (c) => lireGeorisques(`…/gaspar/catnat?code_insee=${c}…`), (l) => l.ok && listeV1(l.json).length > 0, (l) => l.ok);
const pprEssai = await premierCodeNonVide(codesGaspar, (c) => Promise.all(urlsRiskStudy.ppr(c, …).map(…)), (reps) => pprDepuisGaspar(reps).liste.length > 0, (reps) => pprDepuisGaspar(reps).ok);
// + gaspar.code_insee_interroge_catnat / code_insee_interroge_ppr / note_insee (« … interrogé sur la commune 75056 … »)
```
- `fetchRadon` : `codesInseeGeorisques(codeInsee, 'radon')`.
- `fetchSeisme` : `'sismique'`, et la ligne est cherchée sur le code réellement interrogé.
- Nouveau `fetchPprnAuPoint(lat, lon)` (`gaspar/pprn?latitude&longitude`), passé à `fetchInondations`.
```ts
// AVANT (fetchInondations)
const ppri = gasparData.ppr_list.some(p => p.libelle?.toLowerCase().includes('inondation') || p.code?.toLowerCase().includes('ppri'));
… else riskLevel = 'nul';
// APRÈS : evaluerInondation (georisques.ts)
// PPRI = modèle « PPRN-I » (ou « PPRi » / « inondation » dans le libellé) ; ppri_au_point = true | false | null ;
// un PPRI de la commune NON retourné au point n'aggrave pas le niveau mais n'est jamais « hors zone » ; detail rédigé.
```
- Résultat attendu pour Paris 16e (calculé par le test sur les réponses réelles) :
  - `ppri: true`, `ppri_au_point: false` ;
  - 9 arrêtés inondation sur la page 1 (la fonction lit 100 par page, donc les 20 arrêtés) ;
  - niveau **moyen** (AVANT : nul) ;
  - détail « PPRI sur la commune, NON retourné par la recherche au point (périmètre numérisé) — à vérifier sur la carte du PPRI, ce n'est pas une exclusion certaine ; N arrêté(s) CatNat inondation (commune 75056) ».
- Insights : « Zone couverte par un PPRI » n'est plus écrit que si le PPRI est retourné au point. Sinon : « PPRI … sur la commune ; non retourné par la recherche au point … ».
```ts
// AVANT (computeRiskScores)
const categories = piliers.map(p => ({ name: p.nom, score: toSecurity(p.agg.score), level: scoreToLevel(p.agg.score), … }));
geotechniques: toSecurity(geo.score),
// APRÈS (scores.ts : syntheseCategorie)
const categories = piliers.map(p => syntheseCategorie(p.nom, p.risks));
geotechniques: parCle.geotechniques.score,           // null si partielle
categories_partielles: categories.filter(c => c.mesure === 'partielle').map(c => c.libelle),
```
- Règles de `scores.ts` :
  - **aucun critère mesuré** : score null, niveau `inconnu`, `mesure: 'aucune'`, « non disponible » ;
  - **partiellement mesuré** : score null, niveau `inconnu`, `mesure: 'partielle'`, `criteres_non_mesures`, `niveau_minimal` et `score_partiel` (indicatifs), libellé « partiellement mesuré (1/2 critères) — non disponible : Argiles (RGA) ; niveau au moins « nul » sur les critères mesurés. Pas de note de catégorie. » ;
  - **tout mesuré** : sécurité = 100 − moyenne, et niveau = **le critère le plus fort**.
- Le score global garde son calcul (pondération renormalisée sur les critères mesurés) et sa couverture `partial`.
- `getRiskScore`, `scoreToLevel`, `aggregateRisk`, `toSecurity` et `maxRiskLevel` passent dans `scores.ts`. `pprDepuisGaspar` garde `modele`.

### `ppr-detail-v1`
```ts
// AVANT (résumé)
` La parcelle est DANS le périmètre de : ${couvrants.map((i) => i.nom_ppr).join(', ')}.`
// APRÈS (logique.ts : phrasePerimetrePpr)
"Le point testé (centre de la parcelle) est situé dans le périmètre numérisé de 2 PPR : PPR - ASCAIN (…, en cours de révision) ;
 PPRi - ASCAIN (révision) (révision en cours, non opposable à ce titre). Ce test porte sur un point et sur le périmètre du PPR :
 il ne dit pas que toute la parcelle est concernée, ni dans quelle zone réglementaire (rouge, bleue…) elle se trouve — à lire sur la carte de zonage du PPR."
```
- Nouveau champ `stats.portee_test_perimetre`.
- `communeGlobaleDArrondissement` délègue à `communeDeArrondissement`.
- Les items sont inchangés : `parcelle_dans_perimetre` vaut `true` pour les PPR retournés au point (c'est ce que dit Géorisques).

### `marchand-risques-v1`
- Nouveau `safeFetchInsee(code, jeu, url)`. catnat et risques passent par `'gaspar'`, radon par `'radon'`, sismique par `'sismique'`. `fetchGasparPpr` utilise `premierCodeNonVide` sur `'gaspar'`.
- Clé de cache : `v: 2` conservé (le test RISQUES-3 le vérifie, il n'est pas modifié) et nouvelle clé `insee: "plm-commune"`. Les entrées précédentes ne sont plus relues.

### `risks-refresh-v1`
- Radon : AVANT `radon?code_insee=${code_insee}` → APRÈS `premierCodeNonVide(codesInseeGeorisques(code_insee,'radon'), …)`, avec `radon_code_insee_interroge` en cas de repli.
- `ppr_code_insee` : AVANT `pprFusion(… urlPprCommune(f, code_insee))` → APRÈS essai sur `'gaspar'` (commune d'abord), avec `ppr_code_insee_interroge`.
- catnat et risques restent au point (`latlon`), qui fonctionne (constaté).

### `banque-risques-v1`
- `buildCandidates` : `urlPprCommune(f, code_insee)` → `urlPprCommune(f, codeGaspar)`, où `codeGaspar = codesInseeGeorisques(code_insee,'gaspar')[0]`. Même chose pour les sondes de débogage. Le radon reste sur le code reçu.
- `scoreRisksV1` (risques) : AVANT `it?.libelle ?? it?.label ?? …` sur l'élément de commune → APRÈS lecture de `it.risques_detail[].libelle_risque_long`.
- Clé de cache v 9 → **v 10**.

### `risques-v1/logique.ts`
- `ppr_commune` : `codeInsee=${commune_insee}` → `codeInsee=${codeCommune(commune_insee) ?? commune_insee}`. Le radon est inchangé.

Le mot « conforme » n'apparaît dans aucune phrase ajoutée (vérifié par test). Une donnée indisponible est écrite « non disponible ».

## 4. Tests (VM, Node 22 + adaptateur deno-node)
`$S=./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; `node --experimental-transform-types --no-warnings --import $S --test <f>`.

**Nouveau** : `supabase/functions/risk-study-v1/risques4.test.ts`, **7/7**. Fixtures réelles : `supabase/functions/_shared/georisques/fixtures/reel-risques4-20261204.ts`, en verbatim ou reconstitué champ par champ (signalé pour chaque réponse : l'outil web refuse parfois de recopier un corps entier).
1. Module INSEE : bornes PLM exactes, ordre par jeu, cohérence avec la table des décomptes réels.
2. Paris 75116 : un faux Géorisques sert les réponses réelles. Résultat : GASPAR lu sur 75056 (10 arrêtés en page 1, 3 PPR), radon et sismique sur 75116, panne d'un essai sans exception.
3. Inondation Paris :
   - l'ancienne règle ne reconnaît pas « PPRi de Paris - Révision » ; la nouvelle le reconnaît (`PPRN-I`) ;
   - listes vides (ancien code 75116) → « nul » (reproduction) ;
   - réponses 75056 + point → `moyen`, `ppri_au_point: false`, détail sans « aucun PPR », « hors zone » ni « conforme » ;
   - sans point → `fort` ; GASPAR muet → « non disponible ».
4. Catégories : géotechnique Paris (argiles inconnu + cavités nul) → score null, `partielle`, jamais « 100/100 ». Naturels avec un « faible » → niveau `faible` (94/100). Source de `computeRiskScores` vérifiée.
5. Ascain AI 0001 :
   - réponse au point réelle → les deux PPR `retourne` ;
   - phrase « point testé », « zone réglementaire », sans « formellement », « DANS le périmètre » ni « conforme » ;
   - AP 0350 (fixture URBA-3) → seule la révision ; point sans réponse → « non testé ».
6. Câblage des fonctions sur `insee.ts` ; banque lit `risques_detail`, cache v 10.
7. `risques-v1` : PPR commune sur 75056, radon sur 75116, Ascain inchangé.

**Échec sur l'ancien code (3011492e), vérifié dans un arbre de travail temporaire :**
- test copié seul → échec à l'import (`_shared/georisques/insee.ts` absent) ;
- en ajoutant seulement les modules purs nouveaux (`insee.ts`, `scores.ts`, `georisques.ts`, `logique.ts`) aux `index.ts` d'origine → tests 4, 5 et 6 en échec, 1 à 3 verts (purs). Ce contrôle date d'avant l'ajout du test 7.

**Non-régression, sans modification :**
- `ppr-detail-v1/logique.test.ts` 3/3 ;
- `risk-study-v1/georisques.test.ts` 3/3 ;
- `risk-study-v1/argiles-risques3.test.ts` 6/6 (après le choix de garder `v: 2` dans marchand) ;
- `_shared/georisques/lecture.test.ts` 4/4 ;
- `_shared/urbanisme/risques.test.ts` 6/6 ;
- `_shared/urbanisme/rejeu.test.ts` 4/4 (« conforme ») ;
- `risques-v1/logique.test.ts` 2/2.

**tsc** (strict, cale `Deno` de `copilot-chat/__outils__/tsc/deno-globals.d.ts` et cale locale pour `deno.land/std` et `pdf-lib`, hors dépôt) :
- `risk-study-v1`, `ppr-detail-v1`, `marchand-risques-v1`, `risks-refresh-v1`, `banque-risques-v1`, `insee.ts`, `scores.ts`, `risques-v1/logique.ts` et le test : **0 erreur** ;
- `risques-v1/index.ts` : 1 erreur **préexistante sur main** (l. 852, `Uint8Array` passé à `Response`), fichier non modifié.

**Non fait :** suite serveur complète ; `deno check` (Deno absent de la VM) ; aucun appel réel des fonctions modifiées.

## 5. Déploiement (avec l'accord d'Albé) — PowerShell
Aucun secret, aucune migration. `copilot-chat` n'est pas concerné.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-risques4 risques-4
cmd /c mklink /J ..\mimmoza-front-v2-risques4\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-risques4
git log --oneline -1
foreach ($f in "risk-study-v1","ppr-detail-v1","risques-v1","marchand-risques-v1","risks-refresh-v1","banque-risques-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
(Sortie NON redirigée.)

## Retour arrière
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
git log --oneline -1
foreach ($f in "risk-study-v1","ppr-detail-v1","risques-v1","marchand-risques-v1","risks-refresh-v1","banque-risques-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
```
Caches : marchand (nouvelle clé `insee`) et banque (v 10) changent seulement de clé. Après un retour arrière, les anciennes entrées sont relues.

## 6. À faire dans `copilot-chat` (NON modifié ici)
1. **`summarizeRisks`**, `out.categories` : ajouter `mesure: c.mesure ?? null`, `libelle: texteCourt(c.libelle, 300)`, `criteres_non_mesures: c.criteres_non_mesures ?? []` et `niveau_minimal: c.niveau_minimal ?? null`. Dans `confiance` : ajouter `categories_partielles: scores.categories_partielles ?? []`.
2. **`buildRiskStudyBlock`** : avant `if (c.score_securite == null)`, insérer `if (c.mesure === 'partielle') { lines.push(`- ${c.libelle} — ne PAS écrire « nul » ni de note sur 100 pour cette catégorie`); continue; }`. Sinon, une catégorie partielle s'afficherait « NON MESURÉ (aucune source disponible) », ce qui est prudent mais inexact.
3. **`faits.inondation`** : ajouter `ppri_au_point: data.inondation?.ppri_au_point ?? null`, `detail: texteCourt(data.inondation?.detail, 300)` et `nb_arretes_inondation`. Règle à ajouter : si `ppri === true && ppri_au_point === false`, écrire « PPRI sur la commune, non retourné au point — à vérifier sur la carte du PPRI ». Ne jamais écrire « aucun PPRI », ni « la parcelle est en zone inondable ».
4. **GASPAR** : relayer `data.gaspar.note_insee`, pour que le chat dise que CatNat et PPR sont au niveau de la commune de Paris.
5. **`get_ppr_detail`** : relayer `stats.portee_test_perimetre`. Ajouter à la consigne : « n'écris jamais "formellement incluse", "la parcelle est dans le PPR" ; écris "le centre de la parcelle est situé dans le périmètre numérisé de … ; la zone réglementaire reste à lire dans le PPR" ; signale qu'un PPR en cours de révision et sa révision coexistent ».

## 7. Essais réels à faire après déploiement
1. Chat : « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? ». Attendu :
   - arrêtés CatNat ≈ 20 (commune 75056) ;
   - PPRI de Paris signalé « sur la commune, non retourné au point » ;
   - inondation moyen ;
   - radon classe 1, sismicité zone 1 ;
   - « Géotechniques : partiellement mesuré … Argiles non disponible », sans « 100/100 ».
   - Journaux `risk-study-v1` : plus de « 0 arrêté ».
2. « Et les risques naturels sur la parcelle AI 0001 à Ascain ? » + synthèse d'urbanisme. Attendu : « le point testé (centre de la parcelle) est situé dans le périmètre numérisé de 2 PPR … » et plus « formellement incluse » (une fois le § 6.5 fait côté chat).
3. Dossier banque d'essai à Paris : PPR comptés (3), libellés `gaspar/risques` lus (« inondation »).
4. Lyon 3e (69383) ou Marseille 8e (13208) : CatNat et PPR non vides, sismicité zone 2.

## Récapitulatif pour Codex
```
RISQUES-4 (branche risques-4, partie de main 3011492e) — Mimmoza, Edge Functions Supabase de risques. Rien de déployé.
Constats réels (API Géorisques v1, 04/12/2026) :
- GASPAR (gaspar/catnat, gaspar/pprn|pprt|pprm, gaspar/risques) est indexé à la COMMUNE : 75116 → 0, 75056 → 20 arrêtés CatNat
  + 3 PPR dont « PPRi de Paris - Révision » (PPRN-I) ; 69383 → 0 / 69123 → 24 ; 13208 → 0 / 13055 → 5 PPR.
- radon est indexé à l'ARRONDISSEMENT (75116, 69383, 13208 → classe 1 ; communes → 0) ; zonage_sismique est MIXTE
  (Paris par arrondissement ; Lyon/Marseille par commune). Les recherches au point (latlon / latitude-longitude) marchent.
- Ascain AI 0001 (centre 43.34837,-1.62147) : gaspar/pprn au point retourne LES DEUX PPR (1997 et sa révision) ;
  AP 0350 (43.3468,-1.6245) seulement la révision.
Correctifs :
- nouveau supabase/functions/_shared/georisques/insee.ts : communeDeArrondissement, codeCommune, codesInseeGeorisques(code, jeu),
  premierCodeNonVide (première réponse non vide, code interrogé rendu) — seul module de conversion.
- risk-study-v1 (1.2.0) : GASPAR sur la commune, radon/sismique sur le bon code ; PPRI reconnu par modeleProcedure PPRN-I
  (evaluerInondation, georisques.ts) + recherche pprn au point (ppri_au_point) ; scores.ts syntheseCategorie : catégorie
  partiellement mesurée = score null + mesure 'partielle' (jamais « Nul 100/100 »), catégorie complète = niveau du critère le plus fort.
- ppr-detail-v1 : phrasePerimetrePpr (« le point testé (centre de la parcelle) est situé dans le périmètre numérisé… ni toute la
  parcelle, ni la zone réglementaire »), stats.portee_test_perimetre ; conversion PLM via insee.ts.
- marchand-risques-v1 (safeFetchInsee, clé de cache insee), risks-refresh-v1 (radon, PPR commune), banque-risques-v1 (PPR commune,
  libellés gaspar/risques lus dans risques_detail, cache v10), risques-v1/logique.ts (PPR commune).
Tests : risk-study-v1/risques4.test.ts 7/7 (fixtures réelles _shared/georisques/fixtures/reel-risques4-20261204.ts),
échec vérifié sur l'ancien code ; suites risques existantes vertes sans modification ; tsc ciblé 0 (1 erreur préexistante
dans risques-v1/index.ts, non modifié).
À faire dans copilot-chat (non touché) : relayer categories[].mesure/libelle, inondation.ppri_au_point/detail, gaspar.note_insee,
ppr stats.portee_test_perimetre ; interdire « formellement incluse ».
Déploiement : risk-study-v1, ppr-detail-v1, risques-v1, marchand-risques-v1, risks-refresh-v1, banque-risques-v1
(npx supabase functions deploy <f> --project-ref fwvrqngbafqdaekbdfnm --yes, depuis le worktree ..\mimmoza-front-v2-risques4).
Retour arrière : même boucle depuis ..\mimmoza-front-v2-integ9.
```
