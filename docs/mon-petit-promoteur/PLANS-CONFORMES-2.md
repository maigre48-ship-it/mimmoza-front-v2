# PLANS-CONFORMES-2 — chambre accessible (variante économe) et escalier demi-tournant (19/12/2026)

Base : `mep-59` (61cd179f). Branche `plans-conformes-2`. Suite d'ESCALIER-1 (option A) et de PMR-ARTICLES-1 (chambre).
Périmètre : `src/lib/maquette3d/planPropose.ts` et ce qui en dépend pour le dessin (`modele.ts`, `scene.ts`,
`maquetteComplete.ts`), `src/lib/maquette3d-bim/ifcMaquette.ts` (escalier), `supabase/functions/_shared/plans/pmr/controlePmr.ts`.
Non touchés : copilot-chat, mise en page des plans (`_shared/plans`, `mission-plans-v1`, `plancheSvg.ts` : PLANS-ORIENTATION-1),
`quantitatifMaquette.ts`.

**Les deux variantes sont ÉTEINTES** (constantes de `planPropose.ts`) : sortie de la proposition identique au bit près
(testé : `deepEqual` avec l'option explicite), aucun test existant ni golden modifié.

| Interrupteur (constante, `planPropose.ts`) | Valeur livrée | Pour allumer |
|---|---|---|
| `VARIANTE_CHAMBRE_ACCESSIBLE` | `"aucune"` | `"econome"` |
| `VARIANTE_ESCALIER` | `"droit"` | `"demi_tournant"` |

Les tests (et un appelant) peuvent aussi passer `variantes: { chambre_accessible, escalier }` dans l'entrée de `proposerPlan`.

## A. Chambre accessible — variante ÉCONOME

### Règle

- Logements accessibles exigés (CCH R.162-4) : au moins 20 % et au moins un des logements concernés — ceux du
  rez-de-chaussée sans ascenseur exigé (jusqu'à R+2), tous au-delà (ascenseur exigé, CCH R.162-3).
- Le plan les **désigne** : un par bâtiment d'abord (A01, B01, C01, A02…), studios en dernier ; titre des pièces
  « Chambre 1 · A01 (T4, LLS, accessible PMR) », `logements[].accessible = true`, `bilan.logements_accessibles`, et un constat.
- Dans ceux-là seulement, la **chambre 1** (côté cage, près de l'entrée) passe à **3,00 m d'axe en axe = 2,85 × 4,20 m
  au nu intérieur** (≥ 2,80 × 4,10 m, arrêté du 24/12/2015 art. 13 et annexe 2 ; `chambreAccueilleLitEtCercle` vrai).
  Les autres chambres du logement se partagent le reste : **la largeur du logement ne change pas**.

### La trame n'est PAS cassée

La largeur d'un logement est déjà ≥ 2,90 m × nombre de chambres (`largeurMin`) : reprendre 0,10 m (T3) ou 0,05 m par
chambre (T4) sur les voisines suffit toujours (chambres voisines ≥ 2,80 m d'axe). Cages, refends, façades, dalles,
surfaces et chiffrage sont inchangés (testé). Prix : sur un T4 désigné, chambres 2,85 / 2,75 / 2,65 m au lieu de
2,75 / 2,80 / 2,70 m (toutes ≥ 11 m²) ; sur un T3, 2,85 / 2,60 m.

### Contrôle M10 (`controlePmr.ts`)

Si le plan désigne des logements accessibles, le point « chambre » ne vérifie **que ceux-là**, et il est non conforme
s'il y en a moins que le minimum (20 %, au moins un). Sans désignation (production actuelle) : règle d'avant, tous les
logements concernés — **sortie inchangée**. Le point « logements accessibles » cite les logements désignés.

### Tableau Ascain (12 logements, R+1, 3 cages ; interrupteur collectif complet éteint comme en production)

| | AVANT (mep-59) | Variante économe | Variante 3,00 (`LARGEUR_CHAMBRE_TRAVERSANT_M`) |
|---|---|---|---|
| Chambres (nu intérieur) | 2,70–2,80 × 4,20 (T2 : 4,20 × 4,25) | A01, B01 : chambre 1 **2,85 × 4,20** (leurs autres 2,75 / 2,65) ; 10 autres logements inchangés | 2,80–2,90 × 4,20 partout |
| Logements désignés accessibles | — | A01, B01 (2 = 20 % de 6 au rez) | — |
| SHAB | 855 m² | **855 m²** | 882 m² |
| Emprise | 605 m² | **605 m²** | 620 m² |
| SDP approchée | 1 093 m² | **1 093 m²** | 1 121 m² |
| Total HT | 1 599 341,19 € | **1 599 341,19 €** | 1 608 937,51 € (+9 596,32) |
| Total HT, collectif complet allumé | 1 655 720,28 € | 1 655 720,28 € | 1 665 852,82 € |
| M10 : points non conformes | 1 (chambre : A02, B02, C01) | **0** | 0 |

Collectif R+4 de 30 logements (cas des barèmes, ascenseur exigé) : économe = 6 logements désignés (A01…C02), total
3 662 495,37 € inchangé, M10 : chambre conforme, reste « ascenseur » (non dessiné, pré-existant).

Remarque honnête : A01 et B01 avaient déjà une chambre (la 2) de 2,80 m pile, le minimum ; la variante leur donne une
chambre principale de 2,85 m (0,05 m de marge).

## B. Escalier demi-tournant 8 + 8 (option A d'ESCALIER-1)

### Géométrie (dans la cage actuelle : 2,80 × 11,70 m utiles)

- 16 contremarches de 16,875 cm (inchangé), **deux volées de 8 et 8 marches**, giron 0,28 m → 2,24 m par volée ;
- volées de 1,20 m (1,00 m entre mains courantes), jour de 0,20 m → **2,60 m** de large (≤ 2,80 m) ;
- **palier intermédiaire de 1,20 m** (= largeur de volée) contre la façade arrière → bloc **2,60 × 3,44 m** au fond de la cage ;
- première volée côté bâtiment A de la cage, montant vers la façade arrière ; seconde volée côté B, redescendant vers
  l'avant ; arrivée à 8,26 m de la façade avant : **palier d'étage de toute la largeur (2,80 m)** devant, portes palières
  (6,55–7,45 m) dégagées (le point 2 d'ESCALIER-1 disparaît) ; trémie = toute l'emprise (le palier intermédiaire, à
  1,35 m, a besoin de l'échappée) ;
- **cage non agrandie : aucun logement ne change.**

### Une seule géométrie pour la 3D, l'IFC et M10 : `geometrieDemiTournant` (`modele.ts`, nouveau)

- champ nouveau `Escalier.palier_m` (profondeur du palier intermédiaire) : présent = convention « volées égales »
  (⌈n/2⌉ + ⌊n/2⌋ marches, palier au niveau de la dernière marche de la volée 1) ; absent = convention d'avant de la 3D
  pour les plans importés (palier = min(largeur, L ÷ 3), le palier compte pour une contremarche) — **inchangée** ;
- `lireMaquette` et `maquetteVersFichier` gardent `palier_m` (aller-retour testé).

### AVANT / APRÈS (blocs)

`planPropose.ts`, pose de l'escalier — AVANT : volée droite seulement (rez : dans le plan `plan-reconnu`, étages : dans
la maquette). APRÈS : si `demi_tournant`, un `Escalier` `{ forme: "demi_tournant", tournant: "droite", largeur_m: 1.2,
marches: 16, palier_m: 1.2 }` de 2,60 × 3,44 m par cage et par niveau, placé directement dans la maquette (le format
plan-reconnu ne décrit pas un demi-tournant d'un tenant) ; sinon le code d'avant, inchangé.

`planPropose.ts`, SDP approchée — AVANT : `− LARGEUR_VOLEE_M × LONGUEUR_VOLEE_M` (1,20 × 4,48) par étage et par cage.
APRÈS : `− 2,60 × 3,44` si demi-tournant, sinon inchangé.

`planPropose.ts`, constat — AVANT : « Escalier commun : volée droite de 16 marches… ». APRÈS (demi-tournant) :
« Escalier commun : demi-tournant, deux volées de 8 et 8 marches de 16,9 cm (≤ 17 cm), giron 28 cm (≥ 28 cm), 1,20 m de
large chacune (1 m entre mains courantes), jour de 0,20 m, palier intermédiaire de 1,20 m ; bloc de 2,60 × 3,44 m au fond
de la cage, palier d'étage de toute la largeur devant ; Blondel 2h + g = 61,75 cm. »

`ifcMaquette.ts` — AVANT : demi-tournant « exporté par son emprise seule » (plaque de 5 cm, `.NOTDEFINED.`).
APRÈS : 16 marches extrudées (rang × 16,875 cm) + le palier (1,20 × 2,60 m, à 1,35 m), `.HALF_TURN_STAIR.`.
Volée droite : inchangée.

`scene.ts` — AVANT : `construireDemi` pour tout demi-tournant. APRÈS : si `palier_m` est donné,
`construireDemiDessine` (blocs de `geometrieDemiTournant`) ; sinon `construireDemi`, inchangé.

`controlePmr.ts` — AVANT : tout escalier lu comme UNE volée droite (giron = grand côté ÷ marches ; passage = largeur du
hall − largeur de volée). APRÈS, pour un demi-tournant : giron = longueur de chaque volée ÷ ses marches (le plus court
des deux), hauteur = étage ÷ contremarches, largeur = largeur d'une volée, note sur le palier (≥ largeur de volée) ;
passage = palier d'étage devant (largeur du hall, longueur libre). Volée droite : inchangée.

### Tableau Ascain

| | AVANT (volée droite) | Demi-tournant |
|---|---|---|
| Escaliers | 3 volées droites 1,20 × 4,48 m | 3 demi-tournants 2,60 × 3,44 m, palier 1,20 m |
| SHAB / parties communes / emprise | 855 / 197 / 605 m² | **inchangés** |
| SDP approchée | 1 093 m² | **1 082 m²** (trémies plus larges) |
| **Total HT (production)** | 1 599 341,19 € | **1 599 341,19 € — inchangé** (volée chiffrée à l'unité, palier compris ; dalles sans trous dessinés) |
| Total HT, collectif complet allumé | 1 655 720,28 € | 1 655 481,11 € (−239,17 : main courante sur la plus grande dimension 3,44 m) |
| M10 escalier (hauteur, giron, largeur) | conformes | conformes (« ≈ 28 cm, volées de 2,24 m pour 8 et 8 marches, palier 1,20 m ») |
| M10 circulations communes | 1,60 m (passages latéraux de 0,80 m) | **2,80 m** (palier d'étage devant) |
| IFC | 3 `IfcStair` STRAIGHT_RUN, 48 marches | 3 `IfcStair` HALF_TURN, 48 marches + 3 paliers |

Collectif R+4 : SDP 2 708 → 2 666 m², total 3 662 495,37 € inchangé (allumé : 3 987 747,15 → 3 986 771,95 €).

Les deux variantes ensemble (Ascain) : SHAB 855, SDP 1 082, total 1 599 341,19 €, M10 0 point non conforme.

## Tests

- Nouveau : `src/lib/maquette3d/plansConformes2.test.ts` (13 tests : interrupteurs éteints = sortie identique ;
  économe Ascain et R+4, trame et chiffrage inchangés, M10 ; demi-tournant : géométrie, logements inchangés, total,
  M10, IFC + `controlerIfc`, aller-retour de la maquette, convention des plans importés).
- `npm test` : **2783 / 2767 / 0** échec, 16 ignorés (base 2770 / 2754 / 0 ; +13).
- Fonctions : `_shared/plans/pmr/*.test.ts`, `mission-plans-v1/*.test.ts`, `copilot-chat/agent/mission-m10-m19.test.ts` : 33/33.
- `npx tsc -b` : 0 erreur (relancé avec `--max-old-space-size=2600` après un arrêt pour manque de mémoire).
- `npx vite build` : **tué deux fois par manque de mémoire** (machine partagée), non abouti ; `tsc -b` passe sur tout `src/`.
- Aucun test existant ni golden modifié (pas de commit « À VALIDER PAR ALBÉ »).

## Fonctions et site

- `mission-plans-v1` (importe `planPropose.ts` et `controlePmr.ts`) : `copie 40 fichiers, 312673 octets` (305 015 à la base).
  Variantes éteintes : comportement identique ; à redéployer avec le site si une variante est allumée.
- `copilot-chat` : non touché, n'importe aucun des fichiers modifiés.

## Décisions pour Albé

1. Allumer la **chambre accessible économe** (`VARIANTE_CHAMBRE_ACCESSIBLE = "econome"`) : 0 € et 0 m², M10 Ascain
   0 point non conforme ; plans M08 : titres « (T4, LLS, accessible PMR) ». À comparer à la variante 3,00 (+27 m² SHAB,
   +9 596 € HT). Règle de choix des logements désignés (un par bâtiment, studios en dernier) à confirmer.
2. Allumer le **demi-tournant** (`VARIANTE_ESCALIER = "demi_tournant"`) : total inchangé, SDP −11 m² à Ascain ; les
   tests des barèmes (SDP 1 093 / 2 708 m², repère €/m² SDP) et `escalier1.test.ts` devront alors passer par un commit
   « À VALIDER PAR ALBÉ ».
3. Quantitatif (hors périmètre, `quantitatifMaquette.ts`) : main courante et signalisation sont comptées « par
   escalier » sur la plus grande dimension ; un demi-tournant a deux volées (rampant ≈ 2 × 2,62 m) — à revoir si le
   collectif complet est allumé.
4. Planches M08 (`plancheSvg.ts`, avec PLANS-ORIENTATION-1) : le demi-tournant y est dessiné comme un rectangle avec une
   ligne de foulée au milieu ; un symbole à deux volées reste à faire.
5. Constat (non corrigé, changerait l'IFC) : `logementDeLaPiece` (`ifcMaquette.ts`) ne lit pas la typologie des titres
   « (T4, LLS) » (ni « accessible PMR ») : les `IfcZone` des LLS n'ont pas de typologie.
