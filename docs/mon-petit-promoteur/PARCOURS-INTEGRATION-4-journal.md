# PARCOURS-INTEGRATION-4 — journal (11/12/2026)

Agent PARCOURS-INTEGRATION-4. Branche `parcours-integration-4`, créée depuis `film-l5-1` (b43edaec), qui contient
`parcours-integration-3` (d1affe6c) et `film-mission-1` (b87ad62a). C'est une PROPOSITION : pas de push, aucun
déploiement, aucune migration appliquée, aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la base,
aucun prix actif changé, aucune assertion existante modifiée, aucun golden régénéré.

Journaux lus avant la fusion : `BILAN-SECOND-PRIX-1`, `FAISA-VARIANTES-1`, `URBA-SUITE-1`, `OFFRE-GRILLE-1`, `FILM-L5-1`,
`FILM-MISSION-1`, `PARCOURS-INTEGRATION-3`, `PARCOURS-BANC-5` (dans `docs/mon-petit-promoteur/`). Aucun fichier
`NUIT-BRANCHES*` n'existe dans le dossier `docs/` du dépôt, sur aucune des branches concernées (il vit dans les documents
du Projet, non lisibles depuis cette session).

## 1. Fusions

| # | Commit | Branche fusionnée | Base commune avec `film-l5-1` | Conflits |
|---|---|---|---|---|
| 1 | `f4ac8808` | `bilan-second-prix-1` (bd497909) | b87ad62a (film-mission-1) | aucun |
| 2 | `dcb7f7e2` | `faisa-variantes-1` (8cc89528), dont le commit « GOLDEN À VALIDER PAR ALBÉ » 0602932f | d1affe6c | aucun ; `copilot-chat/index.ts` fusionné automatiquement |
| 3 | `99658318` | `urba-suite-1` (db9d336d) | d1affe6c | aucun ; `copilot-chat/index.ts` fusionné automatiquement |
| 4 | `1ffe6f8f` | `offre-grille-1` (949e2101), **grille 2026-12-d INACTIVE** | d1affe6c | aucun |
| 5 | (ce commit) | journal | — | — |

**Rien perdu (vérifié mécaniquement).** Pour chaque branche, le diff complet « base commune → branche » a été réappliqué à
l'envers sur la tête de `parcours-integration-4` (`git apply --check -R`) : il s'applique en entier pour les quatre
branches, et aussi pour `d1affe6c → film-l5-1`. Toutes les lignes de chaque branche sont donc présentes, inchangées.

## 2. Changements (AVANT / APRÈS)

Aucun conflit textuel : aucune ligne n'a été écrite à la main. Les seuls fichiers touchés par plus d'une branche sont
`supabase/functions/copilot-chat/index.ts` (film-l5-1, faisa-variantes-1, urba-suite-1). Les zones sont disjointes ;
voici ce que donne la fusion automatique, pour relecture.

### 2.1 `copilot-chat/index.ts` — zones modifiées par chaque branche

| Zone | AVANT (`film-l5-1`) | APRÈS (`parcours-integration-4`) |
|---|---|---|
| imports l. ~164 (film-l5-1) | imports du film (`mission-film`, scénarios) | inchangé |
| `executeToolLieu` l. ~5180-5195 (film-l5-1) | branchement film | inchangé |
| import `variantes-programme.ts` l. ~175 | `executerComparerProgrammes` importé de `variantes-programme.ts` | retiré de cet import, réimporté de `variantes-sources.ts` sous le même nom (`executerComparerProgrammesSources as executerComparerProgrammes`) + `AVIS_PROGRAMMES_REDIGES`, `CHAMP_SOURCES_TOUR`, `offreVariantes`, `programmesCalculesAuTour`, `SortieDuTour` |
| fin des imports l. ~319 | — | `import { champsZonageSecteurCc, secteurCcActif } from '../_shared/urbanisme/secteurCc.ts';   // URBA-SUITE-1` |
| `summarizeGpu` vue zonage | `zones: Array.isArray(items.zones) ? items.zones : [],` | idem + `...champsZonageSecteurCc(stats, items),` (vide interrupteur éteint) |
| `callGpu` | corps : `idu` seul | + bloc `if (vue === 'zonage' && secteurCcActif(...)) { body.geometrie / body.idu }` (COPILOT_URBA_RNU) |
| `runOrchestrator` début | `const toolCallsLog = …` | + `const variantesSourcees = variantesProgrammeActif(...)` ; `const sortiesDuTour: SortieDuTour[] = []` |
| appel d'outil | `: tu.input;` | + branche `OUTIL_VARIANTES_PROGRAMME && variantesSourcees` (sources du tour posées par le serveur) ; `if (variantesSourcees) sortiesDuTour.push(...)` |
| fin du tour | garde `AVIS_VARIANTES_REDIGEES` | + garde `AVIS_PROGRAMMES_REDIGES` (programmes rédigés sans l'outil, interrupteur allumé) |

### 2.2 Autres fichiers (une seule branche chacun : contenu = celui de la branche)

| Fichier | AVANT (`film-l5-1`) | APRÈS |
|---|---|---|
| `_shared/mission-file/dossierMoteur.ts` | second bilan : prix de M05 seul | + `COPILOT_SECOND_BILAN_PRIX_M13` (prix retenu par M13 ; éteint = appel d'avant) |
| `_shared/mission-file/bilanSecondPrix.test.ts` | absent | 6 tests |
| `copilot-chat/agent/variantes-sources.ts`, `agent/faisa-variantes-1.test.ts`, fixtures `faisa-variantes-1/*` | absents | nouveaux |
| `evals/copilot/fiabilite/cas.ts`, `etat-reference.json` | 69 cas | + FIA-V04, FIA-V05 ; **`etat-reference.json` = GOLDEN À VALIDER PAR ALBÉ (0602932f, D-F2)** |
| `_shared/urbanisme/secteurCc.ts`, `urba-suite-1.test.ts` (×2), fixture `carte-communale-reel-20261202.json` | absents | nouveaux |
| `_shared/urbanisme/synthese.ts` | `synthese.rnu` sans secteur lu | secteur de carte communale lu (2 lignes) |
| `copilot-chat/agent/mission-carte-saisie.ts` | TYPESECT 03 seul arrêté | + TYPESECT 02 arrêté (D-M06-3), derrière `COPILOT_MISSION_M06_QUESTION` |
| `gpu-parcelle-v1/index.ts` | couche `secteur-cc` non lue | lue sur la parcelle, derrière `COPILOT_URBA_RNU` |
| `scripts/urbanisme/collecter-reel.mjs` | sans `bdtopo-batiments` | avec (D-UR-4) |
| `_shared/billing/catalogue.ts` | `export const VERSION_GRILLE = '2026-12-b';` | `export const GRILLE_2026_12_D_ACTIVE = false as boolean;` puis `VERSION_GRILLE = GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-b'` ; `MODULES_MISSION` / `PACKS_MISSION` = ceux de 2026-12-b tant que `false` |
| `_shared/billing/grille-2026-12-d.ts` (+ test), `migrations_a_decider/20261210120000_offre_grille_2026_12_d{,_rollback}.sql` | absents | nouveaux, **inactifs, non appliqués** |

`GRILLE_2026_12_D_ACTIVE` reste `false` : la grille active est 2026-12-b à l'identique (empreinte `99a1fa79`, testée).

## 3. Grilles candidates : état et recommandation (À VALIDER PAR ALBÉ)

### 3.1 Les grilles présentes dans la branche (mesurées, rien activé)

| Grille | Fichier | Contenu par rapport à 2026-12-b | Empreinte | Quand elle sert |
|---|---|---|---|---|
| **2026-12-b** (ACTIVE) | `catalogue.ts` | — | `99a1fa79` | toujours (migration appliquée) |
| 2026-12-c (M07) | `grille-m07.ts` | M07 « disponible », libellé « Conception 3D, plans, IFC et DPGF par le moteur », mention pro ; prix 49 € inchangé | `08e6c3cc` | sélection avec M07 **et** `COPILOT_MISSION_M07=actif` |
| 2026-12-f (film) | `grille-film.ts` | 2026-12-c + M15 « disponible » (1 490 € inchangé) | `0dbc9c63` | sélection avec M15 **et** `COPILOT_MISSION_FILM=actif` |
| 2026-12-d (packs) | `grille-2026-12-d.ts` | packs P1 790 / P2 2 290 / P3 3 690 €, banque 359 € (M17 retiré), « Dossier projet » 390 € (option A) ; aucun statut changé | A `abdc6cd8`, B `d95543a0` | jamais (`GRILLE_2026_12_D_ACTIVE = false`) |

Choix au devis (`copilot-chat/agent/mission-carte.ts` l. 275 et 333) : M15 dans la sélection → 2026-12-f ; sinon M07 →
2026-12-c ; sinon la grille active. Une validation n'est acceptée que si la version ET l'empreinte du bloc correspondent
(`grilleDuBloc`, `grilleFilmDeVersion`).

### 3.2 Le problème si on les active séparément (mesuré dans la copie, sans rien modifier)

2026-12-c et 2026-12-f sont calculées **sur la grille active du moment** (`modulesGrilleM07(MODULES_MISSION)`, packs =
`PACKS_MISSION`). Si 2026-12-d devenait active, elles changeraient de contenu **sans changer de nom** :

| Grille | Empreinte aujourd'hui | Si 2026-12-d option A active | Si option B active |
|---|---|---|---|
| 2026-12-c | `08e6c3cc` | `fbfc0ae3` (packs de d) | `663a360c` |
| 2026-12-f | `0dbc9c63` | `693fcf84` | `9822f1d3` |

Conséquences : (1) deux contenus différents sous le même numéro de version, contraire à la procédure MC-0 (« une grille
publiée ne se modifie pas ») ; (2) un devis 2026-12-c ou 2026-12-f émis avant l'activation serait refusé à la validation
(empreinte différente) ; (3) en option B, `modulesGrilleM07` réécrit le libellé de M07 : « Dossier projet : maquette 3D,
plans, IFC et DPGF » (2026-12-d B) devient « Conception 3D, plans, IFC et DPGF par le moteur » — collision de libellés ;
(4) 2026-12-c et 2026-12-f n'ont **aucune** ligne en base (aucune migration) alors que 2026-12-d en a une.

### 3.3 Recommandation : une grille unique `2026-12-g`

Une seule grille, publiée **une seule fois**, au moment où M07 s'ouvre (c'est déjà la recommandation D-OG-5 : activer 2026-12-d
avec M07) :

- base : 2026-12-d, **option A** (recommandation OFFRE-GRILLE-1 D-OG-3 ; M07 seul reste à 49 €) ;
- + l'ouverture de M07 de 2026-12-c (statut, libellé, mention) ;
- + l'ouverture de M15 de 2026-12-f si le film ouvre **le même jour** ; sinon une grille suivante (`2026-12-h`) le jour du
  film, toujours en entier, jamais en « delta » sur la grille active ;
- un seul bloc SQL (`catalogueEnSql(grille)`) dans une seule migration qui remplace `20261210120000_offre_grille_2026_12_d.sql`,
  appliquée puis `copilot-chat` + site déployés **juste après** (sinon CATALOGUE_DESYNCHRONISE, rien débité) ;
- `grille-m07.ts` et `grille-film.ts` ne servent plus qu'à relire les devis déjà émis en 2026-12-c / 2026-12-f : il faut
  alors les **figer** (base = la liste de modules de 2026-12-b écrite en dur, plus `MODULES_MISSION`) pour que leurs
  empreintes `08e6c3cc` / `0dbc9c63` ne bougent plus ;
- les interrupteurs `COPILOT_MISSION_M07` / `COPILOT_MISSION_FILM` gardent leur rôle d'exécution (tâche de fond, moteur,
  worker) mais ne choisissent plus la grille.

Lettre `g` : `e` a été laissée libre par FILM-MISSION-1 sans usage ; `g` suit clairement c, d et f et n'apparaît nulle part
dans le dépôt. Ce lot ne l'écrit PAS (aucune grille activée ni créée) : c'est un lot à part, après validation.
Tests qui changeront dans ce lot d'activation (liste d'OFFRE-GRILLE-1 § 4) : `catalogue-table` n° 1, 3, 6, 7 ;
`grille-2026-12-b` n° 1, 3, 6, 9 ; `integration14-packs` n° 2, 3 ; `mission` n° 10 ; `grille-2026-12-d` n° 1, 2 ; plus
`grille-m07` et `grille-film` s'ils sont figés.

## 4. Tests (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau ni modèle)

Commande serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <fichiers>`.
Site : même chose sans `deno-node.mjs`, avec `ESBUILD_MODULE=<esbuild Linux 0.28.2>/lib/main.js` (VM seulement).

### 4.1 Tout éteint = `parcours-integration-3`

| Contrôle | Résultat |
|---|---|
| `_shared/mission-file/filmMissionEteint.test.ts` (`__fixtures__/film-mission-1/eteint-avant.json`, écrit sur d1affe6c) | **2/2, à l'octet près** |
| `copilot-chat/agent/mission-m06-1.test.ts` (`__fixtures__/mission-m06-1/eteint-avant.json`) | **11/11** |
| `copilot-chat/agent/urba-suite-1.test.ts` n° 4 et 5 (même `eteint-avant.json`) | **5/5** |
| `copilot-chat/agent/parcours-integration-3.test.ts` | **4/4** |
| fichiers `eteint-avant.json` | aucun modifié depuis d1affe6c (le seul ajouté est celui de film-mission-1) |
| grille active | 2026-12-b, empreinte `99a1fa79` (`grille-2026-12-d` n° 1) |

### 4.2 Nouveaux tests de chaque branche

| Fichier | Résultat |
|---|---|
| `_shared/mission-file/bilanSecondPrix.test.ts` | **6/6** |
| `copilot-chat/agent/faisa-variantes-1.test.ts` | **10/10** |
| `_shared/urbanisme/urba-suite-1.test.ts` | **9/9** |
| `copilot-chat/agent/urba-suite-1.test.ts` | **5/5** |
| `_shared/billing/grille-2026-12-d.test.ts` | **10/10** |
| `copilot-chat/agent/film-l5-1.test.ts` | **10/10** |
| `_shared/mission-file/filmMission.test.ts` | **11/11** |
| site `rendu/filmL51Front.test.ts` | vert (lot site ci-dessous) |

### 4.3 Existants

- **Billing** : `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés, comme avant), `grille-2026-12-d` 10, `grille-film` 2,
  `grille-m07` 3, `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 — **0 échec**.
- **Goldens** : `registre-golden` **17/17**, `mission-carte-golden` **11/11**, `urbanisme-golden` **11/11** (aucun régénéré).
- **Mission** : mission-file `bilanSecondPrix` 6, `filmMission` 11, `filmMissionEteint` 2, `fond` 3, `identite` 3,
  `missionM07` 6, `parcoursIntegration` 5, `parcoursIntegration2` 4, `tranche` 6 ; mission-carte `configurateur` 7,
  `execution` 8, `parcelleCadastrale` 10, `port-supabase` 10 ; agent `banque-declenchement-1` 14, `-phase2` 13, `-phase3` 10,
  `branchements-chat-1-chaine` 12, `branchements-chat-2` 6, `faisabilite-variantes-1` 12, `film-titre-1` 9,
  `integration3-facturation` 3, `intention-mission` 5, `mission-carte-documents` 9 (+4 sautés), `-interrupteur` 3, `-reel` 8,
  `-tick` 2, `mission-carte` 5, `mission-fond` 6, `mission-m06-1` 11, `mission-m07` 5, `mission` 48,
  `parcours-integration-1` 4, `-2` 6, `-3` 4, `parcours-mission-1` 14, `studio-mission` 2 — **0 échec**.
- **Urbanisme** : `_shared/urbanisme/*.test.ts` **110/110** (20 fichiers) ; `gpu-parcelle-v1` `logique` 3 + `logique-urba3` 1 ;
  `faisabilite-variantes-allume` 10/10.
- **Serveur complet** (`copilot-chat/*`, `copilot-chat/agent/*`, `_shared/{mission-carte, mission-file, projet, billing,
  conversation, moteur}`, `_shared/*/tests`, 178 fichiers) : **1 197 tests, 1 174 réussis, 15 échecs, 8 sautés**. Les 15 :
  - **12 préexistants** (identiques à PARCOURS-INTEGRATION-3 § 3.3 et URBA-SUITE-1 § 3.2) : 10 fichiers SQL (paquet
    `npm:@electric-sql/pglite` absent de la VM : `conception-c9` 1 test, `contrat-sql`, `extension-sql`, `studio-sql`, `studio`,
    `vis04-sql`, `vis10-sql`, `vis14-sql`, `vis18b-sql`, `vis19-temoins-sql`) ; `lecture-reponses` n° 7 et `securite-p0-bilan`
    n° 7 (câblage d'index.ts, « expected 3, actual 4 ») ;
  - **2 ÉCHECS ATTENDUS (décision D-L5-1, NON modifiés)** : `copilot-chat/agent/mission-film.test.ts` l. 65
    (`SCENARIO_AU_DEVIS_OUVERT` attendu `false`, vaut `true`) et l. 88 (`raisonFilmImpossible(env())` attendu « choix du
    scénario du film au devis pas encore ouvert », vaut `null`) → fichier **4/6**, comme sur `film-l5-1` ;
  - **1 NOUVEAU, dû au cumul des fusions** : `copilot-chat/allegement-deploiement.test.ts` n° 4 « copie de 3633697 octets :
    l'allègement n'a pas eu lieu ». L'allègement A BIEN EU LIEU (271 types effacés, 0 repli, 0 fichier manquant) ; le test
    utilise un seuil fixe de **3 600 000 octets** comme témoin. `film-l5-1` était à 3 596 155 ; les ajouts de
    faisa-variantes-1 (+≈27 Ko, `variantes-sources.ts`), urba-suite-1, bilan-second-prix-1 et offre-grille-1 le font passer à
    3 633 697. Assertion NON modifiée : voir décision D-PI4-2.
- **Site** (13 fichiers : `filmL51Front`, `configM07Front1`, `parcoursAffichage1`, `rendu`, `configurateur`,
  `configurateurPrix`, `suiviRenduChat`, `reponseMission`, `livrablesMission`, `agentLogique`, `journalMission`,
  `lib/billing/grilleValidee`, `grilleCatalogue`) : **93 tests, 91 réussis, 0 échec, 2 sautés** (aperçus facultatifs). Aucune
  des quatre branches fusionnées ne touche `src/`.

### 4.4 Taille, tsc, ESLint

- **`taille-deploiement` 5/5** : copie déployée de copilot-chat **3 633 697 octets** (257 fichiers ; sources 6 337 473 octets,
  277 fichiers), sous 4 000 000. Marge restante : 366 303 octets.
- **tsc `--strict --noEmit`** : `tsconfig.index.json` (copilot-chat/index.ts entier et ses imports) **0 erreur**. Ciblé, avec
  en plus `noUnusedLocals` / `noUnusedParameters` : `dossierMoteur.ts`, `bilanSecondPrix.test.ts`, `variantes-sources.ts`,
  `faisa-variantes-1.test.ts`, `secteurCc.ts`, `synthese.ts`, les deux `urba-suite-1.test.ts`, `mission-carte-saisie.ts`,
  `gpu-parcelle-v1/index.ts`, `catalogue.ts`, `grille-2026-12-d.ts` (+ test), `grille-film.ts`, `grille-m07.ts` : **0 erreur**
  (avec une déclaration minimale, hors dépôt, du module `https://deno.land/std@0.224.0/assert/mod.ts`, résolu à l'exécution
  par `std-assert.mjs`).
- **ESLint** (configuration du dépôt, paquets aux mêmes versions installés hors du montage) sur les 14 fichiers du site
  touchés depuis `parcours-integration-3` (tous venus de film-mission-1 / film-l5-1 ; aucun par les 4 fusions) : **aucun
  problème nouveau** ; 10 déjà présents et listés par FILM-L5-1 : `CarteSuiviRendu.tsx` 4 et `PanneauMissions.tsx` 2
  (`react-hooks/set-state-in-effect`), `travauxLogique.ts` 2 (`no-unused-vars`), `dossierClientLogique.ts` 2
  (`no-irregular-whitespace`).
  Pour information, fichiers serveur apportés par les fusions (non corrigés, contenu des branches gardé tel quel) :
  `variantes-sources.ts` 5 `no-irregular-whitespace` (espaces insécables dans des textes) + 2 `no-unused-vars` (l. 501, 526),
  `mission-carte-saisie.ts` 2 `no-irregular-whitespace`, `_shared/urbanisme/urba-suite-1.test.ts` 3 `no-unused-vars`,
  `evals/copilot/fiabilite/cas.ts` 1 `no-explicit-any`.

### 4.5 Banc `parcours-banc-5` (293b24f1) contre `parcours-integration-4`

`scripts/parcours` et `tests/parcours` extraits de `parcours-banc-5` dans la copie (NON versionnés ici, retirés après).
« Allumés + nouveaux » = mode « interrupteurs allumés » avec en plus, dans l'environnement, `COPILOT_SECOND_BILAN_PRIX_M13`,
`COPILOT_VARIANTES_PROGRAMME` et `COPILOT_URBA_RNU` à `actif`.

| Jeu / grille | Production | Interrupteurs allumés | Allumés + nouveaux | `parcours-integration-3` (PARCOURS-BANC-5) |
|---|---|---|---|---|
| référence, v5 | **45** | **65,45** | **65,45** | 45 / 65,45 |
| référence, v4 | **46** | **65,45** | **65,45** | 46 / 65,45 |
| élargi, v5 | **22** | **28,24** | **28,24** | 22 / 28,24 |
| élargi, v4 | **26** | **28,91** | **28,91** | 26 / 28,91 |

Par parcelle (v5) : production Ascain AI0002 45, AP0350 45, Bayonne 30, Lyon 51 ; Paris 22, Marseille 22, Ladapeyre 19,
Riguepeu 19, Saint-Pierre 22, Castelnau 22. Allumés : 61,25 / 72,45 / 34,25 / 51,25 ; 22,25 / 26,25 / 23,25 / 23,25 /
26,25 / 42,25. En v4, allumés élargi : Paris 26,25 (le reste identique).

Tests du banc (`banc.test.ts` + `banc-elargi.test.ts`) : `BANC_BRANCHE=parcours-integration-3` **19/19** (aussi avec les 3
nouveaux interrupteurs dans l'environnement) ; `BANC_BRANCHE=parcours-integration-4` **19/19** (branche sans planchers
propres : planchers communs).

Pourquoi rien ne bouge : B9 reste à 1 (« DPGF de M07 livrée, second bilan refusé : aucun prix de vente du neuf ») car le
banc rejoue M07 AVANT M13 (D-BSP-2, hors périmètre) ; urba-suite-1 agit dans `gpu-parcelle-v1`, que le banc n'appelle pas
(synthèses figées, D-US1-3) ; faisa-variantes-1 est mesuré par le banc de fiabilité, pas par celui-ci.

## 5. Limites

1. **`mission-film.test.ts` l. 65 et 88** : 2 échecs attendus tant que D-L5-1 n'est pas tranchée (non modifiés).
2. **`allegement-deploiement` n° 4** : nouveau rouge par seuil fixe (3,6 Mo), pas par régression de l'allègement (D-PI4-2).
3. **Banc** : ne mesure aucun des trois nouveaux interrupteurs (voir § 4.5) ; scores identiques à PI-3.
4. **Grilles** : trois candidates coexistent, aucune activée ; elles dérivent si l'une devient active (§ 3.2).
5. **`etat-reference.json` (banc de fiabilité)** entre avec le commit GOLDEN 0602932f de faisa-variantes-1 : à valider (D-F2).
6. Banc de fiabilité (`evals/copilot/fiabilite`) non relancé ici (FAISA-VARIANTES-1 l'a mesuré : éteint 65 verts + FIA-A06
   rouge attendu ; allumé 66 verts) ; aucun de ses fichiers n'a changé à la fusion.
7. Tests site lents (`rapportExport`, `vis16Plaquette`, `rendu/export/*`) non relancés : aucune fusion ne touche `src/`.
8. Le taille-deploiement par commit intermédiaire n'a pas été mesuré (l'écart de +27 Ko de faisa-variantes-1 est celui de
   son journal) : le franchissement des 3,6 Mo est attribué au cumul, pas à une branche seule.
9. Le fetch vers le dépôt monté a laissé un `.git/objects/pack/pack-43cb7b5b….keep` (suppression interdite dans la VM) :
   non touché, à supprimer quand aucune commande git ne tourne.

## 6. Liste unique : déploiements, secrets, migrations, interrupteurs — ordre recommandé

Tous ÉTEINTS par défaut ; seule la valeur exacte indiquée les allume. Secrets Supabase communs au projet. Préproduction
d'abord, UN PAR UN, en vérifiant à chaque fois. Mise en production : AUTRE conversation. Retour arrière :
`supabase secrets unset <NOM>` (et le `rollback` de chaque migration).

| # | Action | Lu par / cible | Effet | Source |
|---|---|---|---|---|
| 0 | **Redéployer** `copilot-chat`, `gpu-parcelle-v1`, `plu-reglement-v1` (importe `_shared/urbanisme/synthese.ts`), `dvf-comparables-v1` (PI-1) + **site** depuis `parcours-integration-4` | — | code présent, tout éteint = `parcours-integration-3` | PI-3, URBA-SUITE-1, FILM |
| 0 b | `COPILOT_MISSION_CARTE=actif` | copilot-chat | outil « mission à la carte » ; prérequis de tout ce qui suit | CONFIG-1 |
| 1 | `COPILOT_MISSION_FOND_SECRET=<≥ 32 caractères>` + Vault `mission_fond_secret` (même valeur) + **migration à décider** `20261209150000_pa1_mission_carte_avancer_cron.sql` puis `.verification.sql` | copilot-chat, cron | secret de la route de fond | PI-1 |
| 2 | `COPILOT_MISSION_ASYNC=actif` | copilot-chat | mission de fond | PI-1 |
| 3 | `COPILOT_INSEE_ARRONDISSEMENT=actif` et `DVF_ARRONDISSEMENT_FOURNI=actif` | copilot-chat, dvf-comparables-v1 | arrondissements Paris / Lyon / Marseille | PI-1 |
| 4 | `COPILOT_URBA_CHIFFRES=actif` | copilot-chat, plu-reglement-v1 | règles chiffrées | PI-2 |
| 5 | `COPILOT_VARIANTES_PROGRAMME=actif` (+ `COPILOT_VARIANTES_PROGRAMME_OFFRE` : absent = gratuit complet, `mission` = aperçu, D-A) | copilot-chat | trois programmes calculés, entrées résolues par provenance | FAISA-VARIANTES-1 (D-F1) |
| 6 | `COPILOT_URBA_RUPTURES=actif` | plu-reglement-v1 | ruptures (Paris, BD TOPO, PAPAG, PPRI) | URBA-RUPTURES-1 |
| 7 | `COPILOT_URBA_RNU=actif` — après relecture Légifrance ; **exige le n° 0** (gpu-parcelle-v1 ET copilot-chat de cette branche) | plu-reglement-v1, **gpu-parcelle-v1**, copilot-chat | RNU / carte communale, secteur `secteur-cc` lu sur la parcelle | URBA-RNU-1, URBA-SUITE-1 (D-US1-1) |
| 8 | `COPILOT_MISSION_PLAFOND_SAISI=actif` | copilot-chat | M06 « au plus N logements » | PI-1 |
| 9 | `COPILOT_MISSION_M06_QUESTION=actif` | copilot-chat | question de M06 ; arrêts TYPESECT 03 **et 02** (D-M06-3) si `synthese.rnu` | MISSION-M06-1, URBA-SUITE-1 |
| 10 | `COPILOT_MISSION_REPLI_ECLN=actif` | copilot-chat | repli ECLN du prix de M13 | PARCOURS-MISSION-1 |
| 11 | `PROJET_CORE_ACCEPTER_V2=1` puis `COPILOT_MISSION_PONT_PROJET=actif` | fonctions projet, copilot-chat | pont mission → projet | PI-1 |
| 12 | `COPILOT_MISSION_MOTEUR_DOSSIER=actif` (+ service moteur sur le PC d'Albé) | copilot-chat | exécutant long M07 | PI-1 |
| 13 | **Grille unique** (§ 3.3, décisions D-OG-1 à D-OG-5 et D-PI4-1) : migration qui remplace `migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql`, puis redéploiement `copilot-chat` + site **juste après** | base, copilot-chat, site | packs, M07 (et M15 si même jour) | OFFRE-GRILLE-1, PI-4 |
| 14 | `COPILOT_MISSION_M07=actif` — après 1, 2, 12, 13 et le site déployé | copilot-chat | M07 ouvert | MISSION-M07-1 |
| 15 | `COPILOT_SECOND_BILAN_PRIX_M13=actif` — avec 14 (et 10) | copilot-chat (exécutant M07) | second bilan au prix retenu par M13 | BILAN-SECOND-PRIX-1 (D-BSP-1) |
| 16 | **Migration à décider** `migrations_a_decider/20261210160000_film_mission_studio_jobs_idempotence.sql` (index unique ; retour : `drop index if exists public.studio_jobs_cle_mission_uidx;`) | base | idempotence des dépôts du film | FILM-MISSION-1 (D-FM-4) |
| 17 | `COPILOT_MISSION_FILM=actif` — après 14, 16 et D-L5-1 | copilot-chat | M15 « Film 60 s » + scénario au devis | FILM-MISSION-1, FILM-L5-1 |
| 18 | Site : `MISSION_FILM_SITE_ACTIF`, `FILM_4K_SITE_ACTIF` (constantes) → `true` + redéploiement du site ; worker PC `WORKER_VIDEO_4K=1` | site, worker | film dans le rapport, lien 4K | FILM-L5-1 (D-L5-4) |

Pourquoi cet ordre : 4 → 7 avant 9 (la question de M06 cite les valeurs lues ; les arrêts TYPESECT lisent `synthese.rnu`) ;
0 avant 7 (sinon Riguepeu garde la question) ; 1 → 2 avant 12 → 14 (M07 ne tourne qu'en mission de fond) ; 13 avant 14 (le
devis de M07 doit être dans la grille unique, pas dans 2026-12-c) ; 15 avec 14 ; 16 avant 17 ; 18 en dernier.
Fonctions **non** à redéployer pour ce lot : `agent-proactif-v1` et `relire-plan-v1` n'importent de `catalogue.ts` que des
constantes inchangées.

## 7. Décisions (Albé)

Nouvelles :
- **D-PI4-1 — grille unique** : valider `2026-12-g` = 2026-12-d option A + ouverture de M07 (+ M15 si le film ouvre le même
  jour), une seule migration, 2026-12-c / 2026-12-f figées pour la relecture des devis émis (§ 3.3). Recommandé.
- **D-PI4-2 — `allegement-deploiement` n° 4** : remplacer le seuil fixe 3 600 000 par un témoin relatif (copie allégée <
  copie sans allègement, ou seuil relevé à 3 700 000) ; assertion à faire changer par Albé ou sur son accord explicite.
  Recommandé : témoin relatif (le plafond réel de 4 000 000 reste tenu par `taille-deploiement`).
- **D-PI4-3 — redéployer `plu-reglement-v1`** avec `copilot-chat` et `gpu-parcelle-v1` (il importe `synthese.ts`) : oui
  (recommandé ; sans effet interrupteurs éteints).

Reprises des journaux (ouvertes) : **D-L5-1** (assertions l. 65 et 88 de `mission-film.test.ts`), D-L5-2 à D-L5-5 ;
D-BSP-1 à D-BSP-3 (D-BSP-4 appliquée) ; D-A, D-F1 à D-F3 (dont **0602932f GOLDEN À VALIDER**) ; D-US1-1 à D-US1-3 ;
D-OG-1 à D-OG-7 ; D-FM-* ; D-B5-1, D-B5-2, D-B5-4, D-B5-5 ; D-M06-2, D-M06-4 ; D-M07-1 à D-M07-5 ; D-UR-1 à D-UR-3 ;
URBA-RNU-1 (relecture Légifrance) ; les 2 rouges préexistants `lecture-reponses` 7 et `securite-p0-bilan` 7.

## 8. Vérifier sous Windows (PowerShell)

Worktree `C:\Users\maigr\Dev\_wt-pi4`, jonction `node_modules`, puis retrait. Le dossier principal reste sur `main`.

```powershell
$env:GIT_PAGER = "cat"
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -6 parcours-integration-4
git diff --stat film-l5-1 parcours-integration-4
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-pi4 parcours-integration-4
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-pi4\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-pi4
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")

# 1) Éteint = parcours-integration-3, nouveaux tests, billing, mission, goldens, taille
#    Attendu : fail 0 partout SAUF mission-film.test.ts (4 pass / 2 fail, D-L5-1)
$L = @(
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts",
  "supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts",
  "supabase/functions/copilot-chat/agent/faisa-variantes-1.test.ts",
  "supabase/functions/_shared/urbanisme/urba-suite-1.test.ts",
  "supabase/functions/copilot-chat/agent/urba-suite-1.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-d.test.ts",
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-b.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/_shared/billing/integration14-packs.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts",
  "supabase/functions/copilot-chat/allegement-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node @T --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
# allegement-deploiement : attendu 3 pass / 1 fail (seuil 3 600 000, D-PI4-2)

# 2) Urbanisme (110 attendus) et gpu-parcelle-v1 (4 attendus)
node @T --test (Get-ChildItem supabase/functions/_shared/urbanisme/*.test.ts).FullName 2>&1 | Select-String -Pattern "^# (pass|fail)"
node @T --test supabase/functions/gpu-parcelle-v1/logique.test.ts supabase/functions/gpu-parcelle-v1/logique-urba3.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"

# 3) Site (attendu fail 0)
$F = @(
  "src/spaces/copilot/rendu/filmL51Front.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts",
  "src/lib/billing/grilleValidee.test.ts",
  "src/lib/billing/grilleCatalogue.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 4) tsc strict (attendu : aucune ligne) et ESLint (attendu : les 10 problèmes déjà connus, aucun nouveau)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
$E = git diff --name-only parcours-integration-3 parcours-integration-4 -- src | Where-Object { $_ -match '\.(ts|tsx)$' }
node node_modules/eslint/bin/eslint.js $E

# 5) Banc parcours-banc-5 contre cette branche (fichiers du banc NON versionnés ici)
#    Attendu (v5) 45 / 65,45 et 22 / 28,24 ; (v4) 46 / 65,45 et 26 / 28,91 ; tests 19 / 19
git restore --source parcours-banc-5 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
node @T scripts/parcours/banc.ts --jeu reference --grille v4
node @T scripts/parcours/banc.ts --jeu elargi --grille v4
$env:COPILOT_SECOND_BILAN_PRIX_M13 = "actif"; $env:COPILOT_VARIANTES_PROGRAMME = "actif"; $env:COPILOT_URBA_RNU = "actif"
node @T scripts/parcours/banc.ts --jeu reference --mode allumes
node @T scripts/parcours/banc.ts --jeu elargi --mode allumes
Remove-Item Env:COPILOT_SECOND_BILAN_PRIX_M13, Env:COPILOT_VARIANTES_PROGRAMME, Env:COPILOT_URBA_RNU
$env:BANC_BRANCHE = "parcours-integration-3"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
$env:BANC_BRANCHE = "parcours-integration-4"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE

# 6) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-pi4\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-pi4
git worktree prune
```
`--force` : fichiers du banc restaurés depuis `parcours-banc-5`, non suivis dans cette branche.

## 9. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt mimmoza-front-v2 ; Supabase Edge Functions en Deno, site Vite/React).
Branche parcours-integration-4 (NON poussée), créée depuis film-l5-1 (b43edaec), qui contient parcours-integration-3
(d1affe6c) et film-mission-1 (b87ad62a). Tout est derrière des interrupteurs ÉTEINTS ; rien déployé, aucune migration
appliquée, aucun prix actif changé, aucune assertion modifiée.

FAIT — 4 fusions --no-ff, AUCUN conflit textuel (copilot-chat/index.ts fusionné automatiquement, zones disjointes) ;
chaque diff de branche réappliqué à l'envers sur la tête (git apply --check -R) : rien perdu.
  f4ac8808 bilan-second-prix-1 (bd497909) : second bilan de M07 au prix retenu par M13, COPILOT_SECOND_BILAN_PRIX_M13.
  dcb7f7e2 faisa-variantes-1 (8cc89528) : comparer_trois_programmes résout ses entrées par provenance
           (agent/variantes-sources.ts), COPILOT_VARIANTES_PROGRAMME (+ _OFFRE) ; contient le commit GOLDEN 0602932f
           (evals/copilot/fiabilite/etat-reference.json, À VALIDER PAR ALBÉ).
  99658318 urba-suite-1 (db9d336d) : secteur de carte communale lu sur la parcelle par gpu-parcelle-v1
           (_shared/urbanisme/secteurCc.ts), COPILOT_URBA_RNU ; M06 arrêté en TYPESECT 02 ; bdtopo-batiments en collecte.
  1ffe6f8f offre-grille-1 (949e2101) : grille candidate 2026-12-d INACTIVE (catalogue.ts GRILLE_2026_12_D_ACTIVE = false ;
           migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql non appliquée).
  + journal docs/mon-petit-promoteur/PARCOURS-INTEGRATION-4-journal.md.

TESTS (Node 22, VM) — éteint = PI-3 : filmMissionEteint 2/2 (eteint-avant.json à l'octet), mission-m06-1 11/11,
urba-suite-1 agent 5/5, parcours-integration-3 4/4. Nouveaux : bilanSecondPrix 6, faisa-variantes-1 10, urba-suite-1 9 + 5,
grille-2026-12-d 10, film-l5-1 10. Billing 0 échec ; goldens 17/11/11 ; urbanisme 110/110 ; site 91 pass 0 fail.
Serveur complet 178 fichiers : 1 197 tests, 1 174 pass, 15 fail, 8 sautés = 12 préexistants (10 SQL pglite absent,
lecture-reponses 7, securite-p0-bilan 7) + 2 ATTENDUS (mission-film.test.ts l. 65 et 88, décision D-L5-1, non modifiés)
+ 1 NOUVEAU : allegement-deploiement n° 4 (seuil fixe 3 600 000 ; copie 3 633 697 octets, allègement bien fait).
taille-deploiement 5/5 (3 633 697 < 4 000 000). tsc --strict 0 erreur (index.ts + fichiers des fusions, noUnused).
ESLint site : aucun problème nouveau. Banc parcours-banc-5 contre la branche : identique à PI-3
(v5 45 / 65,45 et 22 / 28,24 ; v4 46 / 65,45 et 26 / 28,91 ; tests 19/19 avec BANC_BRANCHE PI-3 et PI-4), y compris avec
les 3 nouveaux interrupteurs allumés (le banc rejoue M07 avant M13 et lit des synthèses figées).

GRILLES — 2026-12-c (M07, 08e6c3cc), 2026-12-f (film, 0dbc9c63) et 2026-12-d (packs, A abdc6cd8 / B d95543a0) coexistent.
c et f sont calculées sur la grille ACTIVE : si d devenait active, elles changeraient d'empreinte sans changer de version
(c → fbfc0ae3 / 663a360c, f → 693fcf84 / 9822f1d3) et les devis déjà émis seraient refusés ; en option B le libellé de M07
serait écrasé. RECOMMANDATION (D-PI4-1, à valider) : une grille unique 2026-12-g = 2026-12-d option A + ouverture de M07
(+ M15 si le film ouvre le même jour), une seule migration remplaçant celle de 2026-12-d, c et f figées (base 2026-12-b
écrite en dur) pour relire les anciens devis. Rien de cela n'est écrit dans ce lot.

ORDRE DE MISE EN SERVICE (journal § 6) : 0 redéployer copilot-chat, gpu-parcelle-v1, plu-reglement-v1, dvf-comparables-v1
+ site ; 0b COPILOT_MISSION_CARTE ; 1 COPILOT_MISSION_FOND_SECRET + Vault + migration 20261209150000 ; 2 COPILOT_MISSION_ASYNC ;
3 COPILOT_INSEE_ARRONDISSEMENT + DVF_ARRONDISSEMENT_FOURNI ; 4 COPILOT_URBA_CHIFFRES ; 5 COPILOT_VARIANTES_PROGRAMME
(+ _OFFRE) ; 6 COPILOT_URBA_RUPTURES ; 7 COPILOT_URBA_RNU ; 8 COPILOT_MISSION_PLAFOND_SAISI ; 9 COPILOT_MISSION_M06_QUESTION ;
10 COPILOT_MISSION_REPLI_ECLN ; 11 PROJET_CORE_ACCEPTER_V2=1 puis COPILOT_MISSION_PONT_PROJET ; 12 COPILOT_MISSION_MOTEUR_DOSSIER ;
13 grille unique (migration + copilot-chat + site) ; 14 COPILOT_MISSION_M07 ; 15 COPILOT_SECOND_BILAN_PRIX_M13 ;
16 migration 20261210160000 (index studio_jobs) ; 17 COPILOT_MISSION_FILM ; 18 constantes site MISSION_FILM_SITE_ACTIF,
FILM_4K_SITE_ACTIF + WORKER_VIDEO_4K=1.

RESTE (Albé) : D-L5-1 (2 assertions de mission-film.test.ts) ; D-PI4-1 grille unique ; D-PI4-2 seuil de
allegement-deploiement ; D-PI4-3 redéployer plu-reglement-v1 ; valider 0602932f (D-F2) ; D-BSP-1..3, D-A, D-F1, D-F3,
D-US1-1..3, D-OG-1..7, D-FM-4, D-B5-*, D-M07-*, URBA-RNU-1.
```
