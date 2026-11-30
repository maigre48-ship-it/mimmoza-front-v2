# BIM-05 — Visionneuse IFC dans le site (journal, 29/11/2026)

Dans Mimmoza, l'utilisateur ouvre la maquette BIM de son projet SANS logiciel extérieur : vue 3D, arborescence,
propriétés / quantités / classifications de l'élément choisi, lignes du chiffrage qui en viennent, et — demande
prioritaire d'Albé — **les lots cochés en surbrillance avec leur montant**. Elle ouvre aussi tout IFC déposé
(maquette d'un architecte, IFC 2x3 / 4 / 4.3).

## Fichiers (tous NOUVEAUX, dossier `src/spaces/copilot/studio3d/visionneuseIfc/`)
| Fichier | Rôle |
|---|---|
| `index.ts` | **point d'entrée** : `VisionneuseIfcParesseuse` (React.lazy) + types `VisionneuseIfcProps`, `SourceIfc` |
| `VisionneuseIfc.tsx` / `.css` | composant (carte blanche, accent violet) |
| `chargeur.ts` | source (URL / fichier / octets) → contrôle → web-ifc à la demande → structure + géométrie ; jamais d'exception vers l'écran |
| `diagnostic.ts` | refus motivés AVANT lecture : vide, non IFC, .ifczip, ifcXML, schéma non pris en charge, > 250 Mo |
| `lectureIfc.ts` | web-ifc (injecté) → `MaquetteIfc` : arborescence spatiale + décompositions, Pset_*/Qto_* (hérités du type), classifications, matériaux, unités |
| `maquette.ts` | pur : arborescence groupée par classe, lot (avec provenance), Uniformat, liens élément ↔ lignes, résumé, filtres, éléments supposés |
| `selectionLots.ts` | pur : tableau des 19 lots (montant, part, éléments 3D, sans 3D), surbrillance, bandeau de sélection |
| `geometrie.ts` | pur : maillages par élément, regroupés PAR COULEUR, visibilité par tampon d'indices, face → élément, bornes, mesure |
| `moteur3d.ts` | three.js rendu À LA DEMANDE (aucune boucle), coupe, surlignage, mesure, capture, `detruire()` libère tout |
| `*.test.ts`, `essaiIfc.aide.test.ts`, `__fixtures__/` | tests `node --test` ; IFC réels exportés par le Studio (gzip) |

## Mode d'emploi pour BIM-04 (bouton « Ouvrir la maquette BIM »)
```tsx
import { Suspense, useState } from 'react';
import { VisionneuseIfcParesseuse } from '../../copilot/studio3d/visionneuseIfc'; // chemin relatif depuis votre fichier

<Suspense fallback={null}>
  <VisionneuseIfcParesseuse
    source={{ octets }}            // ou { url: urlSignee, nom: 'projet.ifc' } ou { fichier: file }
    chiffrage={chiffrage}          // Chiffrage du contrat (facultatif) : montants, liens lignes
    lotsInitiaux={['03']}          // lots cochés à l'ouverture (facultatif), ex. clic sur « Gros œuvre »
    onFermer={() => setOuvert(false)}  // facultatif : bouton ✕
    titre="Maquette BIM"           // facultatif
  />
</Suspense>
```
- `source` change → la maquette est relue. Le composant ne lève jamais d'erreur : refus affiché dans la carte.
- three, lucide et web-ifc ne sont téléchargés qu'à l'ouverture (morceaux séparés, vérifié par construction Vite).
- Lien élément ↔ ligne : `Pset_Mimmoza.LigneQuantitatif` (ids séparés par « ; ») ET, en retour, `LigneQuantitatif.elements`
  comparé à `Pset_Mimmoza.SourceId`, `GlobalId` et `Tag`. Ids cités absents du chiffrage = signalés (« autre version ? »).

## Dépendance à installer (NON installée par ce lot)
web-ifc 0.0.77 (même version que le Studio, MPL-2.0). Dans PowerShell :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2; npm i web-ifc@0.0.77
```
Repérage par `import.meta.glob('/node_modules/web-ifc/…', { exhaustive: true })` : **sans** le paquet le site se construit et la
visionneuse affiche « lecteur IFC pas encore installé » avec cette commande ; **avec**, le module et `web-ifc.wasm` sont servis
localement par Vite, fil unique (pas d'en-têtes COOP/COEP). Vérifié : construction Vite jetable avec et sans le paquet.

## Lots de travaux (demande prioritaire)
- Panneau « Lots de travaux » : les 19 lots du contrat, case à cocher (multi), couleur, montant HT (`Chiffrage.lots`), part du
  total, nombre d'éléments 3D « dont N supposés » ; « sans représentation 3D » si aucun élément ; « non chiffré » si le chiffrage
  ne le porte pas ; ligne « Non classé » (éléments sans lot, comptés). Boutons Tous / Aucun ; bascule « Autres en fantôme » / « Isoler ».
- Lots cochés en couleur ; le reste en gris translucide (fantôme) ou masqué (isoler).
- Bandeau au-dessus de la vue : total HT des lots cochés, TTC (HT × (1+TVA), hors aléas, dit), part du total, € HT/m² SDP au prorata
  de `ratios.parM2SDP`, « estimation ±x % », lots sans 3D (« montant seul ») et non chiffrés listés.
- Lot d'un élément, par priorité : classification « Lots de travaux Mimmoza » (BIM-03) → `Pset_Mimmoza.Lot` → 2 premiers caractères
  de `LigneQuantitatif` → ligne du chiffrage qui cite l'élément → classe IFC (mur/dalle → 03, toiture → 04, fenêtre / porte ext. → 07,
  garde-corps → 08, revêtements 09/11, semelle → 02, sanitaires → 14…) affichée « déduit de la classe IFC (indicatif) ».
- Éléments `Pset_Mimmoza.Origine = derive/suppose` ou `StatutReseau` « à confirmer » : comptés « supposés », bandeau ambre avec l'hypothèse.

## Compléments BIM-06 (éléments dérivés des lots sans 3D)
- Correspondance par défaut complétée : IfcFan, IfcUnitaryEquipment, IfcBoiler → 15 ; IfcElectricDistributionBoard → 16 ;
  IfcDistributionChamberElement → 01 (en plus de sanitaires/tuyaux 14, CVC 15, électricité 16, IfcTransportElement 17,
  IfcGeographicElement 18). La classification BIM-03/BIM-06 reste prioritaire (ex. tuyau enterré classé 01, proxy de chantier 00).
- `Pset_Mimmoza.Origine = derive|suppose`, ou `Statut` / `StatutReseau` « à confirmer » → fiche « **Supposé, à confirmer** » +
  hypothèse ; compté dans « dont N supposés » du lot.
- Groupes lus (IfcRelAssignsToGroup → `ObjetIfc.groupes`) ; groupe dont le nom contient « chantier » = **phase chantier** :
  masquée par défaut, bouton « Phase chantier » dans la barre d'outils (n'apparaît que si la maquette en a) ; cocher le lot 00
  (ou `lotsInitiaux` contenant '00') l'affiche.
- « Lot sans représentation 3D » n'est affiché que pour un lot coché sans AUCUN élément dans la maquette (calcul sur tous les
  éléments, phase chantier comprise) : il disparaît dès que BIM-06 fournit des éléments, il reste pour un IFC qui n'en a pas.

## Autres fonctions
Arborescence (projet → site → bâtiment → niveaux triés par élévation → éléments groupés « Murs (24) », bouton « Isoler » au survol,
« Non rattachés » à part) ; filtre de niveau ; masquer par classe (espaces masqués par défaut) ; coupe horizontale (curseur) ;
couleurs par lot sans sélection ; clic → propriétés, quantités, lot + provenance, Uniformat, montant du lot, lignes (quantité × PU =
montant, mesurée/estimée), classifications, matériaux ; Masquer / Isoler / Recentrer ; mesure 2 points (totale, horizontale,
verticale) ; capture PNG ; dépôt d'un .ifc sur la carte ou bouton « Ouvrir un IFC » ; sans WebGL : arbre et propriétés seuls.

## Tests exécutés (29/11)
`node --test src/spaces/copilot/studio3d/visionneuseIfc/*.test.ts` → **24/24** (dont 2 tests BIM-06) (web-ifc pris dans `../mimmozia-studio/node_modules`,
ou `WEB_IFC_DIR`, ou celui du site une fois installé ; sinon les 4 tests de lecture réelle sont SAUTÉS, dit à l'écran).
- lecture réelle de l'IFC 4 du Studio (360 objets, 353 éléments maillés, 3 niveaux) et de l'IFC **après BIM-03** (294 éléments,
  tous classés, 4 semelles « derive » en lot 02, mur relié aux lignes 03 et 06, surbrillance 02+00 = 60 000 € dont 00 sans 3D) ;
- maillage par lots = StreamAllMeshes (+ volumes d'espaces) ; diagnostic ; arborescence ; provenances ; liens ; résumé ; filtres ;
  tableau / surbrillance / bandeau ; géométrie pure.
- `tsc` ciblé (tsconfig temporaire) : 0 erreur (après BIM-06) ; `eslint` du dossier : 0 problème AVANT les ajouts BIM-06 — relance
  impossible ensuite (conteneur coupé à ~85 s) : à relancer : `npx eslint src/spaces/copilot/studio3d/visionneuseIfc/`.
- `npm test` complet : ne finit pas en 170 s ici (176 fichiers) ; échecs vus dans des fichiers d'autres lots (`src/lib/revue`,
  `vente`, `visiteInteractive`, `vis71StyleFacade`), aucun dans ce dossier.

## Limites
- Lecture dans le fil principal : l'analyse STEP (OpenModel) fige l'onglet le temps de l'analyse (≈ 60 ms pour 0,9 Mo ; quelques
  secondes au-delà de 50 Mo) ; la géométrie est ensuite construite par lots de 250 avec progression. Web Worker : chantier suivant
  (le format « iife » des workers Vite par défaut interdit l'import paresseux de web-ifc).
- Éléments maillés = ceux rattachés à la structure (contenance / décomposition) ; un élément rattaché à rien n'apparaît pas en 3D.
- Couleurs : l'IFC du Studio n'a pas de styles → couleurs par classe ; les styles d'un IFC d'architecte sont respectés.
- Pas d'arêtes dessinées (performance) ; IfcSpace masqués par défaut ; arbre limité à 200 enfants par nœud (« … et N autres »).
- Mesure et coupe en mètres (géométrie web-ifc en mètres) : à confirmer sur une maquette en millimètres.
- Pas vu à l'écran par l'agent (aucun navigateur) : rien d'affiché n'est déclaré vérifié visuellement.

## À regarder à l'écran (Albé), après `npm i web-ifc@0.0.77` puis `npm run dev`, une fois le bouton branché par BIM-04
1. Ouverture : barre violette « Lecture du fichier… / Construction de la géométrie… x % », puis la maquette cadrée en 3/4.
2. Cocher « 03 Gros œuvre » : murs/dalles colorés, le reste gris translucide ; bandeau = montant HT, TTC, % du total, €/m² SDP, ±.
3. Cocher « 00 Installation de chantier » : montant ajouté, bandeau « sans représentation 3D (montant seul) : 00 ».
4. « Isoler » : les autres éléments disparaissent ; « Autres en fantôme » les remet.
5. Clic sur un mur : à droite lot + provenance, Uniformat, montant du lot, lignes (quantité × PU = montant), Qto ouverts.
6. Semelle (lot 02) : bandeau ambre « dérivé d'une règle (supposé) » + hypothèse.
7. Coupe : le curseur tranche le bâtiment ; Mesurer : 2 clics → distance ; Capture : téléchargement d'un PNG.
8. Déposer un fichier .pdf sur la carte : refus en clair, pas de page d'erreur. Vérifier que la vue ne consomme rien au repos
   (rien ne bouge → aucune image dessinée).

## Récapitulatif pour Codex
```
BIM-05 (Mimmoza, dépôt mimmoza-front-v2) — Visionneuse IFC dans le site. Fichiers nouveaux uniquement, sous
src/spaces/copilot/studio3d/visionneuseIfc/ (+ docs/bim/BIM-05-journal.md). Point d'entrée : index.ts exporte
VisionneuseIfcParesseuse (React.lazy) ; props { source: {url,nom?}|{fichier: File}|{octets: Uint8Array, nom?},
chiffrage?: Chiffrage (src/lib/bim/contratChiffrage.ts), lotsInitiaux?: CodeLot[], onFermer?, titre? } ; à placer dans
<Suspense>. Dépendance À INSTALLER : npm i web-ifc@0.0.77 (repérée par import.meta.glob : sans elle, le build passe et la
visionneuse affiche la commande). Logique pure testée (node --test, 22 tests) : diagnostic.ts (refus motivés), lectureIfc.ts
(web-ifc injecté → MaquetteIfc), maquette.ts (arborescence, lot + provenance : classification « Lots de travaux Mimmoza » >
Pset_Mimmoza.Lot > LigneQuantitatif > chiffrage > classe IFC indicative ; liens Pset_Mimmoza.LigneQuantitatif « ; » ↔
LigneQuantitatif.elements), selectionLots.ts (19 lots, montants, surbrillance, bandeau HT/TTC/part/€m² SDP/±, lots sans 3D,
non classés), geometrie.ts (regroupement par couleur, visibilité par indices). moteur3d.ts : three.js rendu à la demande.
BIM-06 : classes CVC/électricité/VRD rangées par défaut, éléments dérivés « Supposé, à confirmer », groupe « phase chantier »
masqué par défaut (bouton « Phase chantier », affiché quand on coche le lot 00). Limites : lecture dans le fil principal (pas de Web Worker), éléments non rattachés non maillés. Non vérifié visuellement.
```
