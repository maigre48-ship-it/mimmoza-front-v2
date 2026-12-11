# PARCOURS-INTEGRATION-7 — journal (11/12/2026)

Branche **`parcours-integration-7`** = `parcours-integration-6` (710fe03b) **+ `main` (production)** fusionné dedans (et
non un rebase de plus de 100 commits) **+ `grille-film-149` (4f2a519f)**. `main` a été fusionné deux fois : b82db0de au
départ, puis **97386647** (poussé par Albé à 20 h 36 pendant l'intégration : Stripe, maquette 3D, Administration › Tarifs). Rien n'est poussé, déployé ni
appliqué ; aucune base, aucun Stripe, aucun appel à un modèle. **Aucun prix actif n'a changé** : la grille active est la
grille de production **2026-12-c** (empreinte `a52c885a`), à l'identique. **La grille 2026-12-h reste INACTIVE**
(`GRILLE_2026_12_H_ACTIVE = false`). Le dossier principal du PC est resté sur `main` ; tout a été fait dans une copie
`/tmp` (clone `--shared`, sparse), supprimée à la fin.

## 1. Commits

| # | Commit | Contenu |
|---|---|---|
| 1 | `60a248d2` | **Fusion de `main`** (b82db0de). Un seul conflit textuel (`catalogue.ts`) + conflits sémantiques de la grille (§ 2.1, 2.2) |
| 2 | `dde2d95c` | **Fusion de `grille-film-149`** (4f2a519f), sans conflit (§ 2.3) |
| 3 | `757a7627` | Raccord TARIFS-ADMIN : le configurateur transmet actes, abonnements et paramètres au devis (§ 2.2 e) |
| 4 | `38ce5e5b` | **Grille M07 figée renommée** `2026-12-c` → `2026-12-c-m07` ; devis figés et tests suivis (§ 3) |
| 5 | `81754951` | **Grille h refondée** sur la production 2026-12-c, migration renommée et régénérée (`50943552`), contrôles préalables (§ 4) |
| 6 | `22d581d2` | Raccord du renommage : le bloc configurateur accepte `2026-12-c-m07` (§ 2.2 g) |
| 7 | `ad3d226d` | **CORRECTIF PRODUCTION (à reporter sur main)** : démonstration du configurateur sur la grille 2026-12-c (§ 2.2 i) |
| 8 | `9f317cc4` | **DÉCISION ALBÉ 11/12 : film 149 €** — tests de la branche qui figeaient l'ancienne grille active (§ 5) |
| 9 | `9bf75c82` | ESLint (même assertions) |
| 10 | `5cd7c3b3` | Nouveau test `pi7-grilles-figees.test.ts` (3 tests ajoutés) |
| 11 | `289f4f85` | ce journal (première version) |
| 12 | `b349ab08` | **Fusion de `main` 97386647** (Stripe : synchronisation des prix, webhook, abonnements Studio / API ; maquette 3D), sans conflit |
| 13 | `523c37d5` | Retour arrière de h : ne supprime pas h si le journal des synchronisations Stripe y renvoie (§ 4.2) |
| 14 | (ce commit) | journal mis à jour pour la seconde fusion de `main` |

## 2. Conflits — AVANT / APRÈS

Règle suivie : **la production fait foi** pour tout ce qui est en ligne (grille 2026-12-c film 149 €, grille dynamique,
tarifs admin, maquette 3D, vue BIM) ; tout ce qu'apporte le parcours est gardé **derrière ses interrupteurs**.
Contrôle : pour les 329 fichiers changés par `main` (97386647) depuis la base commune (4c572b59), `parcours-integration-7`
est identique à `main` sauf 4 fichiers : `catalogue.ts` et `grille-2026-12-b.ts` (ci-dessous), `copilot-chat/index.ts` et
`PanneauMissions.tsx` (fusion automatique : l'écart avec `main` est exactement l'apport de la branche, 97+/6− et 6+/1−,
comme entre la base et PI-6). Pour les 282 fichiers de la branche, PI-7 = PI-6 sauf les fichiers listés aux § 2 à 5.

### 2.1 Conflit textuel — `supabase/functions/_shared/billing/catalogue.ts` (en-tête de la grille)

AVANT — branche (`parcours-integration-6`) :
```ts
import { OPTION_M07_D, VERSION_GRILLE_D, modulesGrilleD, packsGrilleD, type CodePackMissionD } from './grille-2026-12-d.ts';
import { OPTIONS_GRILLE_H, VERSION_GRILLE_H, construireGrilleH, type OptionsGrilleH } from './grille-2026-12-h.ts';
export const GRILLE_2026_12_D_ACTIVE = false as boolean;
export const GRILLE_2026_12_H_ACTIVE = false as boolean;
/** Version de la grille. À monter à chaque changement de prix (format AAAA-MM-lettre). */
export const VERSION_GRILLE = GRILLE_2026_12_H_ACTIVE ? VERSION_GRILLE_H : GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-b';
```
AVANT — production (`main`) :
```ts
export let VERSION_GRILLE = '2026-12-c';
/** Réservé à grilleDynamique.ts (liaison ES vivante : les modules qui importent VERSION_GRILLE voient la nouvelle valeur). */
export function definirVersionGrille(version: string): void {
  VERSION_GRILLE = version;
}
```
APRÈS :
```ts
import { OPTION_M07_D, VERSION_GRILLE_D, modulesGrilleD, packsGrilleD, type CodePackMissionD } from './grille-2026-12-d.ts';
import { OPTIONS_GRILLE_H, VERSION_GRILLE_H, construireGrilleH, type OptionsGrilleH } from './grille-2026-12-h.ts';
export const GRILLE_2026_12_D_ACTIVE = false as boolean;   // remplacée par h : ne plus passer à true
export const GRILLE_2026_12_H_ACTIVE = false as boolean;   // h refondée sur 2026-12-c (§ 4)
export let VERSION_GRILLE: string = GRILLE_2026_12_H_ACTIVE ? VERSION_GRILLE_H : GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-c';
export function definirVersionGrille(version: string): void {
  VERSION_GRILLE = version;
}
export const PRIX_FIGES_2026_12_B = {
  actes: { film_60s: 1490, film_sup: 990, pack_lancement: 3290 }, modules: { M15: 1490 }, packs: { commercialisation: 3390 },
} as const;
function copieFigee<T extends { code: string; prixHT: number }>(l: readonly T[], prix = {}): T[]  // structuredClone + prix figés
```
La production fait foi (`let`, `'2026-12-c'`, `definirVersionGrille`, abonnements et paramètres de TARIFS-ADMIN gardés tels
quels) ; les deux interrupteurs de grille de la branche restent, à `false`.

### 2.2 Conflits sémantiques (fusion automatique incorrecte ou incompatible)

**a) La liste « figée » de 2026-12-b avait reçu les prix de la production.** La branche avait renommé la liste du code
`MODULES_MISSION` en `MODULES_MISSION_2026_12_B` (liste figée de 2026-12-b, base des grilles M07, f, g et h). Git a posé
dans cette liste renommée les changements de `main` (M15 1 490 → 149 €, Commercialisation 3 390 → 2 129 €) : la liste
« figée de 2026-12-b » portait les prix de 2026-12-c.

AVANT (fusion automatique) :
```ts
export const MODULES_MISSION_2026_12_B: readonly ModuleMission[] = [ /* … */ { code: 'M15', …, prixHT: 149, … }, … ];
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_H_ACTIVE
  ? construireGrilleH(MODULES_MISSION_2026_12_B, [], OPTIONS_GRILLE_H).modules
  : GRILLE_2026_12_D_ACTIVE ? modulesGrilleD(MODULES_MISSION_2026_12_B, OPTION_M07_D) : MODULES_MISSION_2026_12_B;
// idem PACKS_MISSION_2026_12_B (commercialisation 2129) / PACKS_MISSION
```
APRÈS :
```ts
const MODULES_MISSION_DU_CODE: ModuleMission[] = [ /* liste de main, M15 149 € */ ];
export const MODULES_MISSION_2026_12_C = copieFigee(MODULES_MISSION_DU_CODE);                                  // production figée
export const MODULES_MISSION_2026_12_B = copieFigee(MODULES_MISSION_DU_CODE, PRIX_FIGES_2026_12_B.modules);    // M15 1 490 €
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_H_ACTIVE
  ? structuredClone(construireGrilleH(MODULES_MISSION_2026_12_C, [], OPTIONS_GRILLE_H).modules)
  : GRILLE_2026_12_D_ACTIVE ? structuredClone(modulesGrilleD(MODULES_MISSION_2026_12_C, OPTION_M07_D))
  : MODULES_MISSION_DU_CODE;                                                                                  // mêmes objets que main
// idem : PACKS_MISSION_DU_CODE, PACKS_MISSION_2026_12_C, PACKS_MISSION_2026_12_B (Commercialisation 3 390 €), PACKS_MISSION ;
// ACTES_2026_12_C / ACTES_2026_12_B (après ACTES_EUROS) ; ABONNEMENTS_2026_12_C / PARAMETRES_2026_12_C.
```

**b) Grille dynamique : modification EN PLACE.** `grilleDynamique.ts` (main) recopie la grille active de la base dans
les objets de `MODULES_MISSION`, `PACKS_MISSION`, `ACTES_EUROS`, `ABONNEMENTS`… **en place**. Dans la branche,
`MODULES_MISSION` était le même objet que la liste figée de 2026-12-b, et les grilles figées partageaient ses objets :
une publication depuis Administration › Tarifs aurait changé les grilles figées (et leurs empreintes). APRÈS : toutes
les copies figées sont des copies profondes (`structuredClone`) ; une grille candidate activée est elle aussi copiée.
Testé (`pi7-grilles-figees.test.ts`, publication simulée M15 199 €, film_60s 199 €, Commercialisation 1 999 € : aucune
empreinte figée ne bouge).

**c) `grille-2026-12-b.ts` (main)** — AVANT :
```ts
import { ACTES_EUROS, MODULES_MISSION, PACKS_MISSION, type ActeEuros, … } from './catalogue.ts';
export const ACTES_B: readonly ActeEuros[] = figer(ACTES_EUROS, PRIX_FIGES_B_ACTES);
export const MODULES_BASE_B: readonly ModuleMission[] = figer(MODULES_MISSION, PRIX_FIGES_B_MODULES);
export const PACKS_B: readonly PackMission[] = figer(PACKS_MISSION, PRIX_FIGES_B_PACKS);
```
APRÈS (contenu et empreinte identiques, testé) :
```ts
import { ACTES_2026_12_C, MODULES_MISSION_2026_12_C, PACKS_MISSION_2026_12_C, type ActeEuros, … } from './catalogue.ts';
export const ACTES_B: readonly ActeEuros[] = figer(ACTES_2026_12_C, PRIX_FIGES_B_ACTES);
export const MODULES_BASE_B: readonly ModuleMission[] = figer(MODULES_MISSION_2026_12_C, PRIX_FIGES_B_MODULES);
export const PACKS_B: readonly PackMission[] = figer(PACKS_MISSION_2026_12_C, PRIX_FIGES_B_PACKS);
```
Raison : sur la branche, `MODULES_MISSION` devient 2026-12-h quand h est activée ; 2026-12-b doit rester 2026-12-b.

**d) Grilles figées M07, f, g : actes et abonnements.** `lignesCatalogue` (main) prend, par défaut, les actes du
catalogue (film 149 €) et ajoute 9 abonnements + 3 paramètres : l'empreinte des grilles figées aurait changé.
AVANT : `{ version, modules, packs: PACKS_MISSION_2026_12_B }`.
APRÈS (`grille-m07.ts`, `grille-film.ts`, `grille-images.ts`) :
`{ version, modules, packs: PACKS_MISSION_2026_12_B, actes: ACTES_2026_12_B, abonnements: [], parametres: [] }`.
Empreintes conservées : f `0dbc9c63`, g `b64a6d32` (M07 : `08e6c3cc` avant renommage).

**e) Empreinte du devis d'une grille candidate.** `mission.ts` (main) calcule l'empreinte d'une grille candidate avec ses
actes / abonnements / paramètres ; `configurateur.ts` (branche) ne les transmettait pas : les devis M07 portaient
`357f2570` au lieu de `08e6c3cc` (vu dans `eteint-avant.json`). AVANT :
```ts
    ...(g ? { catalogue: { modules: g.modules, packs: g.packs, version: g.version } } : {}),
```
APRÈS :
```ts
    ...(g ? { catalogue: { modules: g.modules, packs: g.packs, version: g.version, actes: g.actes, abonnements: g.abonnements, parametres: g.parametres } } : {}),
```

**f) Le nom « 2026-12-c »** : traité au § 3.

**g) Format de version du bloc.** `blocs.ts` refusait toute version hors `AAAA-MM-lettre` : avec `COPILOT_MISSION_M07`
allumé, le bloc de la grille renommée aurait été « version de grille mal formée ». AVANT :
```ts
      if (!/^\d{4}-\d{2}-[a-z]$/.test(versionGrille)) throw new Refus(`${chemin}.versionGrille`, 'version de grille mal formée');
```
APRÈS (toute version acceptée avant l'est encore) :
```ts
      if (!/^\d{4}-\d{2}-[a-z](?:-[a-z0-9]{1,8})?$/.test(versionGrille)) throw new Refus(`${chemin}.versionGrille`, 'version de grille mal formée');
```

**h) Horodatage de migration en double.** `main` a appliqué `20261211120000_maquettes_bucket.sql` ; la branche avait
`20261211120000_grille_unique_2026_12_h.sql`. APRÈS : la migration h devient `20261211160000_grille_unique_2026_12_h.sql`
(+ `_rollback`), après la grille c (`20261211150000`) qu'elle suppose appliquée (§ 4).

**i) Production : démonstration du configurateur restée sur 2026-12-b (constat sur `main`).** Sur `main`,
`src/spaces/copilot/rendu/demo/donneesSynthetiques.ts` porte `versionGrille: '2026-12-b', empreinteCatalogue: '99a1fa79'`
alors que la grille active est 2026-12-c : la démonstration affiche « La grille de prix a changé depuis ce devis » et le
test de production `src/spaces/copilot/rendu/configurateur.test.ts` (« démonstration : bloc valide, données fictives
marquées, grille à jour du catalogue ») **échoue sur main** (vérifié). APRÈS (commit 7, **à reporter sur main**) :
`versionGrille: '2026-12-c', empreinteCatalogue: 'a52c885a'`. Le test de production repasse, sans être modifié.

**j) Numérotation de l'administration (à connaître).** Administration › Tarifs nomme chaque nouvelle grille publiée
`versionSuivante()` : après 2026-12-c, ce sera **2026-12-d**, puis -e, -f, -g, **-h**… Or la branche utilise déjà
2026-12-d (candidate, jamais appliquée), 2026-12-f (film figée), 2026-12-g (images figée) et 2026-12-h (candidate). Pas de
risque tant que ces grilles ne sont pas en base (les devis exigent version **et** empreinte) ; mais :
- la migration `20261210120000_offre_grille_2026_12_d.sql` (remplacée) ne doit **jamais** être appliquée ;
- l'ancien contrôle de la migration h « 2026-12-d active → appliquer le retour arrière de 2026-12-d » aurait supprimé
  une grille publiée par l'administration : retiré (§ 4.2) ;
- si l'administration publie 5 grilles en décembre avant l'activation de h, le numéro 2026-12-h sera pris : la migration
  h le détecte et ne fait rien (§ 4.2). C'est pourquoi la grille M07 a pris un nom hors format (`2026-12-c-m07`).

### 2.3 Seconde fusion de `main` (97386647)

Sans conflit, ni textuel ni sémantique : ce commit de main ne touche ni `catalogue.ts`, ni `grilleDynamique.ts`, ni
`mission.ts`, ni copilot-chat, ni les fichiers du parcours. Il ajoute la synchronisation des prix Stripe à chaque
publication de grille (`syncStripe.ts`, `admin-tarifs-v1`) et deux migrations à décider, NON appliquées :
`20261211190000_stripe_synchro_prix.sql` (table `billing_stripe_synchro`, clé étrangère vers les versions de grille :
raccord au retour arrière de h, § 4.2) et `20261211200000_stripe_service_dedup_familles.sql`. Tests billing, admin,
Stripe (`stripe-create-checkout`, `stripe-webhook`), mission, goldens, front billing et banc rejoués après cette fusion :
mêmes résultats (§ 6).

### 2.4 Fusion de `grille-film-149` (4f2a519f)

Sans conflit : `grille-2026-12-h.ts` (M15 à 149 €, `PRIX_PACKS_FILM_149_H`), son test, la migration h et
`GRILLE-FILM-149-journal.md`. Le commit « DÉCISION ALBÉ 11/12 : film 149 € » de cette branche (b8def23c) est repris tel quel.

## 3. Le nom « 2026-12-c » : grille M07 renommée `2026-12-c-m07`

| | AVANT | APRÈS |
|---|---|---|
| `grille-m07.ts` | `export const VERSION_GRILLE_M07 = '2026-12-c';` | `export const VERSION_GRILLE_M07 = '2026-12-c-m07';` |
| Contenu / prix | 2026-12-b figée + M07 « disponible », « Conception 3D, plans, IFC et DPGF par le moteur », mention | **identique** (aucun prix changé) |
| Empreinte | `08e6c3cc` | **`dc82fd67`** (seule la version entre dans l'empreinte) |
| Devis figés `grille-2026-12-h.test.ts` (5 sélections) | totaux 1 260 / 1 560 / 1 680 / 1 260 / 1 680 ; empreinte des devis `7ae3a2ab` | totaux **identiques** ; `ad0ca1fb` = `7ae3a2ab` une fois les deux chaînes (version, empreinte) remises (vérifié) |
| `__fixtures__/film-mission-1/eteint-avant.json` | 10 devis + 3 blocs M07 en `2026-12-c` / `08e6c3cc` | `2026-12-c-m07` / `dc82fd67`, rien d'autre (29 lignes) |
| Relecture simulée (h activée) | `relire('2026-12-c', …)` | `relire('2026-12-c-m07', …)` |

Pourquoi `2026-12-c-m07` et pas `2026-12-e` : « e » sera le 2e nom donné par Administration › Tarifs (§ 2.2 j). Un nom
hors du format `AAAA-MM-lettre` ne peut ni être publié par l'administration ni entrer en base (contrainte de
`billing_catalogue_versions`) : il ne servira qu'à relire des devis calculés côté serveur — ce qui était déjà le cas.
**La grille 2026-12-c de production n'est pas touchée** (code, migration, tests de production inchangés).

## 4. Grille 2026-12-h refondée sur la production — INACTIVE

### 4.1 Contenu et prix (HT ; 1 jeton = 0,10 €)

`grilleH()` (catalogue.ts) = `construireGrilleH(MODULES_MISSION_2026_12_C, PACKS_MISSION_2026_12_C)` + actes,
abonnements et paramètres de 2026-12-c (copies figées). **Mêmes prix de modules et d'actes que la production** ; écart
avec 2026-12-c (testé ligne à ligne) : statuts de M07 / M14 / M15, mention « à valider par un professionnel » sur les
11 modules qui ne la portaient pas, compositions de Dossier banque et de Commercialisation, prix de Dossier banque,
4 nouveaux packs. 67 lignes (63 de 2026-12-c + 4 packs). **Empreinte : a9921d1e → `50943552`.**

Modules :

| Module | Libellé (h) | Prix HT h | Jetons | Statut c → h | Mention c → h |
|---|---|---|---|---|---|
| M01 | Identification foncière et cadastre | 9 € | 90 | disponible | non → **oui** |
| M02 | Lecture du plan déposé | 0 € | 0 | bientot | non → **oui** |
| M03 | Urbanisme et PLU | 19 € (réduit 9 €) | 190 | disponible | oui |
| M04 | Risques | 5 € | 50 | disponible | non → **oui** |
| M05 | Étude de marché | 29 € | 290 | disponible | non → **oui** |
| M06 | Programme et faisabilité | 49 € | 490 | disponible | oui |
| M07 | Maquette 3D et volumétrie | 49 € | 490 | bientot → **disponible** | non → **oui** |
| M08 | Plans d'architecte | 149 € | 1 490 | bientot | oui |
| M09 | Maquette BIM (IFC) | 149 € | 1 490 | bientot | oui |
| M10 | Contrôle PMR | 49 € | 490 | bientot | oui |
| M11 | Structure (prédimensionnement) | 49 € | 490 | bientot | oui |
| M12a | Chiffrage par corps d'état | 79 € | 790 | bientot | oui |
| M12b | DPGF | 149 € | 1 490 | bientot | oui |
| M13 | Bilan promoteur | 39 € | 390 | disponible | non → **oui** |
| M13b | Trésorerie et TRI | 29 € | 290 | bientot | non → **oui** |
| M14 | Perspective photoréaliste | 149 € / vue (palier 5 : 590 €) | 1 490 | bientot → **disponible** | non → **oui** |
| M15 | Film 60 s | 149 € | 1 490 | bientot → **disponible** | non → **oui** |
| M16 | Visite virtuelle 360° (6 mois) | 1 490 € | 14 900 | bientot | non → **oui** |
| M17 | Dossier banque | 0 € | 0 | disponible | oui |
| M18 | Brochure commerciale (hors images) | 0 € | 0 | disponible | non → **oui** |
| M19 | Pièces préparatoires au permis | 290 € | 2 900 | bientot | oui |

Packs de mission (P1 / P2 / P3 = dossier_etude / dossier_complet / dossier_complet_lancement) :

| Pack | Composition | Somme des modules | Prix h | Jetons | Remise | Statut | Production c |
|---|---|---|---|---|---|---|---|
| express — Pack express | M01, M03, M04 | 33 € | **29 €** | 290 | −12,1 % | disponible | 29 € |
| faisabilite — Pack Faisabilité | M01, M03, M04, M05, M06, M13 | 150 € | **119 €** | 1 190 | −20,7 % | disponible | 119 € |
| dossier_banque — Pack Dossier banque | M01, M03, M04, M05, M06, M13, M07, M12a, M13b, M14 | 456 € | **359 €** | 3 590 | −21,3 % | bientot | 479 € (composition différente) |
| commercialisation — Pack Commercialisation | M07, M14 × 5, M15, M16 | 2 278 € | **2 129 €** | 21 290 | −6,5 % | bientot | 2 129 € (composition différente) |
| dossier_etude — Pack Dossier complet — Étude | M01, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12a, M12b, M13, M13b, M14 | 1 001 € | **790 €** | 7 900 | −21,1 % | bientot | — |
| dossier_complet — Pack Dossier complet | M01, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12a, M12b, M13, M13b, M14 × 5, M15 | 1 591 € | **1 249 €** | 12 490 | −21,5 % | bientot | — |
| dossier_complet_lancement — Pack Dossier complet + lancement | M01, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12a, M12b, M13, M13b, M14 × 5, M15, M16 | 3 081 € | **2 399 €** | 23 990 | −22,1 % | bientot | — |
| dossier_projet — Pack Dossier projet (maquette, plans, IFC, DPGF) | M07, M08, M09, M12b | 496 € | **390 €** | 3 900 | −21,4 % | bientot | — |

- **P2 1 249 € et P3 2 399 € : À VALIDER PAR ALBÉ** (D-F149-1, D-F149-2 de GRILLE-FILM-149, inchangés ici).
- Dossier banque 359 €, Dossier projet 390 €, M07 seul 49 € « Maquette 3D et volumétrie » : option A (décision d'Albé).
- P1 à P3 « bientot » jusqu'à Stripe (D-OG-4 : paiement direct obligatoire au-delà de 500 €).
- Actes (identiques à la production) : image_4k 149 € ; pack_5_images 590 € ; **film_60s 149 €** ; visite_6_mois
  1 490 € ; **pack_lancement 2 049 €** ; image_sup 49 € ; **film_sup 99 €** ; visite_sup 690 € ; heure_visite_abonne 5 € ;
  heure_visite 6 € ; rapport_faisabilite_parcelle 29 € ; analyse_particulier_unite 4,90 €. Packs de jetons, actions IA,
  9 abonnements et 3 paramètres : ceux de 2026-12-c. Le point D-F149-4 (actes de h restés à 1 490 / 990 / 3 290 €) est réglé.

### 4.2 Migration `supabase/migrations_a_decider/20261211160000_grille_unique_2026_12_h.sql` (NON appliquée)

Bloc régénéré par `catalogueEnSql(grilleH())` (nouveau script `supabase/scripts/grille_h_generer.ts`), égal à l'octet
(test). AVANT / APRÈS des lignes qui changent :
```sql
-- AVANT (20261211120000_…)
values ('2026-12-h', 'a9921d1e', 0.1)
  ('2026-12-h', 'acte_euros', 'film_60s', 'Film 60 s 4K', 1490, 14900, …),
  ('2026-12-h', 'acte_euros', 'pack_lancement', 'Pack lancement commercial', 3290, 32900, …),
  ('2026-12-h', 'acte_euros', 'film_sup', 'Film 60 s supplémentaire (abonnés)', 990, 9900, …),
-- APRÈS (20261211160000_…)
values ('2026-12-h', '50943552', 0.1)
  ('2026-12-h', 'acte_euros', 'film_60s', 'Film 60 s 4K', 149, 1490, …),
  ('2026-12-h', 'acte_euros', 'pack_lancement', 'Pack lancement commercial', 2049, 20490, …),
  ('2026-12-h', 'acte_euros', 'film_sup', 'Film 60 s supplémentaire (abonnés)', 99, 990, …),
  + 9 lignes 'abonnement' (basique … api_scale) et 3 lignes 'parametre' (remises du Studio), valeurs de 2026-12-c
```
Contrôles préalables, AVANT :
```sql
  if not exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-b') then raise exception …
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-d' and active) then
    raise exception 'Grille 2026-12-d active : … Appliquer d''abord son retour arrière …';
```
APRÈS (la grille de production doit être active) :
```sql
  if not exists (select 1 from pg_constraint where conname = 'billing_catalogue_genre_check'
                   and pg_get_constraintdef(oid) like '%abonnement%') then
    raise exception 'Appliquer d''abord 20261211145000_tarifs_admin.sql …';
  select version_grille, empreinte into v_active, v_empreinte from public.billing_catalogue_versions where active;
  if v_active is distinct from '2026-12-c' or v_empreinte is distinct from 'a52c885a' then
    raise exception 'Grille active % (empreinte %) : 2026-12-h est construite sur la grille de production 2026-12-c … rien n''est fait.', …;
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-h' and empreinte is distinct from '50943552') then
    raise exception 'Le numéro 2026-12-h est déjà pris par une autre grille (publiée depuis l''administration ?) : rien n''est fait.';
```
Contrôles finaux ajoutés : M15 = 149 €, film_60s = 149 €, film_sup = 99 €, pack_lancement = 2 049 € ; toutes les lignes
de 2026-12-c présentes dans 2026-12-h ; 12 abonnements et paramètres (en plus de : h active, empreinte, 8 packs, modules
disponibles M01, M03, M04, M05, M06, M07, M13, M14, M15, M17, M18).
Retour arrière `…160000_grille_unique_2026_12_h_rollback.sql` : réactive **2026-12-c** (AVANT : 2026-12-b) ; ne supprime
h que si aucune mission, aucun pack de jetons, **aucune ligne du journal de l'administration** (`billing_grille_journal`)
**ni du journal des synchronisations Stripe** (`billing_stripe_synchro`, lue seulement si la table existe) n'y renvoie
(clés étrangères « restrict »). Aucun solde touché.

### 4.3 Activation et grille dynamique (Administration › Tarifs) — vérifié par simulation

`appliquerGrilleServeur()` (au démarrage et toutes les 60 s dans copilot-chat, commande-image-v1, export-report-v1,
facade-ai-render, rendu-travaux-v1, stream-estate-ingest-v1, studio-ai, et dans le navigateur) recopie la grille ACTIVE
de la base dans le catalogue du code, **à condition que la structure soit la même** (mêmes codes, même empreinte).
Mesuré sur PI-7 (copie du code avec la constante à true, aucune base) :

| Code déployé | Grille active en base | Résultat |
|---|---|---|
| c (`H_ACTIVE = false`) | 2026-12-c | ok (déjà à jour) — **la production aujourd'hui** |
| c | 2026-12-h | refus `code_inconnu` (« pack_mission:dossier_etude absent du code déployé ») → prix du code gardés, devis refusés par la base (CATALOGUE_DESYNCHRONISE, rien n'est débité) |
| h (`H_ACTIVE = true`) | 2026-12-c | refus `empreinte` (a52c885a en base, 1ed9837f recalculée) → prix du code h gardés, devis refusés par la base |
| h | 2026-12-h | ok (déjà à jour) |

**Conséquences :**
1. **La saisie dans l'administration ne peut pas activer h.** Elle ne change que des valeurs (prix, libellés, statuts,
   paliers) ; h change la **structure** (4 nouveaux packs, compositions de Dossier banque et de Commercialisation, mention
   « professionnel ») : `validerChangements` refuse un code de pack inconnu, et une publication faite avec le code c ne
   produirait jamais h.
2. **Manière la plus simple (recommandée) : la migration + la constante, dans le même créneau**, exactement comme la
   grille c le 11/12 : passer `GRILLE_2026_12_H_ACTIVE` à true (une ligne), appliquer
   `20261211160000_grille_unique_2026_12_h.sql` par l'éditeur SQL, puis **juste après** redéployer les fonctions qui lisent
   la grille (admin-tarifs-v1, copilot-chat, commande-image-v1, facade-ai-render, studio-ai, export-report-v1,
   rendu-travaux-v1, stream-estate-ingest-v1) et le site. Pendant les quelques minutes d'écart, les devis sont refusés
   sans rien débiter.
3. **Ensuite, l'administration suffit** pour « ajuster plus tard » : changer P2 / P3, le film, un statut… publie 2026-12-i,
   -j…, sans code.
4. **Ne rien publier depuis l'administration avant l'activation de h** (sinon la migration refuse : il faut reconstruire h
   dans le code sur la grille alors en vigueur et régénérer le bloc). Si Albé veut changer un prix avant, le plus simple
   est de le changer dans h (`PRIX_PACKS_FILM_149_H`, ou le code de la production) puis de régénérer.
5. Activer h ouvre aussi la vente des images (M14 « disponible ») : le verrou de `commande-image-v1` suit la grille en
   vigueur (AUDIT-MODULES-2 § 2).
6. Stripe (main 97386647) : la synchronisation des prix Stripe part d'une publication depuis l'administration, pas d'une
   migration. h ne change ni les abonnements ni les packs de jetons (ceux de 2026-12-c) : rien à resynchroniser ; au
   besoin, bouton « Resynchroniser Stripe » de l'administration.

## 5. Commit « DÉCISION ALBÉ 11/12 : film 149 € » — assertions de la BRANCHE qui cèdent

La production a fait de 2026-12-c (film 149 €) la grille active. Les tests **de la branche** qui figeaient la grille
active 2026-12-b, le film à 1 490 € ou l'égalité « grille figée = grille active » cèdent. **Aucun test de production
n'est modifié** (ceux de `main` qui figent la grille c à 149 € sont intacts et verts). Les autres commits n'ont modifié
que des valeurs imposées par le renommage (§ 3) ou des chemins (migration h renommée), et ont ajouté des tests.

| Fichier | AVANT | APRÈS |
|---|---|---|
| `grille-2026-12-d.test.ts` (grille active) | `VERSION_GRILLE === '2026-12-b'`, `empreinteCatalogue() === '99a1fa79'`, `grilleActive() ≡ grilleB()`, Commercialisation 3 390 € | `'2026-12-c'`, `'a52c885a'`, `catalogueEnSql()` = bloc de `20261211150000_grille_2026_12_c_film_149.sql`, Commercialisation 2 129 € |
| idem (26 devis) | `1e17fc2f` / `056b8fd4` | **`0bc140c9` / `346d7a87`** — mesurés sur `main` (b82db0de) : identiques |
| idem (2026-12-d) | `grilleD(grilleActive(), o)`, comparée à `MODULES_MISSION` / `PACKS_MISSION` | `grilleDB(o)` = `grilleD(grilleB(), o)` + actes de 2026-12-b : sa base figée. Empreintes `abdc6cd8` / `d95543a0` et bloc SQL **inchangés** |
| `grille-2026-12-h.test.ts` (grille active) | `'2026-12-b'`, `'99a1fa79'`, `MODULES_MISSION === MODULES_MISSION_2026_12_B` (même objet), `grilleActive() ≡ grilleB()` | `'2026-12-c'`, `'a52c885a'`, `MODULES_MISSION ≡ MODULES_MISSION_2026_12_C` (copie, jamais le même objet), `catalogueEnSql()` = bloc de la migration c |
| idem (26 devis) | `1e17fc2f` / `056b8fd4` | `0bc140c9` / `346d7a87` |
| idem (contenu de h) | base `grilleB()` ; M15 : `a.prixHT === 1490` puis 149 « seuls le prix, le statut et la mention changent » ; prix comparés par index hors M15 | base `PROD_C` (production figée) ; M15 : 149 → 149 « seuls le statut et la mention changent » ; prix comparés par code, **toutes** les lignes hors packs identiques à la production (actes du film 149 / 99 / 2 049 €, abonnements, paramètres), + 4 packs exactement |
| idem | `EMPREINTE_H = 'a9921d1e'` | `'50943552'` |
| idem (activation simulée) | `jsonCanonique(grilleActive()) === jsonCanonique(grilleH())` ; grille « images » sans actes | même égalité sur version / modules / packs + mêmes lignes de catalogue ; grille « images » avec actes de 2026-12-b. **Ajouté** : un bloc 2026-12-c / a52c885a n'est plus à jour après activation |
| idem (migration) | chemin `20261211120000_…` ; retour arrière vers 2026-12-b | `20261211160000_…` ; retour arrière vers **2026-12-c** ; **ajouté** : contrôles préalables (c active a52c885a, numéro h libre, tarifs_admin), ancien nom absent |
| `grille-m07.test.ts`, `grille-film.test.ts`, `grille-images.test.ts` | « = grille active sauf … » : packs `=== PACKS_MISSION`, modules comparés à `MODULES_MISSION`, lignes à `lignesCatalogue(grilleActive())` | comparées à **2026-12-b figée**, leur base : `PACKS_MISSION_2026_12_B`, `MODULES_MISSION_2026_12_B`, `lignesCatalogue(B)` (actes de b, sans abonnements). Assertions de prix (M07 49 €, M15 1 490 € dans f, M14 149 € / 590 €) **inchangées** |
| `filmMission.test.ts` | `PRIX_M15` = prix de M15 dans la grille **active** (= 14 900 j.) | `PRIX_M15` = prix de M15 dans la grille **du devis** (2026-12-f figée, 14 900 j., inchangé) ; **ajouté** : `PRIX_M15_PRODUCTION === 1 490` (149 €) |
| `configM07Front1.test.ts` | `grilleM07().packs === ` packs actifs (même objet) | égaux hors prix de Commercialisation (2 129 € en production, 3 390 € dans la grille M07 figée) |
| `__fixtures__/film-mission-1/eteint-avant.json` | 2 devis vides et 2 blocs de la grille **active** en `2026-12-b` / `99a1fa79` | `2026-12-c` / `a52c885a` (12 lignes) ; **aucun prix, aucune ligne de devis** |

## 6. Vérifications (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau, modèle ni base)

Commande : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <fichiers>`.
Chaque échec restant a été **rejoué sur `main`** (copie b82db0de, mêmes conditions) : il y échoue de la même façon.

### 6.1 Interrupteurs éteints : `eteint-avant.json` à l'octet près

| Instantané | Test | Résultat |
|---|---|---|
| `_shared/mission-file/__fixtures__/film-mission-1/eteint-avant.json` | `filmMissionEteint.test.ts`, `imagesMissionEteint.test.ts` | **identique à l'octet** (film et images éteints, toutes les valeurs « non actif ») ; fixture mise à jour : renommage (§ 3) et grille active de production (§ 5), rien d'autre |
| `_shared/mission-file/__fixtures__/m07-filtrage-1/eteint-avant.json` | `m07Filtrage.test.ts` | **identique à l'octet**, fixture inchangée |
| `copilot-chat/agent/__fixtures__/mission-m06-1/eteint-avant.json` | `mission-m06-1.test.ts` | **identique à l'octet**, fixture inchangée |

### 6.2 Tests

| Groupe | Résultat | Échecs (tous identiques sur `main`) |
|---|---|---|
| Billing : `catalogue-table` 10, `grille-2026-12-b` 5+1, `-d` 10, `-h` 12, `grille-film` 2, `grille-images` 2, `grille-m07` 3, `grilleDynamique` 10, `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4, **`pi7-grilles-figees` 3 (nouveau)**, `admin-tarifs-v1/logique` 3, `mission-carte/*` | 129 tests, 123 ok, 5 sautés | 1 : `grille-2026-12-b.test.ts` « migration de la grille 2026-12-b … » (`51 !== 63` : abonnements de TARIFS-ADMIN) — **échoue aussi sur main** |
| Mission : `_shared/mission-file/*` (19 fichiers) + `copilot-chat/*.test.ts` (24 fichiers, dont goldens `mission-carte-golden` 11, `registre-golden` 17, `urbanisme-golden` 11, `taille-deploiement` 5, `allegement-deploiement` 4) | **250 / 250** | — (aucun golden changé) |
| Agent, mission / parcours (57 fichiers : `mission*`, `parcours-*`, `pi5*`, `pi6*`, `film-*`, `vis*`, `studio*`…) | 350 : 339 ok, 4 sautés | 7 fichiers `*-sql` / `studio.test.ts` (PGlite / Deno) — identiques sur main |
| Agent, autres (72 fichiers, dont `urba-suite-1`, `urbanisme`, `cartes-plu`) | 513 : 508 ok | 3 PGlite / SQL (identiques sur main) ; 2 **déjà en échec sur PI-6** : `lecture-reponses` et `securite-p0-bilan` « câblage index.ts » (4 appels `executeTool` au lieu de 3 : l'appel de la mission de fond ajouté par le parcours) |
| `_shared/*` hors billing / mission (89 fichiers, dont 20 d'urbanisme) | 594 : 592 ok | 2 (identiques sur main) |
| Autres fonctions (48 fichiers) | 259 : 254 ok | 5 (identiques sur main) |
| **Front** `src/**` + `middleware` (287 fichiers, esbuild Linux 0.28.2 téléchargé dans `/tmp` : celui du `node_modules` monté est Windows) | ≈ 1 930 tests | 11 fichiers (maquette 3D, couverture, visite de démonstration, catalogue extérieur) : `public/` n'est pas copié dans la copie `/tmp` (ENOENT) — **mêmes 11 sur main**. Tous les tests front de la branche passent (`configM07Front1` 6, `configurateur`, `filmL51Front`, `filmPontAtelierFront`, `imagesMissionFront`, `parcoursAffichage1`, `pi5VersionImagesFront`, `pi6VersionM07Front` : 27) |

**Après la seconde fusion de `main` (97386647)**, rejoué sur `523c37d5` : billing + `admin-tarifs-v1` +
`stripe-create-checkout` + `stripe-webhook` + `mission-carte` + `mission-file` (dont les trois éteints) : 245 tests, 239 ok,
5 sautés, 1 échec (le même `grille-2026-12-b`, identique sur main) ; `copilot-chat/*.test.ts` + agent mission / parcours
(hors fichiers SQL) : 506 tests, 502 ok, 4 sautés, **0 échec** ; front `src/lib/billing/*` + configurateurs : 37 tests,
36 ok, 1 sauté, **0 échec** ; banc : mêmes scores, 21/21.

### 6.3 Taille, tsc, ESLint

- `taille-deploiement` **5/5**, `allegement-deploiement` **4/4** ; copie de déploiement de copilot-chat
  (`preparer-deploiement.mjs` puis `taille-fonction.mjs`) : **3 745 223 octets** (270 fichiers) < 4 000 000 (main : 3 326 918).
- tsc `--strict` `copilot-chat/__outils__/tsc/tsconfig.index.json` (index.ts et ses imports) : **0 erreur**.
- tsc `--strict` ciblé (configuration temporaire non commitée) : catalogue, grilles b / d / h / m07 / f / g, grilleDynamique,
  grilleServeur, catalogue-sql, mission, leurs tests, `pi7-grilles-figees`, filmMission(Eteint), configurateur, blocs,
  admin-tarifs-v1/logique, `grille_h_generer.ts`, `grille_c_generer.ts` : **0 erreur**.
- ESLint (mêmes versions copiées dans `/tmp` : lu depuis le dossier monté, il dépasse 160 s) sur les 23 fichiers touchés :
  **0 erreur nouvelle** ; 2 erreurs **déjà présentes sur PI-6** (`configurateur.ts` espace insécable l. 358,
  `filmMission.test.ts` `any` l. 128).

### 6.4 Banc `parcours-banc-7` mesuré sur PI-7

Copie détachée de `parcours-integration-7`, puis `git restore --source parcours-banc-7 -- scripts/parcours tests/parcours`.
**Scores identiques à ceux de PI-6** (PARCOURS-BANC-7 § 2) :

| Jeu | Grille | Production actuelle | Interrupteurs allumés |
|---|---|---|---|
| Référence | v6 (À VALIDER) | **45** | **67,95** (Ascain AI0002 61,25 ; AP0350 74,95 ; Bayonne 34,25 ; Lyon 3e 51,25) |
| Référence | v5 | 45 | 67,95 |
| Référence | v4 | 46 | 66,45 |
| Élargi | v6 | **22** | **28,11** (Paris 11e 22,25 ; Marseille 4e 26,25 ; Ladapeyre 23,25 ; Riguepeu 23,25 ; Saint-Pierre 26,25 ; Castelnau 42,25) |
| Élargi | v5 | 22 | 27,58 |
| Élargi | v4 | 26 | 28,91 |

Tests du banc (21) : **21/21** avec `BANC_BRANCHE=parcours-integration-6` (planchers de PI-6, dont v6) et 21/21 avec
`BANC_BRANCHE=parcours-integration-7` (pas de planchers propres : planchers communs). `BANC_BRANCHE` ne choisit que les
planchers ; le code mesuré est celui de la copie. La sortie annonce « grille 2026-12-c » : c'est désormais la grille
ACTIVE de production (avant : 2026-12-b) ; la grille M07 est lue par son fichier (`grille-m07.ts`), donc renommée sans
effet sur le banc.

## 7. Limites et constats

1. **Grilles candidates et base** : la base n'enregistre un devis que dans la grille ACTIVE (version **et** empreinte,
   `mission_carte_enregistrer_devis`). Les devis des grilles 2026-12-c-m07, f et g sont refusés en production tant qu'elles
   ne sont pas actives — c'était déjà le cas. Elles ne servent qu'à relire des devis ; **h est la grille de vente**.
2. **Grille film 2026-12-f figée à 1 490 €** : si `COPILOT_MISSION_FILM` était allumé SANS h active, le film serait chiffré
   dans f à 1 490 € (et refusé par la base). D'où **D-PI7-2** : allumer film / images / M07 seulement avec h active.
3. **Packs de jetons** : les grilles figées lisent les packs de jetons du catalogue en mémoire (comme `grilleB()` sur
   main) ; une publication qui changerait un pack de jetons changerait leur empreinte. Sans effet sur la vente (§ 7.1).
4. **Fichiers `.keep`** : un fetch vers le dépôt monté a laissé un `pack-*.keep` (suppression interdite dans la VM) ;
   non touché, sans effet.
5. **Pas d'essai réel** (ni chat, ni base, ni worker) ; le front a été testé sans `public/` (11 fichiers en échec, comme
   main dans les mêmes conditions) : à rejouer sous Windows (§ 10).
6. Échecs **déjà présents** à signaler à part : production `grille-2026-12-b.test.ts` (51 ≠ 63, depuis TARIFS-ADMIN) ;
   PI-6 `lecture-reponses` / `securite-p0-bilan` (compte des appels `executeTool`).

## 8. Décisions à prendre (Albé)

| Décision | Proposition |
|---|---|
| **D-PI7-1** Activer h | Quand Albé le décide : constante + migration `20261211160000_…` + redéploiement des 8 fonctions et du site, **dans le même créneau** (§ 4.3). Pas par l'administration. Ne rien publier depuis l'administration avant. |
| **D-PI7-2** Ordre des interrupteurs | `COPILOT_MISSION_M07`, `COPILOT_MISSION_FILM`, `COPILOT_MISSION_IMAGES` seulement **après** l'activation de h (n° 13 avant 14, 17, 20). |
| **D-PI7-3** Correctif de la démonstration | Reporter le commit `ad3d226d` sur `main` (une ligne ; le test de production repasse). |
| **D-PI7-4** Test de production `grille-2026-12-b.test.ts` | À corriger sur `main` par son auteur (attente `lignesCatalogue(grilleB()).length === lignesCatalogue().length` devenue fausse avec les abonnements). Non touché ici. |
| D-F149-1 / 2 (rappel) | P2 1 249 €, P3 2 399 € — à valider ; modifiables aussi après activation, depuis l'administration. |

## 9. Liste de mise en service — à partir de la production actuelle

Remplace les listes de PI-5 § 8, PI-5B § 7 et PI-6 § 8. Tous les interrupteurs sont ÉTEINTS par défaut ; seule la valeur
exacte indiquée les allume. Préproduction d'abord, **un par un**. Mise en production : autre conversation. Retour :
`supabase secrets unset <NOM>` et le retour arrière de chaque migration.

### 9.1 Déjà en ligne (production = `main` / `origin/main` 97386647 ; registre `MIGRATIONS-APPLIQUEES.md`)

- **Grille 2026-12-c ACTIVE** (empreinte `a52c885a`, 63 lignes) : film M15 149 €, film_60s 149 €, film_sup 99 €,
  pack_lancement 2 049 €, Commercialisation 2 129 € ; migrations `20261211145000_tarifs_admin.sql` et
  `20261211150000_grille_2026_12_c_film_149.sql` appliquées le 11/12.
- **Tarifs modifiables** (Administration › Tarifs, `admin-tarifs-v1`, `billing_publier_grille`, `billing_grille_journal`),
  grille dynamique (`grilleDynamique.ts`, `grilleServeur.ts`, `grilleActiveNavigateur.ts`).
- **Maquette 3D** façon Bayut, pose sur parcelle, export Unreal, **vue BIM** : migrations `20261211120000_maquettes_bucket.sql`
  et `20261211140000_maquettes_3d_amenagement.sql` appliquées.
- Fonctions déployées le 11/12 (13 h 14 – 14 h 15) : admin-tarifs-v1, copilot-chat, commande-image-v1, facade-ai-render,
  studio-ai, export-report-v1, rendu-travaux-v1, stream-estate-ingest-v1. Les commits de main postérieurs (maquette 3D,
  Stripe, 97386647) : déploiement non vérifié ici. Stripe n'est pas en production (`stripe-webhook` jamais déployée) ;
  migrations de main à décider : `20261211190000_stripe_synchro_prix`, `20261211200000_stripe_service_dedup_familles`.
- Interrupteurs actifs (AUDIT-MODULES-2) : `COPILOT_MISSION_CARTE`, `COPILOT_MIMMO_BIM17`, `COPILOT_SYNTHESE_URBANISME`.

### 9.2 Reste à faire, dans l'ordre

| # | Action | Lu par / cible | Effet | Source |
|---|---|---|---|---|
| 0 | **Redéployer** depuis `parcours-integration-7` : `copilot-chat`, `gpu-parcelle-v1`, `plu-reglement-v1`, `dvf-comparables-v1` **+ site** ; et, parce que `catalogue.ts` / `blocs.ts` ont changé, `admin-tarifs-v1`, `commande-image-v1`, `facade-ai-render`, `studio-ai`, `export-report-v1`, `rendu-travaux-v1`, `stream-estate-ingest-v1` | — | code du parcours présent, **tout éteint = production** (grille c identique, § 6.1) | PI-3 → PI-7 |
| 1 | `COPILOT_MISSION_FOND_SECRET=<≥ 32 car.>` + Vault `mission_fond_secret` + **migration à décider** `20261209150000_pa1_mission_carte_avancer_cron.sql` (+ `.verification.sql`) | copilot-chat, cron | route de fond | PI-1 |
| 2 | `COPILOT_MISSION_ASYNC=actif` | copilot-chat | mission de fond | PI-1 |
| 3 | `COPILOT_INSEE_ARRONDISSEMENT=actif`, `DVF_ARRONDISSEMENT_FOURNI=actif` | copilot-chat, dvf-comparables-v1 | arrondissements | PI-1 |
| 4 | `COPILOT_URBA_CHIFFRES=actif` | copilot-chat, plu-reglement-v1 | règles chiffrées | PI-2 |
| 5 | `COPILOT_VARIANTES_PROGRAMME=actif` (+ `_OFFRE`) | copilot-chat | trois programmes | FAISA-VARIANTES-1 |
| 6 | `COPILOT_URBA_RUPTURES=actif` | plu-reglement-v1 | ruptures | URBA-RUPTURES-1 |
| 7 | `COPILOT_URBA_RNU=actif` (après relecture Légifrance) | plu-reglement-v1, gpu-parcelle-v1, copilot-chat | RNU / carte communale | URBA-RNU-1 |
| 8 | `COPILOT_MISSION_PLAFOND_SAISI=actif` | copilot-chat | M06 « au plus N » | PI-1 |
| 9 | `COPILOT_MISSION_M06_QUESTION=actif` | copilot-chat | question de M06 | MISSION-M06-1 |
| 10 | `COPILOT_MISSION_REPLI_ECLN=actif` | copilot-chat | repli ECLN de M13 | PARCOURS-MISSION-1 |
| 11 | `PROJET_CORE_ACCEPTER_V2=1` puis `COPILOT_MISSION_PONT_PROJET=actif` | fonctions projet, copilot-chat | pont mission → projet | PI-1 |
| 12 | `COPILOT_MISSION_MOTEUR_DOSSIER=actif` (+ service moteur sur le PC) | copilot-chat | exécutant long M07 | PI-1 |
| **13 (CHANGÉ)** | **Grille unique 2026-12-h** (décision D-PI7-1) : ligne `export const GRILLE_2026_12_H_ACTIVE = true as boolean;` (`catalogue.ts`) + tests à adapter dans le même commit (grille active attendue = h) ; **migration à décider** `migrations_a_decider/20261211160000_grille_unique_2026_12_h.sql` (empreinte **`50943552`** ; exige 2026-12-c active `a52c885a`) ; **juste après**, redéployer les 8 fonctions du n° 0 qui lisent la grille + le site. Retour : `…160000_grille_unique_2026_12_h_rollback.sql` (réactive 2026-12-c) + code d'avant | base, fonctions, site | packs P1 / P2 / P3, Dossier banque 359 €, Dossier projet 390 €, M07 « Maquette 3D et volumétrie », M14 + M15 disponibles, mention partout | GRILLE-UNIQUE-1, GRILLE-FILM-149, PI-7 |
| ~~13 (PI-4)~~ | ~~`20261210120000_offre_grille_2026_12_d.sql`~~ — **NE JAMAIS APPLIQUER** (remplacée ; « 2026-12-d » est le prochain nom de l'administration) | — | — | OFFRE-GRILLE-1 |
| 14 | `COPILOT_MISSION_M07=actif` **et** `COPILOT_M07_LIVRABLES_ACHETES=actif` — **après 13** (D-PI7-2), 1, 2, 12 | copilot-chat | M07 vendu ; sorties filtrées | MISSION-M07-1, M07-FILTRAGE-1 |
| 15 | `COPILOT_SECOND_BILAN_PRIX_M13=actif` — avec 14 (et 10) | copilot-chat | second bilan au prix de M13 | SECOND-BILAN-RECALC-1 |
| 16 | **Migration à décider** `20261210160000_film_mission_studio_jobs_idempotence.sql` | base | idempotence film + images | FILM-MISSION-1 |
| 17 | `COPILOT_MISSION_FILM=actif` — après 13, 14, 16 | copilot-chat | M15 à **149 €** (dans h) + scénario + version de l'Atelier | FILM-MISSION-1, FILM-L5-1 |
| 18 | Site : `MISSION_FILM_SITE_ACTIF`, `FILM_4K_SITE_ACTIF` → `true` + redéploiement ; worker `WORKER_VIDEO_4K=1` | site, worker | film dans le rapport | FILM-L5-1 |
| 19 | **Migration à décider** `20261211120100_images_mission_reglement_par_vue.sql` | base | débit par vue livrée | IMAGES-MISSION-1 |
| 20 | `COPILOT_MISSION_IMAGES=actif` — après 13, 14, 16, 19 | copilot-chat | M14 par vue | IMAGES-MISSION-1 |
| 21 | Site : `MISSION_IMAGES_SITE_ACTIF` → `true` + redéploiement | site | images dans le rapport | IMAGES-MISSION-1 |
| 22 | PRÉREQUIS : service moteur du PC sur une branche Studio avec `pont-m07-atelier-studio-1` ; puis `COPILOT_M07_VERSION_ATELIER=actif` (après 14, 17 et / ou 20) | copilot-chat | maquette de M07 = version de l'Atelier | PONT-M07-ATELIER-1, PI-6 |

**Interrupteurs** (tous éteints) : `COPILOT_MISSION_FOND_SECRET`, `COPILOT_MISSION_ASYNC`, `COPILOT_INSEE_ARRONDISSEMENT`,
`DVF_ARRONDISSEMENT_FOURNI`, `COPILOT_URBA_CHIFFRES`, `COPILOT_VARIANTES_PROGRAMME(_OFFRE)`, `COPILOT_URBA_RUPTURES`,
`COPILOT_URBA_RNU`, `COPILOT_MISSION_PLAFOND_SAISI`, `COPILOT_MISSION_M06_QUESTION`, `COPILOT_MISSION_REPLI_ECLN`,
`PROJET_CORE_ACCEPTER_V2`, `COPILOT_MISSION_PONT_PROJET`, `COPILOT_MISSION_MOTEUR_DOSSIER`, `COPILOT_MISSION_M07`,
`COPILOT_M07_LIVRABLES_ACHETES`, `COPILOT_SECOND_BILAN_PRIX_M13`, `COPILOT_MISSION_FILM`, `COPILOT_MISSION_IMAGES`,
`COPILOT_M07_VERSION_ATELIER` ; côté code : `GRILLE_2026_12_H_ACTIVE`, `GRILLE_2026_12_D_ACTIVE` (à laisser à false).
**Migrations à décider** (aucune appliquée) : `20261209150000_pa1_mission_carte_avancer_cron`,
`20261210160000_film_mission_studio_jobs_idempotence`, `20261211120100_images_mission_reglement_par_vue`,
`20261211160000_grille_unique_2026_12_h` ; à ne jamais appliquer : `20261210120000_offre_grille_2026_12_d`.
Aucun secret nouveau depuis PI-6.

## 10. Vérifier sous Windows (PowerShell)

Le dossier principal reste sur `main` ; tout se fait dans un worktree `C:\Users\maigr\Dev\_wt-pi7`.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -16 parcours-integration-7
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-pi7 parcours-integration-7
cmd /c mklink /J C:\Users\maigr\Dev\_wt-pi7\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-pi7
$T = @("--experimental-transform-types", "--no-warnings", "--import", "./supabase/functions/copilot-chat/__outils__/deno-node.mjs", "--import", "./scripts/crochets-tests.mjs")
# 1. Billing, mission, éteints, goldens, taille (attendu : fail 0, sauf grille-2026-12-b.test.ts : fail 1, comme sur main)
$F = @(
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-b.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-d.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-h.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/_shared/billing/grille-images.test.ts",
  "supabase/functions/_shared/billing/grilleDynamique.test.ts",
  "supabase/functions/_shared/billing/pi7-grilles-figees.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/admin-tarifs-v1/logique.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/m07Filtrage.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts",
  "supabase/functions/copilot-chat/allegement-deploiement.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node @T --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
# 2. Front (attendu : fail 0)
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts src/spaces/copilot/rendu/configurateur.test.ts src/spaces/copilot/rendu/pi6VersionM07Front.test.ts src/lib/billing/grilleValidee.test.ts src/lib/billing/grilleCatalogue.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"
# 3. tsc (attendu : aucune ligne)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# 4. Banc parcours-banc-7 (attendu : 45 / 67,95 et 22 / 28,11 ; tests 21/21)
git restore --source parcours-banc-7 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
$env:BANC_BRANCHE = "parcours-integration-6"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
# 5. Retrait : d'abord la jonction (sinon risque d'effacer le vrai node_modules), puis le worktree
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-pi7\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-pi7
git branch --show-current
```
Résultat attendu : `# fail 0` partout, sauf `grille-2026-12-b.test.ts` (`# fail 1`, identique sur `main`) ; tsc n'affiche
rien ; banc 45 / 67,95 et 22 / 28,11, `# pass 21` ; la dernière commande affiche `main`.

## 11. Récapitulatif pour Codex

```
Contexte : Mimmoza (SaaS PropTech), dépôt mimmoza-front-v2. Branche parcours-integration-7 = parcours-integration-6
(710fe03b, parcours « dossier complet », 104 commits) + main (production : b82db0de puis 97386647 — grille 2026-12-c
film 149 €, grille dynamique / Administration › Tarifs, maquette 3D, vue BIM, synchronisation Stripe) fusionné dedans
+ grille-film-149 (4f2a519f). Rien poussé,
déployé ni appliqué. Grille active = production 2026-12-c (a52c885a), inchangée. GRILLE_2026_12_H_ACTIVE = false.

Commits : 60a248d2 fusion main (1 conflit : catalogue.ts) ; dde2d95c fusion grille-film-149 ; 757a7627 configurateur →
actes/abonnements/paramètres au devis ; 38ce5e5b grille M07 renommée 2026-12-c → 2026-12-c-m07 ; 81754951 grille h
refondée sur 2026-12-c (migration 20261211160000, empreinte 50943552) ; 22d581d2 blocs.ts accepte « 2026-12-c-m07 » ;
ad3d226d CORRECTIF PRODUCTION démo du configurateur (2026-12-b → 2026-12-c, à reporter sur main) ; 9f317cc4 « DÉCISION
ALBÉ 11/12 : film 149 € » (tests de la branche) ; 9bf75c82 ESLint ; 5cd7c3b3 test pi7-grilles-figees ; 289f4f85 journal ;
b349ab08 fusion de main 97386647 (sans conflit) ; 523c37d5 retour arrière de h tient compte de billing_stripe_synchro ;
puis le journal mis à jour.

Résolutions clés (supabase/functions/_shared/billing/catalogue.ts) :
- VERSION_GRILLE : `export let` (main) = H ? '2026-12-h' : D ? '2026-12-d' : '2026-12-c' ; definirVersionGrille gardé.
- Listes du code privées MODULES_MISSION_DU_CODE / PACKS_MISSION_DU_CODE (valeurs de main) ; MODULES_MISSION /
  PACKS_MISSION = ces listes (mêmes objets que main) tant que H et D sont à false.
- Copies PROFONDES figées (structuredClone) : MODULES/PACKS/ACTES_2026_12_C, ABONNEMENTS/PARAMETRES_2026_12_C,
  MODULES/PACKS/ACTES_2026_12_B (PRIX_FIGES_2026_12_B : M15 1490, commercialisation 3390, film_60s 1490, film_sup 990,
  pack_lancement 3290). Raison : grilleDynamique.ts modifie le catalogue EN PLACE.
- grille-2026-12-b.ts (main) : figer() sur les copies _2026_12_C au lieu du catalogue vivant (contenu identique).
- grille-m07/film/images : actes ACTES_2026_12_B, abonnements [], parametres [] → empreintes f 0dbc9c63, g b64a6d32 ;
  M07 renommée '2026-12-c-m07' (hors format AAAA-MM-lettre : l'administration ne peut pas le prendre) → dc82fd67.
- grilleH() = construireGrilleH(MODULES/PACKS_2026_12_C) + actes/abonnements/paramètres de 2026-12-c → mêmes prix que
  la production + P1 790, P2 1249 (à valider), P3 2399 (à valider), Dossier banque 359, Dossier projet 390, M07 49 €
  « Maquette 3D et volumétrie », mention partout, M07/M14/M15 disponibles. Empreinte 50943552, 67 lignes.
- Migration h : supabase/migrations_a_decider/20261211160000_grille_unique_2026_12_h.sql (ex-20261211120000, horodatage
  pris par maquettes_bucket) ; préalables : tarifs_admin appliquée, active = 2026-12-c / a52c885a, numéro h libre ;
  retour arrière → réactive 2026-12-c (ne supprime pas h si billing_grille_journal ou billing_stripe_synchro y renvoie).
  Générateur : supabase/scripts/grille_h_generer.ts.
- configurateur.ts : catalogue du devis = { modules, packs, version, actes, abonnements, parametres } de la grille.
- conversation/blocs.ts : versionGrille /^\d{4}-\d{2}-[a-z](?:-[a-z0-9]{1,8})?$/.

Activation de h : PAS par l'administration (changement de structure). Constante à true + migration + redéploiement de
admin-tarifs-v1, copilot-chat, commande-image-v1, facade-ai-render, studio-ai, export-report-v1, rendu-travaux-v1,
stream-estate-ingest-v1 et du site, dans le même créneau. Ne rien publier depuis l'administration avant (sinon la
migration refuse). Ensuite, prix ajustables depuis l'administration (2026-12-i…). Interrupteurs M07 / film / images
seulement après h (la grille f figée chiffre le film à 1 490 €).

Vérifications : eteint-avant.json (film-mission-1, m07-filtrage-1, mission-m06-1) identiques à l'octet ; billing 123/129
(1 échec identique sur main : grille-2026-12-b.test.ts 51 ≠ 63 ; 5 sautés) ; mission + goldens + taille 250/250 ; agent
339/350 et 508/513, _shared 592/594, autres 254/259, front ≈1 930 : échecs tous identiques sur main (SQL/PGlite,
public/ absent de la copie) ou déjà sur PI-6 (câblage executeTool) ; copie de déploiement copilot-chat 3 745 223 octets ;
tsc 0 erreur ; ESLint 0 nouvelle erreur ; banc parcours-banc-7 sur PI-7 : réf. 45 / 67,95, élargi 22 / 28,11 (= PI-6),
tests 21/21.

Reste (Albé) : D-PI7-1 activer h (quand) ; D-PI7-2 ordre des interrupteurs (après h) ; D-PI7-3 reporter ad3d226d sur
main ; D-PI7-4 test de production grille-2026-12-b (51 ≠ 63) ; D-F149-1/2 prix de P2 / P3.
Journal : docs/mon-petit-promoteur/PARCOURS-INTEGRATION-7-journal.md.
```
