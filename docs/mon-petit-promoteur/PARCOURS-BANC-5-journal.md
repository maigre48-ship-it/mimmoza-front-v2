# PARCOURS-BANC-5 — journal (10/12/2026)

Agent PARCOURS-BANC-5. Branche `parcours-banc-5`, créée depuis `parcours-banc-4` (e3a74800). Fichiers touchés :
`scripts/parcours/`, `tests/parcours/` et ce journal seulement. Pas de push, aucun déploiement, aucune dépense, aucun appel
à l'API Anthropic, au chat de production ni à la base, aucune donnée inventée. Dossier principal du site laissé sur `main`.

Décisions d'Albé appliquées : **D-M07-4** (adaptation M07 versionnée ; DPGF de M07 créditée dans B9 ; « non rejouable »
au lieu de « PC d'Albé requis » quand une donnée manque) et **D-M06-5** (question posée au lieu d'une panne comptée dans
B12 ; réponses simulées « je ne sais pas » et « R+2, emprise 40 % » pour Castelnau).

| Commit | Contenu |
|---|---|
| `42486c29` | 1. Adaptation M07 (grille 2026-12-c + VRAI exécutant + moteur SIMULÉ) ; « non rejouable » au lieu de « PC » |
| `b25e8ccf` | 2. Question de M06 allumée en « interrupteurs allumés » ; réponses SIMULÉES |
| `94b17c9c` | 3. **GRILLE À VALIDER PAR ALBÉ** : grille v5 (B9, B12) ; `--grille v4` ; planchers d'avant vérifiés en v4 |
| `d156aceb` | 4. **PLANCHERS À VALIDER PAR ALBÉ** : `parcours-integration-3` aux valeurs mesurées (v4 et v5) |
| (ce commit) | ce journal |

Commits 1 et 2 : **aucune assertion modifiée** (17 / 17 sur les deux branches après chacun). Les assertions ne changent
que dans les commits 3 et 4, intitulés « À VALIDER PAR ALBÉ ». **Aucun plancher existant modifié ni abaissé.**

Le banc s'exécute contre une branche comme avant : son code est extrait de la branche (`git archive` ici, `worktree` +
`git restore --source parcours-banc-5` sous Windows), `BANC_BRANCHE` choisit les planchers.

## 1. Changements (AVANT / APRÈS)

### 1.1 Commit 1 — adaptation M07 (`scripts/parcours/banc.ts`)

Reprise de `MISSION-M07-1-banc-copie.patch` (blocs 1 à 5 appliqués tels quels ; bloc 6 refait sur parcours-banc-4).
En « interrupteurs allumés », si la branche porte `_shared/billing/grille-m07.ts` : devis dans la grille **2026-12-c**,
préalable `prealableM07`, M07 rejoué par le **vrai** `executeurDossierProjet` (pont → version sans bâtiment → file) sur un
faux client, **moteur SIMULÉ** = sortie réelle figée de PARCOURS-MOTEUR-1, pour **Ascain AP0350 seulement**. Autres
parcelles : panne « NON REJOUABLE HORS LIGNE : aucune sortie réelle figée du service moteur ». Production : inchangé.

AVANT
```ts
  const selection = MODULES_MISSION.filter((m) => m.statutOffre === 'disponible').map((m) => m.code) as CodeModule[];
  const devis = calculerDevisMission(selection.map((code) => ({ code })), { maintenant: INSTANT_BANC });
  …
  const bruts = (reels.executeursReels as (x: Obj) => Executeurs)({ appeler, adresse, … });
  …
  const ouverts = MODULES_MISSION.filter((m) => m.statutOffre === 'disponible').map((m) => String(m.code));
  return { banc: 'parcours-banc-4', …, grille: VERSION_GRILLE,
```
APRÈS
```ts
  const m07 = mode === 'allumes' ? await chargerM07() : null; // PARCOURS-BANC-5 (D-M07-4)
  const modulesGrille = m07 ? m07.modules : MODULES_MISSION;
  const selection = modulesGrille.filter((m) => m.statutOffre === 'disponible').map((m) => m.code) as CodeModule[];
  const devis = calculerDevisMission(selection.map((code) => ({ code })), { maintenant: INSTANT_BANC, ...(m07 ? { catalogue: m07.catalogue as never } : {}) });
  …
  const prealables = m07 ? { ...(prealables0 ?? {}), M07: m07.prealable } : prealables0;
  const bruts: Executeurs = m07 ? { ...bruts0, M07: m07.executeur(c.cle) } : bruts0;
  …
  const etapes = noterEtapes(r, …, surPc, modulesGrille, m07 ? m07.version : VERSION_GRILLE);
  …
  const m07 = mode === 'allumes' ? await chargerM07() : null;
  const ouverts = (m07 ? m07.modules : MODULES_MISSION).filter(…);
  return { banc: 'parcours-banc-5', …, grille: m07 ? m07.version : VERSION_GRILLE,
```
« Non rejouable » plutôt que « PC » (`noterEtapes`) :

AVANT
```ts
      else if (raison && raison.includes(NON_REJOUABLE)) n = pc ? 'pc_albe' : 'non_rejouable';
```
APRÈS
```ts
      else if (raison && raison.includes(NON_REJOUABLE)) n = 'non_rejouable';
```
Effet : Ascain AI0002 et Lyon (M07 sans sortie du moteur figée) sont « non rejouables » (exclus), plus comptés comme
« atteints sur le PC ». Score par parcelle d'Ascain AI0002 (allumés) : 72,45 dans la copie de PI-3 → **61,25** (B7 et
la part M07 de B8 ne sont plus donnés sans rejeu réel). Total du jeu inchangé (65,45 : AP0350 porte B7 / B8).

### 1.2 Commit 2 — questions et réponses simulées

`banc.ts` : capacité `m06Question` (export `m06QuestionActif` ou option `m06Question` dans `mission-carte-reels.ts`) ;
option du mode passée **explicitement** à `executeursReels` et `prealablesReels` (le banc ne dépend plus de
`COPILOT_MISSION_M06_QUESTION` dans l'environnement).

AVANT
```ts
export interface OptionsMode { readonly chercherCadastre: boolean; readonly repliEcln: boolean; readonly fond: boolean }
  …(appeler, o.repliEcln ? { repliEcln: true } : {})
  …({ appeler, adresse, ...(o.chercherCadastre ? { chercherCadastre: … } : {}) })
```
APRÈS
```ts
export interface OptionsMode { readonly chercherCadastre: boolean; readonly repliEcln: boolean; readonly fond: boolean; readonly m06Question: boolean }
    m06Question: k.m06Question && mode === 'allumes', // COPILOT_MISSION_M06_QUESTION éteint par défaut
  …(appeler, { ...(o.repliEcln ? { repliEcln: true } : {}), ...(k.m06Question ? { m06Question: o.m06Question } : {}) })
  …({ appeler, adresse, …, ...(k.m06Question ? { m06Question: o.m06Question } : {}) })
```
Le constat « Réponse de l'utilisateur » dit aussi si la question de M06 est présente (toujours 5 constats).

`tests/parcours/fixtures/modele/reponses-utilisateur.json` — AVANT : 1 réponse (Lyon « R+3 »). APRÈS : + 6 réponses au
champ `regles_m06_declarees` (posé seulement si M03 n'a lu AUCUNE règle chiffrée) :

| Cas | Texte | Statut |
|---|---|---|
| bayonne-BC0009, marseille4-0E0219, ladapeyre-AW0034, riguepeu-0D0002, stpierre-BC0187 | « je ne sais pas » | SIMULÉE (D-M06-5) : aucune valeur de règle |
| castelnau-CM0412 | « R+2, emprise 40 % » | SIMULÉE (D-M06-5) : R+2 **lu** au document graphique ; emprise 40 % **non lue** (hypothèse d'Albé), marquée « déclarée, non vérifiée » par la mission |

Jamais de prix simulé (assertion inchangée).

### 1.3 Commit 3 — GRILLE À VALIDER PAR ALBÉ (`scripts/parcours/banc-grille.ts`)

`GRILLE_V4` = grille d'avant, inchangée ; `GRILLE` = **v5** (par défaut) : seuls B9 et B12 changent (mêmes poids).
`calculerScore(missions, constats, ouverts, grille = 'v5')` ; `banc.ts --grille v5|v4` ; `ResultatBanc.scoresParGrille`
(les MÊMES missions notées en v4 et en v5 ; la sortie affiche « Pour comparer » avec l'autre grille).

**B9** — AVANT (v4)
```ts
  const dpgf = P.some((m) => note(m, 'M12a') === 'reussi' && note(m, 'M13') === 'reussi') ? 3
    : P.some((m) => note(m, 'M12a') === 'pc_albe' && note(m, 'M13') === 'reussi') ? 1.5 : 0;
```
APRÈS (v5)
```ts
  const avecSecondBilan = (n) => P.some((m) => note(m, 'M07') === n && m.mesures.secondBilanM07 === true && note(m, 'M13') === 'reussi');
  const dpgfM07 = grille === 'v4' ? 0 : avecSecondBilan('reussi') ? 3 : avecSecondBilan('pc_albe') ? 1.5 : 0;
  const dpgf = Math.max(dpgfM12a, dpgfM07);   // détail : « DPGF de M07 livrée, second bilan refusé : <raison> » s'il y a lieu
```
Nouvelles mesures (`banc.ts`) : `secondBilanM07` (`donnees.M07.second_bilan` calculé), `dpgfM07`
(`dossier_projet.total_ht > 0`), `refusSecondBilanM07`.

**B12** — AVANT (v4) : 4 × part des modules commandables + 4 × (missions interrompues par une question, en attente ou
reprises / missions interrompues par une question ; 4 si aucune question). Une panne sans question ne comptait pas ici.

APRÈS (v5)
```ts
    const enPanne = (m) => m.etapes.some((e) => MODULES_PARCOURS.includes(e.code) && e.note === 'echec' && /Panne/.test(e.raison ?? ''));
    const bloquees = P.filter((m) => parQuestion.includes(m) || enPanne(m));
    const passent = bloquees.filter((m) => reprisables.includes(m) && (!enPanne(m) || m.repriseApresReponse === true));
    pousser('B12', 4 * (ouvertsParcours.length / 16) + 4 * (bloquees.length ? passent.length / bloquees.length : 1), …);
```
Une question posée au lieu d'une panne compte (même si la réponse est « je ne sais pas » et que M06 est ensuite remboursé) ;
une panne sans question fait perdre ce demi-bloc ; un module seulement « retiré » (amont manquant) ou « non rejouable »
n'est pas une panne.

**Tests** — AVANT : planchers comparés à `r.score` (grille unique). APRÈS : planchers existants (mesurés en v4) comparés à
`r.scoresParGrille.v4` ; planchers v5 lus dans `grille_v5` (par branche) et comparés à `r.scoresParGrille.v5`.
2 tests ajoutés : « --grille v4 redonne la grille précédente » (seuls B9 et B12 diffèrent) et règles v5 de B9 / B12 sur
des missions construites (panne seule 0 ; panne + question + « je ne sais pas » 2,67 ; retrait 4 ; B9 2,5 et 4).

### 1.4 Commit 4 — PLANCHERS À VALIDER PAR ALBÉ

`planchers.json` : `par_branche["parcours-integration-3"]` (v4) + nouveau `grille_v5.par_branche["parcours-integration-3"]`
+ ligne d'historique. `planchers-elargis.json` : mêmes ajouts, par parcelle et par mode. Valeurs = mesure du § 2.
Aucune valeur existante touchée (seules lignes retirées du diff : `]` / `}` de fin de fichier).

## 2. Scores

Mesuré dans `/tmp` (Node 22.23.5), code des branches extrait par `git archive` : `parcours-integration-2` (083e4b4f) et
`parcours-integration-3` (d1affe6c). AVANT = banc `parcours-banc-4` (e3a74800, grille v4) ; APRÈS = banc
`parcours-banc-5`, noté en v4 (`--grille v4`) et en v5 (défaut). Production / interrupteurs allumés.

### 2.1 Jeu de référence

| Parcelle | PI-2 prod. AVANT → v4 / v5 | PI-2 allumés AVANT → v4 / v5 | PI-3 prod. AVANT → v4 / v5 | PI-3 allumés AVANT → v4 / v5 |
|---|---|---|---|---|
| **Jeu entier** | **46 → 46 / 45** | **54 → 54 / 52** | **46 → 46 / 45** | **54 → 65,45 / 65,45** |
| Ascain AI0002 | 45 → 45 / 45 | 61 → 61 / 61 | 45 → 45 / 45 | 61 → 61,25 / 61,25 |
| Ascain AP0350 | 45 → 45 / 45 | 61 → 61 / 61 | 45 → 45 / 45 | 61 → 72,45 / 72,45 |
| Bayonne BC0009 | 34 → 34 / 30 | 34 → 34 / 30 | 34 → 34 / 30 | 34 → 34,25 / 34,25 |
| Lyon 3e EM0156 | 51 → 51 / 51 | 51 → 51 / 51 | 51 → 51 / 51 | 51 → 51,25 / 51,25 |

### 2.2 Jeu élargi

| Parcelle | PI-2 prod. AVANT → v4 / v5 | PI-2 allumés AVANT → v4 / v5 | PI-3 prod. AVANT → v4 / v5 | PI-3 allumés AVANT → v4 / v5 |
|---|---|---|---|---|
| **Jeu entier** | **26 → 26 / 22** | **26 → 26 / 22** | **26 → 26 / 22** | **26 → 28,91 / 28,24** |
| Paris 11e BL0012 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26,25 / 22,25 |
| Marseille 4e 0E0219 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26,25 / 26,25 |
| Ladapeyre AW0034 (RNU) | 23 → 23 / 19 | 23 → 23 / 19 | 23 → 23 / 19 | 23 → 23,25 / 23,25 |
| Riguepeu 0D0002 (CC) | 23 → 23 / 19 | 23 → 23 / 19 | 23 → 23 / 19 | 23 → 23,25 / 23,25 |
| Saint-Pierre BC0187 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26,25 / 26,25 |
| Castelnau CM0412 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → 26 / 22 | 26 → **42,25 / 42,25** |

### 2.3 Blocs qui bougent (jeu entier)

| Mesure | AVANT → v4 / v5 |
|---|---|
| PI-2 et PI-3 référence, production | B12 6 → 6 / **5** (Bayonne : M06 en panne sans question, 3 / 4) |
| PI-2 référence, allumés | B12 6 → 6 / **4** (PI-2 n'a pas la question de M06 : Bayonne en panne, 2 / 4) |
| PI-3 référence, allumés | B7 0 → 10 / 10 ; B8 6 → 7,2 / 7,2 ; B12 6 → 6,25 / 6,25 (2 / 2 : Lyon, Bayonne « je ne sais pas ») ; B9 1 → 1 / 1 |
| PI-2 et PI-3 élargi, production ; PI-2 élargi, allumés | B12 6 → 6 / **2** (6 missions en panne de M06, 0 question) |
| PI-3 élargi, allumés | B5 0 → 1 ; B6 0 → 1,33 ; B11 0 → 0,33 (Castelnau) ; B12 6 → 6,25 / 5,58 (5 / 6 : Paris en panne sans question) |

Castelnau (allumés, PI-3) : question → « R+2, emprise 40 % » → M06 livré (720 m² SDP, au plus 9 logements, valeurs
« déclarées, non vérifiées »), M13 livré (repli ECLN : DVF non rejoué), M18 livré, M07 « non rejouable » (aucune sortie du
moteur figée), M17 « non rejouable » (amont M05). Les 4 autres « je ne sais pas » : M06 remboursé avec sa raison, M13 arrêté.

**B9 (DPGF de M07) : règle en place, NON déclenchée.** Sur Ascain AP0350, M07 livre bien la DPGF (dossier projet,
`total_ht` > 0) mais le **second bilan est refusé** : « aucun prix de vente du neuf (M05 sans vente neuve, aucun prix
retenu) : le bilan n'est pas calculé ». M13, lui, est livré grâce au repli ECLN ; le second bilan de M07 ne reprend pas ce
prix. C'est une rupture du produit (§ 3), pas du banc : le banc dit la raison dans le détail de B9.

**Aucun plancher existant ne baisse** (tests v4, valeurs d'avant). La grille v5 fait baisser la production des deux
branches (pannes sans question désormais comptées) : c'est l'objet de la décision D-M06-5 ; elle n'a de planchers que
pour `parcours-integration-3`.

### 2.4 Tests (`banc.test.ts` + `banc-elargi.test.ts`)

| Code mesuré | `BANC_BRANCHE` | Résultat |
|---|---|---|
| parcours-integration-3 | parcours-integration-3 | **19 / 19** |
| parcours-integration-3 | parcours-integration-2 | 19 / 19 |
| parcours-integration-2 | parcours-integration-2 | **19 / 19** |
| parcours-integration-2 | parcours-integration-3 (contrôle négatif) | 16 / 19 : « grille v4 : score 54 < plancher 65.45 », « B7 0 < plancher 10 » — les planchers mordent |

Après les commits 1 et 2 (assertions d'avant) : 17 / 17 sur les deux branches.

## 3. Limites

- **Second bilan de M07 refusé sans prix du neuf de M05** (Ascain AP0350) : B9 ne monte pas. Le repli ECLN de M13 n'est
  pas transmis au second bilan (rupture produit, décision D-B5-3).
- **M07 rejoué sur Ascain AP0350 seulement** (seule sortie du moteur figée, détail par lot absent) ; partout ailleurs
  « non rejouable » (D-M07-5 : figer d'autres sorties du moteur).
- **Castelnau : emprise 40 % non lue** (règlement écrit du PLUi non collecté) — hypothèse d'Albé ; R+2 est lu. M13 y est
  livré par repli ECLN alors que M05 n'est pas rejoué (DVF de 34057 non figés) : en production, M05 serait appelé.
- **Une seule réponse simulée par mission** : après la réponse de Castelnau, aucune autre question n'est posée ici ; s'il
  y en avait (prix), elle resterait une question.
- **Le banc n'allume toujours pas** `COPILOT_URBA_*` (synthèses figées), `COPILOT_MISSION_PLAFOND_SAISI`,
  `COPILOT_MISSION_PONT_PROJET` : leurs effets sont mesurés par les tests de la branche, pas par le banc.
- **Panne détectée au texte** (« Panne » dans la raison de l'étape) pour B12 v5 : à revoir si le libellé change.
- **Pas de planchers communs v5** : seules les branches mesurées en v5 en ont (aujourd'hui `parcours-integration-3`).
- Paris BL0012 : M06 en panne sans question (emprise 0 m², règles lues) → perd le demi-bloc B12 en v5 (rupture
  « terrain bâti », hors périmètre).
- Les fetch vers le dépôt monté laissent des fichiers `.git\objects\pack\pack-*.keep` (4 présents, dont
  `pack-e0544f76…` d'avant) : non touchés ; ils peuvent être supprimés quand aucune commande git ne tourne.

## 4. Décisions (Albé)

- **D-B5-1 — valider la grille v5** (B9 : DPGF de M07 → second bilan, 1,5 sur le PC / 3 hors PC ; B12 : une panne sans
  question fait perdre le demi-bloc) ou garder v4 (`--grille v4`, revenir au commit 3 près). Recommandé : v5.
- **D-B5-2 — valider les planchers de `parcours-integration-3`** (v4 : 46 / 65,45 et 26 / 28,91 ; v5 : 45 / 65,45 et
  22 / 28,24 ; par parcelle dans `planchers-elargis.json`).
- **D-B5-3 — second bilan de M07 avec le prix retenu par M13** (repli ECLN, marqué comme tel) : mission produit
  (`dossierMoteur.ts`) ; c'est ce qui ferait monter B9 de 1,5.
- **D-B5-4 — Castelnau** : garder l'emprise 40 % (hypothèse) ou collecter le règlement écrit du PLUi (PDF) pour la lire.
- **D-B5-5 — planchers communs v5** : les poser sur la branche intégrée qui partira en production (aujourd'hui aucun).
- Restent ouvertes : D-M07-5 (figer d'autres sorties du moteur), D-B4-4 (DVF des 6 communes, PARCOURS-BANC-4 § 6.2).

## 5. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-banc-5` ; le dossier principal reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -5 parcours-banc-5
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-banc-5 parcours-integration-3
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-banc-5\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-banc-5
git restore --source parcours-banc-5 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")
# 1) parcours-integration-3 : attendu (v5) 45 / 65,45 et 22 / 28,24 ; (v4) 46 / 65,45 et 26 / 28,91
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
node @T scripts/parcours/banc.ts --jeu reference --grille v4
node @T scripts/parcours/banc.ts --jeu elargi --grille v4
$env:BANC_BRANCHE = "parcours-integration-3"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts; Remove-Item Env:BANC_BRANCHE
# 2) parcours-integration-2 (même worktree) : attendu (v5) 45 / 52 et 22 / 22 ; (v4) 46 / 54 et 26 / 26
git checkout --detach parcours-integration-2
git restore --source parcours-banc-5 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
$env:BANC_BRANCHE = "parcours-integration-2"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts; Remove-Item Env:BANC_BRANCHE
# 3) Retrait
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-banc-5\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-banc-5
```
Attendu : `# pass 19`, `# fail 0` ; lignes « Résumé (grille …) » et « Pour comparer (grille …) ». `--force` : fichiers du
banc non suivis dans la branche mesurée.

## 6. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le « banc Parcours complet »
(scripts/parcours/banc.ts, grille scripts/parcours/banc-grille.ts, tests tests/parcours/banc.test.ts et
banc-elargi.test.ts, planchers tests/parcours/planchers*.json) rejoue hors ligne la mission à la carte du chat sur des
parcelles réelles (jeu « reference » : Ascain x2, Bayonne, Lyon 3e ; jeu « elargi » : Paris 11e, Marseille 4e, Ladapeyre
RNU, Riguepeu carte communale, Saint-Pierre-des-Corps PPRI, Castelnau-le-Lez), en « production actuelle » et
« interrupteurs allumés », et note sur 100 (13 blocs). Aucun réseau, aucun modèle, aucune base. Il s'exécute dans un
worktree de la branche mesurée après « git restore --source parcours-banc-5 -- scripts/parcours tests/parcours » ;
BANC_BRANCHE choisit les planchers par branche.

FAIT (branche parcours-banc-5, depuis parcours-banc-4 e3a74800 ; non poussée) :
1. 42486c29 — adaptation M07 (décision D-M07-4) : en « allumés », si la branche porte
   supabase/functions/_shared/billing/grille-m07.ts, devis dans la grille 2026-12-c, préalable M07, M07 rejoué par le vrai
   executeurDossierProjet + moteur SIMULÉ (sortie figée de PARCOURS-MOTEUR-1) pour Ascain AP0350 seulement ; ailleurs
   « NON REJOUABLE ». noterEtapes : une étape NON REJOUABLE est « non_rejouable » même si son exécutant est sur le PC
   (avant : « pc_albe »).
2. b25e8ccf — D-M06-5 : capacité m06Question ; option m06Question passée explicitement (false en production, true en
   allumés) à executeursReels / prealablesReels. reponses-utilisateur.json : champ regles_m06_declarees = « je ne sais
   pas » (Bayonne, Marseille, Ladapeyre, Riguepeu, Saint-Pierre) et « R+2, emprise 40 % » (Castelnau ; R+2 lu, 40 %
   hypothèse d'Albé). Jamais de prix simulé.
3. 94b17c9c — GRILLE À VALIDER PAR ALBÉ : GRILLE_V4 (ancienne) et GRILLE = v5 (défaut). v5 : B9 crédite « M07 a rendu un
   second bilan (donnees.M07.second_bilan) et M13 livré » (1,5 sur le PC, 3 hors PC) ; B12 seconde moitié = missions
   bloquées (panne d'un module du parcours, ou question) où une question a été posée (en attente ou reprise). Option
   --grille v4|v5 ; ResultatBanc.scoresParGrille (mêmes missions notées v4 et v5). Tests : planchers d'avant comparés au
   score v4 ; planchers v5 dans la clé grille_v5 ; +2 tests.
4. d156aceb — PLANCHERS À VALIDER PAR ALBÉ : parcours-integration-3 (d1affe6c) aux valeurs mesurées, v4 (par_branche) et
   v5 (grille_v5), référence et élargi (par parcelle). Aucun plancher existant touché.

SCORES (AVANT banc-4 → APRÈS v4 / v5 ; production | allumés) :
- parcours-integration-2 référence 46 → 46 / 45 | 54 → 54 / 52 ; élargi 26 → 26 / 22 | 26 → 26 / 22.
- parcours-integration-3 référence 46 → 46 / 45 | 54 → 65,45 / 65,45 ; élargi 26 → 26 / 22 | 26 → 28,91 / 28,24.
- Par parcelle, PI-3 allumés : Ascain AI0002 61,25 ; AP0350 72,45 ; Bayonne 34,25 ; Lyon 51,25 ; Paris 26,25 (v5 22,25) ;
  Marseille 26,25 ; Ladapeyre 23,25 ; Riguepeu 23,25 ; Saint-Pierre 26,25 ; Castelnau 42,25.
Tests : 19/19 sur PI-2 et PI-3 ; contrôle négatif (code PI-2, planchers PI-3) : 3 échecs.

CONSTAT : B9 ne monte pas — sur Ascain AP0350, M07 livre la DPGF mais le second bilan est refusé (« aucun prix de vente du
neuf (M05 sans vente neuve) ») alors que M13 est livré par repli ECLN. À corriger dans dossierMoteur.ts (décision D-B5-3).

RESTE : D-B5-1 valider v5 ; D-B5-2 valider les planchers PI-3 ; D-B5-3 second bilan avec le prix de M13 ; D-B5-4 emprise
de Castelnau (collecter le règlement) ; D-B5-5 planchers communs v5 ; D-M07-5 autres sorties du moteur ; D-B4-4 DVF.
RÈGLES : ne jamais inventer de donnée, aucune dépense, pas de push ni de déploiement, planchers jamais abaissés, textes
en français. Commandes : docs/mon-petit-promoteur/PARCOURS-BANC-5-journal.md § 5.
```
