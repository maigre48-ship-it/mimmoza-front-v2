# PARCOURS-BANC-3 — grille `parcours-banc-3` : B12 ne compte que les interruptions par une question

Agent PARCOURS-BANC-3, 09/12/2026. Branche `parcours-banc-3`, créée depuis `parcours-banc-2` (adcd63f7). Fichiers touchés :
`scripts/parcours/`, `tests/parcours/` et ce journal seulement. Aucune autre branche modifiée, aucun fichier du site modifié,
aucun modèle appelé, aucune dépense, aucun déploiement, pas de push. Aucune nouvelle fixture : mêmes données que
PARCOURS-BANC-2.

## 1. Décision d'Albé du 09/12 21 h 55 (recommandation D-B2-1 de PARCOURS-BANC-2)

Dans la grille, la seconde moitié du bloc B12 « Orchestration » ne compte que les interruptions dues à une **question posée à
l'utilisateur** (la mission attend la réponse, ou a repris après la réponse). Une **panne réelle** (ex. Bayonne : règlement
écrit non lu, M06 en panne) est déjà comptée dans les blocs métier concernés (B2, B5, B6, B11…), plus dans B12.

### Changement de grille AVANT → APRÈS (`scripts/parcours/banc-grille.ts`)

AVANT (grille `parcours-banc-1` / `parcours-banc-2`)
```ts
{ code: 'B12', libelle: 'Orchestration', poids: 8, critere: 'part des 16 modules du parcours commandables en une validation (4) + part des interruptions qui laissent la mission en attente de reprise au lieu de la clore (4)' },
…
  const interrompues = P.filter((m) => m.etapes.some((e) => (MODULES_PARCOURS as readonly string[]).includes(e.code) && (e.note === 'question' || e.note === 'echec')));
  const enAttente = interrompues.filter((m) => m.statutMission.startsWith('en_attente'));
  pousser('B12', 4 * (ouvertsParcours.length / MODULES_PARCOURS.length) + 4 * (interrompues.length ? enAttente.length / interrompues.length : 0),
    `… missions interrompues laissées en attente de reprise : …`);
```
APRÈS (grille `parcours-banc-3`)
```ts
{ code: 'B12', libelle: 'Orchestration', poids: 8, critere: 'part des 16 modules du parcours commandables en une validation (4) + part des missions interrompues PAR UNE QUESTION à l’utilisateur qui restent en attente de reprise ou ont repris après la réponse (4 ; 4 si aucune question). Grille parcours-banc-3 (décision d’Albé du 09/12, 21 h 55) : une panne sans question est comptée dans les blocs métier, pas ici' },
…
  const parQuestion = P.filter((m) => m.repriseApresReponse === true
    || m.etapes.some((e) => (MODULES_PARCOURS as readonly string[]).includes(e.code) && e.note === 'question'));
  const reprisables = parQuestion.filter((m) => m.repriseApresReponse === true || m.statutMission.startsWith('en_attente'));
  pousser('B12', 4 * (ouvertsParcours.length / MODULES_PARCOURS.length) + 4 * (parQuestion.length ? reprisables.length / parQuestion.length : 1),
    `… missions interrompues par une question, en attente de reprise ou reprises après la réponse : …`);
```

Autres changements :

| Fichier | Changement |
|---|---|
| `scripts/parcours/banc-grille.ts` | `MissionRejouee.repriseApresReponse?` (la mission a posé une question, reçu la réponse simulée et repris) ; B12 comme ci-dessus |
| `scripts/parcours/banc.ts` | renseigne `repriseApresReponse` (réponse simulée rejouée) ; sortie JSON `banc: 'parcours-banc-3'` |
| `tests/parcours/banc.test.ts` | planchers **par branche** (`par_branche`), appliqués en plus des planchers communs (le plus haut des deux, bloc par bloc) ; branche lue dans `BANC_BRANCHE`, sinon branche courante du dépôt (`git rev-parse --abbrev-ref HEAD`), inconnue = planchers communs seuls ; test « grille parcours-banc-3 » (12 tests au lieu de 11) |
| `tests/parcours/planchers.json` | version `parcours-banc-3` : planchers communs relevés (total 36 → 38, B12 4 → 6, dans les deux modes) ; `par_branche` : `parcours-mission-1`, `parcours-integration-1`, `bilan-bascule-1` ; historique |

Point à noter : « 4 points si aucune question » (une branche qui ne pose plus aucune question n'est pas pénalisée) ; ce cas ne se
présente sur **aucune** branche mesurée (toutes posent au moins une question : Ascain ou Lyon).

## 2. Scores (production actuelle / interrupteurs allumés)

| Branche (commit) | Grille parcours-banc-2 (AVANT) | Grille parcours-banc-3 (APRÈS) |
|---|---|---|
| `mpp-integration-18` (4c572b59) | 36 / 36 | **38 / 38** |
| `parcours-mission-1` (4985e06a) | 44,67 / 50 | **46 / 54** |
| `parcours-integration-1` (b9162005) | 44,67 / 50 | **46 / 54** |
| `bilan-bascule-1` (bdd25394) | 36 / 36 | **38 / 38** (identique à m18, bloc par bloc : sans effet, comme attendu) |

Seul B12 change. Détail par bloc (grille `parcours-banc-3`) :

| Bloc (poids) | m18 prod / allumés | mission-1 prod / allumés | integration-1 prod / allumés | bilan-bascule-1 prod / allumés |
|---|---|---|---|---|
| B1 Entrée adresse et identifiant (6) | 3 / 3 | 6 / 6 | 6 / 6 | 3 / 3 |
| B2 Urbanisme chiffré (10) | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 |
| B3 Risques (4) | 4 / 4 | 4 / 4 | 4 / 4 | 4 / 4 |
| B4 Marché + prix du neuf (8) | 6 / 6 | 6 / 8 | 6 / 8 | 6 / 6 |
| B5 Programme (6) | 3 / 3 | 4,5 / 4,5 | 4,5 / 4,5 | 3 / 3 |
| B6 Bilan sans saisie (8) | 0 / 0 | 2 / 6 | 2 / 6 | 0 / 0 |
| B7 Pont mission → maquette (10) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| B8 Maquette, plans, IFC, DPGF (12) | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 |
| B9 DPGF → bilan (4) | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| B10 Visuels (12) | 3 / 3 | 3 / 3 | 3 / 3 | 3 / 3 |
| B11 Documents (8) | 1 / 1 | 2,5 / 4,5 | 2,5 / 4,5 | 1 / 1 |
| **B12 Orchestration (8)** | **6 / 6** (avant 4 / 4) | **6 / 6** (avant 4,67 / 2) | **6 / 6** (avant 4,67 / 2) | **6 / 6** (avant 4 / 4) |
| B13 Indépendance du PC (4) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| **Total** | **38 / 38** | **46 / 54** | **46 / 54** | **38 / 38** |

Détail de B12 (première moitié : 8 / 16 modules du parcours commandables = 2 points partout) :

| Branche | Mode | Missions interrompues par une question | Points 2e moitié |
|---|---|---|---|
| m18, bilan-bascule-1 | les deux | Ascain AI0002 et AP0350 (M13, M17 : question du prix), en attente : 2 / 2 | 4 |
| mission-1, integration-1 | production | Ascain ×2 en attente + Lyon 3e repris après « R+3 » (simulé) : 3 / 3 | 4 |
| mission-1, integration-1 | allumés | Lyon 3e repris après « R+3 » (simulé) : 1 / 1 (Ascain : plus de question grâce au repli ECLN) | 4 |

Bayonne BC0009 (panne M06, mission close) n'entre plus dans B12 ; elle reste comptée dans B2 (pas de SDP), B5 (M06),
B6 (M13) et B11 (M17, M18).

**Écart avec l'attendu (≈ 40 sur m18)** : la mesure donne **38**. PARCOURS-BANC-2 (§ 6) estimait B12 à 8 sur m18 ; c'était
une erreur de ce journal : la première moitié de B12 vaut 2 (8 / 16 modules commandables), pas 4. Seule la seconde moitié
passe de 2 (2 / 4) à 4 (2 / 2). Rien n'a été forcé pour atteindre 40.

## 3. Planchers (`tests/parcours/planchers.json`)

- **Communs** (mesure de `mpp-integration-18`, grille `parcours-banc-3`) : total **38** (avant 36), B12 **6** (avant 4), dans les
  deux modes ; tous les autres blocs inchangés (mesure = ancien plancher). **Aucun bloc abaissé.**
- **Par branche** (nouveau, gérés par le test) : `parcours-mission-1` et `parcours-integration-1` = 46 (production) / 54
  (allumés), chaque bloc à sa mesure ; `bilan-bascule-1` = 38 / 38 (= communs).
- Contrôle négatif : le code de `mpp-integration-18` testé avec `BANC_BRANCHE=parcours-mission-1` échoue (4 échecs :
  « score 38 < plancher 46 », « B1 3 < plancher 6 », …) : les planchers par branche mordent bien.

## 4. Test `tests/parcours/banc.test.ts` (VM, 09/12/2026)

| Branche | Résultat |
|---|---|
| `mpp-integration-18` | **12 / 12** |
| `parcours-mission-1` | **12 / 12** (planchers de `parcours-mission-1`) |
| `parcours-integration-1` | **12 / 12** (planchers de `parcours-integration-1`) |
| `bilan-bascule-1` | **12 / 12** (planchers de `bilan-bascule-1`) |

Méthode VM : code de chaque branche extrait par `git archive` (supabase/functions, src, scripts/urbanisme, crochets) dans
`/tmp`, `scripts/parcours` et `tests/parcours` de `parcours-banc-3` recopiés par-dessus, `node_modules` lié au dépôt ; Node
22.23 ; `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` ; `BANC_BRANCHE` posé à la main (pas de
dépôt git dans l'extraction). Aucun checkout du dossier monté.

## 5. Décisions à prendre (Albé)

- **D-B3-1** — « 4 points si aucune question » : garder (une branche qui règle toutes ses questions n'est pas pénalisée) ou
  compter 0. Sans effet aujourd'hui (toutes les branches mesurées posent au moins une question).
- D-B2-2 (point d'AI0002 hors parcelle) et D-B2-3 (collecte réelle de Bayonne sur le PC) restent ouvertes.

## 6. Commandes PowerShell

Mesurer une branche et lancer le test avec le banc de `parcours-banc-3` (worktree jetable ; le dossier principal n'est pas
touché ; la branche courante du worktree sélectionne ses planchers propres) :

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$B = "parcours-integration-1"   # ou mpp-integration-18, parcours-mission-1, bilan-bascule-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-banc3-$B $B
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-banc3-$B\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-banc3-$B
git restore --source parcours-banc-3 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
New-Item -ItemType Directory -Force C:\Temp | Out-Null
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --sortie C:\Temp\banc3-$B.json
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-banc3-$B
```

Forcer les planchers d'une branche (ex. test lancé hors worktree) : `$env:BANC_BRANCHE = "parcours-mission-1"` avant la
commande du test, puis `Remove-Item Env:BANC_BRANCHE`.

> **Correction (PARCOURS-BANC-7, 11/12/2026).** `BANC_BRANCHE` ne choisit que les **planchers** vérifiés, jamais le **code**
> mesuré : le banc mesure toujours le code de la copie où il tourne. Lancer le test dans le dossier principal (sur `main`)
> avec `BANC_BRANCHE = "parcours-mission-1"` vérifie le code de `main` contre les planchers de `parcours-mission-1`. Pour
> mesurer une branche, il faut une copie (worktree) de cette branche, puis `git restore --source parcours-banc-7 --
> scripts/parcours tests/parcours` dans cette copie. Commandes : `PARCOURS-BANC-7-journal.md` § 5.

## 7. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le « banc Parcours complet »
(scripts/parcours/banc.ts, grille scripts/parcours/banc-grille.ts, test tests/parcours/banc.test.ts, planchers
tests/parcours/planchers.json) rejoue hors ligne la mission à la carte du chat sur 4 parcelles réelles (Ascain AI0002,
Ascain AP0350, Bayonne BC0009, Lyon 3e EM0156), par adresse et par identifiant, et note sur 100 (13 blocs), en
« production actuelle » et « interrupteurs allumés ». Aucun réseau, aucun modèle, aucune base.

CE QUI A ÉTÉ FAIT (branche parcours-banc-3, depuis parcours-banc-2 adcd63f7 ; non poussée) :
1. Grille parcours-banc-3 (décision d'Albé du 09/12, 21 h 55) : la 2e moitié de B12 « Orchestration » (4 points) ne
   compte que les missions interrompues PAR UNE QUESTION à l'utilisateur ; elles passent si elles restent en attente
   de reprise ou ont repris après la réponse (champ MissionRejouee.repriseApresReponse, rempli par banc.ts quand la
   réponse simulée est rejouée). 4 points si aucune question. Une panne réelle (Bayonne) n'est plus dans B12 : elle
   reste comptée dans B2, B5, B6, B11.
2. Planchers communs relevés à la mesure de mpp-integration-18 : total 36 -> 38, B12 4 -> 6 (deux modes) ; aucun bloc
   abaissé. Planchers par branche (par_branche) : parcours-mission-1 et parcours-integration-1 = 46 / 54,
   bilan-bascule-1 = 38 / 38 ; le test prend le plus haut (commun, branche) ; branche = BANC_BRANCHE sinon branche
   courante git.

SCORES (production / allumés), AVANT -> APRÈS : mpp-integration-18 36/36 -> 38/38 ; parcours-mission-1 (4985e06a)
44,67/50 -> 46/54 ; parcours-integration-1 (b9162005) 44,67/50 -> 46/54 ; bilan-bascule-1 (bdd25394) 36/36 -> 38/38.
Seul B12 change (6 partout : 2 pour 8/16 modules commandables + 4). Test : 12/12 sur les quatre branches.
L'attendu « ≈ 40 » sur m18 reposait sur une erreur du journal PARCOURS-BANC-2 (1re moitié de B12 = 2, pas 4).

RÈGLES : ne jamais inventer de donnée, aucune dépense, pas de push, pas de déploiement, planchers jamais abaissés,
textes en français. Lancer : docs/mon-petit-promoteur/PARCOURS-BANC-3-journal.md § 6.
```
