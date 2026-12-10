# BILAN-SECOND-PRIX-1 — journal (11/12/2026)

Agent BILAN-SECOND-PRIX-1. Branche `bilan-second-prix-1`, créée depuis `film-mission-1` (b87ad62a, qui contient
`parcours-integration-3`). C'est une PROPOSITION : pas de push, aucun déploiement, aucune migration, aucune dépense, aucun
appel à l'API Anthropic, au chat de production ni à la base, aucun outil MCP Supabase. Dossier principal du site laissé sur
`main`. Aucun fichier interdit touché (`_shared/urbanisme/**`, `gpu-parcelle-v1`, variantes de programme,
`_shared/billing/**`, configurateur, `RapportMission`). Fichier de production modifié : **`_shared/mission-file/dossierMoteur.ts`
seulement**.

Décision appliquée : **D-B5-3** (PARCOURS-BANC-5) — le second bilan de M07 utilise le prix de vente RETENU PAR M13, avec sa
source affichée (ECLN départemental avec son millésime ; DVF neuf ; « saisi par l'utilisateur, non vérifié »). Jamais un prix
inventé : sans prix retenu par M13, le refus motivé d'avant reste.

| Commit | Contenu |
|---|---|
| `9008272f` | code (`dossierMoteur.ts`) + 6 tests (`bilanSecondPrix.test.ts`) |
| (ce commit) | ce journal |

Aucun golden modifié (registre-golden 17/17, mission-carte-golden 11/11, urbanisme-golden 11/11 sans régénération) et
`eteint-avant.json` (film-mission-1, mission-m06-1) passent SANS modification : pas de commit « GOLDEN À VALIDER PAR ALBÉ ».
Aucune assertion existante modifiée.

## 1. Le défaut (constaté, puis reproduit)

`bilanAvecDpgfMoteur` (pontMission.ts) recalcule le bilan de M13 avec `entreesBilanMission`, qui ne cherche le prix que dans
`M13.prix_retenu` (jamais écrit : « À raccorder ») puis dans `M05.prixNeufM2`. Or, depuis PARCOURS-MISSION-1, M13 retient
son prix dans son PRÉALABLE (saisie → DVF 3 paliers → ECLN) et le range dans ses données sous `prix_vente_provenance`,
`prix_vente_eur_m2`, `prix_vente_base`, `prix_vente_libelle`. Sur Ascain AP0350, M05 n'a aucune vente neuve : M13 est
livré par le repli ECLN (4 804 €/m² TTC, 2026-T3), mais le second bilan est refusé « aucun prix de vente du neuf (M05 sans
vente neuve, aucun prix retenu) ». Le test de MISSION-M07-1 ne le voyait pas : sa fixture M05 portait 4 804 € (« lot
manquant simulé »). Reproduit par le nouveau test « interrupteur ÉTEINT » (VRAI M13, M05 réel sans neuf).

## 2. Changements (AVANT / APRÈS) — `supabase/functions/_shared/mission-file/dossierMoteur.ts`

Interrupteur **`COPILOT_SECOND_BILAN_PRIX_M13=actif`** (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume). Lu
par l'exécutant long de M07 (`a.lire`, même lecture que `COPILOT_MISSION_M07` et `COPILOT_URBA_CHIFFRES`).

### 2.1 Import

AVANT
```ts
import { bilanAvecDpgfMoteur, controleGabaritMoteur, demandeDossierProjetDepuisMission, noteVrdExterieursDpgf, retourMoteurDossierProjet, type ResultatPontBilan } from '../projet/pontMission.ts';
```
APRÈS
```ts
import { bilanAvecDpgfMoteur, controleGabaritMoteur, demandeDossierProjetDepuisMission, noteVrdExterieursDpgf, retourMoteurDossierProjet, type ResultatPontBilan, type SortiesMission } from '../projet/pontMission.ts';
```

### 2.2 Nouveau : interrupteur, prix retenu par M13 (après `interface ControleJoint`)

AVANT : rien.

APRÈS
```ts
export const INTERRUPTEUR_SECOND_BILAN_PRIX_M13 = 'COPILOT_SECOND_BILAN_PRIX_M13';
export const secondBilanPrixM13Actif = (lire) => lire(INTERRUPTEUR_SECOND_BILAN_PRIX_M13) === 'actif';

export interface PrixRetenuM13 {
  prixEurM2: number; base: 'TTC' | 'HT';
  origine: 'ecln_departemental' | 'dvf_neuf' | 'saisi_utilisateur';
  provenance: 'outil' | 'etude' | 'utilisateur';   // EXACTEMENT celle que m13 donne au moteur de bilan (ECLN = « outil »)
  millesime: string | null;                        // ECLN : trimestre SDES lu dans le libellé de M13, jamais deviné
  source: string;                                  // texte complet affiché
  court: string;                                   // avertissement du bloc de synthèse (≤ 300 caractères)
}

export function prixRetenuParM13(s: SortiesMission): PrixRetenuM13 | null {
  // M13 LIVRÉ, prix_vente_eur_m2 nombre fini > 0, base HT|TTC ; sinon null (aucune estimation).
  // ecln + TTC        → « ECLN départemental (SDES), millésime 2026-T3 — moyenne départementale ECLN 2026-T3, département 64 :
  //                      4 804 €/m² TTC hors parking, appartements neufs réservés ; repère retenu par M13 faute de ventes de
  //                      neuf autour du terrain, moins précis que des ventes proches »
  // utilisateur + HT  → « saisi par l’utilisateur, non vérifié : 5 200 €/m² SHAB HT (logements neufs) »
  // etude + TTC       → « DVF neuf : médiane des ventes d’appartements neufs (VEFA) retenue par M13, … €/m² SHAB, tenue pour TTC ([H]) »
  // toute autre combinaison → null
}

export function sortiesAvecPrixM13(s, p) {   // copie ; M13.prix_retenu = { prixEurM2, base, provenance, source }
  return { ...s, donnees: { ...s.donnees, M13: { ...m13, prix_retenu: { … } } } };
}
```
`M13.prix_retenu` est le point d'entrée déjà prévu par `entreesBilanMission` (« s'il l'est un jour sous `M13.prix_retenu`, il
est repris tel quel ») : pontMission.ts n'est PAS modifié. Base HT (saisie) → `basePrixVente: 'HT'` comme `m13`.

### 2.3 `finaliser` — appel du second bilan

AVANT
```ts
      const b = bilanAvecDpgfMoteur(sorties, r.retour);
```
APRÈS
```ts
      // BILAN-SECOND-PRIX-1 (interrupteur ; éteint : appel d'avant, inchangé) : prix retenu par M13, jamais inventé.
      const prixM13 = secondBilanPrixM13Actif(a.lire) ? prixRetenuParM13(sorties) : null;
      const b = bilanAvecDpgfMoteur(prixM13 ? sortiesAvecPrixM13(sorties, prixM13) : sorties, r.retour);
```
Sans prix retenu par M13 (`prixM13 === null`), l'appel est celui d'avant : le refus motivé (et son texte) est inchangé.

### 2.4 Source affichée (`blocsSecondBilan`, option facultative `prixVente`)

AVANT
```ts
export function blocsSecondBilan(b, o: { …; controleGabarit?: ControleJoint | null }): Bloc[] {
  …
      'Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.',
      ...(o.noteVrd ? [o.noteVrd] : []),
  …
    o.resume ? `Dossier projet du moteur : ${o.resume}` : '',
    '\n| | Bilan de M13 (ratio) | DPGF, foncier constant | DPGF, à rebours |…',
```
APRÈS
```ts
export function blocsSecondBilan(b, o: { …; controleGabarit?: ControleJoint | null; prixVente?: PrixRetenuM13 | null }): Bloc[] {
  …
      'Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.',
      ...(o.prixVente ? [`Prix de vente repris de M13 : ${o.prixVente.court}.`] : []),
      ...(o.noteVrd ? [o.noteVrd] : []),
  …
    o.resume ? `Dossier projet du moteur : ${o.resume}` : '',
    o.prixVente ? `\n**Prix de vente** (le même que le bilan de M13) : ${o.prixVente.source}.` : '',
    '\n| | Bilan de M13 (ratio) | DPGF, foncier constant | DPGF, à rebours |…',
```
Appel : `blocsSecondBilan(b, { …, ...(cg ? { controleGabarit: cg } : {}), ...(prixM13 ? { prixVente: prixM13 } : {}) })`.

### 2.5 Données du résultat de M07

AVANT
```ts
        donnees: { dossier_projet: dossier, second_bilan: { charge_fonciere_eur: b.apres.chargeFonciereEur, resultat_eur: b.apres.resultatEur, retenu: false }, ...donneesCg },
```
APRÈS (même ordre des clés ; sans `prixM13` : JSON identique)
```ts
        donnees: {
          dossier_projet: dossier,
          second_bilan: {
            charge_fonciere_eur: b.apres.chargeFonciereEur, resultat_eur: b.apres.resultatEur, retenu: false,
            ...(prixM13 ? { prix_vente: { eur_m2, base, origine, millesime, source } } : {}),
          },
          ...donneesCg,
        },
```

## 3. Résultat sur Ascain AP0350 (interrupteur allumé, tâche de fond, moteur SIMULÉ)

Second bilan LIVRÉ, prix ECLN 64 2026-T3 = 4 804 €/m² TTC (source dite) — chiffres identiques à ceux de MISSION-M07-1
(où la fixture M05 portait ce même prix), et colonne « Bilan de M13 » = bilan réellement livré par M13 (167 076 €) :

| | Bilan de M13 (ratio) | DPGF, foncier constant | DPGF, à rebours |
|---|---|---|---|
| Base travaux | 2 201 500 € | 2 048 570 € | 2 048 570 € |
| Coût total | 3 320 485 € | 3 165 317 € | 3 320 485 € |
| Résultat | 728 887 € | 884 055 € | 728 887 € |
| Charge foncière admissible | 167 076 € | 167 076 € | **315 773 €** |

Avertissement ajouté : « Prix de vente repris de M13 : ECLN départemental (SDES), millésime 2026-T3, 4 804 €/m² TTC hors
parking — repère départemental, pas une vente autour du terrain. »

Prix saisi (5 200 € HT/m², valeur SIMULÉE reprise de parcours-mission-1.test.ts) : charge foncière 1 066 416 € (M13) →
1 214 937 € (DPGF) ; « Prix de vente repris de M13 : saisi par l’utilisateur, non vérifié (5 200 €/m² SHAB HT). »

## 4. Tests

Lancés dans une copie (`git clone --shared` + sparse-checkout), un fichier par appel :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`.

**Nouveau** `_shared/mission-file/bilanSecondPrix.test.ts` — **6/6**. Chaîne de MISSION-M07-1 en tâche de fond
(`avancerTranche`, 3 tranches : chat, attente du moteur, moteur fini) : M01, M03 (+ `chiffres`), M04, M06 = sorties réelles
figées de PARCOURS-COMPLET-1 ; **M05 réel SANS vente neuve** (`prixNeufM2: null`, 0 vente) ; **M13 = VRAI exécutant + VRAI
préalable** (DVF non rejoué hors ligne → repli ECLN du fichier SDES du dépôt, ou prix saisi) ; M07 = VRAI exécutant +
moteur SIMULÉ (sortie figée de PARCOURS-MOTEUR-1).
1. interrupteur : seule la valeur exacte « actif » l'allume (absent, vide, « Actif », « ACTIF », « 1 », « oui », « true », « actif » précédé d'une espace : éteint) ;
2. **éteint** : M13 livré par ECLN, M07 livre la DPGF, **second bilan refusé** avec le motif d'avant (défaut reproduit, inchangé) ;
3. **allumé, ECLN** : second bilan livré ; `second_bilan.prix_vente` = { 4 804, TTC, `ecln_departemental`, millésime `2026-T3`, source } ;
   avertissement et texte disent la source ; table ci-dessus (167 076 € → 315 773 €) ; blocs valides ; facturation inchangée (rien remboursé, un débit par module) ;
4. **prix saisi** 5 200 € HT : éteint = refus d'avant ; allumé = second bilan livré, source « saisi par l’utilisateur, non vérifié », jamais confondu avec ECLN ; colonne « Bilan de M13 » = charge foncière livrée par M13 ;
5. **aucun prix** (M13 figé sans données de prix) : allumé = **refus motivé inchangé** ; données ET blocs identiques allumé / éteint ;
6. `prixRetenuParM13` : ECLN (millésime lu ; absent → « non transmis », jamais deviné), DVF neuf, saisie ; null si M13 non livré, prix absent / 0 / négatif / NaN / texte, base ou provenance incohérente ; `sortiesAvecPrixM13` ne modifie pas l'entrée.

**Existants, SANS modification, tous verts** : mission-file `filmMissionEteint` 2 (**`eteint-avant.json` à l'octet près**),
`filmMission` 11, `missionM07` 6, `parcoursIntegration` 5, `parcoursIntegration2` 4, `tranche` 6, `fond` 3, `identite` 3 ;
mission-carte `configurateur` 7, `execution` 8, `parcelleCadastrale` 10, `port-supabase` 10 ; billing `catalogue-table` 10,
`grille-2026-12-b` 7 (+4 sautés), `grille-film` 2, `grille-m07` 3, `integration14-packs` 3, `mission` 21,
`tarifsFonctionnalites` 4 ; moteur `fileMoteur` 4, `fileMoteurServeur` 3 ; projet `graphe` 7, `pontMission` 8 ; rendu
`fileStudioServeur` 7 ; agent `mission` 48, `mission-carte` 5, `-documents` 9 (+4 sautés), `-interrupteur` 3, `-reel` 8,
`-tick` 2, `mission-fond` 6, `mission-film` 6, `mission-m06-1` 11 (**`eteint-avant.json` de mission-m06-1**), `mission-m07` 5,
`parcours-integration-1` 4, `-2` 6, `-3` 4, `parcours-mission-1` 14, `banque-declenchement-1` 14, `-phase2` 13, `-phase3` 10,
`branchements-chat-1-chaine` 12, `branchements-chat-2` 6 ; front `rendu/configurateur` 6, `rendu/configurateurPrix` 3 ;
**goldens** `registre-golden` 17, `mission-carte-golden` 11, `urbanisme-golden` 11.

Non lançables dans la VM, sans lien avec ce lot (aucun import modifié) : `rendu/parcoursAffichage1.test.ts` et
`rendu/configM07Front1.test.ts` (chargeur `.tsx` : esbuild installé pour Windows). À relancer sur le PC (§ 7).

**`taille-deploiement` 5/5** : copie déployée de copilot-chat **3 588 451 → 3 591 268 octets** (+2 817 ; 253 fichiers),
sous 4 000 000.

**tsc `--strict --noEmit`** (config de `copilot-chat/__outils__/tsc`) : `dossierMoteur.ts` + `bilanSecondPrix.test.ts` et
tout ce qu'ils importent : **0 erreur** ; `tsconfig.index.json` (copilot-chat/index.ts entier) : **0 erreur**.

### 4.1 Banc PARCOURS-BANC-5 contre cette branche (`BANC_BRANCHE`)

Code de la branche extrait (`git archive`), `scripts/parcours` et `tests/parcours` repris de `parcours-banc-5` (non
modifiés). Le banc lit les interrupteurs absents de sa liste dans l'environnement (`process.env`) : « après » =
`COPILOT_SECOND_BILAN_PRIX_M13=actif`.

| Mesure (grille v5 ; v4 entre parenthèses) | AVANT `film-mission-1` | APRÈS, interrupteur éteint | APRÈS, interrupteur allumé |
|---|---|---|---|
| Référence, production | 45 (46) | 45 (46) | 45 (46) |
| Référence, allumés | 65,45 (65,45) | 65,45 (65,45) | 65,45 (65,45) |
| Élargi, production | 22 (26) | 22 (26) | 22 (26) |
| Élargi, allumés | 28,24 (28,91) | 28,24 (28,91) | 28,24 (28,91) |
| **B9 (référence, allumés)** | **1 / 4** | **1 / 4** | **1 / 4** |

Sorties texte AVANT et APRÈS-éteint identiques (diff vide). Tests du banc : `BANC_BRANCHE=bilan-second-prix-1` **19/19** ;
`BANC_BRANCHE=parcours-integration-3` **19/19** (éteint et allumé).

**Pourquoi B9 ne bouge pas dans le banc tel quel** : le banc rejoue la mission de façon SYNCHRONE et son exécutant M07
enfile puis finalise d'un trait, dans l'ordre du devis (M07 avant M13) : au moment du second bilan, **M13 n'est pas encore
livré** (journal du banc : « M07 : livré » puis « M13 : livré »). En tâche de fond (le seul mode où M07 s'exécute en
production), M07 est déposé à la tranche 1, M13 est livré dans la même tranche, et M07 n'est finalisé qu'à une tranche
suivante : c'est ce que vérifient les tests du § 4.

**Variante DIAGNOSTIQUE, NON COMMITÉE** (une ligne dans la copie du banc : M07 placé après M13 dans l'ordre du devis, comme en
tâche de fond) : interrupteur éteint B9 **1** (65,45) ; interrupteur allumé **B9 2,5** (« DPGF de M07 → second bilan, M13
livré ; M07 sur le PC »), total référence allumés **66,95**, Ascain AP0350 72,45 → 73,95. C'est le +1,5 annoncé par D-B5-3 ;
il ne sera mesuré par le banc qu'après la décision D-BSP-2.

## 5. Limites

1. **Banc** : B9 reste à 1 tant que le banc rejoue M07 avant M13 (§ 4.1) ; correction du banc hors périmètre (D-BSP-2).
2. **M13 en attente d'une question** (prix demandé : ni DVF, ni ECLN, ni saisie) : en tâche de fond, M07 peut être finalisé
   AVANT que M13 soit livré ; le second bilan est alors refusé (motif d'avant), jamais calculé sur un prix inventé. Il n'est
   pas recalculé quand M13 arrive ensuite (D-BSP-3).
3. **DVF neuf** : M13 ne range pas dans ses données le périmètre (2 km / 5 km / commune) ni le nombre de ventes de sa médiane ;
   la source affichée dit « médiane … retenue par M13 » sans ce détail. Allumé, le prix de M13 l'emporte sur `M05.prixNeufM2`
   (même valeur en pratique ; c'est D-B5-3).
4. **Millésime ECLN** lu dans le libellé de M13 (« ECLN AAAA-Tn ») ; s'il manque : « non transmis », jamais deviné. La source
   complète du préalable (réservations, constats DVF) n'est pas dans les données de M13 : le second bilan en donne une forme
   abrégée.
5. Le pont (`secondBilan` de l'état du projet, bouton « Retenir ce bilan ») ne garde pas la source du prix : inchangé.
6. Bloc de synthèse : une ligne d'avertissement de plus (8 sur 10 à Ascain) ; au-delà de 10, la dernière note est coupée
   (règle d'avant).
7. Tests front `.tsx` non lancés dans la VM (§ 4).

## 6. Décisions (Albé)

- **D-BSP-1 — allumer `COPILOT_SECOND_BILAN_PRIX_M13`** avec M07 (`COPILOT_MISSION_M07`, tâche de fond, moteur). Recommandé.
- **D-BSP-2 — banc** : en « interrupteurs allumés », rejouer M07 APRÈS M13 (comme en tâche de fond) et allumer
  `COPILOT_SECOND_BILAN_PRIX_M13` si la branche le porte (agent du banc) ; mesuré en diagnostic : B9 1 → 2,5.
- **D-BSP-3 — M13 en attente** : faire attendre la finalisation de M07 jusqu'à la livraison de M13 quand M13 est commandé
  (ou recalculer le second bilan à l'arrivée de M13). Non fait ici.
- **D-BSP-4 — priorité du prix** : allumé, le prix RETENU PAR M13 l'emporte sur la médiane brute de M05 (choix appliqué,
  conforme à D-B5-3 : même prix que le bilan affiché).
- Restent ouvertes : D-B5-1, D-B5-2, D-B5-4, D-B5-5 (PARCOURS-BANC-5).

## 7. Commandes PowerShell (worktree `C:\Users\maigr\Dev\_wt-second-prix-1` ; le dossier principal reste sur `main`)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 bilan-second-prix-1
git diff --stat film-mission-1 bilan-second-prix-1
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-second-prix-1 bilan-second-prix-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-second-prix-1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-second-prix-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
# 1) Tests (attendu : # fail 0 partout ; bilanSecondPrix 6/6, filmMissionEteint 2/2, goldens 17/11/11, taille 5/5)
$L = @(
  "supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/missionM07.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/projet/pontMission.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# 2) Banc de parcours-banc-5 contre cette branche
git restore --source parcours-banc-5 --worktree -- scripts/parcours tests/parcours
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")
# 2a) interrupteur éteint : attendu (v5) 45 / 65,45 et 22 / 28,24 ; B9 1
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
# 2b) interrupteur allumé : mêmes scores (le banc rejoue M07 avant M13, § 4.1)
$env:COPILOT_SECOND_BILAN_PRIX_M13 = "actif"
node @T scripts/parcours/banc.ts --jeu reference --mode allumes
Remove-Item Env:COPILOT_SECOND_BILAN_PRIX_M13
# 2c) tests du banc : attendu # pass 19, # fail 0
$env:BANC_BRANCHE = "parcours-integration-3"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts; Remove-Item Env:BANC_BRANCHE
$env:BANC_BRANCHE = "bilan-second-prix-1"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts; Remove-Item Env:BANC_BRANCHE
# 3) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-second-prix-1\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-second-prix-1
```
`--force` : fichiers du banc restaurés depuis `parcours-banc-5`, non suivis dans cette branche.

## 8. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Mission à la carte du chat : modules M01
(parcelle), M03 (urbanisme), M05 (marché DVF), M06 (programme), M13 (bilan promoteur à rebours), M07 (maquette, plans, IFC
et DPGF par le service moteur, exécutant LONG en tâche de fond : supabase/functions/_shared/mission-file/dossierMoteur.ts).
À la fin de M07, un SECOND bilan remplace le coût des travaux au ratio par la DPGF du moteur (bilanAvecDpgfMoteur,
_shared/projet/pontMission.ts), sans remplacer le bilan de M13 (bouton « Retenir ce bilan »).

DÉFAUT (PARCOURS-BANC-5, Ascain AP0350) : M13 retient son prix de vente dans son préalable (saisie utilisateur → DVF neuf
3 paliers → repli ECLN départemental, interrupteur COPILOT_MISSION_REPLI_ECLN) et le range dans ses données
(prix_vente_provenance 'ecln'|'utilisateur'|'etude', prix_vente_eur_m2, prix_vente_base 'TTC'|'HT', prix_vente_libelle).
Le second bilan ne lisait que M13.prix_retenu (jamais écrit) et M05.prixNeufM2 (null sans vente neuve) → refus « aucun prix
de vente du neuf (M05 sans vente neuve, aucun prix retenu) ».

FAIT (branche bilan-second-prix-1, depuis film-mission-1 b87ad62a ; non poussée) — décision D-B5-3 :
1. 9008272f — dossierMoteur.ts, derrière COPILOT_SECOND_BILAN_PRIX_M13=actif (éteint par défaut, seule la valeur exacte
   « actif ») : prixRetenuParM13(sorties) lit les données de M13 LIVRÉ (prix fini > 0 ; ecln+TTC → origine
   ecln_departemental, provenance 'outil', millésime lu dans le libellé « ECLN AAAA-Tn » ; utilisateur+HT →
   saisi_utilisateur « saisi par l’utilisateur, non vérifié » ; etude+TTC → dvf_neuf ; sinon null) ;
   sortiesAvecPrixM13 pose M13.prix_retenu {prixEurM2, base, provenance, source} (déjà lu par entreesBilanMission,
   pontMission.ts NON modifié) ; finaliser appelle bilanAvecDpgfMoteur avec ces sorties ; blocsSecondBilan option
   prixVente → avertissement « Prix de vente repris de M13 : … » + ligne « **Prix de vente** (le même que le bilan de
   M13) : … » ; donnees.second_bilan.prix_vente {eur_m2, base, origine, millesime, source}. Sans prix retenu : appel
   d'avant, refus motivé inchangé. Éteint : sortie identique à l'octet près.
   Test _shared/mission-file/bilanSecondPrix.test.ts (6/6) : chaîne M07 en tâche de fond, M05 réel sans neuf, VRAI M13
   (repli ECLN, fichier SDES du dépôt), moteur SIMULÉ (sortie figée PARCOURS-MOTEUR-1) : éteint = refus ; allumé = second
   bilan livré, ECLN 64 2026-T3 4 804 €/m² TTC, charge foncière 167 076 € (M13) → 315 773 € (DPGF) ; prix saisi 5 200 € HT
   (simulé) = 1 066 416 € → 1 214 937 € ; aucun prix = refus identique allumé/éteint ; cas limites de prixRetenuParM13.
2. (commit suivant) — journal docs/mon-petit-promoteur/BILAN-SECOND-PRIX-1-journal.md.

VÉRIFIÉ : tous les tests mission / billing / goldens existants verts sans modification (eteint-avant.json de film-mission-1
et mission-m06-1 à l'octet près ; goldens 17/11/11) ; taille-deploiement 5/5, copie copilot-chat 3 591 268 octets
(< 4 000 000) ; tsc --strict 0 erreur (fichiers ciblés et tsconfig.index.json). Banc parcours-banc-5 contre la branche :
19/19 (BANC_BRANCHE parcours-integration-3 et bilan-second-prix-1) ; scores inchangés (réf. 45 / 65,45 ; élargi 22 /
28,24) ; B9 1 → 1 car le banc rejoue M07 de façon synchrone AVANT M13 ; variante diagnostique non commitée (M07 après
M13, comme en tâche de fond) + interrupteur allumé : B9 2,5, total réf. allumés 66,95.

LIMITES : banc (ordre M07/M13) ; si M13 attend une question de prix, M07 peut être finalisé avant lui → refus d'avant
(jamais de prix inventé), pas de recalcul ensuite ; DVF neuf sans périmètre ni nombre de ventes dans les données de M13 ;
source ECLN abrégée (millésime lu dans le libellé) ; tests .tsx non lancés dans la VM (esbuild Windows).

RESTE (décisions d'Albé) : D-BSP-1 allumer COPILOT_SECOND_BILAN_PRIX_M13 avec M07 ; D-BSP-2 banc : rejouer M07 après
M13 et allumer l'interrupteur (B9 +1,5) ; D-BSP-3 faire attendre M07 sur M13 (ou recalculer à son arrivée) ;
D-BSP-4 priorité du prix de M13 sur M05 (appliquée).
FICHIERS NON TOUCHÉS : _shared/urbanisme/**, gpu-parcelle-v1, variantes de programme, _shared/billing/**,
configurateur, RapportMission, scripts/parcours, tests/parcours.
```
