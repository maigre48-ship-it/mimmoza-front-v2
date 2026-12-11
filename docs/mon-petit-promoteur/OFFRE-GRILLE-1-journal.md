# OFFRE-GRILLE-1 — Grille candidate 2026-12-d (INACTIVE) : packs « Dossier complet », pack Dossier banque corrigé, prix de M07

Agent OFFRE-GRILLE-1, 10/12/2026. Branche `offre-grille-1`, créée depuis `parcours-integration-3` (d1affe6c).
Rien n'est poussé, déployé ni appliqué en base. Aucune dépense, aucun appel au modèle. **Aucun prix actif n'a changé.**
La grille active reste **2026-12-b**, à l'identique : même empreinte `99a1fa79`, mêmes objets, mêmes devis. Des tests le vérifient.

Sources : `_mimmoza-agents/offre-dossier-1/OFFRE-DOSSIER-1.md` (décision D-7), `MISSION-M07-1-journal.md`
(D-M07-1), `supabase/functions/_shared/billing/{catalogue,mission,grille-2026-12-b,grille-m07}.ts`.

## Synthèse

1. Nouveau fichier `_shared/billing/grille-2026-12-d.ts` : il décrit la grille candidate **2026-12-d**, avec P1 (790 €), P2 (2 290 €), P3 (3 690 €),
   le pack Dossier banque corrigé (**359 €**) et deux options pour le prix de M07 (A : pack « Dossier projet » à 390 € ; B : M07 au forfait de 390 €).
2. `catalogue.ts` reçoit la ligne d'activation `GRILLE_2026_12_D_ACTIVE = false as boolean`. Tant qu'elle vaut `false`, `MODULES_MISSION`,
   `PACKS_MISSION` et `VERSION_GRILLE` restent ceux de 2026-12-b. Ce sont les mêmes objets en mémoire, et un test d'égalité stricte le vérifie.
3. **Deux constats dans le code** :
   - le paiement direct au-delà de 500 € est seulement **conseillé** (`paiement_direct_conseille`). Aucun code ne l'impose ;
   - **un pack ne s'applique qu'à des lignes au tarif plein**. Le pack Dossier banque actuel contient M17, inclus à 0 €. Il ne pouvait donc **jamais** s'appliquer, en plus d'être plus cher que ses modules (479 € contre 456 €).
4. Aucun statut ne change. Les modules fermés restent « bientôt ». Les 4 nouveaux packs sont « bientôt », car ils contiennent des modules fermés.
5. Une migration est préparée **hors** de `supabase/migrations/` et **non appliquée** : `migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql`, avec son retour arrière.
6. Tests : 10 nouveaux, tous verts. Tous les tests existants touchés sont verts : facturation, mission à la carte, goldens mission-carte, tsc de copilot-chat.

---

## 1. Vérifications dans le code

| Point | Constat | Où |
|---|---|---|
| Paiement direct > 500 € | Le devis calcule `paiement_direct_conseille = total_eur > SEUIL_PAIEMENT_DIRECT_EUR` (500). Aucun chemin de `copilot-chat`, de `_shared/mission-carte` ni du site ne lit ce champ (`git grep`) : **la règle n'est pas appliquée**, c'est un simple indicateur. | `mission.ts` l. 399 ; `catalogue.ts` l. 52 |
| Packs et modules inclus | Étape 7 du devis : un pack est éligible seulement si **toutes** ses lignes sont au tarif `plein`. Un module à 0 € a le tarif `inclus`. | `mission.ts`, `eligibles` |
| Pack Dossier banque (2026-12-b) | Il contient M17 (0 €) et ne peut donc jamais s'appliquer. Son prix (479 €) dépasse aussi la somme de ses modules (456 €). `integration14-packs.test.ts` le constate déjà. | `catalogue.ts`, `PACKS_MISSION` |
| Pack Commercialisation | Il contient M18 (0 €) et ne peut donc **jamais** s'appliquer non plus. **Non modifié** (hors mission) : voir la décision D-OG-6. | idem |
| Optimiseur | Il retient la combinaison de packs **disjoints** la moins chère. Les prix candidats ont été vérifiés contre toutes les combinaisons (voir § 5). | `mission.ts`, étape 7 |

## 2. Prix actifs et candidats (HT ; 1 jeton = 0,10 €)

### 2.1 Modules (seuls ceux qui changent dans une option)

| Module | Actif 2026-12-b | 2026-12-d option A | 2026-12-d option B |
|---|---|---|---|
| M07 | 49 € = 490 j. « Maquette 3D et volumétrie » | **inchangé** 49 € = 490 j. | **390 € = 3 900 j.** « Dossier projet : maquette 3D, plans, IFC et DPGF » (mention professionnel : oui) |
| M08 Plans | 149 € = 1 490 j. | inchangé | **0 € (inclus dans M07)** |
| M09 IFC | 149 € = 1 490 j. | inchangé | **0 € (inclus dans M07)** |
| M12b DPGF | 149 € = 1 490 j. | inchangé | **0 € (inclus dans M07)** |
| Tous les autres | inchangés | inchangés | inchangés |

### 2.2 Packs de mission

| Pack (code) | Composition (codes réels) | Actif 2026-12-b | 2026-12-d option A (recommandée) | 2026-12-d option B |
|---|---|---|---|---|
| Pack express (`express`) | M01, M03, M04 | 29 € = 290 j. (somme 33 €) | inchangé | inchangé |
| Pack Faisabilité (`faisabilite`) | M01, M03, M04, M05, M06, M13 | 119 € = 1 190 j. (somme 150 €, −21 %) | inchangé | inchangé |
| Pack Dossier banque (`dossier_banque`) | M01, M03, M04, M05, M06, M13, M07, M12a, M13b, M14×1 (**M17 retiré**) | 479 € = 4 790 j. (somme 456 €, **+5 %**, inapplicable) | **359 € = 3 590 j.** (somme 456 €, −21,3 %) | **629 € = 6 290 j.** (somme 797 €, −21,1 %) |
| Pack Commercialisation (`commercialisation`) | M07, M14×5, M15, M16, M18 | 3 390 € = 33 900 j. (somme 3 619 €) | inchangé (inapplicable, D-OG-6) | inchangé (somme 3 960 €) |
| **P1** Pack Dossier complet — Étude (`dossier_etude`) | M01, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12a, M12b, M13, M13b, M14×1 | — | **790 € = 7 900 j.** (somme 1 001 €, −21,1 %) | **699 € = 6 990 j.** (somme 895 €, −21,9 %) ; sans M08, M09, M12b (inclus) |
| **P2** Pack Dossier complet (`dossier_complet`) | P1 avec M14×5 + M15 | — | **2 290 € = 22 900 j.** (somme 2 932 €, −21,9 %) | 2 290 € = 22 900 j. (somme 2 826 €, −19,0 %) |
| **P3** Pack Dossier complet + lancement (`dossier_complet_lancement`) | P2 + M16 | — | **3 690 € = 36 900 j.** (somme 4 422 €, −16,6 %) | 3 690 € = 36 900 j. (somme 4 316 €, −14,5 %) |
| Pack Dossier projet (`dossier_projet`) | M07, M08, M09, M12b | — | **390 € = 3 900 j.** (somme 496 €, −21,4 %) | absent (M07 seul = 390 €) |

Règles de composition :
- un pack ne contient que des modules **à prix > 0** ;
- M02, M17 et M18 (0 €) sont ajoutés au devis à part, comme « inclus ». Un « dossier complet » commandé avec M17 et M18 coûte donc **exactement** le prix du pack (testé : 22 900 jetons pour P2).

Logique de remise : environ −21 %, comme le pack Faisabilité (−20,7 %). P3 reste à −17 % (prix OFFRE-DOSSIER-1).

En option B, P1 passe à 699 € au lieu de 790 €. À 790 €, le devis préférerait « Dossier banque 629 € + M10 + M11 » (727 €), et P1 ne serait jamais choisi.

### 2.3 Paiement

| Règle | Actif | 2026-12-d |
|---|---|---|
| Au-delà de 500 € HT | paiement direct **conseillé** (indicateur du devis, lu nulle part) | paiement direct **obligatoire** : `modePaiementD(totalEur)` renvoie `'paiement_direct'` si le total dépasse 500 €. Fonction pure, **branchée nulle part** (Stripe n'est pas en place) |
| Effet sur les packs | — | P1, P2 et P3 : paiement direct. Dossier banque (359 €), Dossier projet (390 €), Faisabilité, Express : jetons |
| Sans la règle | P2 réglé en 5 packs de 5 000 jetons = 2 125 € (valeur consommée ≈ 1 946 €) | — |

## 3. Changements (AVANT / APRÈS)

### 3.1 `supabase/functions/_shared/billing/catalogue.ts`

AVANT (l. 30-31)
```ts
/** Version de la grille. À monter à chaque changement de prix (format AAAA-MM-lettre). */
export const VERSION_GRILLE = '2026-12-b';
```
APRÈS (l. 30-40)
```ts
import { OPTION_M07_D, VERSION_GRILLE_D, modulesGrilleD, packsGrilleD, type CodePackMissionD } from './grille-2026-12-d.ts';

/**
 * OFFRE-GRILLE-1 : grille candidate 2026-12-d (grille-2026-12-d.ts : packs « Dossier complet », pack Dossier banque
 * corrigé, prix de M07). INACTIVE : false = la grille active reste 2026-12-b à l'identique (testé). Activer = passer à
 * true APRÈS validation d'Albé, avec la migration 20261210120000_offre_grille_2026_12_d.sql (OFFRE-GRILLE-1-journal.md).
 */
export const GRILLE_2026_12_D_ACTIVE = false as boolean;

/** Version de la grille. À monter à chaque changement de prix (format AAAA-MM-lettre). */
export const VERSION_GRILLE = GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-b';
```

AVANT
```ts
export const MODULES_MISSION: readonly ModuleMission[] = [
  { code: 'M01', … },
  …
  { code: 'M19', … },
];
```
APRÈS (les 21 lignes de modules sont identiques, octet pour octet)
```ts
const MODULES_MISSION_2026_12_B: readonly ModuleMission[] = [
  { code: 'M01', … },
  …
  { code: 'M19', … },
];

/** Modules de la grille active (OFFRE-GRILLE-1 : ceux de 2026-12-b tant que GRILLE_2026_12_D_ACTIVE vaut false). */
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_D_ACTIVE
  ? modulesGrilleD(MODULES_MISSION_2026_12_B, OPTION_M07_D)
  : MODULES_MISSION_2026_12_B;
```

AVANT
```ts
export type CodePackMission = (typeof CODES_PACKS_MISSION)[number];
```
APRÈS
```ts
/** OFFRE-GRILLE-1 : + les codes des packs de la grille candidate 2026-12-d (aucune ligne de la grille active ne change). */
export type CodePackMission = (typeof CODES_PACKS_MISSION)[number] | CodePackMissionD;
```

AVANT
```ts
export const PACKS_MISSION: readonly PackMission[] = [
  { code: 'express', … },
  …
];
```
APRÈS (les 4 packs sont identiques, octet pour octet)
```ts
const PACKS_MISSION_2026_12_B: readonly PackMission[] = [
  { code: 'express', … },
  …
];

/** Packs de la grille active (OFFRE-GRILLE-1 : ceux de 2026-12-b tant que GRILLE_2026_12_D_ACTIVE vaut false). */
export const PACKS_MISSION: readonly PackMission[] = GRILLE_2026_12_D_ACTIVE
  ? packsGrilleD(MODULES_MISSION, PACKS_MISSION_2026_12_B, OPTION_M07_D)
  : PACKS_MISSION_2026_12_B;
```

`grille-2026-12-d.ts` n'importe **que des types** de `catalogue.ts`. Il n'y a donc pas de dépendance circulaire à l'exécution,
et l'activation a été essayée dans une copie : `VERSION_GRILLE = '2026-12-d'`, empreinte `abdc6cd8`, idempotente.

### 3.2 Nouveaux fichiers

AVANT : absent → APRÈS : `supabase/functions/_shared/billing/grille-2026-12-d.ts`. Il contient :
- `VERSION_GRILLE_D = '2026-12-d'` et `CODES_PACKS_MISSION_D` ;
- `OPTION_M07_D = 'A'`, la 2ᵉ ligne à changer si Albé choisit l'option B ;
- `PRIX_D` (prix des options A et B) et les compositions `CALCULS_DOSSIER`, `MODULES_DOSSIER_BANQUE` et `MODULES_DOSSIER_PROJET` ;
- `modulesGrilleD`, `packsNeufsD`, `packsGrilleD` et `grilleD(base, option)` : des fonctions pures et idempotentes ;
- `SEUIL_PAIEMENT_DIRECT_OBLIGATOIRE_EUR = 500` et `modePaiementD`.

AVANT : absent → APRÈS : `supabase/functions/_shared/billing/grille-2026-12-d.test.ts` (10 tests, § 5).

AVANT : absent → APRÈS : `supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql`. Ce fichier contient :
- le bloc généré à l'octet près par `catalogueEnSql(grilleD(grilleActive(), 'A'))` ;
- l'activation de la version 2026-12-d ;
- un contrôle : 8 packs de mission.

AVANT : absent → APRÈS : `…_offre_grille_2026_12_d_rollback.sql`. Il réactive 2026-12-b et supprime 2026-12-d si aucune mission n'y renvoie.

### 3.3 Statuts

**Aucun statut changé**, ni dans la grille active ni dans la candidate. Dans 2026-12-d :
- les 4 nouveaux packs sont `bientot` ;
- le pack Dossier banque reste `bientot` ;
- tous les modules gardent leur statut. C'est testé module par module, dans les deux options.

Aucun changement de statut n'est nécessaire : les packs s'ouvriront avec leurs modules (grille 2026-12-c pour M07, puis M08 à M16).

### 3.4 Fichiers non touchés

- `_shared/mission-file/**`, `filmMission`, `_shared/urbanisme/**` : interdits, non touchés ;
- `mission.ts`, `grille-m07.ts`, `grille-2026-12-b.ts`, les migrations existantes : non touchés ;
- aucune assertion existante n'a été modifiée.

## 4. Activation (après validation d'Albé)

**La ligne exacte** (`supabase/functions/_shared/billing/catalogue.ts`, l. 37) :

AVANT
```ts
export const GRILLE_2026_12_D_ACTIVE = false as boolean;
```
APRÈS
```ts
export const GRILLE_2026_12_D_ACTIVE = true as boolean;
```

Si Albé choisit **l'option B** pour M07, il faut aussi changer `grille-2026-12-d.ts` :
- `export const OPTION_M07_D: OptionM07 = 'A';` → `'B'` ;
- puis régénérer le bloc de la migration (commande § 6).

Cette ligne seule ne suffit pas. Le reste de la procédure, essayé dans la copie de travail :
1. Appliquer `migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql` par l'éditeur SQL, puis déployer `copilot-chat` et le site **juste après**. Sinon, le devis est refusé avec CATALOGUE_DESYNCHRONISE et rien n'est débité.
2. Mettre à jour les tests qui figent la grille 2026-12-b. C'est un changement voulu, à faire dans le lot d'activation. Avec la ligne à `true`, ces tests échouent :
   - `catalogue-table.test.ts` n° 1, 3, 6 et 7 : `MIGRATION_ACTIVE` pointe vers la migration b, les devis mc3 figés sont en 2026-12-b, et le compte de lignes et les sommes des packs changent ;
   - `grille-2026-12-b.test.ts` n° 1, 3, 6 et 9 ;
   - `integration14-packs.test.ts` n° 2 et 3 ;
   - `mission.test.ts` n° 10 : le catalogue « tout disponible » prend maintenant le pack banque à 359 € ;
   - `grille-2026-12-d.test.ts` n° 1 et 2, qui vérifient justement que la grille active est 2026-12-b.

   Restent verts : `grille-m07`, `tarifsFonctionnalites`, `configurateur`, les goldens mission-carte et les 8 autres tests de 2026-12-d.
3. Brancher `modePaiementD` (paiement obligatoire) au moment de la réservation de mission dans `copilot-chat`, **une fois Stripe en place**. L'activation de la grille ne l'impose pas toute seule.

Recommandation de calendrier : activer 2026-12-d **en même temps** que l'ouverture de M07 (D-M07-2). Avant cela, l'activer ne change rien de visible : tous les packs modifiés ou ajoutés sont « bientôt ».

## 5. Tests

Ils sont lancés dans une copie de travail `/tmp` (Linux, Node 22), avec `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`.

**Nouveau, `grille-2026-12-d.test.ts`, 10/10 :**
1. Grille active inchangée. `GRILLE_2026_12_D_ACTIVE === false` et `VERSION_GRILLE === '2026-12-b'`. L'empreinte `99a1fa79` est identique à celle de la migration 2026-12-b. **`deepStrictEqual(grilleActive(), grilleB())`** est vrai, les lignes du catalogue et le SQL sont identiques, et les prix et statuts des 4 packs actifs sont figés.
2. Les devis existants sont **identiques**. 26 devis sont comparés : les 21 modules seuls, express, Faisabilité, Faisabilité + M17/M18, M14×5, M14×7 + M15. Ils sont calculés sur la grille active et sur la variante « tout disponible ». Leurs empreintes ont été figées sur d1affe6c **avant** toute modification : `1e17fc2f` et `056b8fd4`.
3. Option A : seuls les packs changent. Les modules sont les mêmes objets, ainsi qu'express, Faisabilité et Commercialisation. Dans le pack banque, seuls la composition (M17 retiré) et le prix changent. Prix et jetons de chaque pack, compositions exactes, empreinte `abdc6cd8`.
4. Option B : seuls M07, M08, M09 et M12b changent (prix, libellé, mention). Aucun statut ne change. Prix des packs vérifiés, empreinte `d95543a0`.
5. **Chaque pack coûte moins que la somme de ses modules**, dans les deux options. Aucun module à 0 € dans un pack, sauf dans Commercialisation, non touché. Sommes vérifiées : 1 001, 2 932, 4 422, 456 et 496 €.
6. **Le devis choisit bien chaque pack** quand on commande sa composition (tout ouvert), dans les deux options. P2 donne exactement 22 900 jetons (somme 29 320), P1 7 900 et P3 36 900.
7. Grille candidate fermée telle quelle : aucun nouveau pack ne s'applique. Faisabilité + M17 + M18 reste à 1 190 jetons.
8. Idempotence : `grilleD(grilleD(x)) = grilleD(x)`, dans les deux options.
9. Paiement direct : même seuil que `SEUIL_PAIEMENT_DIRECT_EUR`, mêmes bornes que `paiement_direct_conseille` (500 € → jetons, 500,10 € → paiement direct).
10. Migration : bloc à l'octet près, fichier hors `supabase/migrations/`, retour arrière présent, aucun solde touché.

**Tests existants (inchangés), tous verts :**
- facturation : `catalogue-table` 10/10, `grille-2026-12-b` 7 réussis + 4 sautés (comme avant), `grille-m07` 3/3, `integration14-packs` 3/3, `mission` 21/21, `tarifsFonctionnalites` 4/4 ;
- **goldens `copilot-chat/mission-carte-golden.test.ts` 11/11 (intacts)**, `mission-carte-interrupteur` 3/3, `mission-carte-documents` 9 réussis + 4 sautés, `mission-carte-reel` 8/8 ;
- `_shared/mission-carte` : `configurateur` 7/7, `execution` 8/8, `port-supabase` 10/10 ;
- agent : `mission-m07` 5/5, `parcours-mission-1` 14/14, `parcours-integration-1` 4/4, `parcours-integration-2` 6/6, `integration3-facturation` 3/3, `banque-declenchement-1-phase2` 13/13, `banque-declenchement-1-phase3` 10/10 ;
- `_shared` : `registre/integration4-debit` 5/5, `plans/relecture` 12/12, `rendu/tests/commande` 12/12 ;
- `mission-file` (lecture seule, tests lancés sans modification) : `fond` 3/3, `tranche` 6/6, `missionM07` 6/6, `parcoursIntegration` 5/5, `parcoursIntegration2` 4/4 ;
- front : `src/lib/billing/grilleValidee` 3/3, `grilleCatalogue` 4/4, `emailsCycleVie` 16/16.

**Typage** : `tsc` est sans erreur sur `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`), ainsi que sur les tests de facturation et `configurateur.ts`.

**Non lancé ici** : `src/spaces/copilot/rendu/configM07Front1.test.ts`. Son chargeur de `.tsx` utilise l'esbuild installé pour Windows (`@esbuild/win32-x64`), qui ne tourne pas dans la VM Linux. Commande Windows au § 6.

## 6. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-offre-grille-1`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add C:\Users\maigr\Dev\_wt-offre-grille-1 offre-grille-1
cd C:\Users\maigr\Dev\_wt-offre-grille-1
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git log --oneline -3
git diff d1affe6c --stat

# Tests de la grille candidate + facturation + goldens mission-carte
$t = @(
  'supabase/functions/_shared/billing/grille-2026-12-d.test.ts',
  'supabase/functions/_shared/billing/catalogue-table.test.ts',
  'supabase/functions/_shared/billing/grille-2026-12-b.test.ts',
  'supabase/functions/_shared/billing/grille-m07.test.ts',
  'supabase/functions/_shared/billing/integration14-packs.test.ts',
  'supabase/functions/_shared/billing/mission.test.ts',
  'supabase/functions/copilot-chat/mission-carte-golden.test.ts',
  'supabase/functions/_shared/mission-carte/configurateur.test.ts'
)
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test $t

# Test front non lancé dans la VM (esbuild Windows)
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/configM07Front1.test.ts

# Typage de copilot-chat
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json

# (Seulement si option B choisie) régénérer le bloc SQL de la migration 2026-12-d et l'afficher pour le coller
node --experimental-transform-types --no-warnings -e "import('./supabase/functions/_shared/billing/catalogue.ts').then(async (c) => { const { catalogueEnSql } = await import('./supabase/functions/_shared/billing/catalogue-sql.ts'); const { grilleD } = await import('./supabase/functions/_shared/billing/grille-2026-12-d.ts'); console.log(catalogueEnSql(grilleD(c.grilleActive(), 'B'))); })"

# Nettoyage
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove C:\Users\maigr\Dev\_wt-offre-grille-1
```

## 7. Décisions à faire valider par Albé

| N° | Décision | Options | Recommandation |
|---|---|---|---|
| **D-OG-1** (D-7a) | Prix des packs « Dossier complet » | P1 790 € / P2 2 290 € / P3 3 690 € (en option B, P1 699 €) | **P2 à 2 290 € HT = 22 900 jetons**, pack phare ; P1 et P3 dans la grille, en « bientôt » comme les autres. |
| **D-OG-2** (D-7e) | Prix du pack Dossier banque | 359 € (−21 %, même remise que Faisabilité) / 399 € (exemple OFFRE-DOSSIER-1, −12,5 %) | **359 € (option A)**, et M17 retiré de la composition. Sans ce retrait, le pack ne s'applique jamais. |
| **D-OG-3** (D-M07-1) | Prix de M07 | **A** : M07 seul 49 € (maquette et volumétrie) + pack « Dossier projet » M07 + M08 + M09 + M12b à **390 €** (somme 496 €). **B** : M07 forfait « Dossier projet » **390 €**, M08, M09 et M12b inclus (0 €), banque 629 €, P1 699 € | **A**. Le prix validé de 49 € reste une porte d'entrée vers les visuels (M14, M15 et M16 exigent M07). **Condition** : le travail moteur `dossier-projet` ne doit montrer plans, IFC et DPGF que si M08, M09 et M12b (ou le pack) sont commandés. Ce lot relève de `mission-file`, hors de ce lot. Si ce filtrage n'est pas prêt à l'ouverture de M07, prendre **B** : sinon, 49 € donnent tout. |
| **D-OG-4** (D-7b) | Paiement au-delà de 500 € | obligatoire (`modePaiementD`) / conseillé (actuel) / packs de jetons acceptés (≈ 1 946 € réels pour P2) | **Obligatoire**, et ne pas ouvrir P1, P2 ni P3 avant Stripe. À noter : P1 (790 €) est concerné aussi. |
| **D-OG-5** | Moment de l'activation | maintenant / avec l'ouverture de M07 / plus tard | **Avec l'ouverture de M07** (D-M07-2) : même migration, même déploiement. |
| **D-OG-6** | Pack Commercialisation | le laisser (inapplicable, il contient M18 à 0 €) / retirer M18 (somme 3 619 €, prix 3 390 € inchangé) / le retirer au profit de P3 | **Retirer M18** dans une grille suivante. Non fait ici (hors mission). |
| **D-OG-7** | Remboursement de la part visuelle non livrée (D-7c / D-7d) | 7 jours ; « visible » = MP4 final livré | Inchangé : à décider avec la mission asynchrone. |

## 8. Récapitulatif pour Codex

```
Projet Mimmoza (SaaS « Mon petit promoteur », Albé). Agent OFFRE-GRILLE-1, 10/12/2026.
Dépôt mimmoza-front-v2, branche offre-grille-1 créée depuis parcours-integration-3 (d1affe6c). Rien poussé, rien déployé,
aucune migration appliquée, aucun prix actif changé.

Objet : grille de prix candidate 2026-12-d, INACTIVE, activable en une ligne après validation d'Albé.
Fichiers :
- supabase/functions/_shared/billing/grille-2026-12-d.ts (nouveau) : fonctions pures (import de types seulement depuis
  catalogue.ts). Packs ajoutés, tous « bientot » :
    dossier_etude (P1)  = M01,M03,M04,M05,M06,M07,M08,M09,M10,M11,M12a,M12b,M13,M13b + M14×1 : 790 € (somme 1 001 €)
    dossier_complet (P2) = idem + M14×5 + M15 : 2 290 € = 22 900 jetons (somme 2 932 €)
    dossier_complet_lancement (P3) = P2 + M16 : 3 690 € (somme 4 422 €)
    dossier_projet = M07,M08,M09,M12b : 390 € (somme 496 €) — option A seulement
  Pack dossier_banque corrigé : M17 (0 €, inclus) retiré, 479 € → 359 € (somme 456 €, −21 %).
  Règle du code : un pack ne s'applique qu'à des lignes au tarif plein ; un module à 0 € ne doit pas être dans un pack.
  Prix de M07 (D-M07-1) : OPTION_M07_D = 'A' (M07 seul 49 € + pack dossier_projet 390 €) ou 'B' (M07 forfait 390 €,
  M08/M09/M12b à 0 €, banque 629 €, P1 699 €). Aucun statut changé.
  Paiement : modePaiementD(totalEur) → 'paiement_direct' au-delà de 500 € (SEUIL_PAIEMENT_DIRECT_EUR) ; branché nulle
  part (aujourd'hui le devis ne fait que CONSEILLER : paiement_direct_conseille, lu par aucun code).
- supabase/functions/_shared/billing/catalogue.ts : ligne d'activation l. 37
    export const GRILLE_2026_12_D_ACTIVE = false as boolean;   // true pour activer
  MODULES_MISSION / PACKS_MISSION / VERSION_GRILLE = ceux de 2026-12-b tant que false (mêmes objets, empreinte 99a1fa79) ;
  CodePackMission élargi aux 4 nouveaux codes.
- supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql (+ _rollback.sql) : bloc généré
  catalogueEnSql(grilleD(grilleActive(),'A')), empreinte abdc6cd8, NON appliquée.
- supabase/functions/_shared/billing/grille-2026-12-d.test.ts : 10 tests (égalité stricte grille active = 2026-12-b ;
  26 devis figés identiques, empreintes 1e17fc2f / 056b8fd4 ; chaque pack < somme de ses modules ; le devis choisit
  chaque pack ; idempotence ; paiement ; migration à l'octet).
Tests : tous verts (facturation, mission-carte, goldens mission-carte 11/11, tsc copilot-chat). Non lancé dans la VM :
src/spaces/copilot/rendu/configM07Front1.test.ts (esbuild Windows).
Activation : la ligne ci-dessus + appliquer la migration + déployer copilot-chat et le site + mettre à jour les tests qui
figent 2026-12-b (catalogue-table 1/3/6/7, grille-2026-12-b 1/3/6/9, integration14-packs 2/3, mission 10,
grille-2026-12-d 1/2). Si option B : OPTION_M07_D = 'B' et régénérer le bloc SQL.
Décisions Albé : D-OG-1 prix P1/P2/P3 (reco P2 2 290 €), D-OG-2 banque 359 €, D-OG-3 M07 option A (avec filtrage des
livrables moteur) ou B, D-OG-4 paiement direct obligatoire > 500 €, D-OG-5 activer avec M07, D-OG-6 retirer M18 du
pack Commercialisation (inapplicable), D-OG-7 remboursement des visuels.
Journal : docs/mon-petit-promoteur/OFFRE-GRILLE-1-journal.md.
```
