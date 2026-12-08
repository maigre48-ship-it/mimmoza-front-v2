# BANQUE-INTEGRATION-1 — Fusion de BANQUE-TRESORERIE-1 et BANQUE-PIECES-1, raccordements du dossier de financement

Date : 08/12/2026 · Mission BANQUE-004 · Branche `banque-integration-1` créée depuis `mpp-integration-15` (a61e9c5b).
Aucun push, aucun déploiement, aucune dépense, aucune migration. Studio, `supabase/**`, `src/lib/**`, `documentExport*.ts`,
`couverture*.ts`, `rendu/adaptateurs/marche.ts`, `etudeMarche*.ts` : non modifiés.

## 1. Fusions

| Ordre | Branche fusionnée | Commit | Mode | Conflits |
|---|---|---|---|---|
| 1 | `banque-tresorerie-1` | 43549be2 | `--no-ff`, commit de fusion d190a0aa | aucun |
| 2 | `banque-pieces-1` | a9e550a3 | `--no-ff`, commit de fusion avec les raccordements | `dossierBanque.ts` (2 blocs) |

Journaux lus avant fusion : `BANQUE-TRESORERIE-1-journal.md`, `BANQUE-PIECES-1-journal.md` (tous deux conservés tels quels).

### Résolution des conflits de `src/spaces/copilot/rendu/export/dossierBanque.ts`, ligne par ligne

Bloc 1 (imports) — côté trésorerie :
```ts
import { planFinancement, type OptionsFinancement } from './dossierBanqueFinancement.ts';
```
côté pièces :
```ts
import { justificatifsAJoindre, manquesAvecPieces, piecesEffectives, sectionPiecesDeclarees, sectionPorteur } from './dossierBanquePieces.ts';
import { aucunePiece, type PiecesDeclarees } from './piecesDeclarees.ts';
```
RÉSOLU (les trois lignes gardées ; `type PiecesDeclarees` retiré car le type d'options vient désormais du module financement ;
deux fonctions ajoutées à l'import financement pour les raccordements) :
```ts
import { datesDeclareesPermisOuFoncier, planFinancement, type OptionsFinancement } from './dossierBanqueFinancement.ts';
import { justificatifsAJoindre, manquesAvecPieces, piecesEffectives, sectionPiecesDeclarees, sectionPorteur } from './dossierBanquePieces.ts';
import { aucunePiece } from './piecesDeclarees.ts';
```

Bloc 2 (type des options) — côté trésorerie : `export type OptionsDossierBanque = OptionsFinancement;` (avec `{ dateDemarrage? }`) ;
côté pièces : `export interface OptionsDossierBanque { readonly dateDemarrage?: string | null; readonly pieces?: PiecesDeclarees | null }`.
RÉSOLU : UN SEUL type `{ dateDemarrage?, pieces? }`, défini une fois (`OptionsFinancement` dans `dossierBanqueFinancement.ts`),
repris sous son nom public : `export type OptionsDossierBanque = OptionsFinancement;`. Le paramètre reste facultatif : les
appelants (`exporterDossierProjet.ts`, tests) sont inchangés.

Parties fusionnées automatiquement et gardées : section 7 renommée « Bilan promoteur et plan de financement » + éléments du
plan (trésorerie) ; section 9 phases + échéancier (trésorerie) ; vigilance du financement (trésorerie) ; section 12 et annexes
(pièces) ; `exporterDossierProjet.ts`, `DocumentsProjet.tsx`, `PiecesBanque.tsx`, `piecesDeclarees.ts` (pièces) ;
`donneesProjet.ts` `chiffresEntree` (trésorerie).

## 2. Raccordements (décisions d'Albé du 08/12/2026, déléguées au coordinateur)

### 2.0 Date de démarrage
`demarrageEffectif(options)` (nouveau, `dossierBanqueFinancement.ts`) : paramètre explicite `dateDemarrage` s'il est lisible
(AAAA-MM ou AAAA-MM-JJ) ; sinon date de démarrage DÉCLARÉE dans `pieces` ; sinon mois relatifs. Une date explicite illisible
(« mars 2027 ») compte comme absente. Quand la date vient des pièces, la section 9 le dit : « Dates calculées à partir de la date
de démarrage déclarée par l’utilisateur (annexe A), prise comme premier mois de l’opération (mois 1 = mars 2027) ».

AVANT (`planFinancement`) : `const debut = moisDemarrage(options.dateDemarrage ?? null);`
APRÈS : `const { debut, origine: origineDebut } = demarrageEffectif(options);`

### 2.a Pré-commercialisation : indicateur du comité et vigilance, UNE seule constante
- `SEUILS_COMITE.preCommercialisationSurCaTtcMinPct = 40` reste la seule définition (type passé de `number | null` à `number`,
  valeur inchangée). `SEUIL_PRECOMMERCIALISATION_PCT` est un alias exporté par `dossierBanqueFinancement.ts` et RÉEXPORTÉ
  par `dossierBanquePieces.ts` ; la formule `tauxPrecommercialisation` a aussi été déplacée dans `dossierBanqueFinancement.ts`
  et réexportée (même fonction, testé).

AVANT (`dossierBanquePieces.ts`) :
```ts
export const SEUIL_PRECOMMERCIALISATION_PCT = 40;
…
export function tauxPrecommercialisation(montantReserveTtc: number | undefined, caTtc: number | null | undefined): number | null { … }
```
APRÈS :
```ts
import { SEUIL_PRECOMMERCIALISATION_PCT, tauxPrecommercialisation } from './dossierBanqueFinancement.ts';
…
export { SEUIL_PRECOMMERCIALISATION_PCT, tauxPrecommercialisation };
```
AVANT (`dossierBanqueFinancement.ts`, tableau « Indicateurs du comité de crédit ») :
```ts
lignesInd.push(['Pré-commercialisation / CA TTC', NON_RENSEIGNE, 'non modélisée par le moteur ; taux déclaré non renseigné', libSeuil(S.preCommercialisationSurCaTtcMinPct, 'min'), '—']);
```
APRÈS : taux calculé (réservations DÉCLARÉES ÷ CA TTC du bilan) → ligne « 25,6 % | montant des réservations DÉCLARÉ (annexe A)
÷ CA TTC du bilan | seuil de vigilance Mimmoza : alerte en dessous de 40 % | sous le seuil de vigilance » + vigilance
« Indicateurs : pré-commercialisation de 25,6 % du CA TTC (réservations déclarées), en dessous du seuil de vigilance Mimmoza
de 40 %. » ; sans réservations ni part déclarées : ligne d'origine inchangée.

### 2.b Fonds propres déclarés
Si le bilan n'a AUCUN apport (ni saisi, ni complément appelé par le calcul) et que l'apport est déclaré :
- « Fonds propres / prix de revient » = apport déclaré ÷ coût total, valeur « 19,1 % (déclaré) », calcul « apport DÉCLARÉ par
  l’utilisateur (annexe A) ÷ coût total HT (prix de revient) ; non repris dans le calcul de trésorerie » ;
- ressources : AVANT « Fonds propres apportés | non renseignée (aucun apport saisi) | [H] le calcul porte tout le besoin par le
  crédit » ; APRÈS « Fonds propres apportés | apport déclaré par l’utilisateur (montant en annexe A) | déclaré, non repris dans
  le calcul de trésorerie : le calcul porte tout le besoin par le crédit [H] » ;
- la vigilance « Financement : aucun apport en fonds propres saisi … [H] » disparaît (et la ligne de manques associée) ;
- le MONTANT déclaré n'apparaît qu'en annexe A ; il n'est jamais additionné ; la trésorerie rejouée, l'échéancier, l'encours,
  le besoin maximal et les TRI sont identiques à l'euro (testé). Le paragraphe des montants déclarés de l'annexe A dit
  l'exception : « … à une exception près : faute d’apport saisi dans le bilan, l’apport déclaré sert au seul ratio « fonds propres /
  prix de revient » des indicateurs du comité (section 7), marqué « déclaré », sans modifier le calcul de trésorerie. »
  (phrase complétée seulement dans ce cas).

### 2.c Section 12 : manques du financement
AVANT (`dossierBanque.ts`) :
```ts
  const tousManques = sansPieces ? [...manques, ...PIECES_BANCAIRES_NON_PRODUITES] : manquesAvecPieces(manques, PIECES_BANCAIRES_NON_PRODUITES, pieces);
```
APRÈS :
```ts
  const manquesFinancement = fin.manques.filter((m) => !/^Apport en fonds propres et plafond du crédit/.test(m) && !manques.includes(m));
  const tousManques = sansPieces ? [...manques, ...PIECES_BANCAIRES_NON_PRODUITES] : manquesAvecPieces([...manques, ...manquesFinancement], PIECES_BANCAIRES_NON_PRODUITES, pieces);
```
- « Apport en fonds propres et plafond du crédit d’accompagnement : non renseignés » est écarté : il doublerait les pièces
  « Apport en fonds propres prévu » / « Montant de crédit sollicité » (déclarées, ou listées manquantes par les pièces).
- « Plan de financement et trésorerie : non renseignés (bilan détaillé non calculé) » et « Trésorerie de l’opération (…) : non
  renseignée (motif) » entrent en section 12.
- SANS pièce, la section 12 reste celle de BANQUE-TRESORERIE-1 seule (exigence « identique ») ; le test existant
  banqueTresorerie1.test.ts l'impose aussi.

### 2.d Annexes
Titres (constantes `TITRE_SECTION_PIECES` / `TITRE_SECTION_PORTEUR`) — AVANT : « Annexe A — Maîtrise foncière, autorisations et
commercialisation (pièces déclarées) », « Annexe B — Porteur et références (pièces déclarées) » ; APRÈS : « Annexe A — Maîtrise
foncière, autorisations et commercialisation », « Annexe B — Porteur et références ». Non numérotées, après la section 12, A puis
B. 12 sections numérotées (dossierBanque.test.ts vert, non modifié).

### 2.e Part du CA déclarée
- Bilan complet et réservations déclarées : le taux CALCULÉ fait foi ; si |part déclarée − taux calculé| > 1 point, vigilance
  « Indicateurs : part du chiffre d’affaires déclarée pour la pré-commercialisation (45 %) différente de plus d’un point du taux
  calculé sur le bilan (25,6 %) — le taux calculé fait foi. » (l'encadré de l'annexe A existant est gardé).
- Taux non calculable (pas de montant réservé, ou pas de bilan complet) : la part déclarée sert de repli, marquée « (déclaré) »
  dans l'indicateur (bilan complet) ou en vigilance (sans bilan complet : « Pré-commercialisation : part du chiffre d’affaires de
  30 % (déclaré par l’utilisateur, annexe A ; taux non calculable sans bilan complet), en dessous du seuil de vigilance Mimmoza
  de 40 %. ») ; l'annexe A ajoute la ligne « Seuil de vigilance Mimmoza | 40 % | appliqué à la part du chiffre d’affaires
  déclarée (déclaré, taux non calculé) : … ».
- Aide du champ (piecesDeclarees.ts) — AVANT : `aide: 'facultatif : le taux est recalculé sur le bilan'` ; APRÈS :
  `aide: 'facultatif : sert seulement sans bilan complet ; sinon le taux calculé sur le bilan fait foi'`.

### 2.f « Purge des recours » — NON modifié, pour un lot chat ultérieur
- `PIECES_BANCAIRES_NON_PRODUITES[1]` (« … affichage, purge des recours ») est verrouillé par missionCarte3.test.ts (comparé à
  la liste du chat M17, copilot-chat) ; il n'est écrit que si le permis n'est pas déclaré.
- La phase « Purge des recours » (section 9, `phasesDuMoteur`) et l'hypothèse « Durée de purge des recours » (section 10)
  viennent du moteur (`supabase/…/bilan`, interdit ici).
- À faire dans un lot chat : remplacer par « Délais de recours et de retrait » dans la liste M17 (copilot-chat) ET dans
  missionCarte3.test.ts, puis dans `phasesDuMoteur` et le libellé de l'hypothèse du moteur. Aucun texte « purgé » n'est écrit.

### 2.g Cohérence du calendrier (ajout de la fusion, sans nouvelle donnée)
Avec des dates déclarées de foncier ou de permis, la vigilance d'origine « Planning : durées par défaut [H], aucune date d’acte
ni de permis fournie. » contredisait l'annexe A : elle est remplacée par « Planning : les phases du calcul (acquisition, permis,
délais de recours) partent du mois 1 avec les durées par défaut [H] ; elles ne reprennent pas les dates déclarées du foncier et
du permis (annexe A) — calendrier à rapprocher. ». AVANT (`dossierBanque.ts`) :
`if (durees.length) vigilance.push('Planning : durées par défaut [H], aucune date d’acte ni de permis fournie.');` APRÈS :
`if (durees.length) { if (!(fin.elementsPlanning && datesDeclareesPermisOuFoncier(options.pieces))) vigilance.push(…même texte…); }`
(le `else manques.push('Planning de l’opération : non renseigné')` est inchangé).

## 3. Fichiers modifiés par la fusion (en plus du contenu des deux branches)
- `src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts` : options unifiées, `demarrageEffectif`, alias du seuil,
  `tauxPrecommercialisation`, raccordements 2.a, 2.b, 2.e, 2.g, `apportDeclareUtilise` dans le résultat.
- `src/spaces/copilot/rendu/export/dossierBanquePieces.ts` : réexports, titres des annexes, repli de la part déclarée, phrase
  d'exception des montants déclarés.
- `src/spaces/copilot/rendu/export/dossierBanque.ts` : conflits (§ 1), section 12 (2.c), vigilance du planning (2.g).
- `src/spaces/copilot/rendu/export/piecesDeclarees.ts` : texte d'aide du champ « part du CA déclarée ».
- `src/spaces/copilot/rendu/export/banquePieces1.test.ts` : UNE assertion adaptée (§ 4).
- NOUVEAU `src/spaces/copilot/rendu/export/banqueIntegration1.test.ts` (5 tests).

## 4. Test du lot fusionné adapté (règle : seulement si la fusion change une valeur attendue)
`banquePieces1.test.ts`, test « toutes les pièces … », ligne 88 — AVANT :
```ts
  assert.deepEqual(avec.sections.slice(0, 11), sans.sections.slice(0, 11), 'aucun chiffre calculé ne change');
```
APRÈS :
```ts
  const horsRaccordements = (d: DocumentExport) => d.sections.slice(0, 11).filter((_, i) => ![6, 8, 10].includes(i));
  assert.deepEqual(horsRaccordements(avec), horsRaccordements(sans), 'aucun chiffre calculé ne change');
```
Raison : les raccordements 2.a, 2.b, 2.0 et 2.e demandés font, par construction, entrer les pièces dans les sections 7, 9 et 11.
L'invariant (aucun montant calculé ne change) est contrôlé plus finement par banqueIntegration1.test.ts (ressources hors
« Fonds propres apportés », emplois, recettes, coûts, résultat, échéancier, totaux de trésorerie identiques ; aucun montant
déclaré dans les sections 1 à 11). Aucun autre test existant n'a été modifié.

## 5. Tests (VM Linux : `TMPDIR=/tmp/banque-004-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| Commande `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/…` | Résultat |
|---|---|
| `banqueIntegration1.test.ts` (NOUVEAU) | **5 / 5** |
| `banqueTresorerie1.test.ts` (non modifié) | **8 / 8** |
| `banquePieces1.test.ts` (1 assertion adaptée, § 4) | **12 / 12** |
| `dossierBanque.test.ts` (non modifié) | **8 / 8** |
| `integration11Couverture.test.ts` (non modifié) | **6 / 6** |
| `missionCarte3.test.ts` (non modifié) | **4 / 4** |
| `brochure.test.ts` (non modifié) | **10 / 10** |
| `couverture.test.ts` (non modifié) | **9 / 9** |
| `etudeMarche.test.ts` (non modifié) | **7 / 7** |
| `tsc --noEmit` (tsconfig.app.json restreint à dossierBanque, dossierBanqueFinancement, dossierBanquePieces, piecesDeclarees, donneesProjet, exporterDossierProjet, DocumentsProjet.tsx, PiecesBanque.tsx) | **0 erreur** |
| `tsc --noEmit` sur les 3 fichiers de tests banque (types node) | **0 erreur** |
| Comparaison JSON sans pièce : branche ↔ code de `banque-tresorerie-1` (3 bilans × 3 options + projet vide) | **10 / 10 identiques** |

banqueIntegration1.test.ts couvre : constante et formule uniques (réexports) ; date explicite > date déclarée > mois relatifs ;
projet complet + pièces complètes (indicateurs, préventes 25,6 % < 40 %, apport déclaré « (déclaré) », montants déclarés absents
des sections 1 à 11, trésorerie et échéancier identiques, « T1 (03/2027 à 05/2027) », date explicite prioritaire, vigilance,
section 12 sans doublon, annexes A et B après la 12, aucun « conforme » / « norme bancaire » / « purgé », PDF) ; part déclarée
(taux calculé qui fait foi, écart > 1 point, repli « déclaré ») ; projet complet sans pièces (identique, 12 sections) ; projet
incomplet + pièces (aucun « € » dans les sections 1 à 11, manque du plan de financement en section 12, repli en vigilance),
bilan sans `chiffres_entree` + pièces.

## 6. PDF du projet synthétique complet avec pièces complètes (lu avec `pdftotext -layout`)
Projet : urbanisme + marché DVF fictif + bilan du moteur (SDP 1 200 m², 5 200 €/m², foncier 900 000 €, 1 900 €/m² SDP) +
visuels, toutes les pièces fictives de banquePieces1.test.ts. **14 pages.**
- Ordre : 1 à 12 numérotées, puis « Annexe A — Maîtrise foncière, autorisations et commercialisation » (p. 11), « Annexe B —
  Porteur et références » (p. 12-13).
- « non renseigné(e)(s) » : **8 occurrences** (adresse de couverture, mention du bandeau, nettoyage DVF, typologies ×2, fonds
  propres saisis du bilan, préventes exigées par la banque, CA d'une opération de référence non déclaré).
- Aucune ligne de texte en double (contrôle sur le modèle) ; 0 « conforme », 0 « norme bancaire », 0 « purgé ».
- Totaux de l'échéancier identiques à BANQUE-TRESORERIE-1 : 4 420 000 € / 4 151 287 € / 56 917 € / 0 € / 1 359 155 € ×2.

## 7. Limites
- La date de démarrage déclarée est prise comme mois 1 du calcul (début de l'opération, acquisition) ; le formulaire la
  présente comme « date de démarrage prévue » et l'incohérence existante la compare à l'obtention du permis (sens « démarrage
  des travaux »). Le dossier le dit et signale que les phases du calcul ne reprennent pas les dates déclarées. Décision à prendre.
- La pré-commercialisation est citée 4 fois (indicateur section 7, vigilance section 11, ligne et encadré de l'annexe A) :
  l'encadré de l'annexe est imposé par banquePieces1.test.ts ; on peut le retirer plus tard (test à adapter).
- Sans pièce, la section 12 ne reçoit pas les manques du financement (identité avec BANQUE-TRESORERIE-1 exigée).
- Avec pièces mais sans apport déclaré, la section 12 garde « Fonds propres apportés : non renseignés (…) » ET « Apport en fonds
  propres prévu : non renseigné » (comportement de BANQUE-PIECES-1, verrouillé par son test 3).
- Le tableau « Résultat » de la section 7 garde « Fonds propres : non renseignée » (valeur SAISIE du bilan) alors que
  l'indicateur affiche l'apport déclaré : les deux sont exacts et marqués.
- PDF : titre de l'annexe B en bas de page 12, contenu en page 13 (rendu générique `documentExportPdf.ts`, hors périmètre).
- Écart apport saisi dans le bilan ↔ apport déclaré : non signalé (non demandé).

## 8. Décisions pour Albé
1. Sens de la « date de démarrage prévue » : début de l'opération (mois 1) ou ouverture du chantier ?
2. Retirer l'encadré pré-commercialisation de l'annexe A (redite avec la section 11) ?
3. Lot chat : remplacer « purge des recours » (M17 + missionCarte3.test.ts + moteur) par « délais de recours et de retrait ».

## 9. Commandes PowerShell pour Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 banque-integration-1
git worktree add ..\mimmoza-front-v2-banque-integration banque-integration-1
cd ..\mimmoza-front-v2-banque-integration
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/integration11Couverture.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/couverture.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/etudeMarche.test.ts
npx tsc -p tsconfig.app.json --noEmit
```

## 10. Récapitulatif pour Codex
```
MISSION BANQUE-004 / BANQUE-INTEGRATION-1 — dépôt mimmoza-front-v2, branche banque-integration-1 (base mpp-integration-15 =
a61e9c5b). Fusions --no-ff : banque-tresorerie-1 (43549be2 : plan de financement, échéancier trimestriel, indicateurs du
comité, module src/spaces/copilot/rendu/export/dossierBanqueFinancement.ts) puis banque-pieces-1 (a9e550a3 : pièces déclarées
par l'utilisateur, piecesDeclarees.ts, dossierBanquePieces.ts, PiecesBanque.tsx, annexes A et B, section 12 réduite).
Conflit unique dans rendu/export/dossierBanque.ts (imports, type des options) : type UNIQUE
OptionsDossierBanque = OptionsFinancement = { dateDemarrage?: string|null; pieces?: PiecesDeclarees|null }.
Raccordements :
- date : demarrageEffectif(options) = dateDemarrage explicite lisible, sinon date de démarrage déclarée (pièces), sinon mois
  relatifs ; section 9 dit « date de démarrage déclarée par l’utilisateur (annexe A) ».
- pré-commercialisation : taux = réservations déclarées ÷ CA TTC du bilan (tauxPrecommercialisation, défini dans
  dossierBanqueFinancement.ts, réexporté par dossierBanquePieces.ts) dans « Indicateurs du comité de crédit » (section 7) et en
  vigilance (section 11) si < 40 %. Seuil : SEULE définition SEUILS_COMITE.preCommercialisationSurCaTtcMinPct = 40 ;
  SEUIL_PRECOMMERCIALISATION_PCT = alias réexporté.
- fonds propres : bilan sans aucun apport + apport déclaré → ratio fonds propres / prix de revient sur l'apport déclaré, valeur
  « x % (déclaré) », vigilance « aucun apport saisi » retirée ; montant déclaré seulement en annexe A, jamais additionné ;
  trésorerie rejouée inchangée.
- section 12 : avec pièces, ajoute les manques du financement sauf « Apport … et plafond du crédit » (doublon des pièces) ; sans
  pièce, sortie identique à banque-tresorerie-1 seule (comparaison JSON 10/10).
- annexes non numérotées après la section 12 : « Annexe A — Maîtrise foncière, autorisations et commercialisation »,
  « Annexe B — Porteur et références » ; 12 sections numérotées.
- part du CA déclarée : repli « (déclaré) » seulement si le taux n'est pas calculable ; sinon le taux calculé fait foi et un écart
  > 1 point est signalé en vigilance.
- « purge des recours » (liste M17 verrouillée par missionCarte3.test.ts, phase du moteur) : NON modifié, lot chat ultérieur.
- vigilance « aucune date d’acte ni de permis fournie » remplacée, si des dates de foncier/permis sont déclarées, par une alerte
  « phases du calcul … ne reprennent pas les dates déclarées (annexe A) ».
Tests : nouveau rendu/export/banqueIntegration1.test.ts (5/5) ; banqueTresorerie1 8/8, banquePieces1 12/12 (UNE assertion
adaptée : sections 1 à 11 identiques hors 7, 9 et 11), dossierBanque 8/8, integration11Couverture 6/6, missionCarte3 4/4,
brochure 10/10, couverture 9/9, etudeMarche 7/7 ; tsc 0 erreur sur les fichiers touchés + DocumentsProjet.tsx + PiecesBanque.tsx.
Lancer : node --import ./scripts/crochets-tests.mjs --test <fichier>. PDF du projet complet avec pièces : 14 pages.
Règles : aucune donnée inventée, « déclaré » partout où la valeur vient de l'utilisateur, jamais « conforme », « purgé »,
« norme bancaire » ; aucun push, aucun déploiement. Journal : docs/mon-petit-promoteur/BANQUE-INTEGRATION-1-journal.md.
```
