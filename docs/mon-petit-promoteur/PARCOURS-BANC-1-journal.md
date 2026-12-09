# PARCOURS-BANC-1 — Banc « Parcours complet » versionné et rejouable (lot PC-L)

Agent PARCOURS-BANC-1, 09/12/2026. Branche `parcours-banc-1`, créée depuis `mpp-integration-18` (4c572b59). Fichiers
**nouveaux** seulement (`scripts/parcours/`, `tests/parcours/`, ce journal) ; aucun fichier existant modifié, aucune branche
existante touchée. Aucun réseau, aucun modèle, aucune base, aucune dépense, aucun déploiement, pas de push.

## 1. Résultat

- **Score de départ sur `mpp-integration-18` : 36 / 100** (le rapport PARCOURS-COMPLET-1 estimait ≈ 38 à la main ; écarts
  expliqués au § 5).
- Le banc rejoue la **vraie** mission à la carte (grille `2026-12-b`, 8 modules ouverts) sur 4 parcelles réelles, deux
  entrées chacune (adresse / identifiant cadastral seul), soit 8 missions, en ≈ 2 s.
- Test de non-régression `tests/parcours/banc.test.ts` : **6 / 6** ; il fixe des **planchers** (total et chacun des
  13 blocs), pas des objectifs.

## 2. Fichiers

| Fichier | Rôle |
|---|---|
| `scripts/parcours/banc.ts` | banc : simule les outils du chat à partir des fixtures, exécute la mission avec les vrais exécutants (`executeursReels`, `prealablesReels`, `executerMission`, devis de la grille active, port de facturation en mémoire), note chaque étape, lit le dossier banque du site, calcule le score ; sortie tableau texte, `--json`, `--sortie <fichier>` |
| `scripts/parcours/banc-grille.ts` | grille sur 100 (13 blocs, PARCOURS-COMPLET-1 § 6) et calcul du score — module pur |
| `scripts/parcours/banc-horloge.ts` | horloge fixe du banc (09/12/2026 10:00 UTC) : le moteur DVF choisit ses millésimes d'après la date du jour |
| `scripts/parcours/preparer-fixtures.mjs` | régénère les fixtures depuis `_dvf-reel`, `_urba-reel` et un dossier de rejeu urbanisme (jamais lancé par le banc) |
| `tests/parcours/banc.test.ts` | planchers, réseau interdit, taille des fixtures, « aucune donnée inventée » |
| `tests/parcours/planchers.json` | planchers mesurés sur `mpp-integration-18` |
| `tests/parcours/fixtures/` | données figées (≈ 870 Ko au total, voir § 3) |

## 3. Données figées (fixtures, ≈ 870 Ko)

| Fixture | Contenu | Source et date |
|---|---|---|
| `parcelles.json` | 4 parcelles : Ascain AI0002, Ascain AP0350, Bayonne BC0009, Lyon 3e EM0156 (idu, contenance, point, adresse réelle si connue) | API Carto cadastre (collecte du 02/12/2026 ; lecture PARCOURS-COMPLET-1 du 09/12 pour AI0002 et BC0009) ; adresse de Bayonne : DVF 2022 |
| `dvf/<insee>-<année>.csv.gz` | geo-dvf 2021–2025 des communes 64065, 64102, 69383 : toutes les lignes, colonnes lues par le moteur seulement, gzip | `_dvf-reel` (DGFiP / Etalab, téléchargé le 02/12/2026). **Vérifié** : sortie du moteur `dvf-comparables-v1` identique avec les fichiers d'origine et les fixtures sur 16 configurations (4 points × 4 rayons/périodes) |
| `urbanisme/<idu>.json` | synthèse d'urbanisme d'AP0350 et EM0156 | rejeu hors ligne (`scripts/urbanisme/essai-reel-urba.ts`, code `mpp-integration-18`) de la collecte réelle du 02/12/2026 (GPU, règlement PDF, Géorisques, Mérimée) |
| `georisques/<idu>.json` | réponses brutes : zonage sismique, radon, argiles, risques GASPAR (+ URL, date, empreinte) | collecte du 02/12/2026 |
| `cadastre/<idu>.json` | propriétés API Carto (géométrie retirée) | collecte du 02/12/2026 |
| `moteur/moteur-ascain.json` | sortie réelle du service moteur du Studio (maquette, 35 planches, IFC valide, DPGF 1 934 757 € HT) | essai PARCOURS-COMPLET-1, Studio `mpp-integration-16` (a7af9e4), 09/12/2026 |
| `modele/decisions.json` | décisions du modèle **simulées** (message, appel `mission_carte`, adresse de validation, sélection = tout l'ouvert) | écrites à la main ; aucune réponse de l'utilisateur inventée |
| `constats.json` | constats déclarés avec leur preuve vérifiée par le banc (exécutants sur le PC, moteur prouvé, code DPGF → bilan, code des rendus) | PARCOURS-COMPLET-1 § 2, 4, 6 |

Chemin de chaque outil dans le banc :
- `get_parcelle_depuis_adresse` : adresse réelle (Bayonne) ou adresse de rejeu résolue sur la parcelle (hypothèse de l'essai,
  marquée « SIMULÉ ») ; **identifiant seul → 0 résultat** (comportement observé par PARCOURS-COMPLET-1 sur AI0002, même règle
  pour les autres) ; les outils par identifiant (`recuperer_parcelle`, `get_parcel_summary`…) répondent avec la parcelle, pour
  qu'une branche « entrée par identifiant » soit mesurable ;
- `get_dvf_comparables` : **vrai moteur** `dvf-comparables-v1` (`getDvfComparables`, fetch remplacé par
  `definirFetchPourTests`), mise en forme recopiée de `summarizeDvfDedicated` (non exporté de `copilot-chat/index.ts`) ;
- `synthese_urbanisme` : synthèse figée (ou rejouée par la branche, option `--urba-rejeu`) + `blocContraintes` ;
- `get_risks_georisques` : réponses brutes figées mises en forme par le banc (comme l'essai, pas par `risk-study`) ;
- outil inconnu, parcelle sans collecte : réponse « NON REJOUABLE HORS LIGNE » → étape notée « non rejouable ».

## 4. Notation et grille

Notes d'étape : **réussi** (livré) · **question** (la mission attend une réponse : statut `attente_utilisateur`) · **échec** ·
**hors mission** (module « bientôt » dans la grille active) · **PC d'Albé requis** (exécutant `moteur` ou `worker` du catalogue :
service moteur du Studio, worker Unreal — `constats.json`) · **non rejouable** (aucune donnée réelle collectée ; exclu du
dénominateur de son bloc, et ses dépendants aussi).

| Bloc | Poids | Règle de calcul (banc) |
|---|---|---|
| B1 Entrée adresse ET identifiant | 6 | 3 × part des M01 livrés par adresse **réelle** + 3 × part des M01 livrés par identifiant seul |
| B2 Urbanisme chiffré | 10 | M03 livré avec SDP > 0 (parcelles rejouables) |
| B3 Risques | 4 | M04 livré |
| B4 Marché + prix du neuf | 8 | 4 × M05 livré + 4 × prix du neuf (médiane VEFA de M05, ou M13 livré sans saisie) |
| B5 Programme | 6 | M06 livré |
| B6 Bilan sans saisie | 8 | M13 livré (une question compte 0) |
| B7 Pont mission → maquette | 10 | binaire : M07 commandé dans la mission (réussi ou sur le PC) sur au moins une parcelle |
| B8 Maquette, plans, IFC, DPGF | 12 | 6 si le moteur est prouvé (sortie réelle figée) + 6 × part de M07, M08, M09, M12a, M12b atteints par la mission |
| B9 DPGF → bilan | 4 | 1 si le code existe + 3 si M12a (hors PC) et M13 livrés dans la même mission (1,5 si M12a sur le PC) |
| B10 Visuels | 12 | M14, M15, M16 : livré sans PC 4 ; sur le PC 2 ; hors mission avec code prêt 1 |
| B11 Documents | 8 | 4 × M17 livré + 2 × M18 livré + 2 × page de garde du dossier banque « bilan calculé » quand M13 est livré |
| B12 Orchestration | 8 | 4 × part des 16 modules du parcours commandables en une validation + 4 × part des missions interrompues laissées en attente de reprise |
| B13 Indépendance du PC | 4 | binaire : aucun module du parcours hors mission ni sur le PC |

Modules du parcours : M01, M03, M04, M05, M06, M07, M08, M09, M12a, M12b, M13, M14, M15, M16, M17, M18.

## 5. Mesure sur `mpp-integration-18` (4c572b59)

Étapes (OK réussi · ? question · X échec · - hors mission · PC · nr non rejouable) :

| Module | AI0002 adr | AI0002 idu | AP0350 adr | AP0350 idu | BC0009 adr | BC0009 idu | EM0156 adr | EM0156 idu |
|---|---|---|---|---|---|---|---|---|
| M01 | OK | X | OK | X | OK | X | OK | X |
| M03 | nr | X | OK | X | nr | X | OK | X |
| M04 | nr | X | OK | X | nr | X | OK | X |
| M05 | OK | X | OK | X | OK | X | OK | X |
| M06 | nr | X | OK | X | nr | X | X | X |
| M07–M12b | - | - | - | - | - | - | - | - |
| M13 | nr | X | ? | X | nr | X | X | X |
| M14–M16 | - | - | - | - | - | - | - | - |
| M17 | nr | X | ? | X | nr | X | X | X |
| M18 | nr | X | OK | X | nr | X | X | X |
| mission | terminée | terminée | **en attente de saisie** | terminée | terminée | terminée | terminée | terminée |

Raisons principales : Ascain AP0350 M13 → **question** « Quel est votre prix de vente HT au m² habitable (logements neufs) pour
ce projet ? » après élargissement 2 km / 24 mois → 5 km / 36 mois → commune / 60 mois (phase 2 de BANQUE-DECLENCHEMENT-1) ;
Lyon 3e M06 → échec « enveloppe constructible non calculée (emprise au sol maximale ; pleine terre minimale ; hauteur
maximale) » ; identifiant seul → M01 « Adresse introuvable » partout.

| Bloc | Poids | Points | Détail |
|---|---|---|---|
| B1 | 6 | 3 | adresse réelle 1 / 1 ; identifiant seul 0 / 4 |
| B2 | 10 | 5 | M03 avec SDP > 0 : 1 / 2 (AP0350 1 190 m²) |
| B3 | 4 | 4 | 2 / 2 |
| B4 | 8 | 6 | M05 4 / 4 ; prix du neuf 2 / 4 (Bayonne 4 992 €/m², Lyon 3e 6 727 €/m², médianes VEFA à 2 km) |
| B5 | 6 | 3 | 1 / 2 |
| B6 | 8 | 0 | 0 / 2 (1 en attente d'une réponse) |
| B7 | 10 | 0 | M07 hors mission |
| B8 | 12 | 6 | moteur prouvé ; 0 / 5 atteints par la mission |
| B9 | 4 | 1 | code prêt |
| B10 | 12 | 3 | M14, M15, M16 hors mission, code prêt : 1 chacun |
| B11 | 8 | 1 | M17 0 / 2 ; M18 1 / 2 ; page de garde non mesurable (aucun bilan livré) |
| B12 | 8 | 4 | 8 / 16 modules commandables ; 1 / 2 interruptions laissées en attente (AP0350) |
| B13 | 4 | 0 | M07–M12b, M14–M16 hors mission |
| **Total** | **100** | **36** | |

Écarts avec l'estimation du rapport (≈ 38) : B4 compte 4 parcelles au lieu de 3 (Ascain AI0002 sans neuf : 6 au lieu de 7) ;
B11 = 1 (règle désormais écrite : M18 1 / 2 parcelles rejouables, M17 0, page de garde non mesurable) au lieu de 3 ; B12 = 4
au lieu de 3 (la phase 2 de `mpp-integration-18` laisse la mission d'Ascain en attente de la réponse au lieu de la clore).

Limites connues :
- DVF : fichiers de la commune seule ; un rayon de 2 ou 5 km qui déborde sur les communes voisines (Ascain, Lyon 3e) n'en voit
  pas les ventes. Le 3e palier « commune entière » passe `rayon_m: null`, que l'outil du chat traduit en 2 km (comportement du
  code, reproduit).
- Lyon : le banc passe le code d'arrondissement 69383 (comme l'essai) ; l'API Carto renvoie `code_insee` 69123 pour cette
  parcelle (fixture `cadastre/69383000EM0156.json`) — à vérifier dans le chat réel (`resolveDvfCode` ne convertit que Paris).
- Bâti existant (`lireBati`, base) non lu : « non vérifié », comme sans base.
- Bayonne BC0009 et Ascain AI0002 : aucune collecte urbanisme ni Géorisques → M03, M04 et dépendants non rejouables. Pour les
  ajouter : `scripts/urbanisme/collecter-reel.mjs` sur le PC, puis `preparer-fixtures.mjs` (ajouter l'idu à `IDU_URBA`) et passer
  `urbanisme` / `georisques` à `true` dans `parcelles.json`.
- Le banc appelle `executerMission` directement (comme l'essai), pas l'outil `mission_carte` complet : une branche qui change
  l'orchestration (mission asynchrone, nouveaux exécutants moteur) peut demander d'adapter `rejouer()` dans `banc.ts` (un seul
  endroit) ; les statuts `en_attente` / `en_cours` d'un module « moteur » ou « worker » sont déjà notés « PC d'Albé requis ».

## 6. Commandes PowerShell

Lancer le banc et le test sur `parcours-banc-1` (worktree jetable, dépôt principal intouché) :

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-banc parcours-banc-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-banc\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-banc
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
New-Item -ItemType Directory -Force C:\Temp | Out-Null
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --sortie C:\Temp\banc-parcours.json
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-banc
```

Mesurer une AUTRE branche (ex. `parcours-mission-1`, `parcours-async-1`, `parcours-pont-1`) : on pose les fichiers du banc
dans un worktree jetable de cette branche, sans rien commiter :

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$B = "parcours-mission-1"   # ou parcours-async-1, parcours-pont-1…
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-banc-$B $B
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-banc-$B\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-banc-$B
git restore --source parcours-banc-1 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --sortie C:\Temp\banc-$B.json
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-banc-$B
```

Le gain de la branche = son total moins 36 (et bloc par bloc dans le tableau). Si la branche améliore la **synthèse
d'urbanisme** (lecture des hauteurs, PLU-H…), la rejouer avec SON code avant le banc (sur une copie de la collecte :
`_urba-reel` n'est jamais réécrit) :

```powershell
# dans le worktree de la branche, avant la commande du banc
New-Item -ItemType Directory -Force C:\Temp\banc-urba | Out-Null
Copy-Item -Recurse -Force C:\Users\maigr\Dev\_urba-reel\64065000AP0350, C:\Users\maigr\Dev\_urba-reel\69383000EM0156 C:\Temp\banc-urba\
node --experimental-transform-types --no-warnings --import $S scripts/urbanisme/essai-reel-urba.ts --dossier C:\Temp\banc-urba --seulement 64065000AP0350,69383000EM0156
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --urba-rejeu C:\Temp\banc-urba --sortie C:\Temp\banc-$B.json
Remove-Item -Recurse -Force C:\Temp\banc-urba
```

Relever les planchers (seulement après un gain mesuré sur une branche intégrée) : modifier `tests/parcours/planchers.json`
avec les valeurs du tableau, jamais au-dessus.

Régénérer les fixtures (nouvelle collecte ; rejeu urbanisme fait d'abord dans `C:\Temp\banc-urba` comme ci-dessus) :

```powershell
node scripts/parcours/preparer-fixtures.mjs --dvf C:\Users\maigr\Dev\_dvf-reel --urba C:\Users\maigr\Dev\_urba-reel --urba-rejeu C:\Temp\banc-urba --code "mpp-integration-18 4c572b59"
```

## 7. Ce qui a été vérifié dans la VM

- Banc sur `mpp-integration-18` : 36 / 100, 8 missions, ≈ 2 s ; identique avec `--urba-rejeu` (rejeu du code de la branche).
- `tests/parcours/banc.test.ts` : 6 / 6 (dont « aucun appel réseau pendant le banc »).
- Équivalence des fixtures DVF réduites : 16 / 16 sorties du moteur identiques aux fichiers d'origine.
- Rejeu urbanisme (code `mpp-integration-18`) : AP0350 enveloppe partielle 595 m², 6 m, 2 niveaux, SDP 1 190 m² ; EM0156
  hauteur non lue → SDP nulle (identique au rapport).

## 8. Récapitulatif pour Codex

```
PARCOURS-BANC-1 (Mimmoza, 09/12/2026) — lot PC-L de PARCOURS-COMPLET-1 : banc « Parcours complet » versionné et rejouable.
Branche parcours-banc-1 (depuis mpp-integration-18, 4c572b59), dépôt mimmoza-front-v2 ; fichiers NOUVEAUX seulement :
scripts/parcours/banc.ts (banc), banc-grille.ts (grille 13 blocs / 100, module pur), banc-horloge.ts (horloge fixe
09/12/2026 10:00 UTC), preparer-fixtures.mjs (régénère les fixtures) ; tests/parcours/banc.test.ts (planchers),
tests/parcours/planchers.json, tests/parcours/fixtures/ (≈ 870 Ko) ; docs/mon-petit-promoteur/PARCOURS-BANC-1-journal.md.
Principe : la VRAIE mission à la carte (executeursReels + prealablesReels + executerMission, devis de la grille active
2026-12-b, PortFacturationMemoire) est rejouée sur 4 parcelles réelles (Ascain 64065000AI0002 et AP0350, Bayonne
64102000BC0009, Lyon 3e 69383000EM0156), entrée par adresse puis par identifiant seul ; outils du chat simulés depuis des
données réelles figées : DVF = vrai moteur dvf-comparables-v1 (getDvfComparables + definirFetchPourTests) sur geo-dvf
2021-2025 réduits aux colonnes lues (vérifié identique, 16/16) ; urbanisme = synthèse du rejeu hors ligne de la collecte du
02/12/2026 (ou --urba-rejeu <dossier> rejoué par la branche) ; Géorisques = réponses brutes du 02/12 ; identifiant seul →
géocodeur 0 résultat (observé). Décisions du modèle simulées (fixtures/modele/decisions.json), aucune réponse utilisateur
inventée. Chaque étape est notée réussi / question / échec / hors mission / PC d'Albé requis (exécutant moteur ou worker,
constats.json) / non rejouable (exclu du dénominateur).
Score de départ sur mpp-integration-18 : 36/100 (B1 3, B2 5, B3 4, B4 6, B5 3, B6 0, B7 0, B8 6, B9 1, B10 3, B11 1, B12 4,
B13 0). Test : 6/6, planchers = ces valeurs (le score ne doit pas baisser ; ce ne sont pas des objectifs).
Relancer sur une autre branche : worktree jetable de la branche, `git restore --source parcours-banc-1 --worktree --
scripts/parcours tests/parcours`, puis node --experimental-transform-types --no-warnings --import
./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts
(journal § 6). Limites : DVF de la commune seule ; BC0009 et AI0002 sans collecte urbanisme (M03/M04 non rejouables) ; banc
branché sur executerMission (une mission asynchrone peut demander d'adapter rejouer() dans banc.ts).
Aucun réseau, aucun modèle, aucune base, aucune dépense, pas de push, aucun déploiement.
```
