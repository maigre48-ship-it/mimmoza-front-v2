# LECTURE-SITE-4 — compléments du contrat `mimmoza.plan-reconnu.escalier/1` (demandes A–D de « Visite virtuelle ») — journal

Date : 12/12/2026. Branche site `lecture-site-4`, créée depuis `1333ad25` (MEP 22, en production). Copie jetable dans la
VM (`/tmp/ls4`, `git clone --shared --no-checkout`, extraction partielle). Rien poussé, rien déployé, aucune migration,
aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la base. `src/lib/maquette3d*`,
`src/spaces/visite` et la banque : NON modifiés. **Aucune assertion existante modifiée.** Paquet `importPlans.mjs` du
Studio : NON modifié (empreinte `f107201c…` inchangée, `copiesStudio` 3/3).

## 1. Où sont faits les compléments, et pourquoi

La reconnaissance des volées est dans le PAQUET du Studio (`_shared/importPlans/importPlans.mjs`, copie à l'empreinte
contrôlée : on ne le modifie pas à la main côté site). Les compléments sont donc un module PUR du site, appliqué au
`PlanReconnu` rendu par le paquet :

`supabase/functions/_shared/plansNavigateur/escaliersComplements.ts` (NOUVEAU) :
`completerEscaliers(plan, { dxf?: [{ niveauId, texte }] }) → { plan, notes }` — n'altère pas l'entrée, idempotent, un
plan sans niveaux est rendu tel quel ; les notes sont aussi ajoutées à `diagnostic.lignes`.

**Il n'est BRANCHÉ sur aucune voie de lecture en production dans ce lot** (décision pour Albé, § 6) : la voie serveur
(`executerAnalyserPlan` du paquet) et la voie navigateur (Worker) doivent rester identiques (test d'égalité de
CALCULS-NAVIGATEUR-1) ; brancher l'une sans l'autre les ferait diverger, et retirer des murs APRÈS la maquette
(voie serveur) rendrait la maquette incohérente. Le module est écrit pour être reporté tel quel dans le Studio
(`src/core/importPlans/escaliers.ts`, avant `versModeleBatiment`).

## 2. Contrat — champs ajoutés (tous FACULTATIFS ; version `escalier/1` gardée)

| Demande | Champ | Valeurs | Quand il est présent |
|---|---|---|---|
| A | `versNiveau` | `"superieur"` \| `"inferieur"` | Sens CITÉ sur le dessin (« … descente / DN … » → inférieur ; « … montée / UP … » → supérieur) ; sinon flèche de montée LUE → supérieur (la volée part du niveau du plan), sauf au dernier niveau d'un plan complet (contradiction → absent) ; sans flèche : dernier niveau d'un plan complet → inférieur ; premier niveau d'un plan complet dont la volée n'est retrouvée qu'au-dessus → supérieur. Sinon ABSENT. Justification ajoutée à `preuves`. « Plan complet » = `nombreNiveaux` lu = nombre de niveaux du plan. |
| B | `ordre` | entier 1…n | Volée d'un groupe `voleesLiees` (≥ 2) : rang dans la montée (chaîne « arrivée de la volée → départ de la suivante », tolérance de liaison du paquet). Plusieurs chaînes possibles (demi-tournant à volées égales) → ordre de la liste gardé et `preuves` « SUPPOSÉ ». Volée seule : absent. |
| B | `palier` | `{ contour: {x,y}[] (3 à 64 pts, m, repère du plan, sens trigo), nature, source }` | Sur chaque volée SUIVIE d'une autre du groupe (palier d'arrivée de la volée = départ de la suivante) ; absent sur la dernière. Rectangle dans le repère de la volée : du bord d'arrivée jusqu'au bord de départ de la suivante, largeur couvrant les deux volées ; profondeur nulle (demi-tournant) → égale à la largeur des volées, `nature: "hypothese"`. Le palier n'est jamais LU sur le dessin (dit dans `source`). |
| C | `centre`, `rayon`, `rotation` | `{x,y}` ; m ; `"horaire"` \| `"anti-horaire"` | Escalier hélicoïdal lu dans le DXF BRUT (texte du fichier du niveau passé en option) : ≥ 6 lignes rayonnantes du calque d'escalier autour du centre d'un cercle/arc de rayon 0,4 à 2,5 m. Nouvelle entrée `id: "<niveau>/helice-<n>"`, `forme: helicoidale` (déduite), `largeur` = rayon − noyau, `marches` = lignes rayonnantes, `longueur` et `giron` à `null` (hypothèse, non mesurés), `emprise` 16 points. `rotation` seulement si une pointe de flèche (« V ») est lue ; `depart` = début de la ligne de foulée si lue, sinon milieu d'une ligne rayonnante avec `sens.nature: "hypothese"`. Hélices de niveaux différents au même centre (20 cm) : `superposeeA`. |
| D | (murs) | — | Tout mur dont `calque` est un calque d'escalier (`/ESCAL\|STAIR\|TREPPE/` sans accents, majuscules ; pas « ASCENSEUR ») est RETIRÉ, avec les ouvertures posées dessus ; note au diagnostic. Pièces et surfaces inchangées. |
| D | `forme.valeur` | + `"droite-a-palier"` | Groupe de 2 volées liées montant dans le MÊME sens (produit scalaire des montées > 0,98), que le paquet étiquette « demi-tournant » ; `nature: "deduit"`. Montées opposées : « demi-tournant » gardé. |

`supabase/functions/_shared/plansNavigateur/contrat.ts`

AVANT :
```ts
const FORMES_ESCALIER = new Set(['droite', 'quart-tournant', 'demi-tournant', 'helicoidale']);
```
APRÈS :
```ts
// LECTURE-SITE-4 : + 'droite-a-palier' (deux volées liées montant dans le même sens ; escaliersComplements.ts).
const FORMES_ESCALIER = new Set(['droite', 'quart-tournant', 'demi-tournant', 'helicoidale', 'droite-a-palier']);
const NIVEAUX_RELIES = new Set(['superieur', 'inferieur']);
const ROTATIONS_HELICE = new Set(['horaire', 'anti-horaire']);
```
AVANT (fin de `escaliersRecevables`) :
```ts
    && num(x['confiance']) && (x['confiance'] as number) >= 0 && (x['confiance'] as number) <= 1 && textes(x['preuves'], 50));
}
```
APRÈS :
```ts
    && num(x['confiance']) && (x['confiance'] as number) >= 0 && (x['confiance'] as number) <= 1 && textes(x['preuves'], 50)
    && complementsEscalierRecevables(x));
}
/** LECTURE-SITE-4 — champs FACULTATIFS du format escalier/1 (absents = recevable, comme avant). */
function complementsEscalierRecevables(x: Obj): boolean { … versNiveau, ordre (entier 1..500), palier (contour 3..64 pts,
  nature/source facultatives), centre (point), rayon (0 < r ≤ 1000), rotation … }
```
Rétrocompatibilité : un plan sans ces champs est recevable comme avant (test 7). Seule extension non « champ facultatif » :
la valeur `droite-a-palier` de `forme` — un lecteur qui n'accepte que les 4 formes d'origine la refuserait (§ 6).

## 3. Tests

Fixtures (`supabase/functions/import-plans-v1/tests/fixtures/corpus-studio/`) : le dépôt du site ne contenait AUCUN
plan avec escalier. Ce sont des fichiers du CORPUS DE LECTURE du Studio (b94263c2, `genererCas`), recopiés tels que
générés — modèles du Studio dessinés par son moteur de plans, PAS des plans d'architecte réels :
- `C07-immeuble-r2-pdf-plans-50-A1/plans-residence-dessinee-plans.pdf` (69 164 o, sha256 `7eb8cdcd…48bc645`) ;
- `C11-maison-r1-projet-dxf-plans/plans-maison-r-1-plan-rdc.dxf` (sha256 `bf5d55e3…268b2`) et `…-plan-r1.dxf` (`7bbdb504…62b7`).
Cas SYNTHÉTIQUES nommés comme tels (hélice, volées parallèles décalées, quart tournant, volées en ligne) : aucune
fixture n'en contient.

`lecture-site-4-escaliers.test.ts` (NOUVEAU, 7 tests, commit « À VALIDER PAR ALBÉ ») :
1. C07 : demi-tournant gardé ; ordre 1 = volée qui monte vers −y (= vérité du générateur), dit SUPPOSÉ ; palier de la
   volée 1 `(18,681 ; 16,071) (18,681 ; 14,971) (21,081 ; 14,971) (21,081 ; 16,071)` en hypothèse (côté y bas = vérité) ;
   `versNiveau` supérieur au RDC et au R+1 (vérité : chaque volée part de son niveau) ; contrat et carte valides.
2. C11 : volée droite du RDC → supérieur ; aucun mur retiré ; idempotent.
3. SYNTHÉTIQUE hélice : centre (5 ; 4), rayon 1, largeur 0,9, 12 marches, rotation anti-horaire / horaire selon la
   flèche, départ (5,6 ; 4) ; sans flèche : rotation ABSENTE ; sans texte DXF : aucune hélice.
4. SYNTHÉTIQUE volées parallèles décalées : le paquet dit « demi-tournant », le complément « droite-a-palier »
   (déduit), ordre déduit, palier `x 2 → 4,4 ; y 3 → 3,2`.
5. SYNTHÉTIQUE quart tournant : ordre déduit, palier d'angle (carré 1,1 m) déduit.
6. SYNTHÉTIQUE volées en ligne : le paquet lit 10 murs sur `A-ESCALIER` (et perd la 2e volée) → retirés, autres murs
   gardés, note au diagnostic ; carte valide.
7. Contrat : nouveaux champs bien formés acceptés ; mal formés refusés (« niveau 1 : escaliers inattendus »).

Résultats (VM Linux, Node 22.23.5, un fichier par appel) :

| Fichiers | Résultat |
|---|---|
| **import-plans-v1/tests/lecture-site-4-escaliers (nouveau)** | **7/7** |
| import-plans-v1/tests (11 fichiers existants, dont lecture-site-3-escaliers 3/3, lecture-navigateur 7/7) | 43/43 |
| relire-plan-v1/tests (4 fichiers) | 16/16 |
| src/spaces/copilot/plans-navigateur (6 fichiers) | 26/26 |
| src/lib/copiesStudio | 3/3 |
| copilot-chat/agent/lecture-reponses | 6/7 — échec n° 7 (« câblage index.ts », 4 !== 3) PRÉEXISTANT : identique avec le `contrat.ts` de 1333ad25 |

tsc (configuration `copilot-chat/__outils__/tsc/tsconfig.index.json` étendue hors dépôt, sur le module, le contrat et
les tests lecture-site-3/4) : 0 erreur. ESLint (configuration du dépôt) : 0 erreur, 0 avertissement.

## 4. Limites

1. Rien n'est branché en production (§ 1, § 6).
2. Hélices : DXF seulement (pas PDF, pas scans) ; entités de la section ENTITIES seulement (un escalier dans un BLOC
   inséré n'est pas lu) ; coordonnées = coordonnées DXF × `metresParUnite` (repère des murs du paquet pour un DXF :
   décalage nul, vérifié sur le corpus) ; lien fichier ↔ niveau donné par l'appelant (`niveauId`).
3. Deux volées dans le MÊME axe sans décalage : le paquet ne reconnaît pas la seconde (ses traits deviennent des murs,
   retirés par D) : pas de « droite-a-palier » dans ce cas. À corriger dans la reconnaissance du Studio.
4. Demi-tournant à volées égales : l'ordre ne se déduit pas du dessin 2D (dit « SUPPOSÉ »).
5. `versNiveau` repose sur la convention « la flèche de montée part du niveau du plan » ; un plan qui dessine aussi la
   volée ARRIVANT d'en dessous avec sa flèche donnerait « supérieur » à tort — c'est dit dans `preuves` (« déduit »).
6. Retrait des murs : pièces et surfaces calculées par le paquet AVEC ces murs ne sont pas recalculées.
7. Fixtures = corpus généré du Studio, pas des plans réels d'architecte.

## 5. Commandes PowerShell (poste d'Albé ; votre copie de travail reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 lecture-site-4
git worktree add C:\Users\maigr\Dev\_wt-lecture-site-4 lecture-site-4
cd C:\Users\maigr\Dev\_wt-lecture-site-4
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/import-plans-v1/tests/lecture-site-4-escaliers.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test (Get-ChildItem supabase\functions\import-plans-v1\tests\*.test.ts).FullName
node --import ./scripts/crochets-tests.mjs --test (Get-ChildItem src\spaces\copilot\plans-navigateur\*.test.ts).FullName src/lib/copiesStudio/copiesStudio.test.ts
npx eslint supabase/functions/_shared/plansNavigateur/escaliersComplements.ts supabase/functions/_shared/plansNavigateur/contrat.ts supabase/functions/import-plans-v1/tests/lecture-site-4-escaliers.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force C:\Users\maigr\Dev\_wt-lecture-site-4
```

## 6. Décisions pour Albé

1. **Branchement** : (a) RECOMMANDÉ — reporter `escaliersComplements.ts` dans le Studio (`importPlans/escaliers.ts`,
   murs retirés AVANT la maquette), régénérer le paquet, le recopier par le script officiel : serveur et navigateur
   identiques ; (b) brancher côté site sur les deux voies (serveur : `analyserPlan` + compléments +
   `executerDepuisPlanReconnu` au lieu de `executerAnalyserPlan` hors corrections ; navigateur : dans `lirePlanCoeur`)
   — plus risqué ; (c) le laisser appeler par la « Visite virtuelle » sur le plan reçu (module pur, sans réseau).
2. **`droite-a-palier`** : nouvelle valeur d'une énumération existante en restant en `/1` — tout lecteur strict des 4
   formes doit l'accepter (le contrat du site est à jour ; la Visite doit l'ajouter). Sinon : passer en `escalier/2`.
3. **Valeurs simples** (`versNiveau`, `ordre`, `rotation`) plutôt que `Valeur<…>` : choix pour coller à la demande ; la
   justification est dans `preuves`, la nature du palier dans `palier.nature`.
4. Valider les goldens du commit « À VALIDER PAR ALBÉ » (fixtures du corpus du Studio et valeurs attendues).
