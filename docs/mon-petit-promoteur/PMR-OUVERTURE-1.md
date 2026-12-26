# PMR-OUVERTURE-1 — ouvrir M10 « Contrôle PMR », M11 « Structure » et M19 « Pièces préparatoires au permis » (26/12/2026)

Base : `mep-62` (29550776). Branche `pmr-ouverture-1`, dossier `/home/claude/po1`.
Périmètre : `planPropose.ts` (constante de variante), `_shared/plans/pmr/`, `structureMaquette.ts`, `mission-plans-v1`
(tests), plus le minimum hors périmètre signalé : `ifcMaquette.ts` (lecture de la typologie), `plancheSvg.ts` (symbole
demi-tournant, demandé), `copilot-chat/agent/mission-bim-maquette.ts` (texte des fondations de M11 — **signalé**).
Non touchés : `copilot-chat/index.ts`, l'exécution des missions, `mission-plans-maquette.ts`, barèmes et quantitatif.

## 1. Chambre accessible « économe » allumée par défaut

`src/lib/maquette3d/planPropose.ts` — AVANT :
```ts
export const VARIANTE_CHAMBRE_ACCESSIBLE: VarianteChambreAccessible = "aucune";
```
APRÈS :
```ts
export const VARIANTE_CHAMBRE_ACCESSIBLE: VarianteChambreAccessible = "econome";
```
`VARIANTE_ESCALIER` reste `"droit"`.

### Tableau AVANT / APRÈS (option explicite « aucune » / défaut « econome »)

| | Ascain (12 lgts, R+1) AVANT | Ascain APRÈS | Bande courbe (2 parcelles) AVANT | APRÈS | R+4 30 lgts AVANT | APRÈS |
|---|---|---|---|---|---|---|
| Logements désignés accessibles | — | A01, B01 | — | A01, B01 | — | A01, A02, B01, B02, C01, C02 |
| Chambre 1 des désignés (nu int.) | 2,75 × 4,20 (11,6 m²) | **2,85 × 4,20 (12,0 m²)** | | 2,85 × 4,20 | | 2,85 × 4,20 |
| Chambres 2 / 3 des désignés | 2,80 / 2,70 (11,8 / 11,3 m²) | 2,75 / 2,65 (11,6 / 11,1 m²) | | | | |
| Titres des pièces des désignés | « A01 (T4) » | « A01 (T4, accessible PMR) » | | idem | | idem |
| SHAB / SDP approchée | 855 / 1 093 m² | **855 / 1 093 m²** | 855 / 1 093 | 855 / 1 093 | 2 136 / 2 708 | 2 136 / 2 708 |
| Total HT | 1 599 341,19 € | **1 599 341,19 €** | 1 614 860,95 € | **1 614 861,73 € (+0,78)** | 3 662 495,37 € | 3 662 495,37 € |
| M10 : conformes / non conformes / non contrôlables | 10 / **1** (chambre) / 6 | 11 / **0** / 6 | 10 / 1 / 6 | 11 / 0 / 6 | 9 / 2 (ascenseur, chambre) / 6 | 10 / **1 (ascenseur)** / 6 |

Bande courbe (bâtiments tournés) : +0,54 € de cloisons et +0,24 € de peinture au RDC (longueurs de cloisons des
chambres déplacées, arrondies sur un plan tourné) — hors de mon périmètre (quantitatif), à connaître.

### Suivi M08 / M09 / M12b / M10 (Ascain, 1 parcelle)

| Livrable | Change ? | Détail |
|---|---|---|
| M08 plan du RDC | oui | étiquettes « A01 (T4, accessible PMR) », « B01 (…) » (6 pièces chacune), surfaces 11,6 → 12,0 / 11,8 → 11,6 / 11,3 → 11,1 m², cloisons déplacées |
| M08 plan R+1, plan de masse | **non** (identiques à l'octet) | |
| M08 PDF des planches | oui | contient le RDC |
| M09 IFC | oui | noms d'espaces « (T4, accessible PMR) » ; GlobalId tirés de l'empreinte (nouvelle) ; 78 espaces, 96 murs comme avant ; **correctif** : `IfcZone` A01 / B01 gardent « (T4) » (voir 1 bis) |
| M12b DPGF | feuille Constats seulement | une ligne de plus (« Logements accessibles (CCH R.162-4…) : A01, B01 ; chambre principale de 2,85 × 4,20 m… ») ; quantités et prix identiques |
| M10 | oui | chambre conforme (« 2 pour 2 exigé(s) : A01, B01 »), 0 point non conforme |

### 1 bis. IFC : typologie des zones (`src/lib/maquette3d-bim/ifcMaquette.ts`)
Sans ce correctif, l'allumage faisait perdre la typologie aux zones des logements désignés (`'A01'` au lieu de
`'A01 (T4)'`) — constat 5 de PLANS-CONFORMES-2 (vrai aussi pour les LLS « (T3, LLS) »).
AVANT : `const t = /\((T\d+(?:\s?bis)?)\)/.exec(titre);`
APRÈS : `const t = /\((T\d+(?:\s?bis)?)[,)]/.exec(titre);`
Effet de bord : les zones des logements LLS ont aussi leur typologie (avant : absente).

## 2. Relecture de M11 (Ascain et R+4) — corrections

Ce qui a été jugé juste et gardé : portée 8,85 m (logement T4 entre deux refends), 36 cm au ratio portée / 25,
conseil d'appui intermédiaire au-delà de 7 m, charges (Eurocode 1 cat. A 1,5 kN/m², ELU 1,35 G + 1,5 Q), sismicité
(catégorie d'importance II, arrêté du 22/10/2010 : zone 3 → règles applicables, zone 2 → non exigées), semelles.

Corrigé :

1. **Ancrages « maisons individuelles »** (`fondationSuggeree`, copilot-chat — signalé). Vérifié : l'arrêté du
   22 juillet 2020 (techniques particulières) fixe 0,80 m (moyen) / 1,20 m (fort) pour les contrats des art. L.112-22/23
   CCH, c'est-à-dire les constructions de deux logements au plus — pas un collectif.
   AVANT (moyen) : « ancrage d'au moins 0,80 m à titre d'ordre de grandeur (repris des techniques particulières prévues
   pour les maisons individuelles, arrêté du 22 juillet 2020 ; pour un collectif, profondeur fixée par l'étude G2) »
   APRÈS : « profondeur d'ancrage fixée par l'étude G2 (à titre d'ordre de grandeur seulement : 0,80 m dans l'arrêté du
   22 juillet 2020, qui vise les constructions de deux logements au plus et non un collectif) »
   AVANT (fort) : « …pour une maison individuelle, les techniques particulières fixent un ancrage d'au moins 1,20 m —
   arrêté du 22 juillet 2020 » ; APRÈS : « profondeur fixée par l'étude G2 — à titre d'ordre de grandeur seulement,
   l'arrêté du 22 juillet 2020, qui vise les constructions de deux logements au plus et non un collectif, fixe un
   ancrage d'au moins 1,20 m ».
2. **Loi ELAN trompeuse** (même fonction). AVANT : « le dispositif « argiles » de la loi ELAN (2018) impose en outre une
   étude géotechnique préalable dans les zones concernées. » (laissait croire à une obligation pour le collectif)
   APRÈS : « la loi ELAN (2018, art. 68) impose au vendeur d'un terrain non bâti constructible une étude géotechnique
   préalable (G1) ; ses obligations de construction (étude de conception ou techniques particulières) visent les
   immeubles de deux logements au plus — pour un collectif, l'étude G2 reste indispensable sans être imposée par ce
   dispositif. »
3. **36 cm présenté comme un majorant** (`structureMaquette.ts`, nouveau constat, sans changer aucun chiffre) : le
   panneau déterminant (8,85 × 12,3 m) est porté sur ses quatre côtés ; portée / 25 est le ratio d'une dalle portant
   dans un seul sens. Constat ajouté (≤ 300 caractères, groupé par dimensions) : « Bâtiment A, Bâtiment B : panneau de
   8,85 × 12,3 m porté sur ses quatre côtés ; les 36 cm (portée / 25, dalle portant dans un sens) sont un majorant,
   réductible par un calcul en dalle portant dans les deux sens. L'appui conseillé recoupe le logement : sa place est à
   arrêter avec l'architecte. »
4. **Source de la semelle minimale** : AVANT « dire d'expert (NF DTU 13.1) » (0,50 m attribué à la norme, non
   vérifié) ; APRÈS « dire d'expert (largeur courante sous voile ; fondations superficielles : NF DTU 13.1) ».

Constat non corrigé (hors périmètre) : le R+4 proposé n'a **pas d'ascenseur dessiné** → M10 « Ascenseur : non
conforme » ; c'est juste (R.162-3) mais un client qui achète M10 sur un R+3 et plus aura ce point rouge tant que
planPropose ne dessine pas de gaine. M11 n'en compte pas les charges (dit dans ses limites).

### Texte complet de M11 — Ascain (fiche Risques fictive : argiles moyen, sismicité 3)

### Structure — prédimensionnement indicatif
**Prédimensionnement indicatif, à faire établir par un bureau d’études structure : ce n’est pas une note de calcul.**

Ordres de grandeur tirés de la maquette proposée par M07 (12 logements, 2 niveau(x), 855 m² habitables), la même que la maquette BIM (M09), par des ratios usuels. Ils servent à vérifier qu’un parti constructif courant tient sur ce programme et à préparer la consultation d’un bureau d’études structure — pas à construire.

#### Bâtiment A — 219 m² d’emprise, 17,8 × 12,3 m, 2 niveau(x)
- **Trame porteuse** (façades et refends) : portées 8,85 m / 3 m / 5,95 m dans le sens long, 12,3 m dans le sens court ; portée déterminante de la dalle **8,85 m**.
- **Dalles** : dalle pleine en béton armé d’environ **36 cm** (portée / 25, minimum 20 cm entre logements). Portée au-delà de 7 m : un refend ou une poutre intermédiaire est conseillé, la dalle redescend alors vers 20 cm (les charges ci-dessous gardent l’épaisseur sans appui : elles sont du côté de la sécurité).
- **Voiles** : façades 18 cm de béton armé (hors isolant), refends séparatifs 20 cm ; 83 m de voiles porteurs au rez-de-chaussée.

| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |
|---|---|---|---|---|---|
| Rez-de-chaussée | 219 m² | 3 449 | 328 | 10 244 | 13 961 |
| R+1 | 219 m² | 5 919 | 547 | 6 467 | 8 812 |

- **Sous les fondations** : 10 244 kN à l’ELS (13 961 kN à l’ELU), soit en moyenne **123 kN/m** sous les voiles (168 kN/m à l’ELU) ; semelle filante indicative de **0,65 m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.

#### Bâtiment B — 219 m² d’emprise, 17,8 × 12,3 m, 2 niveau(x)
- **Trame porteuse** (façades et refends) : portées 8,85 m / 3 m / 5,95 m dans le sens long, 12,3 m dans le sens court ; portée déterminante de la dalle **8,85 m**.
- **Dalles** : dalle pleine en béton armé d’environ **36 cm** (portée / 25, minimum 20 cm entre logements). Portée au-delà de 7 m : un refend ou une poutre intermédiaire est conseillé, la dalle redescend alors vers 20 cm (les charges ci-dessous gardent l’épaisseur sans appui : elles sont du côté de la sécurité).
- **Voiles** : façades 18 cm de béton armé (hors isolant), refends séparatifs 20 cm ; 83 m de voiles porteurs au rez-de-chaussée.

| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |
|---|---|---|---|---|---|
| Rez-de-chaussée | 219 m² | 3 449 | 328 | 10 244 | 13 961 |
| R+1 | 219 m² | 5 919 | 547 | 6 467 | 8 812 |

- **Sous les fondations** : 10 244 kN à l’ELS (13 961 kN à l’ELU), soit en moyenne **123 kN/m** sous les voiles (168 kN/m à l’ELU) ; semelle filante indicative de **0,65 m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.

#### Bâtiment C — 167 m² d’emprise, 13,6 × 12,3 m, 2 niveau(x)
- **Trame porteuse** (façades et refends) : portées 4,65 m / 3 m / 5,95 m dans le sens long, 12,3 m dans le sens court ; portée déterminante de la dalle **5,95 m**.
- **Dalles** : dalle pleine en béton armé d’environ **24 cm** (portée / 25, minimum 20 cm entre logements).
- **Voiles** : façades 18 cm de béton armé (hors isolant), refends séparatifs 20 cm ; 74,6 m de voiles porteurs au rez-de-chaussée.

| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |
|---|---|---|---|---|---|
| Rez-de-chaussée | 167 m² | 2 277 | 251 | 6 575 | 8 977 |
| R+1 | 167 m² | 3 629 | 418 | 4 047 | 5 526 |

- **Sous les fondations** : 6 575 kN à l’ELS (8 977 kN à l’ELU), soit en moyenne **88 kN/m** sous les voiles (120 kN/m à l’ELU) ; semelle filante indicative de **0,5 m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.

#### Fondations (suggestion)
Type suggéré : **semelles filantes sous voiles, ancrées en profondeur, plancher bas porté (vide sanitaire)**.
- Aléa retrait-gonflement des argiles **moyen** (M04) : profondeur d’ancrage fixée par l’étude G2 (à titre d’ordre de grandeur seulement : 0,80 m dans l’arrêté du 22 juillet 2020, qui vise les constructions de deux logements au plus et non un collectif), chaînages, plancher bas porté sur vide sanitaire conseillé (dire d’expert).
- Zone de sismicité **3** (M04) : règles parasismiques applicables à un bâtiment d’habitation collective (catégorie d’importance II — arrêté du 22 octobre 2010 modifié) ; conception selon l’Eurocode 8 (NF EN 1998-1, et NF EN 1998-5 pour les fondations) : semelles liaisonnées par des longrines, chaînages horizontaux et verticaux, voiles de contreventement dans les deux directions, régularité en plan et en élévation.
- Étude géotechnique de conception (mission G2 AVP puis PRO, norme NF P 94-500) à commander avant tout dimensionnement : la contrainte du sol retenue ici (0,20 MPa) n’est qu’une hypothèse.
- Aléa argiles moyen ou fort : la loi ELAN (2018, art. 68) impose au vendeur d’un terrain non bâti constructible une étude géotechnique préalable (G1) ; ses obligations de construction (étude de conception ou techniques particulières) visent les immeubles de deux logements au plus — pour un collectif, l’étude G2 reste indispensable sans être imposée par ce dispositif.

#### Hypothèses retenues
| Hypothèse | Valeur | Source |
|---|---|---|
| Poids volumique du béton armé | 25 kN/m³ | Eurocode 1 (NF EN 1991-1-1), annexe A |
| Chape et revêtement de sol (plancher courant) | 1 kN/m² | dire d'expert |
| Cloisons légères, charge répartie équivalente | 1 kN/m² | dire d'expert (principe de l'Eurocode 1, NF EN 1991-1-1) |
| Charge d'exploitation de logement (planchers) | 1,5 kN/m² | Eurocode 1 (NF EN 1991-1-1) et son annexe nationale, catégorie A |
| Complexe de toiture (étanchéité ou couverture, isolant, protection) | 2 kN/m² | dire d'expert |
| Charge d'exploitation de toiture non accessible (neige non comptée) | 1 kN/m² | dire d'expert (Eurocode 1, NF EN 1991-1-1, catégorie H ; neige : NF EN 1991-1-3, non calculée) |
| Épaisseur de dalle pleine continue : portée / 25 | 25 | dire d'expert (ratio usuel de prédimensionnement, Eurocode 2 — NF EN 1992-1-1 — pour le calcul) |
| Épaisseur minimale de dalle entre logements (isolement acoustique) | 0,2 m | dire d'expert (réglementation acoustique des logements neufs) |
| Voile de façade en béton armé (hors isolant) | 0,18 m | dire d'expert |
| Voile de refend séparatif entre logements | 0,2 m | dire d'expert (acoustique entre logements) |
| Contrainte du sol supposée à l'ELS (À REMPLACER par l'étude géotechnique G2) | 0,2 MPa | hypothèse de calcul (aucune étude de sol) |
| Largeur minimale de semelle filante | 0,5 m | dire d'expert (largeur courante sous voile ; fondations superficielles : NF DTU 13.1) |
| Coefficient des charges permanentes à l'ELU | 1,35 | Eurocode 0 (NF EN 1990) |
| Coefficient des charges d'exploitation à l'ELU | 1,5 | Eurocode 0 (NF EN 1990) |

**Limites**
- Bâtiment A, Bâtiment B : panneau de 8,85 × 12,3 m porté sur ses quatre côtés ; les 36 cm (portée / 25, dalle portant dans un sens) sont un majorant, réductible par un calcul en dalle portant dans les deux sens. L'appui conseillé recoupe le logement : sa place est à arrêter avec l'architecte.
- Murs porteurs supposés : façades et refends de la maquette ; cloisons non porteuses. Les murs sont supposés filants d'une façade à l'autre (trame lue sur le dessin, à confirmer).
- Charges réparties uniformément sur la longueur des voiles du rez-de-chaussée : les voiles les plus chargés (refends centraux) porteront davantage que la moyenne indiquée.
- Non pris en compte : neige, vent, séisme (calcul dynamique), poussée des terres, sous-sol, balcons, escaliers et ascenseurs, charges ponctuelles.

**Prédimensionnement indicatif, à faire établir par un bureau d’études structure : ce n’est pas une note de calcul.** Les normes sont citées par leur nom pour situer les hypothèses ; aucune vérification réglementaire n’est faite. _Document indicatif, à valider par un professionnel._

### Texte complet de M11 — collectif R+4, 30 logements (argiles faible, sismicité 2)

### Structure — prédimensionnement indicatif
**Prédimensionnement indicatif, à faire établir par un bureau d’études structure : ce n’est pas une note de calcul.**

Ordres de grandeur tirés de la maquette proposée par M07 (30 logements, 5 niveau(x), 2 136 m² habitables), la même que la maquette BIM (M09), par des ratios usuels. Ils servent à vérifier qu’un parti constructif courant tient sur ce programme et à préparer la consultation d’un bureau d’études structure — pas à construire.

#### Bâtiment A — 219 m² d’emprise, 17,8 × 12,3 m, 5 niveau(x)
- **Trame porteuse** (façades et refends) : portées 8,85 m / 3 m / 5,95 m dans le sens long, 12,3 m dans le sens court ; portée déterminante de la dalle **8,85 m**.
- **Dalles** : dalle pleine en béton armé d’environ **36 cm** (portée / 25, minimum 20 cm entre logements). Portée au-delà de 7 m : un refend ou une poutre intermédiaire est conseillé, la dalle redescend alors vers 20 cm (les charges ci-dessous gardent l’épaisseur sans appui : elles sont du côté de la sécurité).
- **Voiles** : façades 18 cm de béton armé (hors isolant), refends séparatifs 20 cm ; 83 m de voiles porteurs au rez-de-chaussée.

| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |
|---|---|---|---|---|---|
| Rez-de-chaussée | 219 m² | 3 449 | 328 | 21 577 | 29 408 |
| R+1 | 219 m² | 3 449 | 328 | 17 799 | 24 259 |
| R+2 | 219 m² | 3 449 | 328 | 14 022 | 19 110 |
| R+3 | 219 m² | 3 449 | 328 | 10 244 | 13 961 |
| R+4 | 219 m² | 5 919 | 547 | 6 467 | 8 812 |

- **Sous les fondations** : 21 577 kN à l’ELS (29 408 kN à l’ELU), soit en moyenne **260 kN/m** sous les voiles (354 kN/m à l’ELU) ; semelle filante indicative de **1,3 m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.

#### Bâtiment B — 219 m² d’emprise, 17,8 × 12,3 m, 5 niveau(x)
- **Trame porteuse** (façades et refends) : portées 5,95 m / 3 m / 8,85 m dans le sens long, 12,3 m dans le sens court ; portée déterminante de la dalle **8,85 m**.
- **Dalles** : dalle pleine en béton armé d’environ **36 cm** (portée / 25, minimum 20 cm entre logements). Portée au-delà de 7 m : un refend ou une poutre intermédiaire est conseillé, la dalle redescend alors vers 20 cm (les charges ci-dessous gardent l’épaisseur sans appui : elles sont du côté de la sécurité).
- **Voiles** : façades 18 cm de béton armé (hors isolant), refends séparatifs 20 cm ; 83 m de voiles porteurs au rez-de-chaussée.

| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |
|---|---|---|---|---|---|
| Rez-de-chaussée | 219 m² | 3 449 | 328 | 21 577 | 29 408 |
| R+1 | 219 m² | 3 449 | 328 | 17 799 | 24 259 |
| R+2 | 219 m² | 3 449 | 328 | 14 022 | 19 110 |
| R+3 | 219 m² | 3 449 | 328 | 10 244 | 13 961 |
| R+4 | 219 m² | 5 919 | 547 | 6 467 | 8 812 |

- **Sous les fondations** : 21 577 kN à l’ELS (29 408 kN à l’ELU), soit en moyenne **260 kN/m** sous les voiles (354 kN/m à l’ELU) ; semelle filante indicative de **1,3 m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.

#### Bâtiment C — 167 m² d’emprise, 13,6 × 12,3 m, 5 niveau(x)
- **Trame porteuse** (façades et refends) : portées 5,95 m / 3 m / 4,65 m dans le sens long, 12,3 m dans le sens court ; portée déterminante de la dalle **5,95 m**.
- **Dalles** : dalle pleine en béton armé d’environ **24 cm** (portée / 25, minimum 20 cm entre logements).
- **Voiles** : façades 18 cm de béton armé (hors isolant), refends séparatifs 20 cm ; 74,6 m de voiles porteurs au rez-de-chaussée.

| Niveau | Plancher porté | G (kN) | Q (kN) | Cumul ELS (kN) | Cumul ELU (kN) |
|---|---|---|---|---|---|
| Rez-de-chaussée | 167 m² | 2 277 | 251 | 14 159 | 19 328 |
| R+1 | 167 m² | 2 277 | 251 | 11 631 | 15 878 |
| R+2 | 167 m² | 2 277 | 251 | 9 103 | 12 427 |
| R+3 | 167 m² | 2 277 | 251 | 6 575 | 8 977 |
| R+4 | 167 m² | 3 629 | 418 | 4 047 | 5 527 |

- **Sous les fondations** : 14 159 kN à l’ELS (19 328 kN à l’ELU), soit en moyenne **190 kN/m** sous les voiles (259 kN/m à l’ELU) ; semelle filante indicative de **0,95 m** de large pour un sol HYPOTHÉTIQUE de 0,20 MPa.

#### Fondations (suggestion)
Type suggéré : **semelles filantes sous voiles, hors gel**.
- Aléa retrait-gonflement des argiles **faible** (M04) : fondations superficielles courantes (NF DTU 13.1), sous réserve de l’étude de sol.
- Zone de sismicité **2** (M04) : pour un bâtiment d’habitation de catégorie d’importance II, les règles parasismiques ne sont en principe pas exigées (arrêté du 22 octobre 2010 modifié) — à confirmer par le bureau d’études.
- Étude géotechnique de conception (mission G2 AVP puis PRO, norme NF P 94-500) à commander avant tout dimensionnement : la contrainte du sol retenue ici (0,20 MPa) n’est qu’une hypothèse.

#### Hypothèses retenues
| Hypothèse | Valeur | Source |
|---|---|---|
| Poids volumique du béton armé | 25 kN/m³ | Eurocode 1 (NF EN 1991-1-1), annexe A |
| Chape et revêtement de sol (plancher courant) | 1 kN/m² | dire d'expert |
| Cloisons légères, charge répartie équivalente | 1 kN/m² | dire d'expert (principe de l'Eurocode 1, NF EN 1991-1-1) |
| Charge d'exploitation de logement (planchers) | 1,5 kN/m² | Eurocode 1 (NF EN 1991-1-1) et son annexe nationale, catégorie A |
| Complexe de toiture (étanchéité ou couverture, isolant, protection) | 2 kN/m² | dire d'expert |
| Charge d'exploitation de toiture non accessible (neige non comptée) | 1 kN/m² | dire d'expert (Eurocode 1, NF EN 1991-1-1, catégorie H ; neige : NF EN 1991-1-3, non calculée) |
| Épaisseur de dalle pleine continue : portée / 25 | 25 | dire d'expert (ratio usuel de prédimensionnement, Eurocode 2 — NF EN 1992-1-1 — pour le calcul) |
| Épaisseur minimale de dalle entre logements (isolement acoustique) | 0,2 m | dire d'expert (réglementation acoustique des logements neufs) |
| Voile de façade en béton armé (hors isolant) | 0,18 m | dire d'expert |
| Voile de refend séparatif entre logements | 0,2 m | dire d'expert (acoustique entre logements) |
| Contrainte du sol supposée à l'ELS (À REMPLACER par l'étude géotechnique G2) | 0,2 MPa | hypothèse de calcul (aucune étude de sol) |
| Largeur minimale de semelle filante | 0,5 m | dire d'expert (largeur courante sous voile ; fondations superficielles : NF DTU 13.1) |
| Coefficient des charges permanentes à l'ELU | 1,35 | Eurocode 0 (NF EN 1990) |
| Coefficient des charges d'exploitation à l'ELU | 1,5 | Eurocode 0 (NF EN 1990) |

**Limites**
- Bâtiment A, Bâtiment B : panneau de 8,85 × 12,3 m porté sur ses quatre côtés ; les 36 cm (portée / 25, dalle portant dans un sens) sont un majorant, réductible par un calcul en dalle portant dans les deux sens. L'appui conseillé recoupe le logement : sa place est à arrêter avec l'architecte.
- Murs porteurs supposés : façades et refends de la maquette ; cloisons non porteuses. Les murs sont supposés filants d'une façade à l'autre (trame lue sur le dessin, à confirmer).
- Charges réparties uniformément sur la longueur des voiles du rez-de-chaussée : les voiles les plus chargés (refends centraux) porteront davantage que la moyenne indiquée.
- Non pris en compte : neige, vent, séisme (calcul dynamique), poussée des terres, sous-sol, balcons, escaliers et ascenseurs, charges ponctuelles.

**Prédimensionnement indicatif, à faire établir par un bureau d’études structure : ce n’est pas une note de calcul.** Les normes sont citées par leur nom pour situer les hypothèses ; aucune vérification réglementaire n’est faite. _Document indicatif, à valider par un professionnel._

## 3. Texte complet de M10 — Ascain, et aperçu de M19

Correctif M10 (`controlePmr.ts`) : AVANT « 17 cm (2,70 m d'étage ÷ 16 marches) » (se lit comme le maximum) ;
APRÈS « 16,9 cm (2,70 m d'étage ÷ 16 marches) » (millimètre ; « 18 cm » reste « 18 cm »).

### Contrôle PMR (indicatif)
Les plans de principe livrés par M08 sont relus contre les règles d’accessibilité des bâtiments d’habitation collectifs neufs (arrêté du 24 décembre 2015 ; code de la construction et de l’habitation). 11 point(s) conforme(s), 0 non conforme(s), 6 non contrôlable(s) sur un plan de principe — aucun verdict global.

| Point | Exigence (texte) | Mesuré sur le plan | Résultat |
|---|---|---|---|
| Cheminement extérieur | largeur ≥ 1,20 m, pente ≤ 5 % (tolérances courtes), dévers ≤ 2 %, ressaut ≤ 2 cm (arrêté du 24 décembre 2015, art. 2) | voirie, cheminements et altimétrie du terrain non dessinés | non contrôlable sur plan de principe |
| Accès au bâtiment | accès de plain-pied depuis le cheminement, commandes et interphonie entre 0,90 m et 1,30 m (arrêté du 24 décembre 2015, art. 2 et 4) | niveau du rez-de-chaussée par rapport au terrain non connu | non contrôlable sur plan de principe |
| Places de stationnement adaptées | au moins 5 % des places des occupants et 5 % des places visiteurs (arrondi à l’unité supérieure), largeur ≥ 3,30 m (arrêté du 24 décembre 2015, art. 3) | stationnement non dessiné ; à titre d’exemple, 12 place(s) (une par logement) → au moins 1 place(s) adaptée(s) | non contrôlable sur plan de principe |
| Circulations communes (halls, paliers) | largeur ≥ 1,20 m (arrêté du 24 décembre 2015, art. 5 (renvoi à l’art. 2)) | 1,60 m de passage libre au plus étroit (largeur du hall ou du palier, volée d’escalier déduite) | conforme |
| Porte d’entrée du bâtiment (hall) | largeur nominale ≥ 0,90 m (passage utile ≥ 0,83 m), seuil ≤ 2 cm (arrêté du 24 décembre 2015, art. 8) | 3 porte(s), la plus étroite 1,40 m de largeur nominale dessinée | conforme |
| Portes d’entrée des logements | largeur nominale ≥ 0,90 m (passage utile ≥ 0,83 m) (arrêté du 24 décembre 2015, art. 11) | 12 porte(s), la plus étroite 0,90 m de largeur nominale dessinée | conforme |
| Portes intérieures des logements | largeur nominale ≥ 0,80 m (passage utile ≥ 0,77 m) (arrêté du 24 décembre 2015, art. 11) | 48 porte(s), la plus étroite 0,80 m de largeur nominale dessinée | conforme |
| Escalier commun — largeur | largeur ≥ 1,00 m entre mains courantes (arrêté du 24 décembre 2015, art. 6) | volée de 1,20 m (mains courantes non dessinées) | conforme |
| Escalier commun — hauteur des marches | hauteur de marche ≤ 17 cm (arrêté du 24 décembre 2015, art. 6) | 16,9 cm (2,70 m d’étage ÷ 16 marches) | conforme |
| Escalier commun — giron | giron ≥ 28 cm (arrêté du 24 décembre 2015, art. 6) | ≈ 28 cm (volée de 4,48 m ÷ 16 marches) | conforme |
| Ascenseur | ascenseur obligatoire dans les parties de bâtiment comportant plus de deux étages de logements au-dessus ou au-dessous du rez-de-chaussée (R+3 et plus) (CCH, art. R.162-3 (ex-R.111-5 ; seuil du décret n° 2019-305, permis déposés depuis le 1er octobre 2019) ; arrêté du 24 décembre 2015, art. 6.2 (caractéristiques)) | logements jusqu’au 1er étage (R+1) ; aucun ascenseur dessiné | conforme |
| Logements accessibles et évolutifs | parmi les logements du rez-de-chaussée ou desservis par ascenseur : au moins 20 % (et au moins un) accessibles dès la construction ; les autres logements desservis par ascenseur évolutifs (rendus accessibles par travaux simples) (CCH, art. R.162-4 (ex-R.111-18-2 ; décret n° 2019-305 pris pour l’art. 64 de la loi ELAN) ; arrêté du 24 décembre 2015, art. 13 et 16) | 12 logement(s) dessiné(s), dont 6 au rez-de-chaussée ; 6 concerné(s) → au moins 2 accessible(s) ; 6 en étage sans ascenseur, non concerné(s) ; désigné(s) accessible(s) sur le plan : A01, B01 | non contrôlable sur plan de principe |
| Circulations intérieures des logements | largeur ≥ 0,90 m (arrêté du 24 décembre 2015, art. 11) | entrées et dégagements de 1,10 m au plus étroit | conforme |
| Unité de vie (logements accessibles) | cuisine, séjour, une chambre, un WC et une salle d’eau au niveau d’accès (arrêté du 24 décembre 2015, art. 13) | 6 logement(s) concerné(s), tous de plain-pied avec séjour, cuisine, chambre et salle d’eau | conforme |
| WC adapté | espace libre de 0,80 × 1,30 m à côté de la cuvette, hors débattement de porte (arrêté du 24 décembre 2015, art. 13) | WC non dessiné séparément (salle d’eau seule sur le plan de principe) | non contrôlable sur plan de principe |
| Chambre de l’unité de vie | lit de 1,40 × 1,90 m avec passages de 0,90 m sur les deux grands côtés et 1,20 m au pied (ou 1,20 m sur les côtés et 0,90 m au pied), et cercle de 1,50 m hors lit (arrêté du 24 décembre 2015, art. 13) | logements désignés accessibles (2 pour 2 exigé(s) : A01, B01) — 2 logement(s) : une chambre d’au moins 2,85 m × 4,20 m accueille lit et cercle | conforme |
| Salle d’eau | cercle de 1,50 m (demi-tour) hors équipements, chevauchements limités admis par l’annexe 2 (débattement de porte, dessous du lavabo) (arrêté du 24 décembre 2015, art. 13) | pièce vide : 1,86 m de diamètre libre au plus petit (A01) ; douche, lavabo et WC non posés | non contrôlable sur plan de principe |

**Contrôle indicatif sur des plans de principe : il ne vaut pas attestation d’accessibilité — à faire vérifier par un contrôleur technique ou un architecte.** _Document indicatif, à valider par un professionnel._

Aperçus (fichiers légers) dans `/home/claude/b/pmr-ouverture-1-apercu/` : `M10-ascain.md`, `M10-r4.md`,
`M10-ascain-controle-pmr.pdf` (16 ko), `M11-ascain.md`, `M11-r4.md`, `M19-ascain.md` (texte du chat),
`M19-ascain-pieces-preparatoires-permis.pdf` (40 ko, 6 pages : pièces, notice PC4, contrôle PMR, coupe PC3, plan de
masse PC2), `M19-ascain-pdf-texte.txt` (texte extrait du PDF). M03 fictif (zone UC, aucune servitude relevée).
Remarque M19 : la mention « Recours à l'architecte OBLIGATOIRE… » figure deux fois (encadré « À signaler » puis
paragraphe « Recours à l'architecte ») — voulu par M10-M19-PERMIS-1, laissé tel quel.

## 4. Ce qu'Albé devra faire pour ouvrir

Grille active en production (lue le 26/12, lecture seule) : 2026-12-n ; M07, M08, M09, M12a, M12b « disponible » ;
M10 49 €, M11 49 €, M19 290 € « bientôt » (prix déjà bons).

1. Déployer `mission-plans-v1` (variante allumée, M10 / M11 corrigés) PUIS `copilot-chat` (texte M11) — voir rapport.
2. Interrupteurs (secrets individuels, sans toucher à la liste `COPILOT_INTERRUPTEURS`) :
   `npx supabase secrets set COPILOT_MISSION_M10_PMR=actif COPILOT_MISSION_M11_STRUCTURE=actif COPILOT_MISSION_M19_PERMIS=actif --project-ref fwvrqngbafqdaekbdfnm`
   Prérequis déjà allumés en production pour M08 tiré de la maquette (à vérifier, sinon M10 / M19 restent « impossible
   ici ») : `COPILOT_M07_MAQUETTE`, `COPILOT_MAQUETTE_3D`, `COPILOT_MISSION_PLANS_MAQUETTE`, `COPILOT_MISSION_M08`.
   M11 dépend de M09 : il faut M09 exécutable (`COPILOT_MISSION_M09_IFC` ou `COPILOT_MISSION_M09`), sinon M11 est
   « dépend de Maquette BIM (IFC), indisponible ».
3. `/admin/tarifs` → « Mission à la carte — modules » : M10 · Contrôle PMR (49 €), M11 · Structure (prédimensionnement)
   (49 €), M19 · Pièces préparatoires au permis (290 €) : Statut « Bientôt » → « Ouvert » → « Publier 3 changements » →
   « Confirmer la publication ».
Retour : `npx supabase secrets unset COPILOT_MISSION_M10_PMR COPILOT_MISSION_M11_STRUCTURE COPILOT_MISSION_M19_PERMIS --project-ref fwvrqngbafqdaekbdfnm`
et « Réactiver » la grille 2026-12-n dans l'historique.

## 5. Escalier demi-tournant

`VARIANTE_ESCALIER` reste `"droit"`. Symbole dessiné dans `plancheSvg.ts` (fonction `symboleDemiTournant`), seulement
pour un demi-tournant DESSINÉ (`palier_m` donné, c'est-à-dire la variante de planPropose) : contour, une ligne par
marche (8 + 8), palier intermédiaire, ligne de foulée (rond au départ, flèche de montée à l'arrivée) passant par le
palier. Géométrie : `geometrieDemiTournant` (la même que la 3D, l'IFC et M10). Volée droite et demi-tournants importés
(sans `palier_m`) : dessin d'avant, identique à l'octet (empreintes des planches inchangées pour la volée droite).
AVANT : tout escalier = contour + ligne au milieu. APRÈS : idem, sauf demi-tournant dessiné → `<g class="escalier demi-tournant">…</g>`.

## 6. Question du coordinateur : SHAB 855 m² au lieu de 744 m² (12 × 62 m²)

Vérifié : l'hypothèse « typologies: null » n'est PAS la cause. Sans détail, `listeTypologies` suppose déjà 25 % T2,
50 % T3, 25 % T4, soit 3 T2 + 6 T3 + 3 T4 pour 12 : passer explicitement `{ T2: 3, T3: 6, T4: 3 }` donne **exactement la
même maquette** (SHAB 855, SDP 1 093, total 1 599 341,19 €). Cause réelle, géométrique (planPropose) :
- logements traversants de 12 m de profondeur, chambres côte à côte (≥ 2,90 m chacune) : un T4 fait 95,3 m² (cible
  82), un T3 62,7 m² (cible 65), un T2 48,3 m² (cible 45) ;
- la largeur d'un côté de cage est la plus grande des logements empilés (`largeurCote`) : un T3 posé sur un T4 en
  prend la largeur (95,7 m²), un T2 sur un T3 aussi (63,1 m²).
Options (non faites, à décider) : (a) empiler des typologies identiques par côté de cage (gain estimé ≈ −48 m² :
SHAB ≈ 807 m²) ; (b) pour approcher 744 m², une autre distribution (logements mono-orientés desservis par palier,
chambres en profondeur) — changement de planPropose important ; (c) transmettre la SHAB cible de M06 à M07 /
planPropose pour réduire la profondeur des plots. Toute option change les goldens (commit « À VALIDER PAR ALBÉ »).

## Tests

- Nouveaux : `src/lib/maquette3d-bim/pmrOuverture1.test.ts` (7), `supabase/functions/copilot-chat/agent/pmr-ouverture-1.test.ts` (2).
- `npm test` : **2803 / 2787 / 0**, 16 ignorés (base 2796 / 2780 / 0).
- Fonctions ciblées (pmr, permis, mission-plans-v1, mission-m10-m19, mission-bim-maquette, pmr-ouverture-1,
  tout-en-ligne-1, plans-moteur-2, + plansConformes2 / planchesCpu1 / pmrOuverture1) : 102 / 102.
- Ensemble des fonctions : 3446 tests, 19 échecs = les 16 connus + MM5 + INTERRUPTEURS-1 statique (vise
  `mission-m13b.ts`, non touché, rouge sur mep-62) + `taille-chat-1-noms-courts` (vert seul : 6/6, charge).
- `npx tsc -b` : 0 erreur. `npx vite build` : OK au 2e essai (1er tué par manque de mémoire).

## Commit « À VALIDER PAR ALBÉ » — tests existants modifiés

| Test | AVANT | APRÈS |
|---|---|---|
| `plansConformes2.test.ts` (interrupteurs) | `VARIANTE_CHAMBRE_ACCESSIBLE === "aucune"`, défaut = « droit / aucune » | `"econome"`, défaut = « droit / econome » ; « aucune » explicite vérifié sans mention PMR |
| `plansConformes2.test.ts` (économe) | `avant = proposerPlan(ENTREE_ASCAIN)` | `avant = …variantes: { chambre_accessible: "aucune" }` |
| `planchesCpu1.test.ts` | défaut | variante « aucune » explicite : empreinte mep-61 `3f63d05042e4c28a` gardée |
| `pmr-articles-1.test.ts` | chambre essai non conforme, « 2,75 m × 4,20 m » | conforme, « 2 pour 2 exigé(s) : A01, B01 … 2,85 m × 4,20 m » |
| `mission-m10-m19.test.ts` | M10 : 1 non conforme (chambre) | 0 non conforme ; chambre « A01, B01 … conforme » ; marche « 16,9 cm » |
| `plans-orientation-1.test.ts` (Ascain 1 parcelle) | pdf `6320d0352cf0c346`, RDC `5c8c85338965b79f`, dpgf `05e91695b27182d6` | pdf `79657c2c10801b0c`, RDC `ed7f225563991133`, dpgf `c3f1ebfbe47ade9a` (masse et R+1 inchangés) |
| `planches-format-1.test.ts` (bande, off) | pdf `8ab69120926efe32`, RDC `803eb2c3f13e00f1`, dpgf `9685fb0a79bbaec7` | pdf `b746ac83c0e95d5a`, RDC `dae4fe49babaaaf1`, dpgf `13ca3c0f51af05af` |
| `planches-format-1.test.ts` (bande, redressée) | pdf `07011b4bbacf965d`, RDC `d94a0337ec0b3e2a`, dpgf `9685fb0a79bbaec7` | pdf `9ac650f7aa7810b1`, RDC `4ad957a3c20efbda`, dpgf `13ca3c0f51af05af` |

`planches-cpu-1.test.ts` (bande courbe, 16 combinaisons) — chaque nouvelle valeur relue une à une contre le contenu des
fichiers (plan de masse et R+1 inchangés partout ; changent : réponse, PDF, RDC, IFC, DPGF) :

AVANT :
```
  'R0F0:plans': { reponse: 'dcdf0c5de6f0b22d', 'plans-de-principe.pdf': 'fd3903c6150280d7', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': 'b7d63ae9daf9cf43', 'plan-R+1.svg': 'a655f0c10325aecd' },
  'R0F0:ifc': { reponse: '285cd3873103b1ed', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R0F0:structure': { reponse: '5335e5f38bb1c581' },
  'R0F0:chiffrage+dpgf': { reponse: 'f5ce15882e483d02', 'dpgf.xlsx': '80ba4555c51d4a66' },
  'R1F0:plans': { reponse: '21c1b54fc3b7c5e1', 'plans-de-principe.pdf': '5cdee87f29af8a19', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': '9af7a46633c26355', 'plan-R+1.svg': 'cf305d376eb4ad5e' },
  'R1F0:ifc': { reponse: '9e7a20d80de778d2', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R1F0:structure': { reponse: 'a47323c66a89ca10' },
  'R1F0:chiffrage+dpgf': { reponse: '4896c98e78927be0', 'dpgf.xlsx': '80ba4555c51d4a66' },
  'R0F1:plans': { reponse: '79bbb938f9da2551', 'plans-de-principe.pdf': 'd7cf40a2b0155004', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'cc3609c3657716d7', 'plan-R+1.svg': 'df6d9d6e21c08049' },
  'R0F1:ifc': { reponse: 'e7ca39cd6c684927', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R0F1:structure': { reponse: '7d224d27a58113bb' },
  'R0F1:chiffrage+dpgf': { reponse: 'a54b9c9e3bb680a4', 'dpgf.xlsx': '80ba4555c51d4a66' },
  'R1F1:plans': { reponse: '3637c75db14b9a2c', 'plans-de-principe.pdf': '80752c4ffe72e4e8', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'aba8a0a308d97c89', 'plan-R+1.svg': '1ead57ac8aa64117' },
  'R1F1:ifc': { reponse: '4b28bf43b0735972', 'maquette-bim.ifc': '5c71d5fb20e87491' },
  'R1F1:structure': { reponse: '0200a1095dc09460' },
  'R1F1:chiffrage+dpgf': { reponse: 'f4ab8bd75dc2ae87', 'dpgf.xlsx': '80ba4555c51d4a66' },
```
APRÈS :
```
  'R0F0:plans': { reponse: '3ebae7b6b5f10cce', 'plans-de-principe.pdf': '557bca5352723db1', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': 'e675632d113a8396', 'plan-R+1.svg': 'a655f0c10325aecd' },
  'R0F0:ifc': { reponse: '9a4c4fc5498a9e23', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R0F0:structure': { reponse: '6d689882c33c0737' },
  'R0F0:chiffrage+dpgf': { reponse: '2cb01864c1cc03d3', 'dpgf.xlsx': '1134383d20bd6e85' },
  'R1F0:plans': { reponse: '80db8189a4e17428', 'plans-de-principe.pdf': '23850f02c9ca3829', 'plan-de-masse.svg': '46c13b789ed71255', 'plan-RDC.svg': '8aa69dfcd337f5d4', 'plan-R+1.svg': 'cf305d376eb4ad5e' },
  'R1F0:ifc': { reponse: '50041964712ffc1f', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R1F0:structure': { reponse: '4c7274d6688578e7' },
  'R1F0:chiffrage+dpgf': { reponse: '43a2fab4090d3b2d', 'dpgf.xlsx': '1134383d20bd6e85' },
  'R0F1:plans': { reponse: '5a7f50295c12bb4f', 'plans-de-principe.pdf': '20a3283921922baa', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'ad7f84d6d6e8b4e7', 'plan-R+1.svg': 'df6d9d6e21c08049' },
  'R0F1:ifc': { reponse: 'd1cebc4d61c5b759', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R0F1:structure': { reponse: '85777a2e59f6fc75' },
  'R0F1:chiffrage+dpgf': { reponse: '1c3df940bf5e02f0', 'dpgf.xlsx': '1134383d20bd6e85' },
  'R1F1:plans': { reponse: '8bed85638ef207de', 'plans-de-principe.pdf': 'ee75c7b8057ae811', 'plan-de-masse.svg': 'fb427e7b7c557a99', 'plan-RDC.svg': 'cde7e83dbbb78caf', 'plan-R+1.svg': '1ead57ac8aa64117' },
  'R1F1:ifc': { reponse: '8c510e75ce04b9b0', 'maquette-bim.ifc': 'd649a7f2f1b4f7ef' },
  'R1F1:structure': { reponse: 'cb10026df2260758' },
  'R1F1:chiffrage+dpgf': { reponse: '50566e19817f16af', 'dpgf.xlsx': '1134383d20bd6e85' },
```
