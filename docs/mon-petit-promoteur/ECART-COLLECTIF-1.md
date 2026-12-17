# ECART-COLLECTIF-1 — pourquoi la maquette chiffre les collectifs 29 à 48 % sous la base (17/12/2026)

Agent ECART-COLLECTIF-1, branche `ecart-collectif-1` depuis `baremes-uniques-1` (129cec29). `supabase/functions/copilot-chat/` :
**non modifié**. Aucun montant affiché ne change : le seul code modifié (`quantitatifMaquette.ts`) est derrière la
constante **`QUANTITATIF_COLLECTIF_COMPLET = false`** ; éteinte, le quantitatif est identique au centime (testé).

> ⚠️ Tous les montants de ce journal sont des **ordres de grandeur à valider par Albé**. Aucune source extérieure :
> prix = grille de référence du dépôt (`grilleReferenceStudio.ts`), ratios = base (`couts_construction_reference`, copie
> `BAREME_2026`), répartition type = `REPARTITION_BATIMENT` (`controleCoutTravaux.ts`, reprise de `constructionCostModel.ts`).
> Les calculs sont rejouables (scripts de l'agent, mêmes fonctions que `comparaisonBaremes.ts`).

Repères (zone B1, gamme standard, € HT/m² SDP) : centre de la base indexée BT01 = **2 170** (Ascain, collectif R+1) et
**2 337** (R+4) ; centre du contrôle non indexé = 2 145 / 2 310. Coefficient de la maquette : département 64 = **1,03**.

---

## 1. Décomposition par lot (€ HT/m² SDP approchée, maquette telle qu'aujourd'hui, et avec l'interrupteur allumé)

SDP approchée de la maquette : Ascain 1 095 m², R+4 2 715 m² (avant déductions R.111-22).

| Lot | Ascain € HT | **Ascain €/m²** | Ascain allumé | R+4 € HT | **R+4 €/m²** | R+4 allumé |
|---|---:|---:|---:|---:|---:|---:|
| 00 Installation de chantier | 92 024 | **84** | 84 | 230 055 | **85** | 85 |
| 01 Terrassements – VRD *(hors comparaison)* | 61 918 | **57** | 57 | 61 918 | **23** | 23 |
| 02 Fondations | 72 779 | **66** | 66 | 72 779 | **27** | 27 |
| 03 Gros œuvre – Maçonnerie | 457 292 | **418** | 418 | 1 169 234 | **431** | 431 |
| 04 Charpente – Couverture – Zinguerie | 95 704 | **87** | 87 | 94 264 | **35** | 35 |
| 05 Étanchéité | 0 | **0** | 0 | 0 | **0** | 0 |
| 06 Façades – ITE – Ravalement | 103 307 | **94** | 94 | 248 493 | **92** | 92 |
| 07 Menuiseries extérieures | 125 576 | **115** | 125 | 308 907 | **114** | 118 |
| 08 Serrurerie – Garde-corps | 0 | **0** | 11 | 0 | **0** | 17 |
| 09 Cloisons – Doublages – Faux plafonds | 33 318 | **30** | 30 | 83 295 | **31** | 31 |
| 10 Menuiseries intérieures | 29 664 | **27** | 39 | 74 160 | **27** | 39 |
| 11 Sols durs – Faïence | 61 770 | **56** | 75 | 142 275 | **52** | 83 |
| 12 Sols souples – Parquets | 33 847 | **31** | 31 | 96 764 | **36** | 36 |
| 13 Peinture | 96 685 | **88** | 88 | 241 710 | **89** | 89 |
| 14 Plomberie | 102 760 | **94** | 94 | 256 898 | **95** | 95 |
| 15 Chauffage – Ventilation | 129 162 | **118** | 118 | 322 905 | **119** | 119 |
| 16 Électricité | 103 535 | **95** | 95 | 258 838 | **95** | 95 |
| 17 Ascenseurs | 0 | **0** | 0 | 0 | **0** | 57 |
| **Total hors 01 et 18** | 1 537 424 | **1 404** (−35,3 %) | **1 455** (−32,9 %) | 3 600 578 | **1 326** (−43,2 %) | **1 446** (−38,1 %) |

### Ventilation par grands postes, comparée à la répartition type (`REPARTITION_BATIMENT` × centre de la base)

Regroupement : gros œuvre = lots 00 + 02 + 03 ; clos-couvert = 04 à 08 ; second œuvre = 09 à 13 ; lots techniques = 14 à 17.

| Grand poste (part type) | Ascain maquette | Ascain type (2 170) | Écart | R+4 maquette | R+4 type (2 337) | Écart | Maison 110 m² maquette | Maison type (1 780) | Écart |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Gros œuvre (32 %) | 568 (40,5 %) | 694 | **−126** | 542 (40,9 %) | 748 | **−206** | 454 (26,9 %) | 570 | −115 |
| Clos-couvert (24 %) | 296 (21,1 %) | 521 | **−224** | 240 (18,1 %) | 561 | **−321** | 604 (35,8 %) | 427 | +177 |
| Second œuvre (24 %) | 233 (16,6 %) | 521 | **−288** | 235 (17,7 %) | 561 | **−326** | 403 (23,9 %) | 427 | −24 |
| Lots techniques (20 %) | 306 (21,8 %) | 434 | **−128** | 309 (23,3 %) | 467 | **−158** | 227 (13,4 %) | 356 | −129 |
| **Total** | **1 404** | **2 170** | **−766** | **1 326** | **2 337** | **−1 011** | **1 688** | **1 780** | −92 |

Lecture :
- Les **quatre** grands postes sont sous la répartition type, mais **le second œuvre (−288) et le clos-couvert (−224)**
  portent les deux tiers de l'écart d'Ascain. Le gros œuvre de la maquette pèse *plus* que 32 % (40 %) : il n'est pas
  « oublié », c'est le reste qui est maigre.
- **Mise en garde** : la répartition type est elle-même une hypothèse interne. Sur la maison, dont le total concorde avec
  la base (−5 %), les grands postes s'en écartent quand même de ±30 % (clos-couvert +177, techniques −129). Elle sert à
  orienter la recherche, pas à prouver un oubli.
- Second œuvre au m² SHAB : collectif 299 €, maison 403 €. La maison porte un doublage intérieur et un escalier bois que
  le collectif (ITE, escalier béton au lot 03) n'a pas — normal ; mais le collectif n'a ni chape, ni placards, ni portes
  palières, ni finitions de parties communes : c'est là que manquent des postes (§ 2).

## 2. Postes absents ou sous-quantifiés pour un collectif — poste par poste

« Grille » = un ouvrage existe dans `grilleReferenceStudio.ts` ; « Règle » = le quantitatif sait le mesurer.
Écart Ascain = ce qui manque, coefficient 1,03 compris, **ordre de grandeur, à valider**.

| # | Poste | Grille ? | Règle de métré ? | Écart Ascain (€ HT ; €/m² SDP) | Suite |
|---|---|---|---|---:|---|
| 1 | Planchers béton intermédiaires et dalle haute | oui (`plancher-dalle-pleine-20`) | **oui** : R+1 605 m², plancher haut 526 m² (paliers compris) | 0 | présent |
| 2 | Isolation des planchers (bas, haut) | oui | **oui** : isolant compris dans `dallage-terre-plein` ; `isolation-combles` 526 m² | 0 | présent |
| 3 | **Chape flottante isophonique des étages** | oui (`chape-isophonique` 38 €/m²) | non → **ajoutée** (pièces des étages) | 20 586 ; 19 | **interrupteur** |
| 4 | Escaliers communs (volées, paliers) | oui (`escalier-ba-volee`, palier compris) | oui : 3 volées | 0 | présent |
| 5 | **Main courante second côté + signalisation PMR** | oui (`main-courante-escalier`, `signalisation-escalier-pmr`) | non → **ajoutée** (rampant par volée ; 1 ensemble par volée) | 1 885 ; 2 | **interrupteur** |
| 6 | Garde-corps de trémie d'escalier | oui (`garde-corps-metal` 330 €/ml) | **non** (longueur non mesurée, ligne « non chiffré ») | ≈ 5 000 ; ≈ 5 (3 trémies × ~5 ml) | règle à valider (§ 4, étape B) |
| 7 | **Portes palières** | oui (`porte-palliere` 1 500 €) | non (comptées en porte intérieure 480 €) → **ajoutée** (porte entre partie commune et logement : 12 trouvées = 12 logements) | 12 607 ; 12 | **interrupteur** |
| 8 | **Porte de hall + contrôle d'accès (interphone)** | oui (`porte-hall` 6 000 €) | non (comptée en porte de maison 2 500 €) → **ajoutée** (porte de façade d'un hall) | 10 815 ; 10 | **interrupteur** |
| 9 | **Boîtes aux lettres** | oui (180 €) | non → **ajoutée** (1 par logement) | 2 225 ; 2 | **interrupteur** |
| 10 | Revêtements des parties communes | oui | oui (hall carrelé) ; **paliers en parquet** (règle par fonction de pièce) | 0 (même prix 82,4 €) | à corriger (carrelage), sans effet sur le montant |
| 11 | Éclairage, courants faibles des parties communes | oui (`electricite-parties-communes` 18 €/m² SDP) | oui | 0 | présent |
| 12 | Portes de parties communes EI30 (gaines, locaux) | oui (`porte-parties-communes` 1 300 €) | **non** (nombre non déductible : locaux non dessinés) | non estimé | règle/programme à fournir |
| 13 | Local poubelles / vélos | partiel (`porte-service`) | non : locaux absents du programme proposé | non estimé | programme à fournir |
| 14 | Ascenseur (R+4) | oui (`ascenseur` 35 000 + 5 000/arrêt) | non sans gaine (constat lot 17) → **ajouté** : 1 par cage, tous niveaux | Ascain 0 (R+1) ; **R+4 154 500 ; 57** | **interrupteur** ; prix à revoir (D-EC-7) |
| 15 | Parois de gaine d'ascenseur | oui (`voile-beton-int-18`) | non (gaine non dessinée) | R+4 non estimé | constat ajouté (lot 03) |
| 16 | Colonnes montantes, gaines techniques | oui (`plomberie-parties-communes` 15 €/m² SDP) ; gaines : non | oui (au m² SDP) | non estimé (gaines) | présent en partie |
| 17 | VMC collective | oui (`vmc-logement`, « part d'un logement ») | oui (1 par logement) | 0 | présent (caisson compris dans le prix) |
| 18 | Chaufferie / production collective | oui (`chauffage-logement`, « part collective comprise ») | oui | 0 | présent par le prix |
| 19 | Désenfumage de l'escalier (selon la famille du bâtiment, à vérifier : R+4) | **non** | non | non estimé | **prix à fournir** |
| 20 | Sécurité incendie (BAES, extincteurs des parties communes) | non (peut-être dans `electricite-parties-communes`) | — | non estimé | à préciser |
| 21 | Menuiseries des parties communes | oui | oui (fenêtres de hall comptées) + porte de hall (#8) | 0 | présent |
| 22 | Toiture-terrasse / étanchéité | oui | oui, mais la comparaison et le dossier M12 chiffrent la toiture **par défaut (2 pans tuile)**, alors que la scène propose un toit-terrasse au-delà de 250 m² d'emprise | toit plat : **−86 €/m²** (moins cher) | pas une cause ; incohérence à trancher (D-EC-9) |
| 23 | **Garde-corps des baies en étage** (portes-fenêtres sans balcon) | oui (`garde-corps-vitre` 550 €/ml, réglage « verre ») | non (constat lot 08) → **ajouté** (6 baies, 14,4 ml) | 8 158 ; 7 | **interrupteur** |
| 24 | Garde-corps de balcons / balcons | oui (`balcon-ba`) | oui, mais **aucun balcon** dans le programme proposé | non estimé | programme |
| 25 | **Hauteur des murs** (voiles, refends, ITE) | — | règle : hauteur du niveau = **2,50 m** (sous plafond), alors que l'étage de référence validé est **2,70 m** (`HAUTEUR_ETAGE_REFERENCE_M`) | ≈ 25 300 ; ≈ 23 (8 % de 316 167 €) | règle à changer (D-EC-2) |
| 26 | Volets | oui (`volet-roulant` 650 €) | oui, mais réglage par défaut « aucun » | 34 145 ; 31 (1 par baie) | réglage (D-EC-6) |
| 27 | Placards | oui (`placard` 750 €) | **non** | ≈ 27 800 ; ≈ 25 (si 1 par chambre + 1 par entrée = 36) | **règle à fournir** |
| 28 | Enduit / ragréage des plafonds béton | **non** (peinture directe) | — | non estimé | **prix à fournir** |
| 29 | Revêtement des marches, peinture de cage | **non** | — | non estimé | **prix à fournir** |
| 30 | Descentes d'eaux pluviales | **non** (« non comptées », zinguerie) | — | faible | prix à fournir |
| 31 | Coefficient de forme | — | mesuré (enveloppe réelle) : lots 02 + 04 = 153 €/m² en R+1, 62 en R+4 | 0 | pas un oubli |
| 32 | Aléas / imprévus | — | ni la base « bâtiment » ni la maquette ne les comptent | 0 | pas une cause |
| 33 | **Coefficient géographique** | — | maquette : département 64 = 1,03 ; base : zone B1 = 1,10 | ≈ 99 €/m² | D-BU-4 |
| 34 | **Dénominateur SDP** | — | SDP **approchée** 1 095 m² (avant déductions) ; SDP réglementaire ≈ 991 m² (−10 % des surfaces d'habitation desservies par des parties communes intérieures, trémies d'escalier) | ≈ +170 €/m² sur le ratio | D-EC-3 |
| 35 | Parking (R+4 seulement) | — | la ligne de base « collectif R+4 standard » dit « parking **partiellement enterré** » ; la maquette n'en a pas | ex. : 30 places × 18 000 € (`COUT_PLACE_SOUS_SOL.bas`) ≈ 220 €/m² SDP réglementaire | D-EC-8 |

### Cascade (ordre de grandeur, à valider) — € HT/m² SDP

| Étape | Ascain | écart à 2 170 | R+4 | écart à 2 337 |
|---|---:|---:|---:|---:|
| Maquette actuelle | 1 404 | −35,3 % | 1 326 | −43,2 % |
| + postes sûrs (interrupteur allumé) | 1 455 | −32,9 % | 1 446 | −38,1 % |
| + coefficient zone B1 (1,10 au lieu de 1,03) | 1 554 | −28,4 % | 1 544 | −33,9 % |
| + hauteur d'étage 2,70 m (voiles, refends, ITE) | 1 579 | −27,2 % | 1 569 | −32,9 % |
| + volets roulants (1 par baie) | 1 612 | −25,7 % | 1 604 | −31,4 % |
| ÷ SDP réglementaire (991 / 2 434 m²) | **1 782** | **−17,9 %** | **1 789** | **−23,5 %** |

Il reste ≈ **390 €/m²** (Ascain) et ≈ **550 €/m²** (R+4) non expliqués. Candidats, sans prix dans le dépôt : placards
(~25), garde-corps de trémie (~5), plafonds, marches, locaux communs, désenfumage (R+4), parking partiellement enterré de
la ligne R+4 (~220 avec l'exemple ci-dessus). Au-delà : soit **la base est haute** pour un petit collectif simple, soit les
**forfaits par logement** de la grille sont bas (lots techniques ≈ 28 000 € par logement contre ≈ 40 000 € qu'implique la
répartition type à 2 170 €/m²), soit les deux. **C'est la décision D-BU-2 d'Albé.**

## 3. Les prix unitaires de la grille sont-ils des prix de maison ?

**Non, pas au sens d'une grille « maison »**, mais trois choses s'en approchent :
1. **Sources** : 148 des 154 ouvrages portent la mention « estimation d'économiste sans source publique directe (le lot est
   recoupé en part du total avec des opérations réelles publiées) » ; les autres (installation de chantier, plomberie,
   VMC, électricité, chauffage par logement, peinture) sont recoupés avec deux opérations **collectives** de la DRIEAT
   (Romainville, 76 logements ; Fosses, 31 logements sociaux BBC, 2013). Calibrage plutôt **logement social collectif
   2013**, réindexé — des prestations probablement en dessous du « standard » d'un promoteur privé.
2. **Un prix par ouvrage, quelle que soit la typologie** : `plomberie-logement` 7 000 €, `chauffage-logement` 9 000 €,
   `electricite-logement` 6 800 € valent pour une maison comme pour un T2. Les parts collectives sont à 15 et 18 €/m² SDP.
   Ce sont des forfaits, pas des prix de maison, mais ils ne grandissent pas avec la taille ni avec le collectif.
3. **Le choix des ouvrages dans le quantitatif était celui d'une maison** pour les portes : porte de hall comptée en porte
   de maison (2 500 € au lieu de 6 000 €), portes palières en portes intérieures (480 € au lieu de 1 500 €), paliers en
   parquet. **Corrigé derrière l'interrupteur** (§ 4).

Contrôle : sur la maison (−5 %) et les maisons en bande (−12 %), la grille concorde avec la base. Le décrochage est
propre au collectif.

Autre écart de prix dans le dépôt, **non tranché** : ascenseur 5 arrêts = 50 000 € (grille) contre 90 000 € + 3 × 9 000 €
= 117 000 € (modèle du site, `ASCENSEUR_BASE.standard` + `COUT_ASCENSEUR_PAR_NIVEAU`).

## 4. Lot correctif proposé (ordonné)

| Étape | Contenu | Prix | État |
|---|---|---|---|
| **A** | Postes de la grille sans règle de métré : chape isophonique des étages, portes palières, porte de hall, boîtes aux lettres, main courante + signalisation PMR, garde-corps des baies en étage, ascenseur 1 par cage (R+3 et plus, sans gaine) | grille | **livré, interrupteur éteint** |
| B | Garde-corps de trémie (pourtour libre de la trémie au dernier niveau), placards (règle par pièce), paliers en carrelage | grille | règle à valider par Albé |
| C | Hauteur des murs = écart d'altitude entre niveaux (2,70 m) au lieu de la hauteur sous plafond — touche aussi les maisons | grille | décision D-EC-2 |
| D | Comparaison sur la SDP réglementaire (−10 % habitation, trémies) et coefficient de zone unique | — | D-EC-3, D-BU-4 (lots BU-2/BU-3) |
| E | Désenfumage d'escalier, enduit des plafonds, revêtement de marches, locaux communs, descentes EP, sécurité incendie | **à fournir par Albé** | ouvrages à ajouter à la grille (Studio) |
| F | Réglages par défaut d'un collectif proposé : volets, toiture (2 pans / terrasse) | grille | D-EC-6, D-EC-9 |

### Livré (étape A)

Fichier modifié : `src/lib/maquette3d-bim/quantitatifMaquette.ts`. Nouveau test : `src/lib/maquette3d-bim/collectifComplet.test.ts`.

Interrupteur et option — AVANT
```ts
  readonly logements?: number | null;
}
```
APRÈS
```ts
  readonly logements?: number | null;
  /** ECART-COLLECTIF-1 : postes du collectif déjà présents dans la grille mais sans règle de métré (…). Défaut : QUANTITATIF_COLLECTIF_COMPLET (éteint). Sans effet sur une maison. */
  readonly collectifComplet?: boolean | null;
}

/** ECART-COLLECTIF-1 (17/12/2026) — INTERRUPTEUR ÉTEINT. Éteint : quantitatif identique au centime (testé). (…) */
export const QUANTITATIF_COLLECTIF_COMPLET = false;
```

Drapeau dans `quantifierMaquette` — AVANT
```ts
  const logements = lg.nombre;
  hyp.push(lg.regle);
```
APRÈS
```ts
  const logements = lg.nombre;
  hyp.push(lg.regle);
  // ECART-COLLECTIF-1 : éteint (défaut) ou maison → aucun des blocs « complet » ci-dessous ne s'exécute.
  const complet = !maison && (o.collectifComplet ?? QUANTITATIF_COLLECTIF_COMPLET);
  const HYP_COMPLET = "poste du collectif ajouté par ECART-COLLECTIF-1 (ouvrage et prix de la grille, règle de métré Mimmoza à valider)";
  if (complet) hyp.push("Collectif complet (ECART-COLLECTIF-1) : …");
```

Portes de façade — AVANT
```ts
        } else if (t.type === "porte") {
          acc.ajouter({ lot: "07", ouvrage: "porte-entree", …
```
APRÈS
```ts
        } else if (t.type === "porte" && complet && piecesDesCotes(t, pieces).some((p) => p && estPartieCommune(p))) {
          // porte de façade d'un hall commun = porte de hall vitrée avec contrôle d'accès.
          acc.ajouter({ lot: "07", ouvrage: "porte-hall", unite: "U", quantite: 1, … });
        } else if (t.type === "porte") {
          acc.ajouter({ lot: "07", ouvrage: "porte-entree", …
```
(et, dans le bloc fenêtres/baies, après les volets : `if (complet && t.type === "baie" && n >= 1 && !piecesDesCotes(…).some(estExterieure))` → garde-corps du réglage « Extérieur », `garde-corps-metal` si le réglage est « plein ».)

Portes intérieures — AVANT
```ts
        if (t.type === "porte") acc.ajouter({ lot: "10", ouvrage: "porte-interieure", …
```
APRÈS
```ts
        const palier = complet && t.type === "porte" && (() => {
          const [A, B] = piecesDesCotes(t, pieces);
          return !!A && !!B && !estExterieure(A) && !estExterieure(B) && estPartieCommune(A) !== estPartieCommune(B);
        })();
        if (palier) acc.ajouter({ lot: "10", ouvrage: "porte-palliere", unite: "U", quantite: 1, … });
        else if (t.type === "porte") acc.ajouter({ lot: "10", ouvrage: "porte-interieure", …
```

Escaliers — AVANT
```ts
    for (const e of m.escaliers.filter((x) => x.niveau === n)) ajouterEscalier(acc, n, n < niveauMax, maison, null, cleP(centre(e.polygone_m)));
```
APRÈS
```ts
    for (const e of m.escaliers.filter((x) => x.niveau === n)) {
      ajouterEscalier(acc, n, n < niveauMax, maison, null, cleP(centre(e.polygone_m)));
      if (complet && n < niveauMax) {
        const [x0, y0, x1, y1] = boite(e.polygone_m);
        const rampant = Math.hypot(Math.max(x1 - x0, y1 - y0), H);
        acc.ajouter({ lot: "08", ouvrage: "main-courante-escalier", unite: "ml", quantite: rampant, source: "estime", … });
        acc.ajouter({ lot: "08", ouvrage: "signalisation-escalier-pmr", unite: "U", quantite: 1, … });
      }
    }
```

Ascenseur — AVANT
```ts
  if (!maison && !colonnes.size && niveauMax >= 3) nonQ.push({ lot: "17", objet: "ascenseur", … });
```
APRÈS
```ts
  if (!maison && !colonnes.size && niveauMax >= 3 && !complet) nonQ.push({ lot: "17", objet: "ascenseur", … });
  if (complet && !colonnes.size && niveauMax >= 3) {
    // une cage d'escalier (colonne d'escaliers superposés) = un ascenseur desservant tous les niveaux hors sol
    … acc.ajouter({ lot: "17", ouvrage: "ascenseur", quantite: nb, source: "estime", … });
    … acc.ajouter({ lot: "17", ouvrage: "ascenseur-arret-supplementaire", quantite: nb * (arrets - 2), … });
    nonQ.push({ lot: "03", objet: "parois des gaines d’ascenseur", raison: "gaines non dessinées sur la maquette (…)" });
  }
```

Plus : chape isophonique (`if (complet && n >= 1)`, surface de chaque pièce des étages, lot 11) ; boîtes aux lettres
(`if (complet)`, 1 par logement, lot 08) ; constat lot 08 remplacé, allumé seulement, par « garde-corps des fenêtres
basses en étage » ; nouvelle fonction exportée `piecesDesCotes`.

Effet, interrupteur allumé (département 64) : Ascain **1 599 341,19 → 1 655 616,45 € HT** (+56 275,26) ; R+4
**3 662 495,37 → 3 987 335,59 € HT** (+324 840,22). Maisons et maisons en bande : inchangées (testé).

### Tests
- `npm test` : **2692 tests / 2676 réussis / 0 échec / 16 ignorés** (2687 de BAREMES-UNIQUES-1 + 5 nouveaux).
- Nouveaux (`collectifComplet.test.ts`, 5) : interrupteur éteint ; éteint = option `false` au `deepEqual` sur les 4 cas
  types, Ascain 1 599 341,19 et R+4 3 662 495,37 au centime ; maison et bande inchangées allumé ; Ascain allumé (12 portes
  palières, 3 portes de hall, 0 porte de maison, 12 boîtes, 525,96 m² de chape, 3 signalisations, 14,33 ml de main
  courante, 14,4 ml de garde-corps, pas d'ascenseur, total 1 655 616,45, toute ligne nouvelle chiffrée) ; R+4 allumé
  (3 ascenseurs, 9 arrêts supplémentaires, plus de constat lot 17, total 3 987 335,59).
- `baremesCoherence.test.ts` (registre) : **inchangé, vert** (interrupteur éteint). Allumé, les écarts maquette se
  réduisent (Ascain B1 −35,3 → −32,9 % ; R+4 B1 −43,2 → −38,1 %) : aucune aggravation.
- `npx tsc -b` : **0 erreur**. `npx vite build` : non lancé (consigne : machine partagée) ; le site importe
  `quantitatifMaquette.ts` (vue BIM), mais le comportement est inchangé, interrupteur éteint.
- Taille : `mission-plans-v1 : sources 39 fichiers, 670967 octets -> copie 29 fichiers, 220902 octets (0.221 Mo ; plafond 4000000)`
  (BAREMES-UNIQUES-1 : 215 773 octets). copilot-chat : n'importe pas `quantitatifMaquette.ts` — inchangé.

### Interrupteur
`QUANTITATIF_COLLECTIF_COMPLET` (constante du site et de `mission-plans-v1`, même fichier) : **éteint**. Pour l'allumer :
passer la constante à `true` (un commit), redéployer `mission-plans-v1` (verify_jwt : inchangé) et le site.

### Ce que verra Albé
Rien, tant que l'interrupteur est éteint. Allumé : dans la vue BIM et le dossier M12 d'un collectif, de nouvelles lignes
aux lots 07, 08, 10, 11 et 17, chacune avec l'hypothèse « poste du collectif ajouté par ECART-COLLECTIF-1 ».

## 5. Décisions pour Albé
- **D-EC-1** — Allumer `QUANTITATIF_COLLECTIF_COMPLET` (+51 €/m² SDP sur Ascain, +120 sur le R+4) ? Retirer l'ascenseur
  « 1 par cage » si tu préfères qu'un ascenseur ne soit compté qu'avec une gaine dessinée.
- **D-EC-2** — Hauteur des murs : écart d'altitude entre niveaux (2,70 m) au lieu de la hauteur sous plafond (2,50 m) ?
  (≈ +23 €/m² sur Ascain ; touche aussi les maisons.)
- **D-EC-3** — Le ratio de la base est-il au m² de **SDP réglementaire** ? Si oui, comparer à la SDP réglementaire (≈ +170 €/m²
  sur le ratio d'Ascain).
- **D-EC-4** (= D-BU-4) — Un seul coefficient géographique (≈ +99 €/m² sur Ascain avec la zone B1).
- **D-EC-5** — Prix à fournir : désenfumage d'escalier, enduit des plafonds, revêtement de marches, locaux poubelles et
  vélos, descentes EP, sécurité incendie ; règles à fournir : placards (par chambre, par entrée ?), garde-corps de trémie,
  portes de parties communes.
- **D-EC-6** — Volets d'un collectif proposé : « aucun » par défaut, ou volets roulants (≈ +31 €/m²) ?
- **D-EC-7** — Prix d'un ascenseur : grille 50 000 € (5 arrêts) ou modèle du site 117 000 € ?
- **D-EC-8** — La ligne « collectif R+4 standard » de la base inclut un parking partiellement enterré : la comparer à une
  maquette sans parking n'a pas de sens ; ligne sans parking, ou parking compté à part ?
- **D-EC-9** — Toiture par défaut d'un collectif proposé : 2 pans tuile (chiffrage actuel) ou toit-terrasse (ce que la
  scène propose au-delà de 250 m² d'emprise) ? Effet : −86 €/m² en toit plat (pas une cause de l'écart).
- **D-BU-2 (rappel)** — Après les étapes A à D, il reste ≈ 18 % (Ascain) et ≈ 24 % (R+4) d'écart : base haute, forfaits
  par logement bas, ou postes encore sans prix ?
