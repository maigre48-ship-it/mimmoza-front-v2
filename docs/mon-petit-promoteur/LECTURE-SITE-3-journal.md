# LECTURE-SITE-3 — `main` à jour, paquet du Studio `lecture-integration-5` (escaliers du `PlanReconnu`) — journal

Date : 11/12/2026. Branche site `lecture-site-3`, créée depuis `lecture-site-2` (d65fa50b). Copie de travail jetable
dans la VM (`/tmp/ls3` : `git clone --shared --no-checkout` du dépôt monté, extraction partielle `src/`,
`supabase/functions/`, `supabase/config.toml`, `supabase/migrations/`, `supabase/migrations_rollback/`, `scripts/`,
`docs/studio/`, `docs/copies-studio/`, `docs/mon-petit-promoteur/`). Branche renvoyée au dépôt après chaque commit par
`git fetch --negotiation-tip=d65fa50b --no-write-fetch-head /tmp/ls3 lecture-site-3:refs/heads/lecture-site-3`.
La copie de travail Windows reste sur `main` : aucun checkout, reset, gc, stash, worktree ni fichier `.lock` /
`stale-*` / `.keep` touché (le fetch laisse un `pack-….keep` impossible à supprimer dans le dossier monté : non
touché). Rien poussé, rien déployé, aucune migration appliquée, aucune dépense, aucun appel à l'API Anthropic, au chat
de production ni à la base. **`src/lib/maquette3d/` non modifié** (identique à `main` : 0 fichier différent).
**Aucune assertion existante modifiée.**

| Commit | Contenu |
|---|---|
| 1b5b561 | fusion `--no-ff` de `main` (b82db0de) — sans conflit |
| fe35055 | paquet `importPlans.mjs` du Studio `lecture-integration-5` (b94263c), par le script officiel, + `EMPREINTES.json` |
| ef71a5e | contrôle du champ facultatif `escaliers` dans `erreursPlanReconnu` + test `lecture-site-3-escaliers.test.ts` |
| (ce commit) | ce journal |

## 1. `main` : fusion plutôt que rebase

`main` (b82db0de) a avancé de 4 commits depuis la base commune 4fec9857 : 2ec69da4 (mise en production : maquette 3D
façon Bayut, vue BIM, tarifs modifiables, grille 2026-12-c), 3c9e9692, 9b34745b, b82db0de (pose sur parcelle, jardin,
toit-terrasse). **Décision : fusion de `main` dans `lecture-site-3`, pas de rebase.** `lecture-site-2` contient
elle-même une fusion (c814b53, `lecture-integration-site-1`) : un rebase l'aplatirait et réécrirait 10 commits déjà
journalisés, sans gain. Les deux côtés n'ont **aucun fichier en commun** (242 fichiers changés par `main`, 39 par
`lecture-site-2`, intersection vide) : la fusion est passée sans conflit, il n'y a donc aucun AVANT/APRÈS de conflit.

## 2. Paquet du Studio (script officiel)

Studio `lecture-integration-5` (b94263c2), script `scripts/synchroniser-copies-site.mjs` du Studio, lancé contre la
copie du site :

- `--verifier` AVANT : 2 écarts, tous deux sur `supabase/functions/_shared/importPlans/importPlans.mjs` (copie +
  manifeste) ; les 39 autres fichiers suivis étaient identiques.
- Copie : « 41 fichiers suivis (20 entrées) ; 1 écrit(s) ; 0 écart(s) ». `--verifier` APRÈS : **0 écart**.

`supabase/functions/_shared/importPlans/importPlans.mjs` :

AVANT : 3 253 398 o, sha256 `6b864eccbe510f37a950dc19d8feb8abc14e61b3a963fd6671283a536d9ae4f6` (Studio aa9bec3)
APRÈS : **3 261 488 o, sha256 `f107201ce1d13e26140d814c56005414f2cdb7828a6581b5c4c9713937fb7404`** (= paquet du Studio
`lecture-integration-5`, = LECTURE-ESCALIERS-1)

`docs/copies-studio/EMPREINTES.json` :

AVANT :
```json
  "commitStudio": "aa9bec391c13171b469fe2c82919a42d59cdfb43",
…
      "sha256Source": "6b864eccbe510f37a950dc19d8feb8abc14e61b3a963fd6671283a536d9ae4f6",
      "sha256Cible": "6b864eccbe510f37a950dc19d8feb8abc14e61b3a963fd6671283a536d9ae4f6",
      "octets": 3253398
```
APRÈS :
```json
  "commitStudio": "b94263c2b42c0725cfba4eec6080ef94a2eb09fa",
…
      "sha256Source": "f107201ce1d13e26140d814c56005414f2cdb7828a6581b5c4c9713937fb7404",
      "sha256Cible": "f107201ce1d13e26140d814c56005414f2cdb7828a6581b5c4c9713937fb7404",
      "octets": 3261488
```
`LICENCES-TIERS.txt` inchangé (0 écart).

## 3. Le champ `escaliers` du `PlanReconnu` côté site

Constat : le nouveau champ PASSAIT déjà partout sans rien changer (le contrat `erreursPlanReconnu` ignore les clés qu'il
ne connaît pas, la carte du chat ne lit pas les niveaux bruts, la relecture non plus). Mais un plan lu SUR L'APPAREIL
est une donnée du navigateur : tous les autres champs d'un niveau y sont contrôlés, pas celui-ci. Je l'ai donc ajouté
au contrôle, en FACULTATIF (absent = recevable, comme avant), au format exact du paquet.

`supabase/functions/_shared/plansNavigateur/contrat.ts`

AVANT (constantes) :
```ts
const CLES_QUESTION = new Set(['echelle', 'hauteur-sous-plafond', …, 'format']);
const MAX_TEXTE = 20_000;
```
APRÈS :
```ts
const CLES_QUESTION = new Set(['echelle', 'hauteur-sous-plafond', …, 'format']);
// LECTURE-SITE-3 (LECTURE-ESCALIERS-1) : formes d'escalier du format mimmoza.plan-reconnu.escalier/1.
const FORMES_ESCALIER = new Set(['droite', 'quart-tournant', 'demi-tournant', 'helicoidale']);
const PREFIXE_ESCALIER = 'mimmoza.plan-reconnu.escalier/';
const MAX_TEXTE = 20_000;
```

AVANT (avant `erreursPlanReconnu`) :
```ts
const valeurOuNull = (v: unknown, type: 'number' | 'string'): boolean => v === null || v === undefined || valeur(v, type);

/** Contrôle de forme d'un `PlanReconnu` (contrat mimmoza.plan-reconnu/1). Liste vide = recevable. */
```
APRÈS :
```ts
const valeurOuNull = (v: unknown, type: 'number' | 'string'): boolean => v === null || v === undefined || valeur(v, type);

const textes = (v: unknown, max: number): boolean => tab(v, max) && v.every((x) => txt(x, 2000));
/** LECTURE-SITE-3 — `NiveauReconnu.escaliers` (format mimmoza.plan-reconnu.escalier/1 du paquet importPlans). */
function escaliersRecevables(v: unknown): boolean {
  return tab(v, 500) && v.every((x) => estObj(x) && typeof x['version'] === 'string' && x['version'].startsWith(PREFIXE_ESCALIER)
    && txt(x['id'], 200) && pt(x['depart']) && pt(x['montee'])
    && estObj(x['sens']) && NATURES.has(x['sens']['nature'] as string) && txt(x['sens']['source'])
    && valeur(x['largeur'], 'number') && valeur(x['longueur'], 'number') && valeur(x['marches'], 'number') && valeur(x['giron'], 'number')
    && valeur(x['forme'], 'string', FORMES_ESCALIER)
    && textes(x['voleesLiees'], 500) && textes(x['superposeeA'], 500) && contour(x['emprise'], 64)
    && num(x['confiance']) && (x['confiance'] as number) >= 0 && (x['confiance'] as number) <= 1 && textes(x['preuves'], 50));
}

/** Contrôle de forme d'un `PlanReconnu` (contrat mimmoza.plan-reconnu/1). Liste vide = recevable. */
```

AVANT (fin de la boucle des niveaux) :
```ts
    const s = n['surfaces'];
    e(estObj(s) && valeur(s['sommePieces'], 'number') && valeurOuNull(s['sommeEcrite'], 'number') && valeurOuNull(s['emprise'], 'number'), `${o} : surfaces inattendues`);
  }
```
APRÈS :
```ts
    const s = n['surfaces'];
    e(estObj(s) && valeur(s['sommePieces'], 'number') && valeurOuNull(s['sommeEcrite'], 'number') && valeurOuNull(s['emprise'], 'number'), `${o} : surfaces inattendues`);
    // LECTURE-SITE-3 (LECTURE-ESCALIERS-1) : volées d'escalier reconnues, champ FACULTATIF (absent sans volée).
    e(n['escaliers'] === undefined || escaliersRecevables(n['escaliers']), `${o} : escaliers inattendus`);
  }
```
Le préfixe de version (et non l'égalité stricte) laisse passer une future `escalier/2` ; une `forme` à `valeur: null`
(formes contradictoires, prévue par le format) est acceptée par `valeur()`.

`supabase/functions/import-plans-v1/tests/lecture-site-3-escaliers.test.ts` (NOUVEAU, 3 tests) :
1. DXF SYNTHÉTIQUE (murs 10 × 8 m ; volée 1,1 × 2 m, 7 nez de marche au pas de 0,25 m, limons, flèche de montée) lu par
   le paquet du site : 1 volée, `version`, `depart` (2,55 ; 2), `montee` (0 ; 1), sens `lu`, largeur 1,1, longueur 2,
   8 marches, giron 0,25, forme `droite` en `hypothese`, emprise de 4 points, confiance dans ]0 ; 1] ;
   `erreursPlanReconnu` = [] ; `validerCartePlan(donneesCarte(plan))` valide.
2. Même DXF SANS escalier : champ ABSENT, plan recevable, carte valide (rétrocompatibilité).
3. Contrat : formes `quart-tournant`, `demi-tournant`, `helicoidale` et forme `null` acceptées ; forme inconnue,
   version étrangère, confiance 2, départ non numérique, nature de sens inconnue, `voleesLiees` non textuelles,
   `escaliers` non tableau → « niveau 1 : escaliers inattendus ». Contre-épreuve : avec l'ancien `contrat.ts`, les
   tests 1 et 2 passent (le champ passait déjà) et le test 3 échoue (rien n'était contrôlé).

Essai complémentaire hors dépôt : les DXF du corpus du Studio C04 (immeuble, RDC) et C11 (maison R+1, RDC), générés
par `scripts/corpusPlans/corpus.ts`, lus par le paquet du SITE : 1 volée chacun, `erreursPlanReconnu` = [], carte
valide.

## 4. Tests (VM Linux, Node 22.23 ; un fichier par appel ; aucune assertion existante modifiée)

Fonctions (`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test`) :

| Fichier | Résultat |
|---|---|
| **import-plans-v1/tests/lecture-site-3-escaliers.test.ts (nouveau)** | **3/3** |
| import-plans-v1/tests : import-plans-corrections 3, import-plans-moteur 4, import-plans 3, integration7-corrections-navigateur 2, lecture-integration-1 2, lecture-navigateur 7, lecture-plans-22 8, lecture-plans-22b 4, lecture-site-2-scans-moteur 3, lecture-site-2 4 | **40/40** |
| relire-plan-v1/tests : corrections-planche-lourde 2, relire-plan-memoire 3, relire-plan-v2 4, relire-plan 7 | **16/16** |
| _shared/plans : relecture-v2 10, relecture 12 | **22/22** |
| copilot-chat/agent/outil-analyser-plan | 6/6 |

Site (`node --import ./scripts/crochets-tests.mjs --test`, `ESBUILD_MODULE` = esbuild Linux du Studio pour les .tsx) :

| Fichier | Résultat |
|---|---|
| plans-navigateur/lectureSite2 | 1/1 |
| rendu/composants/CartePlanScanne | 1/1 |
| rendu/relecturePlan16 | 4/4 ; rendu/composants/RelecturePlan16 2/2 |
| rendu : relecturePlan 6, relecturePlan2 7, cartePlanMasse 3, integration2 6, rendu 19 | 41/41 |
| rendu/composants : RelecturePlan 2, RelecturePlan2 3 | 5/5 |
| plans-navigateur : lecturePlanNavigateur 6, lecturePlans22 3, blocNiveauxPlan 2, reponsesPlan 7, capaciteAppareil 7 | 25/25 |
| lib/copiesStudio/copiesStudio (empreintes du manifeste) | 3/3 |

Premiers passages : `import-plans.test.ts` et `reponsesPlan.test.ts` ont échoué faute de `supabase/config.toml` et des
migrations dans l'extraction partielle (ENOENT) ; verts une fois ces fichiers extraits.

Contrôle de taille (`node scripts/taille-fonction.mjs <f> --max 4000000`) :

| Fonction | `lecture-site-2` | `lecture-site-3` |
|---|---|---|
| import-plans-v1 | 3 521 442 o | **3 530 990 o = 3,531 Mo** (15 fichiers) — sous la marge 4 000 000 et la limite 5 242 880 |
| relire-plan-v1 | 175 909 o | **181 997 o** (9 fichiers ; + `_shared/registre/tarifs.ts` venu de `main`) |

tsc ciblé (`typescript` 5.9.3 et `@types` copiés localement, `--preserveSymlinks`) :
- Fonctions (`tsconfig.index.json` étendu, hors dépôt : import-plans-v1/index.ts, relire-plan-v1/index.ts, contrat.ts et
  TOUS les tests des deux fonctions) : **0 erreur du lot**. Les 2 erreurs PRÉEXISTANTES de LECTURE-SITE-2 restent :
  `import-plans-corrections.test.ts(66,7)` TS2741 `surfaceVueM2` ; `reponsesPlan.ts(55,79)` TS2307 `@/lib/supabaseClient`
  (alias absent de cette configuration de fonctions).
- Site (`tsconfig.app.json` étendu, hors dépôt : lecturePlanCoeur, lecturePlanPiece, lecturePlanNavigateur,
  lecturePlan.worker, CartePlanReconnu, RelecturePlan, relecturePlan, rendrePagePlan, cartePlan) : **0 erreur**.

ESLint ciblé (eslint et greffons du dépôt copiés localement, configuration du dépôt) : **0 erreur** sur `contrat.ts`, le
nouveau test, et les dossiers `_shared/plansNavigateur/`, `import-plans-v1/`, `src/spaces/copilot/plans-navigateur/`,
`CartePlanReconnu.tsx`, `cartePlan.ts` (1 avertissement ancien : directive inutile dans `aidePlanArchicad.ts`).

## 5. Limites

1. Rien n'a été appelé en production : tests sur DXF SYNTHÉTIQUES et faux clients.
2. Le site ne DESSINE pas encore les escaliers : le champ est transporté et contrôlé, rien de plus. Le dessin en 3D
   revient à la conversation « Visite virtuelle » (`src/lib/maquette3d/`, non touché ici). Sur `main`, `escaliersPlan.ts`
   n'existe pas encore : il n'est que dans la copie de travail Windows (non versionné). Le raccord de
   LECTURE-ESCALIERS-1 § 6 (`lireEscalierPlan` : une entrée dont `version` commence par
   `mimmoza.plan-reconnu.escalier/` est une volée « droit » ; sa `forme` décrit l'assemblage via `voleesLiees`) leur
   est transmis à part ; sans lui, une volée `demi-tournant` serait rejetée par `lireForme`.
3. Les plans scannés ne portent aucun escalier (lecture raster sans escaliers, Studio).
4. Les 2 erreurs tsc préexistantes du § 4 ne sont pas corrigées (hors périmètre).
5. Le fetch vers le dépôt monté laisse un `pack-….keep` sous `.git/objects/pack/` (suppression interdite) : non touché.

## 6. Fonctions à déployer (rien n'est déployé par ce lot)

1. **`import-plans-v1`** : paquet `f107201c…` + contrôle `escaliers` du contrat (`_shared/plansNavigateur/contrat.ts`).
2. **`relire-plan-v1`** : n'importe pas le paquet ; à déployer seulement si ce n'est pas déjà fait pour LECTURE-SITE-2.

Pas `copilot-chat` (aucun fichier déployé modifié). Le front (Worker de lecture, qui utilise aussi `contrat.ts`) part
avec la prochaine mise en production du site. Secrets à NE PAS poser sans décision (inchangé depuis LECTURE-SITE-2) :
`IMPORT_PLANS_SCANS_VERS_MOTEUR`, `IMPORT_PLANS_SERVICE_MOTEUR`, `RELECTURE_TUILES_ACTIVE`.

## 7. Commandes PowerShell exactes (poste d'Albé ; votre copie de travail reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -6 lecture-site-3
git worktree add C:\Users\maigr\Dev\_wt-lecture-site-3 lecture-site-3
cd C:\Users\maigr\Dev\_wt-lecture-site-3
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules

# Paquet : doit afficher F107201CE1D13E26140D814C56005414F2CDB7828A6581B5C4C9713937FB7404
(Get-FileHash supabase\functions\_shared\importPlans\importPlans.mjs -Algorithm SHA256).Hash
# Copies du Studio : 0 écart attendu (Studio sur le worktree lecture-integration-5)
node C:\Users\maigr\Dev\_wt-li5\scripts\synchroniser-copies-site.mjs C:\Users\maigr\Dev\_wt-lecture-site-3 --verifier

# Tests des fonctions
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test (Get-ChildItem supabase\functions\import-plans-v1\tests\*.test.ts).FullName
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test (Get-ChildItem supabase\functions\relire-plan-v1\tests\*.test.ts).FullName
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/plans/relecture.test.ts supabase/functions/_shared/plans/relecture-v2.test.ts supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts

# Tests du site
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/plans-navigateur/lectureSite2.test.ts src/spaces/copilot/rendu/composants/CartePlanScanne.test.ts src/spaces/copilot/rendu/relecturePlan16.test.ts src/spaces/copilot/rendu/composants/RelecturePlan16.test.ts src/lib/copiesStudio/copiesStudio.test.ts
node --import ./scripts/crochets-tests.mjs --test (Get-ChildItem src\spaces\copilot\plans-navigateur\*.test.ts).FullName

# Taille, types, ESLint ciblé
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
node scripts/taille-fonction.mjs relire-plan-v1 --max 4000000
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
npx eslint supabase/functions/_shared/plansNavigateur/contrat.ts supabase/functions/import-plans-v1/tests/lecture-site-3-escaliers.test.ts

# Plus tard, APRÈS revue et fusion dans main (pas avant) :
# npx supabase functions deploy import-plans-v1

cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove C:\Users\maigr\Dev\_wt-lecture-site-3
```

## 8. Récapitulatif pour Codex

```text
LECTURE-SITE-3 (site Mimmoza, dépôt C:\Users\maigr\Dev\mimmoza-front-v2, 11/12/2026). Rien poussé ni déployé ; aucune
migration appliquée ; aucun appel payant ; aucune assertion existante modifiée ; src/lib/maquette3d/ non touché.
Branche lecture-site-3 depuis lecture-site-2 (d65fa50b). Commits :
  1b5b561 fusion --no-ff de main (b82db0de : production 2ec69da4 + maquette 3D, pose sur parcelle, tarifs) ; sans conflit
          (aucun fichier commun) ; fusion choisie plutôt que rebase (lecture-site-2 contient déjà une fusion).
  fe35055 supabase/functions/_shared/importPlans/importPlans.mjs copié du Studio lecture-integration-5 (b94263c2) par
          mimmozia-studio/scripts/synchroniser-copies-site.mjs : 3 261 488 o, sha256
          f107201ce1d13e26140d814c56005414f2cdb7828a6581b5c4c9713937fb7404 (avant 6b864ecc…) ; EMPREINTES.json à jour ;
          --verifier : 0 écart sur 41 fichiers suivis.
  ef71a5e _shared/plansNavigateur/contrat.ts : erreursPlanReconnu contrôle le champ FACULTATIF NiveauReconnu.escaliers
          (absent = recevable) : tableau ≤ 500 ; version préfixée 'mimmoza.plan-reconnu.escalier/' ; id ; depart, montee
          points ; sens {nature, source} ; largeur, longueur, marches, giron Valeur<number> ; forme Valeur parmi droite /
          quart-tournant / demi-tournant / helicoidale (ou null) ; voleesLiees, superposeeA, preuves textes ; emprise ≤ 64
          points ; confiance 0..1. Message : « niveau N : escaliers inattendus ».
          Test nouveau import-plans-v1/tests/lecture-site-3-escaliers.test.ts (3/3) : DXF synthétique avec volée lu par
          le paquet, contrat et carte du chat OK ; sans escalier, champ absent ; formes mal formées refusées.
  + journal docs/mon-petit-promoteur/LECTURE-SITE-3-journal.md.
Tests VM : import-plans-v1 40/40 + 3/3 ; relire-plan-v1 16/16 ; _shared/plans 22/22 ; outil-analyser-plan 6/6 ;
site : lectureSite2 1, CartePlanScanne 1, relecturePlan16 4, RelecturePlan16 2, rendu 41, composants 5,
plans-navigateur 25, copiesStudio 3 — tous verts.
Taille : import-plans-v1 3 530 990 o, relire-plan-v1 181 997 o (< 4 000 000). tsc : 0 erreur du lot (2 préexistantes :
import-plans-corrections.test.ts TS2741, reponsesPlan.ts TS2307). ESLint : 0 erreur.
À déployer après revue et fusion dans main : import-plans-v1 (paquet + contrat). Pas copilot-chat.
Raccord à faire par la conversation « Visite virtuelle » (src/lib/maquette3d/escaliersPlan.ts, non versionné sur main) :
dans lireEscalierPlan, une entrée dont version commence par 'mimmoza.plan-reconnu.escalier/' est une volée « droit »
(sa forme décrit l'assemblage via voleesLiees), sinon demi-tournant est rejeté.
```
