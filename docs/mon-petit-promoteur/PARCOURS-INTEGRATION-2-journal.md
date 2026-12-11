# PARCOURS-INTEGRATION-2 — journal (09/12/2026)

Branche `parcours-integration-2`, créée depuis `parcours-integration-1` (b9162005). C'est une PROPOSITION : pas de push,
aucun déploiement, aucune dépense, aucune branche existante modifiée, dossier principal du site laissé sur `main`.
Tout le nouveau comportement est derrière l'interrupteur **`COPILOT_URBA_CHIFFRES=actif`** (ÉTEINT par défaut ; seule
la valeur exacte « actif » l'allume). Éteint : sorties identiques à `parcours-integration-1` (testé).

Commits :

| Commit | Contenu |
|---|---|
| `06dfe41a` | fusion SANS avance rapide de `urba-chiffres-1` (93c6965f) — aucun conflit |
| `e28071d9` | raccordements (M03 → M06, pont → moteur, contrôle du gabarit, chat, bloc, regles.ts, enveloppe.ts) |
| `68ce0f05` | tests nouveaux (17) et synthèses réelles rejouées d'Ascain AP0350 et de Lyon EM0156 |
| (ce commit) | ce journal |

Aucun golden modifié : pas de commit « GOLDEN À VALIDER PAR ALBÉ ».

## 1. Fusion

`git merge --no-ff origin/urba-chiffres-1` : 4 fichiers (chiffres.ts, chiffres.test.ts, synthese.ts + 11 lignes, journal
URBA-CHIFFRES-1). Aucun conflit (urba-chiffres-1 part de mpp-integration-18, ancêtre de parcours-integration-1).

Conséquence à connaître : après fusion, `construireSynthese` calcule TOUJOURS `synthese.chiffres` (choix
d'URBA-CHIFFRES-1). Pour que « éteint = identique » reste vrai côté chat, l'outil `synthese_urbanisme` RETIRE `chiffres`
de sa sortie quand l'interrupteur est éteint (voir 2.4).

## 2. Raccordements (AVANT → APRÈS)

Décisions d'Albé du 09/12 : suivre les recommandations du § 9 « À raccorder » du journal URBA-CHIFFRES-1.

### 2.1 M03 transmet `chiffres` (`copilot-chat/agent/mission-carte-reels.ts`)

AVANT
```ts
        hauteur_max_m: nb(e.hauteur_max_m),
        limites: …, manquants: …,
      },
```
APRÈS
```ts
        hauteur_max_m: nb(e.hauteur_max_m),
        limites: …, manquants: …,
        // PARCOURS-INTEGRATION-2 (interrupteur COPILOT_URBA_CHIFFRES) : valeurs LUES (article, page) et `non_chiffres`.
        ...(chiffres && chiffresDeDonnees(d.chiffres) ? { chiffres: d.chiffres } : {}),
      },
```
`chiffresDeDonnees` (nouveau, `_shared/urbanisme/raccordementChiffres.ts`) relit l'objet SANS confiance : autre version
ou forme inattendue → null ; un champ sans valeur numérique ou sans source est ramené à null (jamais fabriqué).

### 2.2 M06 : hauteur / niveaux / emprise LUS ; question seulement si la hauteur est dans `non_chiffres`

Préalable de M06 (`mission-carte-saisie.ts`, `prealableM06({ chiffres })`) — ordre de décision, interrupteur allumé :
1. SDP déjà calculée par l'enveloppe (Ascain) → rien (comme avant).
2. Emprise : celle de l'enveloppe ; à défaut, pourcentage LU × terrain, arrondi au m² inférieur.
3. Hauteur ou niveaux LUS mais absents de l'enveloppe (ex. « H ≤ 9 m » lu par la lecture complémentaire) → programme
   **« lue au règlement »** : niveaux = min(niveaux lus, ⌊hauteur lue ÷ 3 m⌋), SDP = emprise × niveaux ; AUCUNE question.
4. Hauteur dans `non_chiffres` (Lyon : « valeur reportée au document graphique », § 2.5 p. 411) → question à
   l'utilisateur avec le motif et la référence lus.
5. Sinon : comportement d'avant (question d'avant).

AVANT (Lyon)
```
question : « Le règlement du PLU lu par Mimmoza ne donne pas de hauteur maximale : quelle hauteur (en mètres) ou quel
nombre de niveaux retenez-vous pour ce projet ? »
```
APRÈS (Lyon, interrupteur allumé)
```
question : « Le règlement du PLU lu par Mimmoza ne chiffre pas la hauteur maximale — valeur reportée au document
graphique : à lire sur le plan (§ 2.5 — Hauteur des constructions, p. 411). Quelle hauteur (en mètres) ou quel nombre de
niveaux retenez-vous pour ce projet ? »
explication : « … Motif lu : valeur reportée au document graphique : à lire sur le plan (§ 2.5 …, p. 411). Aucune
hauteur n’est supposée. … »
```
Exécutant M06 : nouveau cas `programme_lu` (ligne « hauteur lue au règlement (Article …, p. …) »), puis **contrôle du
programme** (`controlerGabarit` : niveaux × 3 m, emprise, terrain, SDP pour un éventuel COS) — section Markdown
« Contrôle — programme M06, contre les valeurs LUES du règlement » + bloc `contraintes_reglementaires` réduit au contrôle
(en-tête repris du bloc M03, AUCUNE règle recopiée, statut « à vérifier par un professionnel ») + `donnees.controle_gabarit`.
Le programme n'est JAMAIS corrigé automatiquement.

### 2.3 Pont : chiffres dans l'entrée `dossier-projet`, contrôle du gabarit RETOURNÉ par le moteur

`_shared/projet/pontMission.ts` :
- `demandeDossierProjetDepuisMission(s, { chiffres: true })` complète l'enveloppe `urbanisme` avec ce qui MANQUE, dans
  les SEULES clés du contrat `mimmoza.programme-mission` v1 (le validateur du Studio `validerEntreeProgramme`, 081dee1,
  refuse toute autre clé — un objet `chiffres` entier serait refusé) : `hauteur_max_m` (lue), `niveaux` (lus par M06),
  `emprise_max_m2` (pourcentage lu × terrain, arrondi bas), `reculs.voie_m` (sauf mesure « depuis l'axe »),
  `reculs.limites_m` (valeur lue ; prospect : son MINIMUM, la distance exigée dépend de la hauteur et est contrôlée au
  retour). Une hauteur CALCULÉE par l'enveloppe (Ascain 6 m) est gardée ; la valeur lue (7 m) est dite dans les notes.
- `urbanismeChiffresPourMoteur(s)`, `controleGabaritMoteur(s, resultat)` (nouveaux) : gabarit lu dans
  `donnees.dossierProjet.gabarit.volumes[0]` (niveaux, longueur × largeur, emprise) et `maquette.hauteurM` (hauteur
  MESURÉE), reculs = ceux transmis au moteur ; un recul non transmis n'est pas supposé (« non contrôlé »).

AVANT (Ascain, entrée enfilée)
```json
"urbanisme": { "zone": "UC", "statut": "a_verifier_professionnel", "emprise_max_m2": 595, "sdp_brute_m2": 1190,
               "surface_terrain_m2": 1487, "niveaux": 2 }
```
APRÈS (interrupteur allumé)
```json
"urbanisme": { "zone": "UC", "statut": "a_verifier_professionnel", "emprise_max_m2": 595, "sdp_brute_m2": 1190,
               "surface_terrain_m2": 1487, "niveaux": 2, "hauteur_max_m": 7, "reculs": { "limites_m": 3 } }
```
`_shared/mission-file/dossierMoteur.ts` (exécutant long M07) : `enfiler` passe l'option ; `finaliser` appelle
`controleGabaritMoteur` et JOINT les alertes au résultat de mission (Markdown, bloc de contrôle, `donnees.controle_gabarit`)
et au **second bilan** (avertissement « Gabarit du moteur : N dépassement(s) à vérifier par un professionnel » + section
Markdown). Le bilan de M13 n'est toujours pas remplacé automatiquement.

### 2.4 Chat (`copilot-chat/agent/urbanisme.ts`)

AVANT
```ts
data: { ...s, summary: s.message_statut, consignes: CONSIGNES, bloc_affichage: calcul.bloc },
```
APRÈS
```ts
const avecChiffres = (o.chiffres ?? urbaChiffresActif()) && !!calcul.synthese.chiffres;
const { chiffres: _chiffres, ...sansChiffres } = calcul.synthese;
const s = avecChiffres ? calcul.synthese : sansChiffres as SyntheseUrbanisme;
data: { ...s, summary: s.message_statut, consignes: avecChiffres ? CONSIGNES + CONSIGNE_CHIFFRES : CONSIGNES, bloc_affichage: calcul.bloc },
```
Consigne courte (ajoutée aux consignes de la sortie, PAS à la description de l'outil : registre et golden inchangés) :
« Chiffres d'urbanisme (`chiffres`) : cite chaque valeur avec son article et sa page ; pour chaque entrée de
`chiffres.non_chiffres`, ne suppose aucune valeur et questionne l'utilisateur (ex. hauteur indiquée au document graphique). »

### 2.5 Bloc d'affichage (`_shared/conversation/blocs.ts`)

AVANT : `contraintes_reglementaires` refusait toute clé hors `titre, zone, document, statutGlobal, messageStatut, regles,
risques, enveloppe, nonResolues, lienCarte, dateConsultation`.
APRÈS : champ FACULTATIF `alertesGabarit?: { objet, message, alertes: [{ champ, nature, message, reference? }] (≤ 12),
mention } | null` ; `nature` ∈ `depassement_a_verifier | non_controle | information` ; `champ` en minuscules et « _ » ;
le mot « conforme(s) » est REFUSÉ dans tous les textes du champ (bloc remplacé par le fallback). Absent : bloc d'avant,
validé à l'identique (test). Le composant React `ContraintesReglementaires.tsx` n'affiche pas encore ce champ (voir § 6).

### 2.6 `regles.ts` : « H ≤ 9 m », « Hmax = 9 m »

Option `lectureSymboles` de `extraireRegles` (passée par `construireSynthese` quand `urbaChiffres` est vrai) : une phrase
qui contient le motif `RE_H_SYMBOLE` de chiffres.ts vaut mention de hauteur ET plafond. Mêmes exclusions qu'avant
(exceptions, sous-secteurs, valeurs < 2,5 m). chiffres.ts voit alors une `regle_extraite` (et l'enveloppe en profite).

AVANT
```ts
if (!/hauteur|[ée]gout|acrot[èe]re|fa[iî]tage|BP\s*:|BS\s*:/i.test(`${avant.slice(-200)} ${phrase}`)) return;
const plafond = /exc[ée]d|maxim|…/i.test(`${avant.slice(-120)} ${phrase}`);
```
APRÈS
```ts
const symbole = lectureSymboles && RE_H_SYMBOLE_REGLE.test(phrase);
if (!symbole && !/hauteur|[ée]gout|acrot[èe]re|fa[iî]tage|BP\s*:|BS\s*:/i.test(`${avant.slice(-200)} ${phrase}`)) return;
const plafond = symbole || /exc[ée]d|maxim|…/i.test(`${avant.slice(-120)} ${phrase}`);
```

### 2.7 `enveloppe.ts` : plafond d'emprise arrondi VERS LE BAS

`enveloppe-urba3.test.ts` FIGE l'ancien arrondi (`na.equal(e.emprise_max_m2, 595)`, Ascain) : appliqué SEULEMENT avec
l'interrupteur (option `arrondiPlafondBas`, passée par `construireSynthese` si `urbaChiffres`). Concerne les trois
plafonds d'emprise : emprise au sol %, pleine terre, surface dans les reculs ; une hypothèse le dit.

AVANT `valeur: arrondi(S * ces.valeur / 100)` → 594,8 → **595 m²** (0,2 m² au-dessus des 40 %)
APRÈS `valeur: plafondM2(S * ces.valeur / 100)` avec `plafondM2 = (v) => (p.arrondiPlafondBas ? Math.floor(v + 1e-9) : arrondi(v))` → **594 m²**

`plu-reglement-v1/index.ts` lit l'interrupteur dans SON environnement (jamais dans le corps reçu : une clé
`urbaChiffres` envoyée est retirée) et le passe à `construireSynthese`.

## 3. Interrupteur

| Variable | Défaut | Lue par | Effet allumé |
|---|---|---|---|
| `COPILOT_URBA_CHIFFRES=actif` | éteint | copilot-chat (outil, M03, M06, préalable M06, mission de fond M07), plu-reglement-v1 | 2.1 à 2.7 |

Éteint : sortie de l'outil, données M03 / M06, entrée enfilée et résultat M07 IDENTIQUES (tests « éteint »).
Pour allumer (AUTRE conversation, après déploiement de plu-reglement-v1 ET de copilot-chat) : secret Supabase
`COPILOT_URBA_CHIFFRES=actif`. Les secrets étant communs au projet, les deux fonctions le voient.

## 4. Tests

Lancés dans la copie (`node --experimental-transform-types --no-warnings --import
./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`), un fichier par appel.

Nouveaux (17) :
- `_shared/urbanisme/raccordementChiffres.test.ts` — 7/7 (« H ≤ 9 m » / « Hmax = 12 m » / « H max : 10,5 mètres »
  lus seulement avec l'option, exception non extraite, Ascain identique avec ou sans ; 595 → 594 m² ; lecture sans
  confiance ; Ascain niveaux / emprise lus ; Lyon question ; gabarit moteur Ascain ; `alertesGabarit` validé / refusé).
- `copilot-chat/agent/parcours-integration-2.test.ts` — 6/6 (interrupteur ; outil éteint = mêmes clés, même ordre ;
  M03 ; M06 Ascain ; Lyon ; hauteur lue hors enveloppe).
- `_shared/mission-file/parcoursIntegration2.test.ts` — 4/4 (entrée dossier-projet ; contrôle ; bout en bout allumé :
  M07 + second bilan + blocs validés ; bout en bout éteint IDENTIQUE à l'entrée et au résultat d'avant).

Existants, SANS modification (tous passés) :
- `_shared/urbanisme` : chiffres 9, synthese 4, regles 8, regles-urba3 3, enveloppe 3, enveloppe-urba2 6,
  enveloppe-urba3 4, gabarit 4, document 4, graphiques 4, oap 4, procedures 4, rejeu 4, risques 6,
  risques-portee-point 3, voirie 4.
- urbanisme : `agent/urbanisme` 5, `urbanisme-golden` 11 ; `apiResultModel.urbanisme` 2 (`scripts/crochets-tests.mjs`).
- mission-carte : `mission-carte-golden` 11, `agent/mission-carte` 5, `-documents` 9, `-interrupteur` 3, `-reel` 8,
  `-tick` 2 ; `_shared/mission-carte/execution` 8, `port-supabase` 10 ; `parcours-mission-1` 14.
- banque : `banque-declenchement-1-phase2` 13, `-phase3` 10 ; `faisabilite-variantes-1` 12.
- blocs : `_shared/conversation/blocs` 12.
- projet / pont : `pontMission` 8, `graphe` 7 ; `mission-file/tranche` 6, `fond` 3.
- parcours-integration-1 (21) : identite 3, fileMoteurServeur 3, parcoursIntegration 5, mission-fond 6,
  parcours-integration-1 4.
- `registre-golden` 17 ; `branchements-chat-1-eteint` 2.
- `taille-deploiement` 5/5 : copie déployée de copilot-chat **3 505 821 → 3 544 563 octets** (+38 742 ; 244 → 246
  fichiers), sous 4 000 000.
- tsc ciblé (`--strict`, déclaration minimale de `Deno`) sur les 10 fichiers modifiés / créés : 0 erreur ;
  plu-reglement-v1/index.ts : seules les erreurs d'environnement préexistantes (`npm:` et `Deno.serve`).

Non lancé : `src/spaces/copilot/rendu/export/dossierBanque.test.ts` (paquet `jszip` absent de la copie de travail ; hors
liste demandée, aucun fichier qu'il lit n'a changé de forme).

## 5. Mesures (rejeu hors ligne des collectes réelles du 02/12/2026, `C:\Users\maigr\Dev\_urba-reel`, aucune requête)

### Ascain 64065000AP0350 (PLU 2023, zone UC)

| | Éteint | Allumé |
|---|---|---|
| Règles extraites | — | identiques (aucune formulation « H ≤ ») |
| Emprise plafond | 595 m² | **594 m²** (1 487 × 40 % = 594,8, arrondi bas) |
| SDP de l'enveloppe | 1 190 m² | 1 188 m² (594 × 2) |
| `chiffres` | retirés de l'outil | hauteur 7 m égout/acrotère (UC 10, p. 28) ; emprise 40 % (UC 9, p. 28) ; prospect (H − 3) mini 3 m (UC 7, p. 27) ; pleine terre 35 % (UC 13, p. 32) |
| M06 | 1 190 m² (inchangé) | 1 188 m² ; contrôle du programme : **0 dépassement** (R+1 × 3 m = 6 m ≤ 7 m ; 594 m² ≤ 40 %) ; non contrôlés : recul sur voie (3 valeurs), retrait du prospect (le programme n'a pas de retrait) |
| Entrée du moteur | voir 2.3 AVANT | + `hauteur_max_m` 7 (lue) quand l'enveloppe n'en donne pas, + `reculs.limites_m` 3 |
| Gabarit du moteur (journal PARCOURS-MOTEUR-1 : R+1, 42,5 × 14 m, 595 m², **7,44 m mesurés**, retrait 3 m) | aucun contrôle | **3 dépassements à vérifier** : hauteur 7,44 m > 7 m à l'égout ou à l'acrotère (UC 10, p. 28, nuance « point le plus haut » dite) ; **prospect (H − 3) : 4,44 m exigés, 3 m au gabarit** (« au retrait minimal de 3 m, ce prospect limite la hauteur à 6 m ») ; emprise 595 m² = 40,01 % > 40 % ; 1 non contrôlé (recul sur voie) |

Avec l'interrupteur, M03 transmet 594 m² : un moteur relancé dessinera au plus 594 m² (l'alerte d'emprise vient du
gabarit MESURÉ par PARCOURS-MOTEUR-1 sur l'ancienne entrée à 595 m²).

### Lyon 3e 69383000EM0156 (PLU-H, zone UPr1)

| | Éteint | Allumé |
|---|---|---|
| Emprise de l'enveloppe | 4 663 m² | 4 662 m² (arrondi bas de la surface dans les reculs) |
| Hauteur | non lue | **non chiffrée** : « valeur reportée au document graphique : à lire sur le plan » (§ 2.5, p. 411) |
| M06 | question d'avant | **question avec le motif lu** (document graphique, p. 411) ; aucune hauteur supposée |
| Implantation | — | **sur limite LUE** (§ 2.2, p. 407, `implantation_sur_limite`, 0 m) ; voie 0 m (§ 2.1, p. 405) → transmis au moteur `reculs { voie_m: 0, limites_m: 0 }` |
| Contrôle après réponse (ex. « R+4 ») | — | hauteur « non contrôlée : à demander à l'utilisateur ou à lire dans le règlement » ; aucune alerte de retrait |

### Autres collectes (contrôle de non-régression de regles.ts)

Saint-Cloud 92064000AH0545 (UA) : règles identiques ; emprise 957 → 956 m², SDP 2 871 → 2 868 m². Paris 75111000BL0012,
23102000AW0034, 323430000D0002 : règles et enveloppes identiques. Aucune des 6 collectes réelles n'écrit « H ≤ » : la
lecture symbolique n'est exercée que par les phrases FICTIVES des tests. Bayonne BC0009 : règlement toujours non collecté.

## 6. Limites

- Front : `ContraintesReglementaires.tsx` n'affiche pas `alertesGabarit` (le contrat l'accepte, le validateur le
  vérifie) ; les alertes restent lisibles dans le bloc texte de M06 / M07 (Markdown). À brancher dans un lot d'interface.
- Le contrat d'entrée du Studio (programme-mission v1) n'a pas de champ pour la RÉFÉRENCE de hauteur (égout / acrotère),
  ni pour la formule du prospect : seuls les nombres passent ; les références sont dans les notes du pont. Une v2 du
  contrat côté Studio serait nécessaire pour qu'il les applique lui-même.
- Prospect : le pont transmet le MINIMUM (3 m) ; le Studio implante à 3 m ; le dépassement est détecté au RETOUR (pas
  avant). Le contrôle utilise la hauteur au point le plus haut (majorant, dit dans l'alerte).
- Le gabarit du moteur des tests est RECONSTITUÉ du journal PARCOURS-MOTEUR-1 (le résultat brut du travail n'est pas
  dans le dépôt) ; la DPGF par lot est synthétique (marquée), comme dans parcoursIntegration.test.ts.
- `chiffres` dans les données M03 : ~4,8 Ko de plus par mission (avec l'interrupteur), aussi visibles par le modèle via
  `donneesLivrees`.
- M06 « programme lu » : hauteur d'étage 3 m de l'enveloppe ; attique / combles d'un « R+2+attique » non comptés (dit).
- `chiffres` n'apparaît dans la sortie de l'outil qu'après REDÉPLOIEMENT de plu-reglement-v1 (c'est lui qui calcule la
  synthèse) ; copilot-chat seul ne suffit pas.
- Bayonne : collecte du règlement 64102_reglement_20250927.pdf toujours à faire (`collecter-reel.mjs`).

## 7. Décisions prises

- Un seul interrupteur pour tout (`COPILOT_URBA_CHIFFRES`), lu par chaque fonction dans son environnement.
- Éteint, l'outil RETIRE `chiffres` (fusionné d'urba-chiffres-1) : identité stricte avec parcours-integration-1.
- Pont : seulement les clés du contrat Studio v1 ; une valeur de l'enveloppe n'est jamais remplacée (on complète).
- Contrôle : jamais de correction automatique, jamais « conforme » (refusé par le validateur du bloc).
- Arrondi bas : les trois plafonds d'emprise (et pas seulement l'emprise au sol %), avec l'interrupteur.

## 8. Commandes (PowerShell)

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -5 parcours-integration-2
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat parcours-integration-1 parcours-integration-2
# Tests, dans un dossier séparé (le dossier principal reste sur main) :
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\mimmoza-front-v2-pi2 parcours-integration-2
cd C:\Users\maigr\Dev\mimmoza-front-v2-pi2
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/urbanisme/raccordementChiffres.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/parcours-integration-2.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/urbanisme/enveloppe-urba3.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/urbanisme-golden.test.ts
# (taille-deploiement demande node_modules : lancer après « npm ci » dans ce dossier)
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/taille-deploiement.test.ts
```

## 9. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier, Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2, branche
proposée « parcours-integration-2 » depuis « parcours-integration-1 » (b9162005). Pas de push, pas de déploiement.

FAIT :
1. Fusion --no-ff de urba-chiffres-1 (chiffres.ts : valeurs d'urbanisme LUES avec article/page, controlerGabarit).
2. Interrupteur COPILOT_URBA_CHIFFRES=actif (éteint par défaut ; éteint = sorties identiques, testé).
3. Nouveau module pur _shared/urbanisme/raccordementChiffres.ts : chiffresDeDonnees (lecture sans confiance),
   empriseDepuisChiffres (arrondi bas), niveauxDepuisChiffres, hauteurNonChiffree / questionHauteurNonChiffree,
   gabaritDepuisMoteur (donnees.dossierProjet.gabarit.volumes[0] + maquette.hauteurM), alertesAffichees,
   markdownControle, blocControleGabarit.
4. copilot-chat/agent/urbanisme.ts : sortie de synthese_urbanisme SANS `chiffres` si éteint ; avec + consigne
   « cite article et page ; questionne l'utilisateur sur non_chiffres » si allumé.
5. mission-carte-reels.ts / mission-carte-saisie.ts : M03 transmet `chiffres` ; préalable M06 : hauteur/niveaux LUS →
   programme « lue au règlement » sans question ; hauteur dans non_chiffres → question avec motif et référence
   (Lyon : document graphique, § 2.5 p. 411) ; M06 contrôle son programme (controlerGabarit) : Markdown + bloc
   contraintes_reglementaires réduit + donnees.controle_gabarit.
6. _shared/projet/pontMission.ts : demandeDossierProjetDepuisMission(s, { chiffres: true }) complète
   urbanisme.hauteur_max_m / niveaux / emprise_max_m2 / reculs{voie_m, limites_m} (clés du contrat Studio v1
   seulement) ; urbanismeChiffresPourMoteur ; controleGabaritMoteur(s, resultat).
   _shared/mission-file/dossierMoteur.ts : alertes jointes au résultat M07 et au second bilan.
7. _shared/conversation/blocs.ts : champ facultatif alertesGabarit du bloc contraintes_reglementaires (validateur,
   « conforme » refusé). Composant React pas encore mis à jour.
8. regles.ts : option lectureSymboles (« H ≤ 9 m », « Hmax = 9 m ») ; enveloppe.ts : option arrondiPlafondBas (594,8 →
   594 m²) ; synthese.ts : EntreeSynthese.urbaChiffres ; plu-reglement-v1 lit l'interrupteur dans son environnement.
9. Tests : 17 nouveaux (raccordementChiffres 7, parcours-integration-2 6, parcoursIntegration2 4) ; tous les tests
   existants demandés passent sans modification ; copilot-chat 3 544 563 octets (< 4 000 000).

MESURES : Ascain AP0350 — gabarit du moteur R+1 7,44 m : dépassement hauteur (> 7 m UC 10 p. 28), prospect (H − 3)
4,44 m exigés pour 3 m, emprise 595 > 594,8 m² ; programme M06 allumé : 594 m² × 2, 0 dépassement. Lyon EM0156 —
hauteur au document graphique (§ 2.5 p. 411) → question ; implantation sur limite lue (§ 2.2 p. 407).

RESTE : afficher alertesGabarit dans ContraintesReglementaires.tsx ; contrat Studio v2 (référence de hauteur, formule
du prospect) ; déployer plu-reglement-v1 puis copilot-chat avant d'allumer ; collecter le règlement de Bayonne.

RÈGLES : aucune valeur inventée (lue avec article et page, sinon question) ; urbanisme toujours « à vérifier par un
professionnel », jamais « conforme » ; l'IA orchestre, le code calcule ; pas de push, pas de déploiement, aucune dépense.
```
