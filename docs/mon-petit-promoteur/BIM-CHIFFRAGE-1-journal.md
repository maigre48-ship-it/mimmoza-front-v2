# BIM-CHIFFRAGE-1 — DPGF complète « prix à renseigner » + liaison au bilan du tchat (03/12/2026)

Branche : `c2-bim-chiffrage-1` (site, depuis `mpp-integration-5` c1f5803f). Studio : **rien modifié** (lecture seule).
Copie de travail : `/tmp/c2-bim/front` dans la VM (le disque `/sessions` de la VM était plein à 100 % : impossible d'y
créer `$HOME/work/c2-bim`, le travail s'est fait sous `/tmp/c2-bim`, hors de tout dépôt et hors du dossier monté).

## 1. État des lieux (avant ce lot)

### Studio (`mimmozia-studio`, branche mpp-integration-5, lu par `git archive`)
| Sujet | Existe | Où |
|---|---|---|
| Corps d'état | 19 lots (00 installation de chantier → 18 espaces verts) | `src/core/bim/chiffrage/contrat.ts` (contrat BIM-00, copie identique côté site) |
| Métré / quantitatif par ouvrage | Oui (BIM-01), quantité SOURCÉE (mesure / estime / saisi) et règle dite | `src/core/bim/quantitatif/**`, `metreV2.ts` |
| Prix unitaires | Grille de référence Mimmoza datée 2026-11, fourchettes, source texte par ouvrage (BIM-02/11) ; ratios par lot ; coefficients régionaux ; actualisation BT01 ; prix utilisateur (CSV) | `src/core/bim/prix/**` |
| Chiffrage | `chiffrer()` pur, niveaux « lot » (±15 %) et « dpgf » (±5-10 %), centimes, aléas à part, TVA ; ligne sans prix → `nonChiffre` (jamais 0) | `src/core/bim/chiffrage/chiffrer.ts` |
| DPGF Excel | Oui, un onglet par lot ; les ouvrages non chiffrés ne figurent QUE dans l'onglet « Hypothèses » (texte), pas comme lignes de DPGF | `src/core/bim/chiffrage/excel.ts` |
| IFC | IFC 4 enrichi : entités, Qto_/Pset_, structure, lots techniques, `Pset_Mimmoza.LigneQuantitatif` (élément ↔ ligne ↔ lot) | `src/core/bim/ifc4/**` (BIM-03/07) |

### Site (`mimmoza-front-v2`)
| Sujet | Existe | Où |
|---|---|---|
| Lecture sans confiance du chiffrage, canal Studio → site | Oui | `src/lib/bim/lectureChiffrage.ts`, `canalChiffrage.ts` |
| Chiffrage → bilan de la page Bilan | Oui (BIM-04) | `src/lib/bim/chiffrageVersBilan.ts` |
| Chiffrage → bilan « à rebours » du chat (ratio €/m² du modèle) | Oui | `src/spaces/copilot/agent/rapport/chiffrageBilanChat.ts`, `travauxLotsExcel.ts` |
| Moteur unique du bilan, base `chiffrage` et `lots` (VRD / extérieurs neutralisés si lot 01 / 18 chiffré) | Oui | `supabase/functions/_shared/finance/bilan/moteur.ts` |
| Bilan « programme » du tchat (BILAN-2) | Oui, mais travaux = **montant ou €/m² SDP seulement** : aucune entrée pour la DPGF de la maquette | `supabase/functions/_shared/finance/bilan/programme.ts` |
| Visionneuse IFC, lots en surbrillance avec montant | Oui (BIM-05/16) | `src/spaces/copilot/studio3d/visionneuseIfc/selectionLots.ts` |
| Éditeur « Mes prix », grille publiée par le Studio | Oui (BIM-10) | `src/lib/bim/prixUtilisateurBim.ts`, `EditeurPrixBim.tsx` |
| Écran BIM & coût des travaux | Oui | `src/spaces/copilot/studio3d/bim/EcranBimCout.tsx` |

### Ce qui manquait
1. **DPGF côté site** : le site ne reçoit que des totaux / lignes chiffrées ; aucun objet « DPGF » (n° d'article, lot,
   ouvrage, unité, quantité, PU, montant, source du prix) et **aucune ligne « prix à renseigner »** : un ouvrage sans prix
   n'apparaît qu'en texte (« non chiffré »), sans quantité ni moyen de le compléter. Le total est sous-estimé sans que la
   DPGF le montre ligne par ligne.
2. **Saisie d'un prix manquant** par l'utilisateur (avec trace « saisi le … ») : n'existe que pour un ouvrage de la
   grille, via le Studio.
3. **Bilan du tchat (moteur unique, mode programme)** : ne peut pas prendre le poste travaux de la DPGF par lot
   (seulement un montant global — qui recompterait VRD et extérieurs — ou un ratio).
4. Montants de la visionneuse : ceux du chiffrage du Studio uniquement (pas les lignes complétées par l'utilisateur).
5. Quantitatif non transmis au site par le canal (seul le chiffrage l'est) — hors de ce lot (Studio).

## 2. Lot choisi et pourquoi
**DPGF complète + liaison au bilan du tchat**, parce que c'est le maillon qui relie le chiffrage existant (Studio, mûr)
au chiffre que voit l'utilisateur dans le bilan, et qu'il applique la règle « jamais de prix inventé » ligne par ligne :
- `construireDpgf` (pur) : DPGF par corps d'état, chaque prix avec une **source traçable** (grille Mimmoza datée + source
  documentée de la grille publiée, ratio du lot, prix de l'utilisateur) ; ouvrages non chiffrés en lignes **« prix à
  renseigner »** (quantité du quantitatif si fourni) ou **« quantité et prix à renseigner »** — prix et montant `null`,
  jamais 0 ; saisies de l'utilisateur seulement sur ces lignes (provenance « utilisateur », datée) ; total dit PARTIEL ;
- export CSV (Excel français) de la DPGF ;
- `programmeAvecDpgf` + entrée additive `travauxParLot` du bilan programme : le poste travaux du bilan vient de la DPGF
  par lot ; le moteur unique neutralise VRD / extérieurs couverts ; aléas au taux de la DPGF ; un autre coût des travaux
  est retiré et c'est dit ;
- `chiffragePourMaquette` : montants de la DPGF (saisies comprises) au format du contrat, pour la surbrillance des lots
  de la visionneuse sans la modifier.
Le code calcule ; l'IA n'aura qu'à transmettre (branchement décrit au § 6).

## 3. Fichiers

### Nouveaux (site)
| Fichier | Rôle |
|---|---|
| `src/lib/bim/dpgf.ts` | `construireDpgf`, `lignesARenseigner`, `chiffragePourMaquette`, libellés français |
| `src/lib/bim/dpgfCsv.ts` | `dpgfEnCsv` (BOM, « ; », virgule, cellules vides pour les prix à renseigner, garde anti-formule), `nombreCsv`, `celluleCsv` |
| `src/lib/bim/dpgfVersBilan.ts` | `lotsTravauxDepuisDpgf`, `baseTravauxDepuisDpgf`, `programmeAvecDpgf`, `sourceDpgf` |
| `src/lib/bim/dpgf.test.ts` | 13 tests |
| `src/lib/bim/dpgfBilan.test.ts` | 5 tests (bilan programme et moteur unique réels, sans simulation) |
| `docs/mon-petit-promoteur/BIM-CHIFFRAGE-1-journal.md` | ce journal |

### Modifié (site) : `supabase/functions/_shared/finance/bilan/programme.ts` (ajout ADDITIF ; sans `travauxParLot`, comportement identique)

AVANT (import) :
```ts
import type { Ajustements, EntreesBilan, RecetteLot, ResultatBilanUnique } from './types.ts';
```
APRÈS :
```ts
import type { Ajustements, EntreesBilan, LotTravaux, RecetteLot, ResultatBilanUnique } from './types.ts';
```

AVANT (`EntreesProgramme`) :
```ts
  readonly coutTravauxEurM2Sdp?: number;
  readonly travauxEur?: number;
  readonly taxeAmenagement?: { … };
```
APRÈS :
```ts
  readonly coutTravauxEurM2Sdp?: number;
  readonly travauxEur?: number;
  /** C2-BIM : travaux par corps d'état tirés de la DPGF de la maquette (src/lib/bim/dpgfVersBilan.ts) — prioritaire. */
  readonly travauxParLot?: { readonly lots: readonly LotTravaux[]; readonly source: string };
  readonly taxeAmenagement?: { … };
```

AVANT (`entreesDepuisProgramme`, § Travaux) :
```ts
  let base: EntreesBilan['construction']['base'];
  if (fini(p.travauxEur) && p.travauxEur > 0) { base = { mode: 'montant', montantHT: p.travauxEur, libelle: 'Travaux (montant)' }; fournie('travauxEur', 'Travaux (montant HT)', p.travauxEur, '€ HT'); }
  else if (fini(p.coutTravauxEurM2Sdp) && …
```
APRÈS :
```ts
  let base: EntreesBilan['construction']['base'];
  const lotsDpgf = (p.travauxParLot?.lots ?? []).filter((l) => fini(l.montantHT) && l.montantHT > 0);
  if (lotsDpgf.length) {
    base = { mode: 'lots', lots: lotsDpgf };
    hyps.push({ cle: 'travauxParLot', libelle: 'Travaux par corps d’état (DPGF)', valeur: euro(lotsDpgf.reduce((s, l) => s + l.montantHT, 0)), unite: '€ HT', provenance: prov('travauxParLot'), source: p.travauxParLot?.source || src('travauxParLot') });
    if ((fini(p.travauxEur) && p.travauxEur > 0) || (fini(p.coutTravauxEurM2Sdp) && p.coutTravauxEurM2Sdp > 0)) avertissements.push('Coût des travaux donné en plus de la DPGF : la DPGF fait foi, l’autre valeur n’est pas comptée');
  } else if (fini(p.travauxEur) && p.travauxEur > 0) { base = { mode: 'montant', montantHT: p.travauxEur, libelle: 'Travaux (montant)' }; fournie('travauxEur', 'Travaux (montant HT)', p.travauxEur, '€ HT'); }
  else if (fini(p.coutTravauxEurM2Sdp) && …
```

Aucun test existant modifié. Aucun fichier interdit touché (copilot-chat, import-plans, relire-plan, _shared/plans,
_shared/mission-carte, rendu/export, pieces-jointes, CopilotMessage, config.toml, rendus d'images). Aucune migration.

## 4. Tests (VM Linux, Node 22.23, `node --test` natif, copie `/tmp/c2-bim/front`)
- `node --experimental-transform-types --no-warnings --test src/lib/bim/dpgf.test.ts` → **13/13**
- `… --test src/lib/bim/dpgfBilan.test.ts` → **5/5**
- Non-régression : `… --test supabase/functions/_shared/finance/bilan/*.test.ts supabase/functions/_shared/finance/*.test.ts src/lib/bim/*.test.ts src/spaces/copilot/studio3d/visionneuseIfc/selectionLots.test.ts` → **152/152**
- `npm test` complet : 1 311 réussis, 27 échecs, 15 ignorés — les 27 échecs viennent tous de l'absence de `node_modules`
  dans la copie de la VM (`Cannot find module 'esbuild'`, paquets `zustand`, `exceljs` introuvables) et touchent des
  fichiers sans lien avec ce lot ; à relancer sous Windows (commande ci-dessous).
- Typage : `tsc --strict --verbatimModuleSyntax --erasableSyntaxOnly` sur les 3 modules et `programme.ts` → 0 erreur.

Ce que prouvent les tests : totaux en centimes (600 000 / 18 000 / 741 600 € ; avec saisies 631 026 / 18 930,78 /
779 948,14 €, calculés à la main dans le test) ; aucune ligne sans saisie n'a de prix ni de montant ; chaque ligne a une
source ; saisies refusées (négatif, NaN, ligne déjà chiffrée, ligne inconnue, quantité mesurée, unité contraire) sans
effet et DITES ; incohérence chiffrage signalée ; niveau « lot » sans SDP → 19 lots à renseigner, total 0 ; CSV
(BOM, virgule, cellules vides, garde anti-formule) ; `chiffragePourMaquette` relu par `lireChiffrage` (totaux
cohérents) ; bilan programme : lots 01/03/06 = 80 000 / 400 000 / 120 000, VRD neutralisés (lot 01 chiffré),
extérieurs 18 000 (lot 18 absent), aléas 3 % = 18 000, MOE 60 000, travaux 636 000 et sensibilité +10 % = 699 600 ;
même résultat travaux qu'en base `chiffrage` du moteur.

## 5. Vérifier sous Windows (PowerShell)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git branch --list c2-bim-chiffrage-1
git log --oneline -2 c2-bim-chiffrage-1
git diff --stat mpp-integration-5 c2-bim-chiffrage-1
# Tests du lot, sans changer de branche ni toucher au dossier du dépôt (copie dans le dossier temporaire) :
git archive --format=zip -o $env:TEMP\c2bim.zip c2-bim-chiffrage-1
Expand-Archive -Force $env:TEMP\c2bim.zip $env:TEMP\c2bim
cd $env:TEMP\c2bim
node --experimental-transform-types --no-warnings --test src/lib/bim/dpgf.test.ts src/lib/bim/dpgfBilan.test.ts
node --experimental-transform-types --no-warnings --test supabase/functions/_shared/finance/bilan/programme.test.ts supabase/functions/_shared/finance/bilan/moteur.test.ts src/lib/bim/lectureChiffrage.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
# npm test complet : après fusion de la branche dans votre branche de travail (il a besoin de node_modules).
```

## 6. Reste à faire
1. **Branchement du tchat (fichiers d'un autre agent, NON modifiés)** : le serveur n'a pas le chiffrage (il est dans le
   navigateur, `canalChiffrage`). À faire : le front calcule `programmeAvecDpgf` (ou au moins `lotsTravauxDepuisDpgf` +
   `sourceDpgf` + taux d'aléas) depuis le chiffrage lu par `lireChiffrage`, et l'ajoute au contexte de la requête du chat ;
   dans `supabase/functions/copilot-chat/agent/projet-contexte.ts` (appel `bilanProgramme`, l. 367) et
   `supabase/functions/_shared/finance/chatBilan.ts` (l. 113), passer `travauxParLot` et `taux.aleasPct` du CONTEXTE
   (jamais de l'entrée d'outil du modèle) dans `EntreesProgramme`, avec `provenances.travauxParLot = 'outil'`. Le
   module `dpgf.ts` ne doit pas être importé par la fonction Edge (il est dans `src/`) : seules les données passent.
2. **Écran « BIM & coût des travaux »** (`EcranBimCout.tsx`) : tableau DPGF, champs de saisie sur les lignes à
   renseigner (brouillon par modèle, comme `cleMesPrix`), bouton « Télécharger la DPGF (CSV) », et passer
   `chiffragePourMaquette(dpgf, chiffrage)` à la visionneuse à la place du chiffrage brut.
3. **Studio** : transmettre le `Quantitatif` au site avec le chiffrage (canal, même empreinte de modèle) pour que les
   lignes sans prix arrivent avec leur quantité ; porter les lignes « prix à renseigner » dans les onglets de lot de la
   DPGF Excel (`excel.ts`), pas seulement dans « Hypothèses ».
4. IFC : rattachement élément ↔ lot déjà présent ; reste à exporter dans l'IFC le montant de lot (Pset de coût) et les
   lignes à renseigner.

## 7. Récapitulatif pour Codex
```
Projet Mimmoza (site mimmoza-front-v2), branche c2-bim-chiffrage-1 créée depuis mpp-integration-5 (c1f5803f).
Objet : DPGF complète côté site + poste « travaux » du bilan programme du tchat tiré de la DPGF.
Règle : jamais de prix inventé — une ligne sans prix reste « prix à renseigner » (prix et montant null), seule une
saisie de l'utilisateur la remplit (provenance « utilisateur », datée) ; chaque prix chiffré cite sa source.

Nouveaux fichiers :
- src/lib/bim/dpgf.ts : construireDpgf(chiffrage: Chiffrage, { quantitatif?, grille?, saisies?, saisiesLe? }) → Dpgf
  (lots → lignes : numero, id, lot, ouvrage, designation, unite, quantite, sourceQuantite, prixUnitaireHT|null,
  provenancePrix|null, sourcePrix, montantHT|null, statut 'chiffree'|'prix-a-renseigner'|'quantite-et-prix-a-renseigner',
  motif) ; totaux en centimes, aléas et TVA du chiffrage, complet/lignesARenseigner, avertissements ;
  lignesARenseigner(dpgf) ; chiffragePourMaquette(dpgf, chiffrage) → Chiffrage (montants DPGF pour selectionLots).
- src/lib/bim/dpgfCsv.ts : dpgfEnCsv(dpgf, { nom }) → CSV Excel FR (BOM, « ; », virgule, garde anti-formule).
- src/lib/bim/dpgfVersBilan.ts : lotsTravauxDepuisDpgf, baseTravauxDepuisDpgf ({ mode: 'lots' }), sourceDpgf,
  programmeAvecDpgf(entreesProgramme, dpgf) → { programme (travauxParLot + aléas DPGF ; travauxEur / coutTravauxEurM2Sdp
  retirés), applique, notes }.
- Tests : src/lib/bim/dpgf.test.ts (13), src/lib/bim/dpgfBilan.test.ts (5).
Fichier modifié (additif) : supabase/functions/_shared/finance/bilan/programme.ts — EntreesProgramme.travauxParLot
{ lots: LotTravaux[]; source } prioritaire → base moteur { mode: 'lots' } (VRD lot 01 / extérieurs lot 18 neutralisés par
le moteur), hypothèse « travauxParLot » sourcée, avertissement si un autre coût des travaux est aussi donné.
Tests : node --experimental-transform-types --no-warnings --test src/lib/bim/dpgf.test.ts src/lib/bim/dpgfBilan.test.ts
→ 18/18 ; non-régression finance/bilan + src/lib/bim + selectionLots → 152/152.
À faire ensuite : (1) le front ajoute travauxParLot/aléas au contexte du chat ; copilot-chat (projet-contexte.ts l. 367,
_shared/finance/chatBilan.ts l. 113) les passe à bilanProgramme depuis le contexte, jamais depuis l'entrée du modèle ;
(2) EcranBimCout.tsx : tableau DPGF, saisie des lignes à renseigner, téléchargement CSV, visionneuse alimentée par
chiffragePourMaquette ; (3) Studio : envoyer le Quantitatif avec le chiffrage, lignes « prix à renseigner » dans la DPGF
Excel. Pas de push, pas de déploiement, aucune migration.
```
