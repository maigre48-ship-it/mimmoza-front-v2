# URBA-RUPTURES-1 — journal (09-10/12/2026)

Branche `urba-ruptures-1`, partie de `parcours-integration-2` (083e4b4f). Non poussée, aucun déploiement, aucune
dépense, aucun appel à un modèle, aucune base de données. Rien n'a été touché dans `_shared/mission-carte/` ni dans
`copilot-chat`.

- Commit de code : df502b67 (« ruptures 4, 5 et 6 du banc… »).
- Commit de journal : celui qui contient ce fichier.

Tout nouveau comportement est derrière l'interrupteur **`COPILOT_URBA_RUPTURES`**, **éteint par défaut**. Il est allumé
seulement par la valeur exacte `actif`. Il est lu par `plu-reglement-v1` (action « synthese »), jamais dans le corps reçu.
Interrupteur éteint, la sortie est identique à aujourd'hui (tests 2, 6 et 9 ci-dessous).

Aucun golden n'a été créé, donc pas de commit « GOLDEN À VALIDER PAR ALBÉ ». Les fichiers `synthese-banc4-*.json` sont
des copies telles quelles des fixtures de PARCOURS-BANC-4. Ce ne sont pas de nouvelles valeurs attendues.

## 1. Sources lues (datées)

- **Standard CNIG PLU v2024-01** : https://cnig.gouv.fr/IMG/pdf/231220_standard_cnig_plu_v2024-01.pdf, lu le 09/12/2026.
  - Prescription **05-07** « Secteur de projet en attente d'un projet d'aménagement global » (L151-41 5°, R151-32), p. 30.
  - Prescription **39-02** « hauteur maximale » (R151-39), p. 34.
  - Information **21-00** « Projet de plan de prévention des risques » (L562-2 du code de l'environnement, R151-53 9°),
    p. 37.
  - ⚠ Contrairement à l'hypothèse du banc, **typeinf 21 ne veut pas dire « inondation »**. Le code désigne un PPR, sans
    dire l'aléa. À Marseille, l'inondation est écrite dans le **libellé** publié : « Enveloppe d'application du PPR
    Inondation approuvé ou en cours (PPRI) ».
- **Code de l'urbanisme, art. L151-41 5°**, cité par la fiche « PAPAG » de la DDTM de l'Aude (mise à jour le 22/05/2018) :
  https://www.centres-bourgs.logement.gouv.fr/IMG/pdf/fiche_papag.pdf, lue le 09/12/2026.
  - Durée : « pour une durée au plus de 5 ans ».
  - Interdiction des constructions « d'une superficie supérieure à un seuil défini par le règlement ».
  - Restent autorisées l'adaptation, le changement de destination, la réfection et l'extension limitée de l'existant.
- **BD TOPO® (IGN)**, couche `BDTOPO_V3:batiment`, WFS de la Géoplateforme. Requête de Paris BL0012 du 09/12/2026
  (timeStamp `2026-12-09T22:20:20.002Z`) : 9 objets.
  - Transcription par l'outil de lecture web, sans octets bruts ni empreinte. Le réseau direct vers data.geopf.fr est
    refusé à l'agent comme à la VM.
  - 8 objets recopiés. Le 9e, hors parcelle, est omis ; c'est écrit dans la fixture.
  - Fichier : `supabase/functions/_shared/urbanisme/fixtures/urba-ruptures-1/bdtopo-batiments-75111000BL0012.json`.
- **Contour de Paris BL0012** : API Carto cadastre, collecte réelle du 02/12/2026
  (`C:\Users\maigr\Dev\_urba-reel\75111000BL0012\cadastre-point.json`, SHA-256 du fichier `3d7b8807…93fe`).
- **Marseille 0E0219 et Castelnau CM0412** : collecte web de PARCOURS-BANC-4 du 09/12/2026, recopiée dans
  `fixtures/urba-ruptures-1/collecte-web/`.

## 2. Changements (AVANT → APRÈS)

### R4 — Paris 11e BL0012 : retrait non chiffré (`_shared/urbanisme/enveloppe.ts`)

Le règlement (§ UG.3.1.2, p. 63-65) cite trois valeurs selon la situation : 0 m (en limite, bande principale), 6 m et
3 m (au droit de baies).

AVANT : la valeur la plus forte était appliquée « par prudence » sur toutes les limites.
```ts
let rl = valeurDeCalcul(r('recul_limites_m'));   // 0 ; 6 ; 3 → 6 m retenus « par prudence »
// … emprise « Reculs : 0 m sur la façade sur rue (Rue Sedaine) ; 6 m sur les autres limites » → 0 m²
```

APRÈS (option `urbaRuptures`, posée seulement interrupteur allumé) :
```ts
let rl = valeurDeCalcul(r('recul_limites_m'));
const rlNonTranche = p.urbaRuptures && retraitForce === null && rl ? retraitLimitesNonTranche(p.regles) : null;
if (rlNonTranche) rl = null;   // « retrait sur limites non chiffré — à vérifier (0 m appliqué) »
// + manquant : « … non chiffré — à vérifier : … (0 ; 6 ; 3 m, … p. 63, 64, 65) … l'emprise calculée est un MAXIMUM »
// + explication (calculerEnveloppe) : « Avec le retrait le plus fort cité (6 m) … l'emprise serait de 0 m²
//   (rien de constructible) : lecture NON retenue … »
// + hauteur au plan non lue : épannelage non calculé (il affichait « 0 niveau(x) » dans la bande)
```
`retraitLimitesNonTranche` ne s'applique que si la règle est « ambiguë », cite 0 m **et** au moins une valeur positive.

### R4 — terrain déjà bâti (`ruptures.ts` nouveau, `complements.ts`, `synthese.ts`, `plu-reglement-v1`)

La source était déjà branchée dans le code : `_shared/extension/bdtopoParcelle.ts`, utilisé par l'extension de maison et
par le Studio. Un bâtiment est compté s'il a au moins la moitié de son emprise dans le contour cadastral.

AVANT :
```ts
collecterComplements({ fetch, partition, gpuId, lon, lat, geometrie })   // aucune lecture du bâti
```

APRÈS :
```ts
collecterComplements({ …, ...(urbaRupturesActif((k) => Deno.env.get(k)) ? { batiments: true } : {}) })
// synthese.ts (interrupteur) : alerteTerrainBati(…) → synthese.alertes, point non résolu « Terrain déjà bâti »,
// et chiffres.alertes_prealables (alerte « information » du contrôle du gabarit)
```

Message obtenu : « Terrain déjà bâti : N bâtiment(s) de la BD TOPO sur la parcelle (emprise cumulée ≈ … m²). Démolition,
surélévation ou réhabilitation à étudier ; l'enveloppe théorique ne tient pas compte de l'existant. »

- Si la BD TOPO n'a pas été lue : « Bâti existant non vérifié (BD TOPO non lue) » (à vérifier). Le code ne dit jamais
  « terrain nu ».
- Si la BD TOPO a été lue sans bâtiment sur la parcelle : aucune alerte.

### R5 — Castelnau-le-Lez CM0412 : « R+2+A » (`ruptures.ts`, `chiffres.ts`, `synthese.ts`)

AVANT :
```ts
synthese.chiffres = chiffresUrbanisme({ … reglement_non_lu: … });   // niveaux_max: null → contrôle « non contrôlé » en bloc
```

APRÈS (interrupteur) :
```ts
synthese.chiffres = niveauxDepuisGraphiques(synthese.chiffres, graphiques, document.lien_carte_gpu);
// niveaux_max = 3, notation « R+2+A », attique: true, origine « prescription_graphique »,
// source « Géoportail de l'urbanisme — prescription « Hauteur maximale » (code CNIG 39 / 02) », extrait « txt = « R+2+A » »
```

- Aucune hauteur en mètres n'est déduite : `hauteur_max_m` reste `null` (« non contrôlé »).
- Si plusieurs valeurs différentes figurent au plan, rien n'est retenu et la raison est donnée.
- `chiffres.ts` :
  - `origine` accepte `'prescription_graphique'` ;
  - `AlerteGabarit.champ` accepte `'contexte'` ;
  - `controlerGabarit` reprend en tête `c.alertes_prealables ?? []`. Ce champ est absent interrupteur éteint, donc rien
    ne change.

### R5 — PAPAG (`ruptures.ts`)

AVANT : la prescription « PAPAG » (05 / 07, txt « 20 m² ») était listée « sans valeur ». Aucune alerte.

APRÈS (interrupteur) : une alerte « à vérifier », reprise dans les points non résolus et dans le contrôle du gabarit :

> Périmètre d'attente de projet d'aménagement global (« PAPAG », code 05 / 07) : constructibilité gelée, à vérifier en
> mairie. Code de l'urbanisme, art. L151-41 5° : pour 5 ans au plus, les constructions d'une superficie supérieure au
> seuil fixé par le règlement sont interdites ; adaptation, changement de destination, réfection ou extension limitée de
> l'existant restent possibles. Valeur écrite dans l'attribut « txt » du GPU : « 20 m² » (seuil probable, à confirmer au
> règlement). Date d'institution (et donc d'échéance) non publiée au GPU : à demander en mairie.

### R6 — Marseille 4e 0E0219 : PM1 → PPRI (`risques.ts`, `synthese.ts`)

AVANT :
```ts
const sujet = /^PM3$/i.test(cat) ? 'pprt' : /inond|crue|submersion|ppri/i.test(libelle) ? 'ppri' : 'pprn';
```

APRÈS (options `informationsGpu` + `recouperPm1`, posées seulement interrupteur allumé) :
```ts
const infoPpri = e.recouperPm1 ? informationPpri(e.informationsGpu) : null;   // typeinf 21 ET libellé « inondation »
const recoupee = pm1SansAlea.includes(s);
const sujet = /^PM3$/i.test(cat) ? 'pprt' : /inond|crue|submersion|ppri/i.test(libelle) || recoupee ? 'ppri' : 'pprn';
// + « Rattachée au PPRI par recoupement : … « Enveloppe d'application du PPR Inondation … (PPRI) » (typeinf 21, …
//   CNIG PLU v2024-01, p. 37 ; l'aléa inondation est lu dans ce libellé, pas dans le code). »
// + 2 PM1 sans aléa écrit (PM1-130010135-162-1, PM1-130010135-85-1) → PPRN « à vérifier » (l'une peut relever d'un
//   autre aléa : arrêtés à vérifier)
```

- Le code 21 seul ne suffit pas.
- Une PM1 dont le nom dit un autre aléa (mouvement, argile…) n'est jamais rattachée au PPRI (test 11).

### Raccordement

- `rejeu.ts` reprend `bdtopo-batiments` si la collecte l'a. Sinon la clé est absente et la sortie ne change pas.
- `plu-reglement-v1/index.ts` retire `urbaRuptures` du corps reçu, puis le pose si `COPILOT_URBA_RUPTURES=actif`.

## 3. Mesures (rejeu hors ligne)

| Cas | Interrupteur éteint (= aujourd'hui) | Interrupteur allumé |
|---|---|---|
| Paris BL0012 (rejeu complet `_urba-reel`, BD TOPO transcrite) | emprise **0 m²** (« 6 m sur les autres limites ») ; aucun signal de l'existant | emprise **183 m²** MAXIMUM, « retrait sur limites non chiffré — à vérifier » ; variante prudente 0 m² écrite ; **terrain déjà bâti** : BATIMENT0000000240756107 (152 m², 13,8 m, 7 étages publiés) + BATIMENT0000000240756110 (5 m², 10,3 m) ; hauteur toujours non calculée |
| Castelnau CM0412 | niveaux non chiffrés ; contrôle d'un R+3 : « Aucune valeur chiffrée lue » | niveaux 3 (R+2+A) ; R+3 sans attique → « dépassement à vérifier » ; R+3 avec attique ou R+2 → aucun dépassement ; PAPAG signalé ; bâti « non vérifié » (BD TOPO non collectée par le banc) |
| Marseille 0E0219 | PM1 en « PPRN hors inondation » constaté ; PPRI non vérifié | PPRI **constaté** par recoupement ; PPRN « à vérifier » (2 PM1 sans aléa écrit) |

## 4. Tests et résultats (VM, Node 22.23)

`supabase/functions/_shared/urbanisme/ruptures.test.ts` contient 12 tests, tous sur fixtures réelles :

1. Interrupteur : seule la valeur `actif` allume.
2. Paris, interrupteur éteint : l'enveloppe est **identique** (`deepEqual`) à celle du banc (0 m²).
3. Paris, interrupteur allumé :
   - « non chiffré — à vérifier » ;
   - emprise entre 150 et 184 m² ;
   - variante 0 m² écrite ;
   - pas d'épannelage ;
   - aucune hauteur inventée ;
   - ni « conforme », ni « purgé », ni « norme bancaire ».
4. Paris, BD TOPO : 2 bâtiments sur la parcelle, les voisins sont exclus.
5. BD TOPO absente → « non vérifié » ; BD TOPO vide → aucune alerte.
6. Castelnau, interrupteur éteint : la synthèse rejouée est **identique** à celle du banc (hors `chiffres`, absent du
   banc m18).
7. Castelnau, interrupteur allumé : R+2+A contrôlé, PAPAG signalé, aucune hauteur en mètres.
8. Niveaux graphiques différents → non chiffré, avec la raison.
9. Marseille, interrupteur éteint : la synthèse est **identique** à celle du banc.
10. Marseille, interrupteur allumé : PPRI constaté, recoupement cité une seule fois, PPRN « à vérifier ».
11. typeinf 21 sans « inondation » → rien ; PM1 « mouvements de terrain » (variante de TEST) → pas de PPRI.
12. `complements.ts` : la requête BD TOPO part seulement avec `batiments: true` ; sans elle, aucune clé de plus.

| Suite | Résultat |
|---|---|
| `_shared/urbanisme/*.test.ts` (18 fichiers, dont le nouveau) | **93 / 93** (81 existants + 12 nouveaux), rejoué le 10/12 après la reprise |
| copilot-chat : urbanisme, parcours-mission-1, parcours-integration-2, mission-carte-reel, mission-carte-documents, banque-declenchement-1 phases 2 et 3 | 65 réussis, 0 échec, 4 sautés (sauts préexistants : « grille 2026-12-b active ») |
| `_shared/mission-file`, `_shared/projet`, `_shared/extension` | tous réussis |
| Banc `tests/parcours` (fichiers de `parcours-banc-4`), `BANC_BRANCHE=parcours-integration-2` | **17 / 17**, rejoué le 10/12 |

Scores du banc, rejoués le 10/12 :

| Jeu | Production actuelle | Interrupteurs allumés | Évolution |
|---|---|---|---|
| Référence | 46 | 54 | identique à PARCOURS-BANC-4 |
| Élargi | 26 | 26 | identique ; par parcelle : 26 / 26 / 23 / 23 / 26 / 26 |

Aucun score ne baisse. Le banc ne bouge pas, et c'est attendu : il rejoue des synthèses figées et ne connaît pas
`COPILOT_URBA_RUPTURES`.

tsc ciblé (`--strict --noEmit`, déclaration minimale de `Deno`) :
- `ruptures.ts`, `ruptures.test.ts`, `enveloppe.ts`, `risques.ts`, `synthese.ts`, `chiffres.ts`, `complements.ts`,
  `rejeu.ts` : **0 erreur** ;
- `plu-reglement-v1/index.ts` : seules les 2 erreurs d'environnement préexistantes (`npm:unpdf`,
  `npm:@supabase/supabase-js`), identiques avant et après.

## 5. Limites

- **M06 reste en panne sur ces parcelles** (rupture 1 du banc). Sans hauteur (Paris) ni emprise lue (Castelnau), aucune
  surface de plancher n'est produite. Ce lot ne pose aucune question à l'utilisateur.
- La lecture de la BD TOPO est **raccordée mais non mesurée en production** : aucun déploiement. La fixture de Paris est
  une transcription par l'outil de lecture web, pas les octets bruts. Pour figer une réponse brute, il faut ajouter
  `bdtopo-batiments` à `scripts/urbanisme/collecter-reel.mjs` (non fait).
- Dans le rejeu de Paris, la date de la source BD TOPO affichée est celle de la synthèse (02/12) et non celle de la
  transcription (09/12). En production, les deux sont lues au même moment.
- Paris : la « bande de constructibilité de 18 m » lue par `gabarit.ts` vient du secteur Didot-Mariniers (p. 70). Ce n'est
  probablement pas la bonne bande pour la rue Sedaine. C'est un défaut préexistant de lecture, masqué ici par l'absence
  d'épannelage.
- « A » de « R+2+A » est lu comme un attique. La légende du plan du PLUi de Montpellier Méditerranée Métropole n'a pas été
  lue : le message le dit.
- Le seuil PAPAG « 20 m² » vient de l'attribut `txt`, sans confirmation au règlement : le message le dit. La date
  d'institution, donc l'échéance des 5 ans, n'est pas publiée au GPU.
- Les 2 PM1 de Marseille sont toutes deux rattachées au PPRI. L'une peut concerner un autre aléa : le PPRN passe
  « à vérifier », et les arrêtés n'ont pas été lus.
- `bloc.ts` (bloc du chat) n'affiche pas le champ `alertes` en propre. Les alertes passent par les points non résolus et
  par `alertesGabarit` (champ `contexte`, nature `information`).

## 6. Décisions pour Albé

- **D-UR-1** : allumer `COPILOT_URBA_RUPTURES` en préproduction (plu-reglement-v1), après relecture de ce journal ?
- **D-UR-2** : Paris, retrait non tranché. Faut-il garder « 0 m appliqué, emprise MAXIMUM, variante prudente écrite », ou
  plutôt poser la question à l'utilisateur (« façade avec baies ? ») ?
- **D-UR-3** : PM1 multiples sans aléa. Faut-il collecter les arrêtés (GASPAR, `idgen`) pour trancher, ou garder
  « PPRN à vérifier » ?
- **D-UR-4** : ajouter `bdtopo-batiments` à la collecte réelle, pour que le banc mesure le bâti ?

## 7. Rejouer sous Windows (PowerShell)

Le dossier principal reste sur `main` : il faut un worktree temporaire.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-ur1 urba-ruptures-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-ur1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-ur1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
# 1) Tests urbanisme (dont les 12 nouveaux)
node --experimental-transform-types --no-warnings --import $S --test (Get-ChildItem supabase/functions/_shared/urbanisme/*.test.ts).FullName
# 2) Banc (fichiers du banc pris dans parcours-banc-4, non commités ici)
git restore --source parcours-banc-4 --worktree -- scripts/parcours tests/parcours
$env:BANC_BRANCHE = "parcours-integration-2"
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --jeu elargi
Remove-Item Env:BANC_BRANCHE
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-ur1
```

## 8. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le banc PARCOURS-BANC-4 a révélé
3 ruptures d'urbanisme : R4 Paris 11e 75111000BL0012 (emprise 0 m² : retrait de 6 m appliqué « par prudence » à toutes
les limites ; terrain bâti non signalé), R5 Castelnau-le-Lez 34057000CM0412 (« R+2+A » d'une prescription GPU inutilisé
par le contrôle du gabarit ; PAPAG sans alerte), R6 Marseille 4e 132048180E0219 (servitude PM1 rangée en « PPRN hors
inondation » alors que le GPU publie l'information « Enveloppe d'application du PPR Inondation … (PPRI) », typeinf 21).

FAIT (branche urba-ruptures-1 depuis parcours-integration-2 083e4b4f ; code df502b67 ; non poussée) — tout derrière
l'interrupteur COPILOT_URBA_RUPTURES (valeur « actif », ÉTEINT par défaut, lu par plu-reglement-v1) :
1. enveloppe.ts : option urbaRuptures. Retrait sur limites « ambigu » citant 0 m et une valeur > 0 → non appliqué,
   « retrait sur limites non chiffré — à vérifier (0 m appliqué) », emprise = MAXIMUM, variante prudente (0 m² à Paris)
   écrite ; pas d'épannelage quand la hauteur est au plan non lue.
2. ruptures.ts (nouveau, pur) : alerteTerrainBati (BD TOPO via _shared/extension/bdtopoParcelle.ts ; absente →
   « non vérifié »), alertesPerimetreAttente (CNIG 05-07, L151-41 5°, seuil txt cité), niveauxDepuisGraphiques
   (niveaux_max depuis « R+n » d'une prescription, origine « prescription_graphique », jamais de mètres).
3. chiffres.ts : origine 'prescription_graphique', AlerteGabarit.champ 'contexte', alertes_prealables reprises par
   controlerGabarit (champ absent si interrupteur éteint).
4. risques.ts : informationPpri (typeinf 21 ET libellé inondation ; le code 21 = « projet de PPR » au standard CNIG
   v2024-01 p. 37, sans aléa) ; PM1 sans aléa écrit → PPRI ; plusieurs PM1 → PPRN « à vérifier ».
5. synthese.ts / complements.ts (option batiments) / rejeu.ts / plu-reglement-v1 : raccordement.
6. Tests : _shared/urbanisme/ruptures.test.ts (12, fixtures réelles dans fixtures/urba-ruptures-1, dont identité
   interrupteur éteint vs synthèses du banc). Suite urbanisme 93/93 ; banc 17/17 ; scores inchangés (référence 46/54,
   élargi 26/26). tsc ciblé : 0 erreur nouvelle.

RESTE : M06 en panne sans hauteur/emprise (rupture 1) ; BD TOPO non collectée par collecter-reel.mjs ; arrêtés des PM1
non lus ; légende « A » et seuil PAPAG à confirmer ; bande de 18 m de Paris lue dans le mauvais secteur (préexistant).

RÈGLES : ne jamais inventer de donnée ; jamais « conforme », « purgé », « norme bancaire » ; pas de push ni de
déploiement ; tout nouveau comportement derrière un interrupteur éteint ; ne pas toucher _shared/mission-carte/ ni
copilot-chat côté mission. Rejouer : docs/mon-petit-promoteur/URBA-RUPTURES-1-journal.md § 7.
```
