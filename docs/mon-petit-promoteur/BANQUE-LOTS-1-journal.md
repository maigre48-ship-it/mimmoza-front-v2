# BANQUE-LOTS-1 — Grille de prix par lot et état de commercialisation (journal)

Agent : BANQUE-LOTS-1, nuit du 08/12/2026, seul (aucune question possible). Audit `AUDIT-BANQUE-1.md`, bloc F, **R10** :
un banquier veut une grille de prix PAR LOT et l'état des réservations (date, prix, financement de l'acquéreur,
désistements), pas seulement un montant global de préventes.

Branche `banque-lots-1`, créée depuis `banque-integration-2` (7e0e9727), dans une copie `git clone --shared` à
extraction partielle (`/tmp/banque-lots-1`), rapatriée par `git fetch`. Aucun push, aucun déploiement, aucun paquet
installé, aucune dépense. Le dossier principal (`main`) n'a pas été touché.

## 1. Fichiers modifiés (et seulement eux)

| Fichier | Nature |
|---|---|
| `src/spaces/copilot/rendu/export/piecesDeclarees.ts` | modèle de la grille, validation, incohérences internes, état de commercialisation, pré-remplissage, version du stockage |
| `src/spaces/copilot/rendu/export/dossierBanquePieces.ts` | annexe A : tableau « Grille de prix et état de commercialisation », taux de la grille, repli, écarts avec le bilan |
| `src/spaces/copilot/components/PiecesBanque.tsx` | tableau éditable (ajouter / supprimer / pré-remplir) et résumé calculé |
| `src/spaces/copilot/rendu/export/banqueLots1.test.ts` | NOUVEAU : 7 tests |
| `docs/mon-petit-promoteur/BANQUE-LOTS-1-journal.md` | ce journal |

Aucun fichier d'un autre agent n'a été modifié : ce qu'il faut chez eux est au § 6 « À raccorder ».

## 2. Ce qui change (AVANT → APRÈS)

### 2.1 Modèle (piecesDeclarees.ts)

AVANT — la pré-commercialisation n'était qu'un montant global :
```ts
readonly reservationsNombre?: number;
readonly reservationsMontant?: number;
readonly reservationsPctCa?: number;
…
export type ChampStructure = 'sccvAssocies' | 'operations' | 'garanties';
…
{ cle: 'precommercialisation', libelle: 'Pré-commercialisation', principal: ['reservationsNombre'], … }
```
APRÈS — grille DÉCLARÉE par lot, champ structuré comme l'état des opérations :
```ts
export type StatutLot = 'libre' | 'optionne' | 'reserve' | 'acte';
export type FinancementAcquereur = 'oui' | 'non' | 'inconnu';
export interface LotDeclare {
  numero?, typologie?, etage?, surfaceM2?, annexes?, prixTtc?, statut?, dateReservation?, financementAcquereur?, dateDesistement?
}
readonly lots?: readonly LotDeclare[];
export type ChampStructure = 'sccvAssocies' | 'operations' | 'garanties' | 'lots';
{ cle: 'precommercialisation', …, principal: ['reservationsNombre', 'lots'], … }
```
- `validerLots` : ligne entièrement vide ignorée ; surface > 0, prix ≥ 0, dates AAAA-MM-JJ existantes, statut et
  financement connus ; une valeur invalide n'est PAS enregistrée et l'erreur est dite (« Lot « Z1 » : surface habitable
  supérieure à 0 attendue — non enregistrée ») ; le reste de la ligne est gardé ; 500 lignes au plus.
- `appliquerStructure(p, 'lots', …)` date la pièce « Pré-commercialisation » (et non « Porteur »).
- `detailsManquants('precommercialisation')` : avec grille, plus de « montant des réservations » exigé ; à la place
  « prix de n lots », « surface habitable de n lots », « statut de n lots », « date de réservation de n lots ».
- `incoherencesGrille` (ajoutée à `incoherences`) : numéro de lot en double ; lot libre / optionné avec une date de
  réservation sans désistement postérieur ; lot réservé / acté avec un désistement sans réservation postérieure ; lot
  libre avec financement obtenu ; nombre de réservations déclaré ≠ nombre de lots réservés ou actés de la grille.
  SIGNALÉES, jamais corrigées.
- `etatCommercialisation(lots)` (calcul par le code) : nombres de lots libres / optionnés / réservés / actés / sans
  statut, désistements, financements obtenus, part des lots réservés ou actés, montant réservé (Σ prix TTC des lots
  réservés + actés ; lots sans prix non comptés et comptés à part), montant de la grille, surface totale (seulement si
  TOUS les lots ont une surface), prix moyen TTC au m² (Σ prix ÷ Σ surfaces des lots ayant les deux).
- `lotsDepuisProgramme(programme)` : pré-remplissage SANS prix ni statut (voir § 4 D1).
- `surfaceMoyenneProgramme` : surface moyenne du programme montrée en AIDE (placeholder), jamais enregistrée.
- `mentionGrille(p)` = « déclaré par l’utilisateur le 08/12/2026 — état notarié des réservations à joindre ».

### 2.2 Stockage (piecesDeclarees.ts) — montée de version

AVANT :
```ts
try { const v = stockage?.getItem(cle); return v ? lirePieces(JSON.parse(v)) : {}; } catch { return {}; }
…
stockage.setItem(cle, JSON.stringify(p));
```
APRÈS :
```ts
export const VERSION_PIECES_STOCKEES = 2;
export function monterVersionPieces(brut: unknown): PiecesDeclarees { /* retire `version`, relit tout par lirePieces */ }
try { const v = stockage?.getItem(cle); return v ? monterVersionPieces(JSON.parse(v)) : {}; } catch { return {}; }
…
stockage.setItem(cle, JSON.stringify({ ...p, version: VERSION_PIECES_STOCKEES }));
```
La CLÉ reste `mimmoza.banque.pieces.v1:<conversation>` (un test existant de BANQUE-PIECES-1 l'exige, et les pièces déjà
saisies restent ainsi trouvées) ; c'est le CONTENU qui est versionné. v1 (sans `version`) → relu sans perte, réécrit en
v2 à la prochaine saisie ; version future inconnue → champs connus relus.

### 2.3 Dossier (dossierBanquePieces.ts) — annexe A

AVANT : pièce « Pré-commercialisation » = valeurs déclarées + taux = montant global déclaré ÷ CA TTC du bilan.
APRÈS, quand une grille existe (sans grille : sortie strictement identique, testé) :
1. tableau « Pré-commercialisation » : valeurs déclarées, puis « Taux de pré-commercialisation calculé (grille de prix) »
   = montant réservé de la grille ÷ CA TTC du bilan (formule unique `tauxPrecommercialisation`), « Seuil de vigilance
   Mimmoza » (SEUILS_COMITE), et, si calculable, « Taux sur le montant global déclaré (repli, non retenu) » ;
2. tableau « Grille de prix et état de commercialisation » : une ligne par lot (Lot, Typologie, Étage, Surface
   habitable, Annexes / stationnement, Prix TTC, Statut — désistement compris —, Date de réservation, Financement de
   l’acquéreur), valeurs absentes « non renseigné(e)(s) », ligne Total ;
3. tableau « État de commercialisation (calcul Mimmoza sur la grille déclarée) » : lots réservés / actés / optionnés /
   libres, part réservée ou actée, montant réservé, taux, prix moyen TTC au m², financements obtenus, désistements ;
4. paragraphe « Grille de prix et état de commercialisation : déclaré par l’utilisateur le 08/12/2026 — état notarié
   des réservations à joindre. » ;
5. alertes (encadré) : taux sous le seuil de vigilance ; écarts grille ↔ bilan ; comparaisons impossibles dites en
   puces (« SHAB du bilan non renseignée — comparaison avec la grille non faite »).

Nouvelles fonctions exportées : `tauxGrille(p, caTtc)`, `montantReserveRetenu(p)` (grille si elle donne un montant,
sinon montant global déclaré : repli comme avant), `ecartsGrilleBilan(p, { caTtc, shabM2 })`, `SEUILS_ECART_GRILLE`
(`{ surfacePct: 1, prixM2Pct: 1, tauxPoints: 1 }`, libellé « seuil de vigilance Mimmoza »). `ContexteCalcule` gagne
`shabM2?` (facultatif).

Écarts signalés (jamais corrigés) :
- Σ surfaces de la grille vs SHAB du bilan : au-delà de 1 % (seulement si tous les lots ont une surface) ;
- prix moyen TTC au m² de la grille vs prix moyen TTC au m² du bilan = CA TTC ÷ SHAB : au-delà de 1 % ;
- taux de la grille vs taux du montant global déclaré (ou, à défaut, part déclarée) : au-delà de 1 point ;
- lots réservés ou actés sans prix : montant et taux sous-évalués d'autant.

Le calcul du taux reste dans dossierBanquePieces.ts (qui charge déjà dossierBanqueFinancement.ts et le moteur de bilan) :
piecesDeclarees.ts, chargé par le formulaire au démarrage, reste léger (l'export du dossier est chargé à la demande).

### 2.4 Formulaire (PiecesBanque.tsx)

AVANT : trois champs (nombre, montant, part déclarée).
APRÈS : sous ces champs, « Grille de prix par lot (déclarée) » : tableau éditable (N° de lot, Typologie, Étage, Surface
habitable, Annexes / stationnement, Prix TTC, Statut, Date de réservation, Financement de l’acquéreur, Date de
désistement, bouton « Supprimer »), boutons « Ajouter un lot » et « Pré-remplir depuis le programme (n lots) » — actif
SEULEMENT si un programme est transmis ET si la grille est vide (jamais d'écrasement) —, erreurs de validation dites,
résumé « Calcul Mimmoza : 5 lot(s) — 2 réservé(s), 1 acté(s)… ; part réservée ou actée : 60 % ; montant réservé :
912 600 €. Le taux sur le chiffre d’affaires du bilan figure au dossier ; état notarié des réservations à joindre. »
Nouvelle prop facultative `programme?: unknown` (sans elle : bouton inactif, « Aucun programme dans la conversation :
grille à saisir. »).

Capture (rendu statique, données FICTIVES, Chrome sans interface de l'espace de travail) :
`C:\Users\maigr\Dev\_mimmoza-agents\banque-nuit\lots-1-formulaire.png`. Les dates y sont au format mm/dd/yyyy parce
que le Chrome de capture est en anglais ; dans le navigateur d'Albé (français) elles s'affichent jj/mm/aaaa.

## 3. Tests (VM Linux, `TMPDIR=/tmp/banque-lots-1-tmp ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`)

| `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/…` | Résultat |
|---|---|
| `banqueLots1.test.ts` (NOUVEAU) | **7 / 7** |
| `banqueIntegration2.test.ts` | **12 / 12** |
| `banqueIntegration1.test.ts` | **5 / 5** |
| `banqueTresorerie1.test.ts` | **8 / 8** |
| `banquePieces1.test.ts` | **12 / 12** |
| `banqueForme1.test.ts` | **8 / 8** |
| `dossierBanque.test.ts` | **8 / 8** |
| `missionCarte3.test.ts` | **4 / 4** |
| `brochure.test.ts` | **10 / 10** |

Aucune assertion existante modifiée. `tsc --noEmit` (tsconfig.app.json + `noUnusedLocals` / `noUnusedParameters`,
`types: []`) sur piecesDeclarees.ts, dossierBanquePieces.ts, PiecesBanque.tsx : **0 erreur**. Avec banqueLots1.test.ts
(`types: ["node"]`) : 0 erreur dans mes fichiers ; les seules erreurs viennent de `agent/rapport/rapportModele.ts`
(modules absents de MA copie partielle : `utils/lisibilite.ts`, `lib/bim/…`), sans rapport avec ce lot.

Les 7 tests de banqueLots1 : grille vide (rien enregistré, dossier identique, bouton inactif) ; pré-remplissage sans
prix ni statut (programme du bilan, typologies en comptes, typologies avec surface) ; taux calculé (= formule unique,
grille et mention dans l'annexe A, PDF et Word construits en mémoire) ; repli (montant global sans grille, grille qui
fait foi, grille sans prix → repli, CA absent → « non calculé ») ; écarts (sous 1 % non signalés, au-delà signalés,
valeurs déclarées affichées sans correction, validation, incohérences internes) ; stockage v1 → v2 sans perte ; aucun
mot interdit (« conforme », « purg… », « norme bancaire », « undefined », « NaN ») dans le formulaire et l'annexe.
Remarque : le document COMPLET contient déjà la phase « Purge des recours » du calendrier (antérieure à ce lot) ; le
contrôle des mots interdits porte donc sur l'annexe A et le formulaire, et le document complet est contrôlé pour
« undefined » / « NaN ».

## 4. Décisions prises seul cette nuit (à valider par Albé)

- **D1 — pré-remplissage.** Le programme lu par donneesProjet.ts (`bilan.programme` ou `programme` de M06) ne porte PAS
  de typologies T1…T5, seulement logements libres / sociaux et des surfaces MOYENNES. Lecture retenue : une ligne par
  logement, typologie « Logement libre » ou « Logement social (LLS) », surface VIDE (la moyenne n'est pas la surface du
  lot ; elle est seulement montrée en aide « moy. 72,9 »), prix et statut vides. Si un jour le programme porte
  `typologies` (`{ T2: 4 }` ou `[{ typologie, nombre, surface_m2 }]`), elles sont prises en priorité, surface reprise
  seulement si le programme la donne. Si Albé préfère « grille vide sans typologies T1…T5 », il suffit de supprimer les
  deux appels `ajouter('Logement libre' …)` / `ajouter('Logement social (LLS)' …)` à la fin de `lotsDepuisProgramme`.
- **D2 — prix au m² « retenu au bilan »** = CA TTC ÷ SHAB du bilan (prix moyen TTC, logements sociaux compris), comparé
  au prix moyen TTC de la grille (lots sociaux compris aussi). Sans logements sociaux, c'est exactement le prix TTC
  retenu (base TTC par défaut du moteur).
- **D3 — seuils d'écart** 1 % / 1 % / 1 point, réglage nommé `SEUILS_ECART_GRILLE`, dits « seuil de vigilance Mimmoza ».
- **D4 — stockage** : clé inchangée (`…pieces.v1:…`, exigée par un test existant), contenu versionné `version: 2`.
- **D5 — désistement** = une date (présente = désistement déclaré) ; le statut du lot reste celui déclaré par
  l'utilisateur (aucune remise à « libre » automatique).
- **D6 — lots réservés sans prix** : non comptés dans le montant réservé, dit en clair et signalé (« montant réservé et
  taux sous-évalués d'autant »), jamais estimés.

## 5. Limites

- Tant que le raccord 6.1 n'est pas fait, le dossier ne compare pas la grille à la SHAB ni au prix au m² du bilan
  (l'annexe dit « SHAB du bilan non renseignée — comparaison avec la grille non faite ») ; le taux de la grille, lui,
  est déjà calculé (le CA TTC est déjà transmis).
- Tant que le raccord 6.2 n'est pas fait, la section 7 « Indicateurs du comité » calcule encore son taux sur le montant
  GLOBAL déclaré, alors que l'annexe A retient le taux de la grille : deux taux différents peuvent coexister dans le
  même dossier (l'écart est signalé dans l'annexe A au-delà de 1 point).
- Tant que le raccord 6.3 n'est pas fait, le bouton « Pré-remplir depuis le programme » reste inactif dans l'application.
- Pas de saisie en masse (copier-coller d'un tableur) : ligne par ligne.
- Le tableau de 9 colonnes du PDF est dense (police 7,6 pt du gabarit existant) : à relire sur un vrai dossier de 40 lots.
- Un dossier `C:\Users\maigr\Dev\_mimmoza-agents\banque-nuit\lots-1-tmp\` (HTML de la capture, données fictives) reste :
  la suppression n'est pas autorisée à l'agent ; Albé peut le supprimer.

## 6. À raccorder (fichiers d'autres agents — NON modifiés)

### 6.1 `dossierBanque.ts` (BANQUE-FICHE-1) — transmettre la SHAB du bilan
AVANT :
```ts
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, apportDeclareUtilise: fin.apportDeclareUtilise }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
```
APRÈS :
```ts
  if (!sansPieces) for (const annexe of [sectionPiecesDeclarees(pieces, { caTtc: complet?.caTtc ?? null, shabM2: complet?.programme?.shab_m2 ?? null, apportDeclareUtilise: fin.apportDeclareUtilise }), sectionPorteur(pieces)]) if (annexe) sections.push(annexe);
```

### 6.2 `dossierBanqueFinancement.ts` (BANQUE-TABLEUR-1) — la grille fait foi dans les indicateurs du comité
AVANT :
```ts
import type { PiecesDeclarees } from './piecesDeclarees.ts';
…
  const tauxPreco = tauxPrecommercialisation(pieces?.reservationsMontant, b.caTtc);
  if (tauxPreco !== null) {
    ligneRatio('Pré-commercialisation / CA TTC', tauxPreco, 'montant des réservations DÉCLARÉ (annexe A) ÷ CA TTC du bilan', S.preCommercialisationSurCaTtcMinPct, 'min');
```
APRÈS (import de piecesDeclarees.ts seulement : pas de cycle avec dossierBanquePieces.ts) :
```ts
import { etatCommercialisation, type PiecesDeclarees } from './piecesDeclarees.ts';
…
  // BANQUE-LOTS-1 : grille de prix déclarée → montant réservé calculé (réservés + actés) ; sinon montant global déclaré (repli).
  const montantGrille = pieces?.lots?.length ? etatCommercialisation(pieces.lots).montantReserveTtc : null;
  const tauxPreco = tauxPrecommercialisation(montantGrille ?? pieces?.reservationsMontant, b.caTtc);
  if (tauxPreco !== null) {
    ligneRatio('Pré-commercialisation / CA TTC', tauxPreco, montantGrille !== null
      ? 'montant réservé de la grille de prix DÉCLARÉE (lots réservés et actés, annexe A) ÷ CA TTC du bilan'
      : 'montant des réservations DÉCLARÉ (annexe A) ÷ CA TTC du bilan', S.preCommercialisationSurCaTtcMinPct, 'min');
```
(le message de vigilance « part déclarée … différente de plus d’un point du taux calculé » reste valable tel quel.)

### 6.3 `components/DocumentsProjet.tsx` (BANQUE-TABLEUR-1) — passer le programme au formulaire
AVANT :
```tsx
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} />}
```
APRÈS :
```tsx
      {formulairePieces && <PiecesBanque key={clePieces} pieces={pieces} onChange={modifierPieces} aujourdhui={new Date().toISOString().slice(0, 10)} programme={donnees.bilan?.programme ?? donnees.programme ?? null} />}
```
(`donnees` existe déjà ligne 79.) Attention : banquePieces1.test.ts vérifie la présence de la chaîne
`<PiecesBanque key={clePieces}` — elle reste présente.

## 7. Commandes PowerShell pour Albé

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 banque-lots-1
git diff banque-integration-2 banque-lots-1 --stat
# pour tester, dans une copie de travail de la branche (par ex. un worktree dédié) :
git worktree add ..\_wt-banque-lots-1 banque-lots-1
cd ..\_wt-banque-lots-1
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueLots1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration2.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueIntegration1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueTresorerie1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banquePieces1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueForme1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/dossierBanque.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/missionCarte3.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/brochure.test.ts
npx tsc -p tsconfig.app.json --noEmit
```
(Sous Windows, ne pas poser ESBUILD_MODULE.)

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS PropTech, front React/Vite/TS, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Branche
`banque-lots-1` (depuis `banque-integration-2`, 7e0e9727), NON poussée. Lot BANQUE-LOTS-1 : grille de prix PAR LOT
déclarée par l'utilisateur dans le formulaire « Compléter le dossier banque », et son état de commercialisation dans le
dossier de financement (annexe A).

FAIT :
- src/spaces/copilot/rendu/export/piecesDeclarees.ts : type LotDeclare (numero, typologie, etage, surfaceM2, annexes,
  prixTtc, statut libre|optionne|reserve|acte, dateReservation, financementAcquereur oui|non|inconnu, dateDesistement) ;
  PiecesDeclarees.lots ; ChampStructure 'lots' ; validerLots (surface > 0, prix ≥ 0, dates ISO ; invalide = non
  enregistré + erreur) ; incoherencesGrille (dans incoherences) ; etatCommercialisation (comptes, part réservée/actée,
  montant réservé = Σ prix des lots réservés + actés, prix moyen au m²) ; lotsDepuisProgramme (lignes typologie/surface,
  JAMAIS de prix ni de statut) ; stockage : même clé `mimmoza.banque.pieces.v1:<conv>`, contenu `version: 2`,
  v1 relu sans perte (monterVersionPieces).
- src/spaces/copilot/rendu/export/dossierBanquePieces.ts : tauxGrille, montantReserveRetenu, ecartsGrilleBilan,
  SEUILS_ECART_GRILLE (1 % surfaces, 1 % prix au m², 1 point taux ; « seuil de vigilance Mimmoza ») ; annexe A avec
  tableaux « Grille de prix et état de commercialisation » et « État de commercialisation », mention « déclaré par
  l’utilisateur le … — état notarié des réservations à joindre » ; la grille fait foi, montant global = repli.
- src/spaces/copilot/components/PiecesBanque.tsx : tableau éditable + bouton « Pré-remplir depuis le programme »
  (prop facultative `programme`, actif seulement si grille vide).
- Tests : src/spaces/copilot/rendu/export/banqueLots1.test.ts (7/7) ; non-régression banqueIntegration2 12/12,
  banqueIntegration1 5/5, banqueTresorerie1 8/8, banquePieces1 12/12, banqueForme1 8/8, dossierBanque 8/8,
  missionCarte3 4/4, brochure 10/10 ; tsc 0 erreur sur les fichiers du lot.

RESTE À FAIRE (fichiers d'autres lots, correctifs exacts dans docs/mon-petit-promoteur/BANQUE-LOTS-1-journal.md § 6) :
1. dossierBanque.ts : passer `shabM2: complet?.programme?.shab_m2 ?? null` à sectionPiecesDeclarees.
2. dossierBanqueFinancement.ts : tauxPreco calculé sur `etatCommercialisation(pieces.lots).montantReserveTtc` quand une
   grille existe (sinon reservationsMontant), libellé adapté.
3. DocumentsProjet.tsx : `programme={donnees.bilan?.programme ?? donnees.programme ?? null}` sur <PiecesBanque>.

RÈGLES : aucune donnée inventée (absente = « non renseigné ») ; l'IA orchestre, le code calcule ; jamais « conforme »,
« purgé », « norme bancaire » ; seuils = « seuil de vigilance Mimmoza » ; ne modifier aucune assertion de test existante.
Tests : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/export/banqueLots1.test.ts
```
