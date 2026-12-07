# BIM-CHIFFRAGE-2 — écran DPGF sur le site (03/12/2026)

Branche : `c2-bim-chiffrage-2` (site), depuis `c2-bim-chiffrage-1` (d292f686, elle-même sur `mpp-integration-5` c1f5803f).
Studio : **rien modifié**. Copie de travail : `/tmp/c2-bim2/front` dans la VM (clone `--shared`), supprimée à la fin.
Aucune migration, aucune table, aucun paquet ajouté au dépôt, aucun fichier interdit touché (copilot-chat, import-plans,
relire-plan, _shared/plans, _shared/mission-carte, rendu/export, pieces-jointes, CopilotMessage, config.toml, rendus).

## 1. État des lieux (avant ce lot)

| Élément | Où | Constat |
|---|---|---|
| Écran « BIM & coût des travaux » | `src/spaces/copilot/studio3d/bim/EcranBimCout.tsx` | Total, ratios, tableau **par lot** dépliable jusqu'aux lignes CHIFFRÉES (`arbreLots`), hypothèses et « non chiffré » en simple liste de texte, réglages, gestes vers le Studio (chiffrer, DPGF Excel produite par le Studio, IFC). **Pas de DPGF côté site**, aucune ligne « prix à renseigner », aucune saisie, aucun CSV. |
| Source du chiffrage | `useBimConversation` → `useChiffrageModele` → `canalChiffrage` (stockage `mimmoza.chiffrage.v1.modele.<architectureId>` + canal `mimmoza-metre-v2`) | Le site reçoit le **chiffrage** (contrat `mimmoza-chiffrage` v1 : lignes chiffrées, lots, `nonChiffre`). |
| Quantitatif | Studio uniquement | **Non transmis au site** : les ouvrages non chiffrés arrivent sans quantité ni unité → lignes « quantité et prix à renseigner ». |
| Visionneuse IFC + surbrillance des lots | `visionneuseIfc/VisionneuseIfc.tsx`, `selectionLots.ts` (`tableauLots`, `bandeauSelection`), appelée par `MaquetteBim.tsx` | Recevait le chiffrage BRUT du Studio (`bim.enveloppe.chiffrage`). Un lot absent du chiffrage est dit « non chiffré » (null, jamais 0). |
| Éditeur « Vos prix » | `EditeurPrixBim.tsx` + `src/lib/bim/prixUtilisateurBim.ts` | Prix par OUVRAGE de la grille, gardés dans `localStorage` (`mimmoza.bim.mes-prix.v1.<architectureId>`), envoyés au Studio qui RECHIFFRE. Grille publiée lue dans `mimmoza.bim.grille-prix.v1.<architectureId>`. |
| DPGF (BIM-CHIFFRAGE-1) | `src/lib/bim/dpgf.ts`, `dpgfCsv.ts`, `dpgfVersBilan.ts` | Modules purs prêts, **sans écran**. |
| Outillage de test | `npm test` = `node --test` + `scripts/crochets-tests.mjs` (.tsx via esbuild) ; pas de testing-library ni jsdom dans le dépôt ; un test existant utilise déjà `react-dom/server` | → tests de composant par **rendu statique** (`renderToStaticMarkup`) + fonctions pures. |

## 2. Lot réalisé
1. **Tableau DPGF** (`TableauDpgf.tsx`) dans l'écran, sous le tableau par lot : un bloc repliable par corps d'état (titre,
   nombre de lignes dont « à renseigner », sous-total — « (partiel) » ou « à renseigner »), lignes : n°, désignation,
   statut (+ motif du Studio), quantité + **origine** (mesurée / estimée / saisie / inconnue du modèle), prix unitaire HT
   + **provenance**, montant HT, et la **source du prix** en clair sous chaque ligne. Les lignes à renseigner sont
   visibles, surlignées, avec « *à renseigner* » dans le montant — **jamais 0**. Les lots qui ont des lignes à renseigner
   s'ouvrent d'office ; un lot ne se replie pas tout seul quand on le complète. Totaux HT / aléas / avec aléas / TVA /
   TTC, dits « (partiel) » et alerte « Total partiel : n ligne(s) à renseigner ne sont pas comptées — le coût réel des
   travaux est plus élevé » tant qu'il en reste. Mention « Estimation — document non contractuel… ».
2. **Saisie** (`src/lib/bim/saisiesDpgf.ts`, pur) : sur une ligne à renseigner seulement (ou déjà complétée par une
   saisie) — prix unitaire, et quantité / unité si le modèle ne les donne pas. Chaque saisie est **datée** (AAAA-MM-JJ du
   jour), provenance « utilisateur », source « Prix saisi par l’utilisateur dans la DPGF le … ». Refus expliqués sur la
   ligne (« Saisie refusée : … ») : nombre illisible, négatif, **nul** (« laissez la case vide tant que le prix n’est pas
   connu »), trop grand, quantité mesurée sur la maquette, unité du métré, unité inconnue, ligne déjà chiffrée par le
   modèle (« utilisez « Vos prix », le modèle sera rechiffré »). Vider la case retire la saisie (la ligne redevient à
   renseigner). **Persistance** : le `localStorage` déjà utilisé par « Vos prix », nouvelle clé par modèle
   `mimmoza.bim.saisies-dpgf.v1.<architectureId>` (lecture sans confiance). Les saisies d'une version précédente du
   modèle ne sont pas appliquées : elles sont comptées et dites à l'écran.
   `construireDpgf` reçoit une date PAR saisie (`SaisieDpgf.le`, ajout additif).
3. **Téléchargement CSV** : bouton « Télécharger la DPGF (CSV) » → `dpgfEnCsv` (Excel FR, BOM, « ; »), fichier
   `dpgf-projet-AAAA-MM-JJ.csv`. Le bouton « Télécharger la DPGF (Excel) » du Studio reste inchangé.
4. **Visionneuse alimentée par `chiffragePourMaquette`** : `MaquetteBim` reçoit les montants de la DPGF (saisies
   comprises) ; un lot dont toutes les lignes sont à renseigner reste « non chiffré » dans la visionneuse (jamais 0).
   Au-dessus de la maquette : « Sélection : lot(s) … — X € HT (montants de la DPGF) · total partiel : n ligne(s) à
   renseigner non comptée(s) », et le lot absent de la DPGF est dit. Chaque bloc de lot a un lien « voir sur la maquette ».

## 3. Fichiers

### Nouveaux
| Fichier | Rôle |
|---|---|
| `src/lib/bim/saisiesDpgf.ts` | `cleSaisiesDpgf`, `lireSaisiesDpgf` / `ecrireSaisiesDpgf` (localStorage), `lireNombreFr`, `ligneSaisissable`, `saisirDpgf` (refus en français), `dpgfAvecSaisies` (saisies du chiffrage courant seulement, orphelines comptées) |
| `src/spaces/copilot/studio3d/bim/dpgfPresentation.ts` | Textes de l'écran (purs) : `vueLigneDpgf`, `vueLotDpgf`, `vueTotauxDpgf`, `selectionDpgf`, `nomFichierDpgf`, `dateDuJour`, `eur2` |
| `src/spaces/copilot/studio3d/bim/TableauDpgf.tsx` | Composant du tableau DPGF (lots repliables, cases de saisie, refus, totaux, bouton CSV) |
| `src/lib/bim/saisiesDpgf.test.ts` | 6 tests |
| `src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts` | 7 tests (présentation, rendu du composant, visionneuse via `selectionLots` réel) |
| `docs/mon-petit-promoteur/BIM-CHIFFRAGE-2-journal.md` | ce journal |

### Modifiés

**`src/lib/bim/dpgf.ts`** (additif : sans `le`, comportement identique ; les 13 tests de BIM-CHIFFRAGE-1 passent)

AVANT :
```ts
export interface SaisieDpgf {
  readonly prixUnitaireHT?: number;
  readonly quantite?: number;
  readonly unite?: Unite;
}
```
APRÈS :
```ts
export interface SaisieDpgf {
  readonly prixUnitaireHT?: number;
  readonly quantite?: number;
  readonly unite?: Unite;
  /** C2-BIM-CHIFFRAGE-2 : date de CETTE saisie (AAAA-MM-JJ) ; prime sur `saisiesLe`. */
  readonly le?: string;
}
```
AVANT :
```ts
  const quand = o.saisiesLe && /^\d{4}-\d{2}-\d{2}$/.test(o.saisiesLe) ? ` le ${o.saisiesLe}` : '';
  let saisiesAppliquees = 0;
  const aRenseigner: LigneDpgf[] = brouillons.map((b) => {
    const s = saisies[b.id];
    if (s) saisiesUtilisees.add(b.id);
    let quantite = b.quantite, …
```
APRÈS :
```ts
  const quandGeneral = o.saisiesLe && /^\d{4}-\d{2}-\d{2}$/.test(o.saisiesLe) ? ` le ${o.saisiesLe}` : '';
  let saisiesAppliquees = 0;
  const aRenseigner: LigneDpgf[] = brouillons.map((b) => {
    const s = saisies[b.id];
    if (s) saisiesUtilisees.add(b.id);
    const quand = s?.le && /^\d{4}-\d{2}-\d{2}$/.test(s.le) ? ` le ${s.le}` : quandGeneral;
    let quantite = b.quantite, …
```
AVANT :
```ts
    ...(saisiesAppliquees > 0 ? [`${saisiesAppliquees} ligne(s) complétée(s) par des prix saisis par l’utilisateur${quand}.`] : []),
```
APRÈS :
```ts
    ...(saisiesAppliquees > 0 ? [`${saisiesAppliquees} ligne(s) complétée(s) par des prix saisis par l’utilisateur${quandGeneral}.`] : []),
```

**`src/spaces/copilot/studio3d/bim/EcranBimCout.tsx`**

AVANT (imports) :
```tsx
import { useEffect, useRef, useState } from 'react';
…
import { useEtapeBim } from './useEtapeBim';
import './Bim.css';
```
APRÈS :
```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
…
import { useEtapeBim } from './useEtapeBim';
// C2-BIM-CHIFFRAGE-2 : DPGF à l'écran.
import { chiffragePourMaquette } from '../../../../lib/bim/dpgf';
import { dpgfEnCsv, MIME_CSV } from '../../../../lib/bim/dpgfCsv';
import { dpgfAvecSaisies, ecrireSaisiesDpgf, lireSaisiesDpgf, saisirDpgf, type ChampSaisieDpgf, type SaisiesDpgf } from '../../../../lib/bim/saisiesDpgf';
import { CLE_GRILLE_PRIX_DERNIER, cleGrillePrix, lireGrillePubliee } from '../../../../lib/bim/prixUtilisateurBim';
import { dateDuJour, nomFichierDpgf, selectionDpgf } from './dpgfPresentation';
import { TableauDpgf } from './TableauDpgf';
import './Bim.css';

const stockage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
```
AVANT (dans le composant) :
```tsx
  const refMaquette = useRef<HTMLDivElement | null>(null);

  // Demandes venues du chat …
```
APRÈS :
```tsx
  const refMaquette = useRef<HTMLDivElement | null>(null);

  // C2-BIM-CHIFFRAGE-2 : DPGF du chiffrage courant + saisies de l'utilisateur (par modèle, dans le navigateur).
  const architectureId = bim.enveloppe?.architectureId ?? bim.projetId;
  const chiffrage = bim.enveloppe?.chiffrage ?? null;
  const [saisiesEtat, setSaisiesEtat] = useState<{ cle: string | null; saisies: SaisiesDpgf }>(() => ({ cle: architectureId, saisies: architectureId ? lireSaisiesDpgf(stockage(), architectureId) : {} }));
  if (saisiesEtat.cle !== architectureId) setSaisiesEtat({ cle: architectureId, saisies: architectureId ? lireSaisiesDpgf(stockage(), architectureId) : {} });
  const saisies = saisiesEtat.saisies;
  const grille = useMemo(() => { … lireGrillePubliee(…) … }, [architectureId, chiffrage?.empreinte]);
  const dpgfEtat = useMemo(() => (chiffrage ? dpgfAvecSaisies(chiffrage, { grille: grille?.grille ?? null, saisies }) : null), [chiffrage, grille, saisies]);
  const dpgf = dpgfEtat?.dpgf ?? null;
  const chiffrageMaquette = useMemo(() => (dpgf && chiffrage ? chiffragePourMaquette(dpgf, chiffrage) : chiffrage), [dpgf, chiffrage]);
  const saisirLigne = useCallback((ligneId, champ, texte) => { … saisirDpgf(saisies, ligne, champ, texte, dateDuJour()) … ecrireSaisiesDpgf(…) … }, [dpgf, saisies, architectureId]);
  const telechargerDpgf = useCallback(() => { … new Blob([dpgfEnCsv(dpgf)], { type: MIME_CSV }) … nomFichierDpgf(null, dateDuJour()) … }, [dpgf]);

  // Demandes venues du chat …
```
AVANT (après « Hypothèses et non chiffré ») :
```tsx
        </details>}
      </> : <p className="mzbim__note">Aucun chiffrage pour ce projet. …
```
APRÈS :
```tsx
        </details>}
        {dpgf && <TableauDpgf dpgf={dpgf} saisies={saisies} orphelines={dpgfEtat?.orphelines.length ?? 0} onSaisir={saisirLigne} onTelecharger={telechargerDpgf} onVoirLot={(code) => ouvrirMaquette([code])} />}
      </> : <p className="mzbim__note">Aucun chiffrage pour ce projet. …
```
AVANT (maquette) :
```tsx
        {cout && maquette.lots.length > 0 && <p className="mzbim__sous">Sélection : lots {maquette.lots.join(', ')} — {eur(montantLots(cout, maquette.lots))} HT</p>}
        <MaquetteBim urlIfc={bim.urlIfc} nomIfc={bim.ifc?.nom} chiffrage={bim.enveloppe?.chiffrage ?? null} lotsInitiaux={maquette.lots} …
```
APRÈS :
```tsx
        {dpgf ? <p className={`mzbim__sous${selectionDpgf(dpgf, maquette.lots).partiel ? ' mzbim__alerte' : ''}`} role="status">{selectionDpgf(dpgf, maquette.lots).texte}</p>
          : cout && maquette.lots.length > 0 && <p className="mzbim__sous">Sélection : lots {maquette.lots.join(', ')} — {eur(montantLots(cout, maquette.lots))} HT</p>}
        <MaquetteBim urlIfc={bim.urlIfc} nomIfc={bim.ifc?.nom} chiffrage={chiffrageMaquette} lotsInitiaux={maquette.lots} …
```
(Le bloc complet est visible par `git diff c2-bim-chiffrage-1 c2-bim-chiffrage-2 -- src/spaces/copilot/studio3d/bim/EcranBimCout.tsx`.)

**`src/spaces/copilot/studio3d/bim/Bim.css`** — AVANT : se terminait par `.mzbim__table tr.is-alerte td { background: #fff7e6; }`.
APRÈS : même fin, puis ajout des classes `.mzbim__dpgf`, `.mzbim__dpgf-lot`, `.mzbim__dpgf-titre`, `.mzbim__dpgf-st`,
`tr.mzbim__dpgf-a-renseigner`, `tr.mzbim__dpgf-saisie`, `.mzbim__unite`, `.mzbim__dpgf-totaux` (aucune règle existante changée).

## 4. Tests (VM Linux, Node 22.23, copie `/tmp/c2-bim2/front`, node_modules de Windows en lien symbolique hors dépôt,
esbuild Linux installé hors dépôt via `ESBUILD_MODULE`)
- `node --test src/lib/bim/saisiesDpgf.test.ts` → **6/6**
- `node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts` → **7/7**
- Non-régression ciblée (src/lib/bim/*, studio3d/bim/*, selectionLots, bim10Visionneuse, finance/bilan/*) → **138/138**
- **Suite `npm test` complète** (203 fichiers, lancés par paquets faute de temps d'appel suffisant dans la VM) :
  **1 484 réussis, 0 échec, 7 ignorés**.
- Typage `tsc --strict` (configuration de l'app + `vite/client`) sur `EcranBimCout.tsx`, `TableauDpgf.tsx`,
  `dpgfPresentation.ts`, `saisiesDpgf.ts`, `dpgf.ts` et les deux fichiers de test → **0 erreur**.
- Aucun test existant modifié.

Ce que prouvent les tests : une ligne à renseigner s'affiche « à renseigner » (prix, quantité, montant), jamais 0, avec
cases de prix / quantité / unité ; une ligne chiffrée par le modèle n'a AUCUNE case ; quantité « 1 000 m² » + « mesurée
sur la maquette », prix « 300,00 € / m² » + « grille de référence Mimmoza » + source ; totaux « (partiel) » puis complets
après saisie (645 000 / 19 350 / 664 350 / 132 870 / 797 220 €, calculés à la main) ; saisie datée qui prime sur la date
générale ; refus (négatif, nul, texte, trop grand, unité inconnue, quantité mesurée, unité du métré, ligne chiffrée,
date illisible) ; vider une case → la ligne redevient à renseigner ; stockage aller-retour et données abîmées écartées ;
saisies orphelines non appliquées et dites ; visionneuse (`tableauLots` / `bandeauSelection` réels) : lot 17 non
renseigné → `null` et « non chiffré », complété → 45 000 € ; jamais le mot « conforme » dans le rendu.

Non testé ici : le rendu complet d'`EcranBimCout` (il dépend des magasins du chat et de Supabase) et l'interaction au
clavier dans un vrai navigateur → à vérifier à l'écran (§ 5).

## 5. Vérifier sous Windows (PowerShell)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 c2-bim-chiffrage-2
git diff --stat c2-bim-chiffrage-1 c2-bim-chiffrage-2

# Tests du lot dans une copie temporaire (le dossier du dépôt n'est pas touché)
git archive --format=zip -o $env:TEMP\c2bim2.zip c2-bim-chiffrage-2
Expand-Archive -Force $env:TEMP\c2bim2.zip $env:TEMP\c2bim2
cd $env:TEMP\c2bim2
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/lib/bim/saisiesDpgf.test.ts src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts src/lib/bim/dpgf.test.ts src/lib/bim/dpgfBilan.test.ts
npm test
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir $env:TEMP\c2bim2\node_modules
Remove-Item -Recurse -Force $env:TEMP\c2bim2, $env:TEMP\c2bim2.zip

# Voir l'écran : worktree temporaire, puis retrait
git worktree add $env:TEMP\wt-c2bim2 c2-bim-chiffrage-2
cd $env:TEMP\wt-c2bim2
Copy-Item C:\Users\maigr\Dev\mimmoza-front-v2\.env* . -ErrorAction SilentlyContinue
cmd /c mklink /J node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
npm run dev
# → ouvrir l'URL affichée, une conversation avec un projet 3D chiffré, Espace 3D → étape « BIM & coût des travaux »,
#   bloc « DPGF détaillée » sous le tableau par corps d'état.
# Après Ctrl+C :
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir $env:TEMP\wt-c2bim2\node_modules
git worktree remove --force $env:TEMP\wt-c2bim2
```
(`rmdir` sur la jonction retire seulement le lien, pas le node_modules d'origine.)

## 6. Reste à faire
1. **Branchement du chat (copilot-chat, fichiers d'un autre agent — NON modifiés, décrit seulement)** : le front calcule
   `programmeAvecDpgf(entrees, dpgf)` (ou `lotsTravauxDepuisDpgf(dpgf)` + `sourceDpgf(dpgf)` + `dpgf.aleas.taux`)
   depuis la MÊME DPGF que l'écran (`dpgfAvecSaisies(chiffrage, { grille, saisies })`, saisies lues par
   `lireSaisiesDpgf`) et l'ajoute au contexte de la requête du chat ; côté fonction, dans
   `supabase/functions/copilot-chat/agent/projet-contexte.ts` (appel `bilanProgramme`) et
   `supabase/functions/_shared/finance/chatBilan.ts`, passer `travauxParLot` et `taux.aleasPct` **du contexte** (jamais
   de l'entrée d'outil du modèle), `provenances.travauxParLot = 'outil'`. La carte du chat peut alors dire « n ligne(s)
   à renseigner dans la DPGF : total partiel » et proposer « Ouvrir la DPGF » (`demanderOuvertureBim(…, 'maquette')`).
2. **Studio** : transmettre le `Quantitatif` avec le chiffrage (même empreinte) pour que les lignes sans prix arrivent
   avec leur quantité et leur unité mesurées (aujourd'hui l'utilisateur doit saisir quantité ET unité) ; porter les
   lignes « prix à renseigner » dans les onglets de lot de la DPGF Excel du Studio.
3. Nom du projet dans le fichier CSV (aujourd'hui « dpgf-projet-AAAA-MM-JJ.csv ») : à brancher quand le nom du projet est
   disponible dans l'écran.
4. Les saisies restent dans le navigateur (pas de partage entre postes) — un stockage serveur demanderait une table :
   hors de ce lot, à décider.

## 7. Récapitulatif pour Codex
```
Projet Mimmoza (site mimmoza-front-v2). Branche c2-bim-chiffrage-2 créée depuis c2-bim-chiffrage-1 (d292f686).
Objet : écran DPGF dans « BIM & coût des travaux » (Espace 3D) — tableau, saisie des lignes à renseigner, CSV,
visionneuse alimentée par la DPGF. Règle : jamais de prix inventé ; une ligne sans prix reste « à renseigner »
(prix/montant null, affiché « à renseigner », jamais 0) ; total dit « partiel » tant qu'il en reste ; jamais « conforme ».

Nouveaux fichiers :
- src/lib/bim/saisiesDpgf.ts (pur) : cleSaisiesDpgf(id) = 'mimmoza.bim.saisies-dpgf.v1.<architectureId>' (localStorage,
  comme « Vos prix ») ; lireSaisiesDpgf / ecrireSaisiesDpgf ; lireNombreFr ; ligneSaisissable(ligne, saisies) ;
  saisirDpgf(saisies, ligne, 'prix'|'quantite'|'unite', texte, 'AAAA-MM-JJ') → { ok, saisies } | { ok:false, erreur }
  (refus en français : illisible, négatif, nul, trop grand, quantité mesurée, unité du métré/inconnue, ligne déjà
  chiffrée → « Vos prix ») ; dpgfAvecSaisies(chiffrage, { grille, saisies }) → { dpgf, orphelines } (n'applique que les
  saisies visant une ligne à renseigner du chiffrage courant).
- src/spaces/copilot/studio3d/bim/dpgfPresentation.ts (pur) : vueLigneDpgf, vueLotDpgf, vueTotauxDpgf (alertePartiel),
  selectionDpgf(dpgf, lots) (texte de sélection maquette + « total partiel »), nomFichierDpgf, dateDuJour, eur2.
- src/spaces/copilot/studio3d/bim/TableauDpgf.tsx : <TableauDpgf dpgf saisies orphelines onSaisir onTelecharger onVoirLot/>
  (lots en <details>, cases sur les lignes à renseigner, refus affiché par ligne, totaux, bouton CSV).
- Tests : src/lib/bim/saisiesDpgf.test.ts (6), src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts (7, rendu
  react-dom/server + selectionLots réel).
Fichiers modifiés :
- src/lib/bim/dpgf.ts : SaisieDpgf.le?: string (date propre à la saisie, prime sur saisiesLe) — additif.
- src/spaces/copilot/studio3d/bim/EcranBimCout.tsx : calcule la DPGF (dpgfAvecSaisies + grille publiée), saisies
  gardées par modèle dans localStorage, <TableauDpgf> sous le tableau par lot, téléchargement CSV (dpgfEnCsv),
  MaquetteBim reçoit chiffragePourMaquette(dpgf, chiffrage), ligne de sélection = selectionDpgf.
- src/spaces/copilot/studio3d/bim/Bim.css : classes .mzbim__dpgf* ajoutées.
Tests : node --test src/lib/bim/saisiesDpgf.test.ts → 6/6 ; node --import ./scripts/crochets-tests.mjs --test
src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts → 7/7 ; npm test complet → 1 484 réussis, 0 échec, 7 ignorés.
Aucun test existant modifié, aucune migration, aucune table, rien dans copilot-chat.
À faire : (1) chat : le front envoie travauxParLot/aléas de la MÊME DPGF (dpgfAvecSaisies) dans le contexte ;
copilot-chat/agent/projet-contexte.ts et _shared/finance/chatBilan.ts les passent à bilanProgramme depuis le contexte,
jamais depuis l'entrée du modèle ; (2) Studio : envoyer le Quantitatif avec le chiffrage ; (3) nom du projet dans le
nom du fichier CSV. Pas de push, pas de déploiement.
```
