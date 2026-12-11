# BANQUE-MOTEUR-FRONT-1 — Le front lit la nouvelle sortie du bilan (trésorerie transmise, postes à chiffrer, appels de fonds VEFA)

Date : 09/12/2026. Branche `banque-moteur-front-1` créée depuis `banque-integration-3` (b0d5fe4d). Aucun push, aucun
déploiement, aucune dépense, aucun paquet installé. `banque-moteur-1` (cafdeeb4) a été LUE seulement (pas fusionnée :
elle part de mpp-integration-16).
Périmètre écrit : `src/spaces/copilot/rendu/export/donneesProjet.ts`, `dossierBanqueFinancement.ts`,
`bilanTresorerieExcel.ts`, le nouveau test `banqueMoteurFront1.test.ts`, ses fixtures `__fixtures__/banqueMoteur1-sorties.json`
et ce journal. `ficheComite.ts`, `dossierBanque.ts` et `exporterBilanTresorerie.ts` : AUCUNE modification nécessaire (la
fiche et la section 11 reprennent `planFinancement(...).vigilance`, le classeur passe par `tresorerieMensuelle`).
Non touchés : adaptateurs/marche.ts, etudeMarcheDocument.ts, libellés d'écart de prix (BANQUE-MARCHE-RACCORD-1), supabase/**.

## 1. Principe

- Sortie SANS les nouveaux champs (production actuelle) : comportement **strictement identique** (vérifié : dossier
  complet `deepEqual` entre la sortie de la branche courante et la sortie banque-moteur-1 dépouillée de ses champs).
- `data.tresorerie` présent : ses valeurs (besoin maximal, crédit maximal, fonds propres apportés, tirages, frais
  financiers, intérêts, TRI opération et fonds propres, durée) **font foi**. Le rejeu du moteur ne sert plus que de
  **contrôle** : écart > 1 € (montants), > 0,01 point (TRI) ou durée différente → point de vigilance « Trésorerie : … »,
  et AUCUNE valeur rejouée n'est reprise (ni mois, ni taux du crédit, ni durées des phases).
- `affichage.tresorerie_mensuelle` présent (et nombre de mois = durée transmise + 1) : ses mois alimentent la section 9
  (échéancier trimestriel) et le classeur ; ses `decaissementsParNature` remplacent la reconstruction des natures.
- `data.postes_a_chiffrer` présent : il remplace la règle sur les libellés (une saisie explicite à 0 n'est plus signalée).
- `data.appels_fonds_vefa` présent : la vigilance VEFA reprend le contrôle du moteur (respectés / dépassés / non
  vérifiables / mode par jalons indisponible), même texte en section 11, dans la fiche et dans le classeur.
- Entrées nouvelles du moteur dans `chiffres_entree` (GFA, commission, plafond du crédit, frais bancaires, frais de
  structure, appels_fonds_vefa, avancements des jalons) : le moteur partagé importé par le front est celui de la branche
  courante (b0d5fe4d), qui ne les connaît pas → le rejeu est désormais REFUSÉ explicitement (motif « données d’entrée du
  bilan non relues par ce calcul (postes bancaires, frais de structure ou appels de fonds VEFA saisis) »). Avant, il
  échouait déjà (« ne reproduit pas exactement le bilan transmis ») sauf cas où seul l'échéancier change (jalons) : le
  refus explicite ferme ce trou. Avec `data.tresorerie`, les valeurs transmises s'affichent quand même.

## 2. Fichiers (AVANT → APRÈS)

### `donneesProjet.ts`
AVANT (fin de `BilanProjet`)
```ts
  readonly chiffresEntree?: Readonly<Record<string, unknown>> | null;
}
```
APRÈS
```ts
  readonly chiffresEntree?: Readonly<Record<string, unknown>> | null;
  readonly tresorerieOutil?: TresorerieOutil;
  readonly tresorerieMensuelleOutil?: TresorerieMensuelleOutil;
  readonly postesAChiffrer?: readonly PosteAChiffrerOutil[];
  readonly appelsFondsVefa?: AppelsFondsVefaOutil;
}
```
+ types locaux (aucun import de banque-moteur-1) et lecteurs stricts `tresorerieOutilDepuis`, `tresorerieMensuelleOutilDepuis`,
`postesAChiffrerDepuis`, `appelsFondsVefaDepuis` (un champ illisible → clé absente, jamais une valeur devinée).
Dans `bilanDepuisSortie` (bilan complet) :
AVANT `chiffresEntree: estObj(d.chiffres_entree) ? d.chiffres_entree : null,`
APRÈS la même ligne puis `...champsMoteur1(output, d),` (clés ajoutées SEULEMENT si présentes ; `affichage` est lu hors `data`).

### `dossierBanqueFinancement.ts`
- `tresorerieDuBilan` : AVANT, après le contrôle `chiffres_entree` → `entreesProgrammeDepuisChiffres` ; APRÈS, avant :
```ts
  if (ENTREES_NON_REJOUEES.some((k) => ch[k] !== undefined && ch[k] !== null)) return { etat: 'indisponible', motif: MOTIF_ENTREES_NON_REJOUEES };
```
- NOUVEAU : `ENTREES_NON_REJOUEES`, `MOTIF_ENTREES_NON_REJOUEES`, `IndicateursTresorerie`, `controleTresorerieOutil`
  (tolérance `TOLERANCE_CONTROLE_EUR` = 1), `sourceTresorerie` (choix des valeurs, des mois et du calcul rejoué
  utilisable), `vigilancePosteAChiffrer`, `vigilanceVefaOutil`.
- `planFinancement` : AVANT `const t = tresorerieDuBilan(b); … if (t.etat === 'ok') { const r = t.resultat, i = r.indicateurs; …`
  APRÈS `const src = sourceTresorerie(b); const t = src.rejeu; … if (src.indicateurs) { const r = src.resultat, i = src.indicateurs, mois = src.mois; …`
  (sans trésorerie transmise, `src.indicateurs` = valeurs rejouées, mêmes arrondis qu'avant : tableau identique).
  Paragraphe de source : texte d'avant sans trésorerie transmise ; sinon « Source : calcul de trésorerie mensuel Mimmoza,
  transmis avec le bilan (…)[, mois compris] ; contrôle : … ».
  Vigilance VEFA : AVANT `controleAppelsFondsVefa(r)` + `VIGILANCE_VEFA_JALONS` ; APRÈS `vigilanceVefaOutil(b.appelsFondsVefa)`
  si présent, sinon le code d'avant.
  Postes : AVANT `if (b.postes.length) { for (const p of POSTES_ATTENDUS_PAR_LA_BANQUE) … }` ; APRÈS
  `if (b.postesAChiffrer) { for (const p of b.postesAChiffrer) vigilance.push(vigilancePosteAChiffrer(p)); } else if (b.postes.length) { …règle d'avant… }`.
  Section 9 : AVANT `if (t.etat === 'ok') { const r = t.resultat; … r.tresorerie …` ; APRÈS `if (src.mois) { const mois = src.mois; const r = src.resultat ?? { hypotheses: [], tresorerie: mois }; …`
  (sans calcul rejoué utilisable, durées des phases antérieures aux travaux « non renseignées »).
  Retour : + `controleTresorerie`, `origineTresorerie` (facultatifs).
- `tresorerieMensuelle` : mêmes sources ; natures transmises (`origineNatures: 'outil'`) sinon reconstruction ;
  type `ok` : `resultat` et `vefa` deviennent nullables, + `indicateurs`, `vefaOutil`, `origineNatures`, `controleOutil` ;
  type `indisponible` : + `indicateurs?` (seulement quand l'outil a transmis sa trésorerie sans mois utilisables).
  Sans trésorerie transmise et rejeu impossible : même objet retourné qu'avant.

### `bilanTresorerieExcel.ts`
- Synthèse : AVANT `t.resultat.indicateurs…`, `t.resultat.tri…` ; APRÈS `t.indicateurs` (ou `t.indicateurs` de l'état
  indisponible : les chiffres transmis apparaissent même sans détail mensuel, avec la mention « Trésorerie mensuelle : non renseignée »).
- Trésorerie mensuelle : AVANT `Math.round(t.resultat.indicateurs.besoinMaxTresorerie.valeur)` ; APRÈS `Math.round(t.indicateurs.besoinMax)` ;
  note des natures : « séries mensuelles transmises par le calcul avec le bilan… » quand elles viennent de l'outil.
- Hypothèses et sources : bloc VEFA factorisé (`blocVefa`) ; contrôle du moteur (texte `vigilanceVefaOutil` + une ligne
  par plafond : part maximale, respecté / dépassé / non vérifiable), affiché aussi quand le détail mensuel manque.

## 3. Exemples réels (fixtures FICTIVES, sorties de banque-moteur-1)
- Contrôle d'écart (besoin transmis altéré de +5 € dans le test) : « Trésorerie : le calcul rejoué pour contrôle s’écarte
  de plus d’un euro du calcul transmis avec le bilan (Besoin maximal de trésorerie : 1 349 988 € transmis, 1 349 983 €
  recalculé) — valeurs transmises retenues, détail rejoué non repris — à faire vérifier. »
- Postes saisis (GFA 1 %, frais bancaires saisis à 0, structure 2 %) : seul « Bilan : Commission d’engagement — poste à
  0 € dans le bilan — à chiffrer. » (la règle d'avant signalait aussi les frais bancaires saisis à 0).
- VEFA, mode par défaut : « Appels de fonds VEFA (art. R261-14 du code de la construction et de l’habitation) : plafond
  de 95 % à l’achèvement de l’immeuble respecté par les encaissements calculés ; plafonds de 35 % à l’achèvement des
  fondations et 70 % à la mise hors d’eau non vérifiables (jalons du chantier non fixés) — appels de fonds au prorata de
  l’avancement des travaux, sans jalons — à vérifier. »
- VEFA, jalons 20 % / 55 % en mode avancement : « … le calcul dépasse le plafond de 35 % à l’achèvement des fondations
  (jusqu’à 50 % du prix des lots vendus encaissés) et le plafond de 70 % à la mise hors d’eau (jusqu’à 94,4 % …) … — à vérifier. »
- VEFA, mode jalons 20 % / 55 % : « … plafonds de 35 % …, 70 % …, 95 % … respectés par les encaissements calculés —
  appels de fonds par jalons : achèvement des fondations à 20 % et mise hors d’eau à 55 % de la durée des travaux
  (planning donné par l’utilisateur) — jalons à rapprocher du planning du chantier. »
- Le motif du moteur « … JALONS_VEFA_A_VALIDER, à fixer par Albé … » n'est JAMAIS recopié : rendu par « avancements du
  chantier à l’achèvement des fondations et à la mise hors d’eau non fournis » (test du jargon interne).

## 4. Fixtures
`src/spaces/copilot/rendu/export/__fixtures__/banqueMoteur1-sorties.json` (≈ 180 Ko) : 7 sorties RÉELLES de
`calculerBilanProgramme` de banque-moteur-1 (code de `supabase/functions/_shared` extrait par `git archive cafdeeb4` dans
/tmp, script jetable non versionné, supprimé) : référence avec / sans option `tresorerieMensuelle`, postes saisis avec /
sans option, VEFA jalons 20/55 (option), avancement + jalons donnés, jalons demandés sans avancements. Le premier test
vérifie que, dépouillées des nouveaux champs, elles sont identiques à la sortie de la branche courante.

## 5. Tests (VM Linux, Node v22.23.5, clone partiel /tmp ; ESBUILD_MODULE = esbuild Linux)
Commande : `node --import ./scripts/crochets-tests.mjs --test <fichier>`

| Fichier | Résultat |
|---|---|
| `banqueMoteurFront1.test.ts` (NOUVEAU) | **10 / 10** |
| `banqueIntegration3.test.ts` | 8 / 8 |
| `banqueIntegration2.test.ts` | 12 / 12 |
| `banqueIntegration1.test.ts` | 5 / 5 |
| `banqueTresorerie1.test.ts` | 8 / 8 |
| `banqueTableur1.test.ts` | 5 / 5 |
| `banqueFiche1.test.ts` | 7 / 7 |
| `banqueLots1.test.ts` | 7 / 7 |
| `banquePieces1.test.ts` | 12 / 12 |
| `dossierBanque.test.ts` | 8 / 8 |
| `missionCarte3.test.ts` | 4 / 4 |
| en plus : `banqueForme1` 8/8, `banquePj1` 9/9, `brochure` 10/10, `couverture` 9/9, `etudeMarche` 7/7, `etudeMarcheNeuf` 6/6, `integration11Couverture` 6/6 | verts |

Aucune assertion existante modifiée. `tsc --strict` (bundler, allowImportingTsExtensions) sur donneesProjet.ts,
dossierBanqueFinancement.ts, bilanTresorerieExcel.ts, ficheComite.ts, exporterBilanTresorerie.ts, dossierBanque.ts,
banqueMoteurFront1.test.ts, et sur banqueTableur1 / banqueTresorerie1 / banqueIntegration2 / banqueIntegration3 (types
devenus nullables) : **0 erreur**.
Note VM : importer `exceljs` depuis le node_modules monté prenait 140 s ; les tests ont tourné avec une copie locale
d'exceljs et de ses 76 dépendances dans /tmp (supprimée). Sous Windows : rien à faire.

## 6. Limites
- `affichage.tresorerie_mensuelle` n'est lu qu'avec `data.tresorerie` (c'est toujours le cas dans banque-moteur-1) et si
  son nombre de mois = `duree_operation_mois` + 1 ; sinon ignoré.
- Sans calcul rejoué utilisable (entrées nouvelles, ou écart), le taux du crédit, la durée de commercialisation et les
  durées des phases antérieures aux travaux sont « non renseignés » (non transmis dans `data.tresorerie`).
- Écart de contrôle sans détail mensuel transmis : section 9 au repli d'avant (durées seules), onglets mensuels « non renseignés ».
- Le complément de fonds propres, sans rejeu, est déduit des valeurs transmises (apports > apport saisi + 1 €).
- copilot-chat n'appelle pas encore l'outil avec `tresorerieMensuelle` et ne filtre pas `affichage` (BANQUE-MOTEUR-1 § 7) :
  en production, seul `data.*` arrivera d'abord ; le front affiche alors les valeurs transmises et contrôle par rejeu.
- Le jour où le moteur partagé importé par le front sera celui de banque-moteur-1, `ENTREES_NON_REJOUEES` pourra être
  vidé (ou le rejeu remplacé par `tresorerieDepuisChiffresEntree`) : décision à prendre à la fusion.

## 7. Commandes PowerShell pour Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 banque-moteur-front-1
git worktree add ..\mimmoza-front-v2-banque-moteur-front banque-moteur-front-1
cd ..\mimmoza-front-v2-banque-moteur-front
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
$T = "node --import ./scripts/crochets-tests.mjs --test"
Invoke-Expression "$T src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts"
Invoke-Expression "$T src/spaces/copilot/rendu/export/banqueIntegration3.test.ts"
Invoke-Expression "$T src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts"
Invoke-Expression "$T src/spaces/copilot/rendu/export/banqueTableur1.test.ts"
Invoke-Expression "$T src/spaces/copilot/rendu/export/banqueFiche1.test.ts"
Invoke-Expression "$T src/spaces/copilot/rendu/export/dossierBanque.test.ts"
```

## 8. Récapitulatif pour Codex
```
MISSION BANQUE-MOTEUR-FRONT-1 — dépôt mimmoza-front-v2, branche banque-moteur-front-1 (base banque-integration-3 = b0d5fe4d).
Aucun push, aucun déploiement. banque-moteur-1 (cafdeeb4) lue seulement, PAS fusionnée.
Objet : le front (dossier de financement PDF/Word, fiche comité, classeur Excel) lit la nouvelle sortie de l'outil
calculer_bilan_financier (BANQUE-MOTEUR-1) quand elle est présente, sans en dépendre :
- donneesProjet.ts : BilanProjet + tresorerieOutil (data.tresorerie), tresorerieMensuelleOutil (affichage.tresorerie_mensuelle,
  HORS data), postesAChiffrer (data.postes_a_chiffrer), appelsFondsVefa (data.appels_fonds_vefa) ; clés présentes seulement
  si le champ est présent et lisible ; types locaux.
- dossierBanqueFinancement.ts : sourceTresorerie(b) — sans data.tresorerie : rejeu du moteur exactement comme avant ; avec :
  valeurs transmises font foi, rejeu = contrôle (controleTresorerieOutil : écart > 1 €, > 0,01 pt de TRI ou durée ≠ →
  vigilance « Trésorerie : … », aucune valeur rejouée reprise) ; mois transmis prioritaires (section 9, classeur), natures
  transmises remplacent decaissementsParNature ; vigilancePosteAChiffrer (postes_a_chiffrer remplace POSTES_ATTENDUS_PAR_LA_BANQUE) ;
  vigilanceVefaOutil (appels_fonds_vefa remplace VIGILANCE_VEFA_JALONS) ; ENTREES_NON_REJOUEES (9 entrées nouvelles du moteur :
  rejeu refusé, motif explicite, le moteur importé par le front ne les connaît pas).
- bilanTresorerieExcel.ts : synthèse sur t.indicateurs (aussi sans détail mensuel), note des natures transmises, bloc VEFA
  avec le contrôle du moteur.
- ficheComite.ts / dossierBanque.ts : inchangés (reprennent planFinancement().vigilance).
Tests : NOUVEAU src/spaces/copilot/rendu/export/banqueMoteurFront1.test.ts 10/10 avec fixtures RÉELLES
__fixtures__/banqueMoteur1-sorties.json (7 sorties de calculerBilanProgramme de cafdeeb4) ; inchangés et verts :
banqueIntegration3/2/1, banqueTresorerie1, banqueTableur1, banqueFiche1, banqueLots1, banquePieces1, dossierBanque,
missionCarte3 (+ banqueForme1, banquePj1, brochure, couverture, etudeMarche, etudeMarcheNeuf, integration11Couverture).
tsc strict 0 erreur. Lancer : node --import ./scripts/crochets-tests.mjs --test <fichier>.
À faire ailleurs : copilot-chat (filtrer affichage, appeler avec { tresorerieMensuelle: true }) ; à la fusion avec le moteur
banque-moteur-1, revoir ENTREES_NON_REJOUEES / remplacer le rejeu par tresorerieDepuisChiffresEntree.
Règles : aucune donnée inventée, jamais « conforme », « purgé » ni « norme bancaire », textes en français.
```
