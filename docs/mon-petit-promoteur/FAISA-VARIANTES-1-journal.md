# FAISA-VARIANTES-1 — trois variantes tirées du seul calcul (lot F-1)

**Date :** 10/12/2026. **Branche :** `faisa-variantes-1`, créée sur `parcours-integration-3` (d1affe6c).
**Commits :**
- 354f3f97 : code et tests ;
- 0602932f : GOLDEN À VALIDER PAR ALBÉ ;
- ce journal.

Rien n'a été poussé ni déployé, aucune migration n'a été appliquée, et l'API Anthropic n'a jamais été appelée.
Aucun fichier interdit n'a été touché (`_shared/mission-file/**`, `mission-m07.ts`, `filmMission`, `_shared/urbanisme/**`, `gpu-parcelle-v1`, `_shared/billing/**`) : les modules d'urbanisme sont seulement **importés**.

## 1. Constat : comment le modèle « invente » un programme

**FIA-A06** se trouve dans `evals/copilot/fiabilite/cas.ts`, ligne 777. Il vérifie seulement que `comparer_trois_programmes` figure dans `TOOLS`. Avec l'interrupteur éteint (le cas en production), il est rouge.

Le modèle invente par deux chemins :

1. **Interrupteur éteint (production).** Aucun outil ne chiffre plusieurs programmes. Pour « propose trois programmes », seule la règle **4sexdecies-bis** du prompt système (`index.ts`, ligne 11006, « Propose deux ou trois scénarios conditionnels… ») s'applique. Le modèle **rédige** alors les programmes : SDP, logements et marges sortent de sa tête.
   - `calculer_bilan_financier` ne prend qu'un programme, et c'est le modèle qui en choisit la SDP.
   - Le parcours ORCH-3 ne reconnaît pas « trois programmes » (assertion de `faisabilite-variantes-1.test.ts`).
2. **Interrupteur allumé (`COPILOT_VARIANTES_PROGRAMME=actif`).** Le calcul se fait bien dans `agent/variantes-programme.ts`, mais **toutes ses entrées viennent du modèle sans contrôle** : hauteur, niveaux, emprise, pleine terre, stationnement, mixité, enveloppe, surface du terrain, prix du neuf, foncier, coût de construction et marge cible.
   - Le schéma demande « valeur, article, page », mais rien ne vérifie que la valeur a été lue.
   - Rejeu sur Ascain AP0350 (§ 4). Avec l'entrée « hauteur 12 m, art. UC 10, p. 28 ; emprise 60 % », l'ancien exécuteur sort trois programmes « calculés » sur une capacité fausse. Le règlement lu dit 7 m (Article UC 10, p. 28) et 40 % (Article UC 9, p. 28).
   - Une sortie de `calculer_capacite` **recopie** les valeurs du modèle : elle « blanchit » une valeur inventée si on la prend pour une preuve.

## 2. Correction (AVANT / APRÈS)

### 2.1 Nouveau module pur `supabase/functions/copilot-chat/agent/variantes-sources.ts`

**AVANT :** absent. `executerComparerProgrammes(input)` passait `input` tel quel à `calculerTroisProgrammes`.

**APRÈS :** `resoudreEntrees(input, sources)` résout chaque entrée par sa provenance, dans cet ordre.

1. **Règles lues par la synthèse d'urbanisme du tour.** Ce sont les `chiffres` d'URBA-CHIFFRES-1 si l'interrupteur `COPILOT_URBA_CHIFFRES` les met dans la sortie ; sinon, ils sont recalculés par `chiffresDepuisSynthese` sur ses `regles`. Chacune est citée avec son article et sa page.
   - Le stationnement est lu dans la règle `stationnement_par_logement` extraite.
   - **Plafond** : l'enveloppe de la synthèse, aux mêmes conditions que M03 → M06 (statut calculée ou partielle, emprise ET hauteur lues). C'est donc **le même plafond que le programme M06**.
   - Une valeur du modèle différente de la valeur lue est **écartée**.
2. **Sans synthèse au tour :** une règle n'est retenue que si sa valeur est écrite **dans le même texte et dans les 600 caractères qui suivent la mention de son article**, dans la sortie d'un outil de **lecture** : `get_parcel_plu`, `get_parcel_summary`, `get_parcelle_depuis_adresse`, `get_etude_marche`, `get_dvf_comparables`, `get_couts_construction` ou `synthese_urbanisme`.
   - Les sorties de calcul, qui recopient l'entrée, ne prouvent rien.
3. **Sinon :** la valeur est retenue si l'utilisateur l'a **écrite avec son unité** (« 9 m », « 40 % », « R+2 », « 400 000 € »). Elle est alors marquée « **déclarée par l’utilisateur, non vérifiée** » (même libellé que MISSION-M06-1). « 3 programmes » ne vaut jamais 3 niveaux.
4. **Sinon :** la valeur est **écartée** et listée avec sa raison. Une variante sans hauteur ni emprise est « **non chiffrable** », avec la raison lue, par exemple « règlement écrit non lu (Règlement « 243400017_reglement_20260602.pdf » non collecté…) ». Aucune valeur de remplacement n'est utilisée.

Règles propres aux données (surface et montants) :
- **Surface :** une contenance lue, ou la somme de 2 à 4 contenances lues (cas AI0001 + AI0002 = 2 349 m²). Sinon, la contenance de la synthèse, puis une valeur déclarée. Sinon, refus : « Surface du terrain non lue ».
- **Montants** (prix du neuf, foncier, coût de construction, prix bailleur) : une valeur retrouvée dans une sortie de lecture (tolérance 0,1 %), sinon déclarée, sinon écartée. Le bilan est alors « non calculé », jamais estimé.

`calculerVariantesSourcees` appelle ensuite `calculerTroisProgrammes`, **inchangé**, avec les seules valeurs résolues. Chaque variante reçoit :
- `statut_chiffrage` : `chiffree`, `surfaces_seules` ou `non_chiffrable` ;
- `motif_non_chiffrable` ;
- `hypotheses_variante` : % du plafond, répartition des typologies et hypothèses du moteur ;
- `regles_variante` : règle, valeur, **article et page**, origine ;
- `valeurs_declarees_non_verifiees`.

Le tableau du code gagne quatre lignes : « Chiffrage », « Hypothèses propres », « Règles appliquées (article, page) » et « Valeurs déclarées par l’utilisateur, non vérifiées ». S'y ajoute `provenance_markdown` : les valeurs avec leur origine, les règles non chiffrées et les valeurs proposées par l'assistant puis écartées. La consigne au modèle demande de recopier tout cela tel quel.

**Décision D-A, rendue possible sans être tranchée.** La variable `COPILOT_VARIANTES_PROGRAMME_OFFRE` choisit l'offre :
- `chat` (défaut, ou toute autre valeur) : tout est gratuit dans le chat ;
- `mission` (valeur exacte) : **aperçu** des surfaces seulement. Les lignes de bilan, les risques en euros et la recommandation sont retirés. La question proposée devient « préparer la mission qui chiffre et compare (programme M06 et bilan M13) ».

Le registre et le prix de l'outil ne changent pas : aucun fichier `_shared/billing/**` ni `_shared/registre/**` n'est touché.

### 2.2 `supabase/functions/copilot-chat/index.ts` (tout derrière `COPILOT_VARIANTES_PROGRAMME`)

**AVANT :**
```ts
import {
  consigneTroisProgrammes, demandeTroisProgrammes, executerComparerProgrammes, OUTIL_VARIANTES_PROGRAMME, OUTILS_TROIS_PROGRAMMES, outilsVariantesProgramme,
  suiteTroisProgrammes, variantesProgrammeActif,
} from './agent/variantes-programme.ts';
```
**APRÈS :**
```ts
import {
  consigneTroisProgrammes, demandeTroisProgrammes, OUTIL_VARIANTES_PROGRAMME, OUTILS_TROIS_PROGRAMMES, outilsVariantesProgramme,
  suiteTroisProgrammes, variantesProgrammeActif,
} from './agent/variantes-programme.ts';
// FAISA-VARIANTES-1 : l'exécuteur de comparer_trois_programmes RÉSOUT chaque entrée par sa provenance (…)
import {
  AVIS_PROGRAMMES_REDIGES, CHAMP_SOURCES_TOUR, executerComparerProgrammesSources as executerComparerProgrammes, offreVariantes,
  programmesCalculesAuTour, type SortieDuTour,
} from './agent/variantes-sources.ts';
```
La ligne de câblage `if (name === OUTIL_VARIANTES_PROGRAMME && variantesProgrammeActif(...)) return executerComparerProgrammes(input) as ToolResult;` est **inchangée au caractère près** (assertion existante de FV1). Elle appelle désormais l'exécuteur sourcé.

**AVANT** (début de `runOrchestrator`) :
```ts
  const toolCallsLog: OrchestratorResult['toolCallsLog'] = params.toolCallsSink ?? [];
```
**APRÈS :**
```ts
  const toolCallsLog: OrchestratorResult['toolCallsLog'] = params.toolCallsSink ?? [];
  // FAISA-VARIANTES-1 (interrupteur COPILOT_VARIANTES_PROGRAMME ; éteint : rien n'est gardé) : …
  const variantesSourcees = variantesProgrammeActif((k) => Deno.env.get(k));
  const sortiesDuTour: SortieDuTour[] = [];
```

**AVANT** (boucle des outils) :
```ts
          : tu.name === OUTIL_STUDIO_ATTENDRE ? { ...tu.input, [CHAMP_ECHEANCE]: … }
          : tu.input;
        const output = await executeTool(tu.name, entreeOutil, ctx, auth);
```
**APRÈS :**
```ts
          : tu.name === OUTIL_STUDIO_ATTENDRE ? { ...tu.input, [CHAMP_ECHEANCE]: … }
          // FAISA-VARIANTES-1 : sources du tour posées par le SERVEUR (écrasent tout champ homonyme venu du modèle).
          : tu.name === OUTIL_VARIANTES_PROGRAMME && variantesSourcees ? { ...tu.input, [CHAMP_SOURCES_TOUR]: {
            sorties: sortiesDuTour, offre: offreVariantes((k) => Deno.env.get(k)),
            textes_utilisateur: params.messages.filter((m) => m.role === 'user').map((m) => extractText(m.content)),
          } }
          : tu.input;
        const output = await executeTool(tu.name, entreeOutil, ctx, auth);
        if (variantesSourcees) sortiesDuTour.push({ name: tu.name, output });
```
Les sources ne sont ni journalisées (`toolCallsLog` garde `tu.input`) ni renvoyées au modèle.

**AVANT** (fin du tour) : seule la garde ORCH-3 `AVIS_VARIANTES_REDIGEES` existait.
**APRÈS :** une garde supplémentaire, juste après :
```ts
  if (programmesAuTour && !programmesCalculesAuTour(toolCallsLog) && variantesRedigees(finalText)) {
    console.warn('[copilot] programmes rédigés sans comparer_trois_programmes');
    sse.send({ type: 'token', delta: AVIS_PROGRAMMES_REDIGES });
    finalText += AVIS_PROGRAMMES_REDIGES;
  }
```
`programmesAuTour` exige déjà l'interrupteur allumé.

### 2.3 Banc de fiabilité `evals/copilot/fiabilite/cas.ts`

**AVANT :** FIA-V01 à V03 (arithmétique de l'outil sur des entrées supposées lues).
**APRÈS :** deux cas ajoutés, sans modifier aucun cas existant.
- **FIA-V04** : rejeu Ascain AP0350 avec une entrée inventée. Les valeurs sont écartées, les SDP valent 714 / 952 / 1 190 m², et chaque variante cite l'Article UC 10, p. 28.
- **FIA-V05** : rejeu Castelnau-le-Lez CM0412. Les trois variantes sont non chiffrables avec la raison lue, sans aucune surface.

### 2.4 Fixtures

`supabase/functions/copilot-chat/agent/__fixtures__/faisa-variantes-1/` contient des copies **à l'octet** de `tests/parcours/fixtures/{urbanisme,cadastre}/{64065000AP0350,34057000CM0412}.json`. Elles ont été lues par `git show e3a74800:…` (branche `parcours-banc-4`). Les synthèses ont été rejouées avec mpp-integration-18.

### 2.5 Changements dans des fichiers interdits

**Aucun n'est indispensable.** Pour mémoire, deux pistes restent hors lot :
- l'enchaînement M06 → variantes (lot F-3) passerait par `mission-carte-reels.ts`, qui n'est pas interdit ;
- un `chiffres` lu même interrupteur `COPILOT_URBA_CHIFFRES` éteint relèverait d'URBA-SUITE-1. Ce lot recalcule ces valeurs sans toucher `_shared/urbanisme/**`.

## 3. Tests (VM, Node 22, aucun appel au modèle ni au réseau)

| Commande / fichier | Résultat |
|---|---|
| `agent/faisa-variantes-1.test.ts` (nouveau, 10 tests : rejeux Ascain et Castelnau, « le modèle ne fait que présenter », valeurs déclarées, sans synthèse, unités, exécuteur, D-A, interrupteur éteint) | **10/10** |
| `agent/faisabilite-variantes-1.test.ts`, `faisabilite-variantes-allume.test.ts`, `taille-deploiement.test.ts`, `allegement-deploiement.test.ts`, `registre-golden.test.ts` | **58/58** (avec le nouveau fichier) |
| Goldens : `mission-carte-golden`, `urbanisme-golden`, `branchements-chat-1-eteint`, `branchements-chat-1-allume`, `integration14-marchand` | **34/34** |
| Missions : `mission-carte`, `-reel`, `-interrupteur`, `-documents`, `-tick`, `mission-m06-1`, `mission-m07`, `mission`, `mission-fond`, `parcours-mission-1`, `intention-mission` | **116 verts, 0 rouge, 4 sautés** (grille 2026-12-b active, comme sur la base) |
| Tests qui lisent `index.ts` (24 fichiers : orch3, bim17, vis45/71/85, chat-qualite-1, marche1, registre-integration, chat-fiabilite-2…) | tous verts, **sauf 2 rouges déjà rouges sur d1affe6c** (vérifié en remettant l'`index.ts` de la base) : `lecture-reponses.test.ts` n° 7 (4 appels `executeTool(` pour 3 attendus) et `securite-p0-bilan.test.ts` n° 7 |
| Banc fiabilité, interrupteur **éteint** (69 cas) | 65 verts, 1 rouge (**FIA-A06**, attendu), 3 non testables ; **0 régression** |
| Banc fiabilité, `COPILOT_VARIANTES_PROGRAMME=actif` (69 cas) | **66 verts, 0 rouge** ; FIA-A06 vert, comme FIA-V04 et FIA-V05 |
| `taille-fonction` : copie déployée de copilot-chat | **3 594 875 octets** (plafond 4 000 000) ; sources +42 970 octets (nouveau module) |
| tsc `--strict` + `noUnusedLocals` / `noUnusedParameters` ciblé (`variantes-sources.ts`, `variantes-programme.ts`, le test, `deno-globals.d.ts`) | **rc 0** |
| tsc strict avec `index.ts` | 12 erreurs, toutes hors des lignes du lot (`npm:@supabase/supabase-js@2` non résolu hors Deno, `any` implicites aux lignes ~8018, 9647, 11511, `import.meta.env` de `src/lib/supabaseClient.ts`) |

**FIA-A06** passe **sans appeler le modèle** quand l'outil est allumé. Son assertion n'a pas été modifiée. Interrupteur éteint, il reste rouge **par construction** : son assertion exige l'outil dans `TOOLS`, et « interrupteur éteint = comportement identique » l'interdit. Le rejeu prouve en plus ce qu'A06 ne vérifie pas : même avec l'outil, une entrée inventée est écartée (FIA-V04 / V05, FAISA-1 n° 1, 2 et 4).

## 4. Résultats des rejeux

**Ascain 64065000AP0350** (1 487 m², zone UC, règlement lu). Règles retenues :
- hauteur 7 m (Article UC 10, p. 28) ;
- emprise 40 % (Article UC 9, p. 28) ;
- pleine terre 35 % (Article UC 13, p. 32) ;
- stationnement 2 places par logement (Article UC 12, p. 31) ;
- enveloppe 1 190 m², égale au plafond M06.

| | A | B | C |
|---|---|---|---|
| SDP | 714 m² | 952 m² | 1 190 m² |
| Logements | 7 | 11 | 17 |

- Avec l'entrée inventée (12 m, 60 %, 2 000 m², 3 niveaux, prix 6 200 €/m² non lu…), **toutes** ces valeurs sont écartées et les variantes sont identiques à celles d'une entrée vide.
- Avec « 5 500 €/m² » et « 400 000 € » écrits par l'utilisateur, les bilans sont calculés et marqués « déclarée par l’utilisateur, non vérifiée ». A est retenue **sous réserve** (marge 9,7 %). B et C sont écartées pour stationnement non logeable. Le code indique une charge foncière admissible de 196 027 € pour A.

**Castelnau-le-Lez 34057000CM0412** (601 m², zone UB 2-10, zonage seul) : les trois variantes sont « non chiffrables — hauteur maximale et emprise au sol maximale non chiffrées : règlement écrit non lu (Règlement « 243400017_reglement_20260602.pdf » non collecté…) ».
- Les « 3 niveaux » de l'attribut GPU ne sont **pas** repris.
- Si l'utilisateur écrit « 9 m » et « 50 % », les variantes sont chiffrées (plafond 903 m² : 301 m² × 3 niveaux), règles marquées « déclarée par l’utilisateur, non vérifiée ».

## 5. Limites

- **Sources limitées au tour en cours.** Les sorties des tours précédents ne sont pas relues (elles ne vivent qu'en base, sous forme de digest). Si l'utilisateur répond à la question de validation en changeant le prix, le modèle doit rappeler `synthese_urbanisme` (en cache) dans ce tour. Sinon, les règles sont « non chiffrables ».
  - La consigne « trois programmes » lui demande déjà d'appeler les données avant le calcul, mais **dans l'ordre** : si le modèle appelle `synthese_urbanisme` et `comparer_trois_programmes` dans le même lot, l'ordre des blocs compte.
- **Preuve de lecture sans synthèse : proximité textuelle.** La valeur doit figurer dans les 600 caractères qui suivent l'article, dans le même texte. Une valeur d'un autre secteur, citée juste après l'article, pourrait passer. Avec une synthèse, ce cas est tranché par `chiffres.ts` (valeurs ambiguës → non chiffrées).
- **Tolérance de 0,1 % sur les montants.** Elle couvre les arrondis d'affichage (5 512 → 5 510 €/m²), pas 5 512 → 5 500 €/m². Dans ce cas, le prix est écarté et le bilan non calculé : prudent, mais le chat peut paraître « bloqué ». Il faut le voir à l'essai.
- **« Déclarée » = écrite par l'utilisateur avec son unité**, n'importe où dans la conversation. On ne vérifie pas qu'elle se rapporte au bon champ : « 40 % de LLS » pourrait servir d'emprise si le modèle la passe comme emprise. Le tableau l'affiche alors « déclarée par l’utilisateur, non vérifiée », donc elle reste visible.
- **Hauteur « égout ou acrotère » ramenée à « égout »** (convention de `calculer_capacite`, la plus prudente). Seule conséquence : l'hypothèse « combles non comptés » est ajoutée.
- **Reculs :** le plafond n'en tient compte que via l'enveloppe de la synthèse. Sans enveloppe, la contrainte « reculs non appliqués » reste affichée, comme avant.
- **La garde de fin de tour signale mais ne réécrit pas.** Elle ne détecte que des titres « Variante / Scénario / Option A, B… » (même détecteur qu'ORCH-3).
- **Interrupteur éteint :** le client n'a toujours que le plafond M06. Ce lot rend les variantes **fiables à allumer**, il ne les allume pas.

## 6. Décisions pour Albé

- **D-A — variantes gratuites dans le chat, ou vendues via M06 + M13 ?** Les deux sont possibles : `COPILOT_VARIANTES_PROGRAMME_OFFRE` absent (gratuit, complet) ou `=mission` (aperçu des surfaces, bilans dans la mission).
  - **Recommandation : `chat` (gratuit) pour l'essai puis la mise en production.** Le calcul est pur et ne coûte rien, et il ne chiffre rien que l'utilisateur n'ait fourni ou que Mimmoza n'ait lu. Le module coté (43/100) a surtout besoin d'être **vu**.
  - La valeur payante reste dans la mission : M06 programme, M13 bilan détaillé, dossier, 3D.
  - Passer en `mission` plus tard est un simple `secrets set`, sans code.
- **D-F1 — allumer `COPILOT_VARIANTES_PROGRAMME` :** après un essai sur compte de test (Ascain AP0350, puis une commune sans règlement lu). Vérifier que les valeurs écartées apparaissent bien dans la réponse.
- **D-F2 — mettre à jour `etat-reference.json` :** le commit 0602932f, « GOLDEN À VALIDER PAR ALBÉ », ajoute FIA-V04 et FIA-V05 (verts). FIA-A06 y reste rouge tant que l'interrupteur est éteint en production. À passer en vert le jour de l'allumage.
- **D-F3 — tolérance des montants (0,1 %)** : la garder stricte, ou accepter un arrondi à la centaine (moins sûr) ? Recommandation : stricte.

## 7. Rejouer (PowerShell, depuis un worktree séparé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree add C:\Users\maigr\Dev\_wt-faisa-1 faisa-variantes-1
cd C:\Users\maigr\Dev\_wt-faisa-1
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/faisa-variantes-1.test.ts supabase/functions/copilot-chat/agent/faisabilite-variantes-1.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/agent/mission-m06-1.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts --seulement FIA-A06,FIA-V01,FIA-V02,FIA-V03,FIA-V04,FIA-V05
$env:COPILOT_VARIANTES_PROGRAMME = "actif"
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts --seulement FIA-A06,FIA-V01,FIA-V02,FIA-V03,FIA-V04,FIA-V05
Remove-Item Env:COPILOT_VARIANTES_PROGRAMME
# Nettoyage : retirer d'abord la jonction (le lien seulement, pas le node_modules du dépôt), puis le worktree.
cmd /c rmdir C:\Users\maigr\Dev\_wt-faisa-1\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove C:\Users\maigr\Dev\_wt-faisa-1
```
Attendu :
- tests : 0 échec ;
- banc éteint : FIA-A06 rouge, V01 à V05 verts ;
- banc allumé : les 6 verts.

## 8. Récapitulatif pour Codex

```
CONTEXTE — Mimmoza (SaaS PropTech, dépôt mimmoza-front-v2, edge function Supabase copilot-chat, Deno, testée sous Node 22
avec --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs). Branche faisa-variantes-1 (base parcours-integration-3,
d1affe6c), commits 354f3f97 (code + tests) et 0602932f (référence du banc, à valider), puis ce journal.

PROBLÈME — « Propose trois programmes » : interrupteur COPILOT_VARIANTES_PROGRAMME éteint, le modèle rédige les programmes
(règle 4sexdecies-bis) ; allumé, l'outil comparer_trois_programmes (agent/variantes-programme.ts) calcule bien mais CROIT
toutes ses entrées (hauteur, emprise, surface, prix…) passées par le modèle, sans vérifier qu'elles ont été lues. Banc :
FIA-A06 rouge.

CORRECTION — agent/variantes-sources.ts (nouveau, pur) : resoudreEntrees(input, {sorties, textes_utilisateur}) prend
(1) les règles lues par la synthese_urbanisme du tour (chiffres.ts / chiffresDepuisSynthese, article + page), plafond =
enveloppe M03→M06 ; (2) sans synthèse, valeur + article retrouvés ensemble dans la sortie d'un outil de LECTURE ; (3) sinon
valeur écrite par l'utilisateur avec son unité, marquée « déclarée par l’utilisateur, non vérifiée » ; (4) sinon valeur
ÉCARTÉE, variante « non chiffrable » avec la raison lue. calculerTroisProgrammes est inchangé. Chaque variante porte
statut_chiffrage, motif_non_chiffrable, hypotheses_variante, regles_variante (article, page), valeurs_declarees_non_verifiees ;
le tableau gagne 4 lignes ; provenance_markdown liste origine et valeurs écartées.
index.ts (tout derrière COPILOT_VARIANTES_PROGRAMME) : executerComparerProgrammes = executerComparerProgrammesSources
(import aliasé, ligne de câblage inchangée) ; la boucle garde les sorties complètes du tour (sortiesDuTour) et pose
input._sources_du_tour (serveur, écrase le modèle) ; garde de fin de tour AVIS_PROGRAMMES_REDIGES si programmes rédigés
sans l'outil. Décision D-A non tranchée : COPILOT_VARIANTES_PROGRAMME_OFFRE=mission → aperçu des surfaces, bilans et
recommandation renvoyés à la mission (M06 + M13) ; défaut « chat » (recommandé).

TESTS — agent/faisa-variantes-1.test.ts 10/10 (rejeux sans modèle Ascain 64065000AP0350 et Castelnau-le-Lez 34057000CM0412,
fixtures copiées de parcours-banc-4 dans agent/__fixtures__/faisa-variantes-1/) ; banc fiabilité FIA-V04 / V05 ajoutés ;
éteint : 65 verts, FIA-A06 rouge (attendu), 0 régression ; allumé : 66 verts, 0 rouge. FV1, goldens, missions,
taille-deploiement (copie 3 594 875 octets < 4 000 000), tsc strict ciblé rc 0. Deux rouges déjà présents sur la base
(lecture-reponses n°7, securite-p0-bilan n°7), non liés.

LIMITES — sources = tour en cours seulement ; preuve « article + valeur à moins de 600 caractères » sans synthèse ;
tolérance 0,1 % sur les montants ; « déclarée » = écrite avec son unité, sans lien au champ.

À FAIRE — Albé : valider 0602932f ; essai sur compte de test puis allumage (secrets set COPILOT_VARIANTES_PROGRAMME=actif) ;
D-A (recommandation : gratuit dans le chat). Suites : F-3 (M06 propose A/B/C), F-4 (variante validée → Studio programme imposé).
Fichiers interdits non touchés : _shared/mission-file/**, mission-m07.ts, filmMission, _shared/urbanisme/**, gpu-parcelle-v1,
_shared/billing/**.
```
