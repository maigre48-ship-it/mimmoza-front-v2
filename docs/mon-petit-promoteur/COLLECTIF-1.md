# COLLECTIF-1 — maison ou collectif dans le chiffrage de la maquette (17/12/2026)

Branche `collectif-1` sur `main` = `fe22092e` (MEP 53). Fichier principal : `src/lib/maquette3d-bim/quantitatifMaquette.ts`
(même code pour la vue BIM du site et pour la fonction Edge `mission-plans-v1`, M12a / M12b).

## Problème

La maquette proposée d'Ascain (12 logements, R+1, 64) était chiffrée comme une **maison** : la seule règle était
« pas de gaine d'ascenseur et au plus 3 niveaux → maison ». Conséquences : lot 03 en maçonnerie de blocs, escalier
bois, branchements d'une maison (8 000 €), semelles de maison, enduit + doublage intérieur.

## Règle (décision d'Albé, 17/12, 18 h 30)

Un programme est chiffré comme un **collectif** dès qu'il compte **au moins 3 logements ET des logements superposés**.
Sinon, règle d'avant (maison, maisons en bande, visite d'un logement).

Fonction pure `typologieConstructive(maquette, logementsImposes?)` → `{ typologie: 'maison' | 'collectif', raison, regle, logements, niveauxLogements, superposes }` :

1. gaine dessinée ou plus de 3 niveaux → collectif (règle d'avant, `regle: 'gaine-ou-niveaux'`) ;
2. `compterLogements` (LOTS-TECHNIQUES-1, nombre imposé compris) ≥ 3 **et** superposition → collectif (`'logements-superposes'`) ;
3. sinon maison.

« Superposés » : une pièce d'un logement recouvre en plan (≥ 0,5 m², rectangles englobants) une pièce d'un **autre**
logement d'un niveau inférieur. Un duplex (un logement sur deux niveaux) et des maisons en bande côte à côte ne sont
pas superposés. Nombre seulement imposé sans logement repéré sur la maquette : superposition non démontrée → maison.

La raison est écrite dans les hypothèses (« Collectif : 12 logements dont des logements superposés (niveaux RDC, R+1)… »)
et exposée dans `QuantitatifMaquette.typologie`.

## Code — AVANT / APRÈS

AVANT (`quantifierMaquette`) :

```ts
  const maison = !(m.gaines ?? []).length && m.niveaux.length <= 3;
  hyp.push(maison
    ? "Maison individuelle supposée (pas de gaine d’ascenseur, au plus R+2) : maçonnerie de blocs 20 cm, escalier bois."
    : "Logement collectif supposé : voiles béton armé, escalier béton.");
  const lg = compterLogements(m, o.logements);
```

APRÈS :

```ts
  // COLLECTIF-1 : collectif aussi dès 3 logements superposés (décision d'Albé) ; maison : hypothèse d'avant inchangée.
  const typologie = typologieConstructive(m, o.logements);
  const maison = typologie.typologie === "maison";
  hyp.push(maison
    ? "Maison individuelle supposée (pas de gaine d’ascenseur, au plus R+2) : maçonnerie de blocs 20 cm, escalier bois."
    : "Logement collectif supposé : voiles béton armé, escalier béton.");
  if (typologie.regle === "logements-superposes") hyp.push(`Collectif : ${typologie.raison}.`);
  const lg = compterLogements(m, o.logements);
```

AVANT (ascenseurs) :

```ts
  for (const c of colonnes.values()) {
    if (c.reservee) {
```

APRÈS :

```ts
  // COLLECTIF-1 : ascenseur obligatoire en logement collectif neuf à partir de R+3 ; la maquette n'en dessine pas :
  // signalé, jamais compté en silence ni inventé (aucune gaine, donc aucun nombre d'arrêts mesuré).
  if (!maison && !colonnes.size && niveauMax >= 3) nonQ.push({ lot: "17", objet: "ascenseur",
    raison: `collectif R+${niveauMax} : ascenseur obligatoire à partir de R+3, mais aucune gaine dessinée sur la maquette` });
  for (const c of colonnes.values()) {
    if (c.reservee) {
```

Plus : nouvelle fonction `typologieConstructive` (+ `LOGEMENTS_MIN_COLLECTIF = 3`), champ `typologie` du
`QuantitatifMaquette` (et du `QUANTITATIF_VIDE` de `src/spaces/visite/bim/useVueBim.ts`).

Tout ce qui dépend déjà du booléen `maison` bascule avec lui, avec les ouvrages **existants** de la grille
(`grilleReferenceStudio.ts`) — aucun prix inventé :

| Dépendance | Maison | Collectif |
|---|---|---|
| Lot 03 façades / pignons | `maconnerie-bloc-20` (95 €/m²) | `voile-beton-ext-20` (220 €/m²) |
| Lot 03 refends | `refend-maconne-20` (95 €/m²) | `voile-beton-refend-18` (180 €/m²) |
| Escalier | lot 10 `escalier-bois` (6 500 €) | lot 03 `escalier-ba-volee` (4 500 €) + lot 08 garde-corps de trémie **non chiffré** (pas d'ouvrage) |
| Façade enduite (règle du Studio) | `ravalement-enduit` + lot 09 `doublage-isolant` | `ite-enduit` (ITE, pas de doublage) |
| Fondations | semelle 0,50 × 0,35 m | semelle 0,60 × 0,50 m (fouilles en conséquence) |
| Branchements | `branchements-concessionnaires-maison` 8 000 € | `branchements-concessionnaires` 35 000 € |
| Ascenseur | — | règle d'avant (une gaine = un ascenseur) ; R+3 sans gaine : constat lot 17 |

## Ascain (12 logements, R+1, 64, barème × 1,03, sans meubles) — lot par lot

| Lot | Avant (maison) | Après (collectif) | Écart |
|---|---:|---:|---:|
| 00 Installation de chantier | 92 023,81 | 92 023,81 | 0 |
| 01 Terrassements – VRD | 33 273,95 | 61 917,62 | +28 643,67 |
| 02 Fondations | 64 531,97 | 72 778,77 | +8 246,80 |
| 03 Gros œuvre | 313 921,85 | 457 292,39 | +143 370,54 |
| 04 Charpente – Couverture | 95 704,10 | 95 704,10 | 0 |
| 06 Façades – ITE – Ravalement | 35 352,90 | 103 307,46 | +67 954,56 |
| 07 Menuiseries extérieures | 125 575,55 | 125 575,55 | 0 |
| 08 Serrurerie (garde-corps de trémie) | — | non chiffré | — |
| 09 Cloisons – Doublages | 66 399,96 | 33 318,11 | −33 081,85 |
| 10 Menuiseries intérieures | 49 749,00 | 29 664,00 | −20 085,00 |
| 11 Sols durs – Faïence | 61 769,93 | 61 769,93 | 0 |
| 12 Sols souples – Parquets | 33 847,45 | 33 847,45 | 0 |
| 13 Peinture | 96 685,11 | 96 685,11 | 0 |
| 14 Plomberie | 102 759,50 | 102 759,50 | 0 |
| 15 Chauffage – Ventilation | 129 162,00 | 129 162,00 | 0 |
| 16 Électricité | 103 535,39 | 103 535,39 | 0 |
| **Total HT** | **1 404 292,47** | **1 599 341,19** | **+195 048,72 (+13,9 %)** |
| **€ HT / m² SHAB (855 m²)** | 1 642,45 | **1 870,57** | +228,12 |

Lot 01 : branchements 8 000 → 35 000 € (× 1,03) + fouilles plus larges ; lot 02 : semelles 29,51 → 50,58 m³ ;
lot 10 : 3 escaliers bois retirés (passés en 3 volées béton au lot 03) ; lot 06 / 09 : ITE sous enduit au lieu
d'enduit + doublage intérieur. Pas d'ascenseur (R+1).

## Inchangés au centime (tests)

| Maquette | Typologie | Total HT (64) |
|---|---|---:|
| Maison de démonstration (`public/visite-demo`) | maison | 245 152,03 |
| Maquette du Studio (gaine : collectif d'avant) | collectif | 234 106,66 |
| Visite d'un logement | maison | 86 350,53 |
| 3 maisons en bande de plain-pied | maison | 136 385,25 |
| 3 maisons en bande en duplex | maison | 168 410,01 |
| 2 logements superposés | maison | 91 192,14 |

Totaux relevés sur `main` (fe22092e) avant la modification, identiques après.

## Tests

- Nouveau : `src/lib/maquette3d-bim/collectif.test.ts` (node --test), 16 tests : règle (visite, 2 superposés, maisons en
  bande plain-pied et duplex, 3 superposés, gaine, nombre imposé non repéré), 6 maquettes inchangées au centime,
  ascenseur (R+1 : rien ; R+3 sans gaine : constat lot 17, rien de chiffré), Ascain lot par lot, total, €/m² SHAB, M12a = vue BIM.
- `npm test` : **2675 tests / 2659 réussis / 0 échec** (16 ignorés ; base 2659 / 2643 / 0 + 16 nouveaux).
- `npx tsc -b` : 0 erreur. `npx vite build` : OK.
- Fonctions (plans-moteur-2, mission-plans-v1/logique, _shared/fichiers) : 19 / 19.
- `node scripts/preparer-deploiement.mjs mission-plans-v1` :
  `mission-plans-v1 : sources 29 fichiers, 485635 octets -> copie 26 fichiers, 207815 octets (0.208 Mo ; plafond 4000000)`.

Commit séparé **« À VALIDER PAR ALBÉ »** : totaux attendus d'Ascain 1 404 292,47 → 1 599 341,19 € HT dans
`lotsTechniques.test.ts`, `copilot-chat/agent/plans-moteur-2.test.ts` (total et ligne Markdown « 1 599 341 € HT »),
`mission-plans-v1/logique.test.ts` ; dans `lotsTechniques.test.ts`, la comparaison « autres lots inchangés avec un seul
logement » exclut désormais les lots dépendant de la typologie (01, 02, 03, 06, 08, 09, 10). Aucun code de
`copilot-chat` modifié, aucun golden régénéré.

## Constats

1. **Escalier commun** : la grille contient `main-courante-escalier` (08, ml) et `signalisation-escalier-pmr` (08, U, par
   volée d'escalier commun) mais aucune règle de métré ne les utilise (ni ici ni, à notre connaissance, dans le
   quantitatif repris du Studio) : **non ajoutés** (ils changeraient aussi les collectifs d'avant). À décider par Albé.
2. **Garde-corps de trémie** (collectif) : déjà « non chiffré » (aucun ouvrage de la grille) → lot 08 apparaît en
   « non chiffré » dans le chiffrage d'Ascain et dans la liste des non-chiffrés de M12a.
3. **Ascenseur** : la grille a `ascenseur` + `ascenseur-arret-supplementaire`, appliqués seulement quand une gaine est
   dessinée (règle d'avant). Pour un collectif R+3 ou plus sans gaine, un constat « ascenseur obligatoire à partir de
   R+3 » est ajouté aux non-quantifiés (lot 17), rien n'est chiffré. Ascain (R+1) : rien.
4. **Parties communes** (hall, paliers) : plomberie / électricité des parties communes déjà comptées par
   LOTS-TECHNIQUES-1 ; pas d'ouvrage spécifique « hall / boîtes aux lettres / interphone » dans la grille → non ajouté.
5. **Chauffage** : l'hypothèse « PAC individuelle (maison) / production collective » ne change rien au prix (même
   ouvrage `chauffage-logement`) ; texte d'hypothèse inchangé pour plusieurs logements.
6. La superposition est testée sur les **rectangles englobants** des pièces : approximation suffisante pour les
   maquettes proposées (pièces rectangulaires) ; une pièce en L très découpée pourrait être vue « au-dessus » d'un voisin.
