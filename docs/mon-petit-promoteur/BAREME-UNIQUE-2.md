# BAREME-UNIQUE-2 — rendre cohérents le chiffrage M12a et le contrôle du coût des travaux (26/12/2026)

Agent BAREME-UNIQUE-2, branche `bareme-unique-2` depuis `mep-62` (29550776). Interrupteur **`COPILOT_BAREME_ALIGNE`**
(serveur, éteint) + constante **`QUANTITATIF_BAREME_ALIGNE = false`** (site). Éteint : sorties identiques (testé).

> Règle suivie : aucun chiffre n'a été choisi pour « tomber dans la fourchette ». Chaque prix est un ouvrage EXISTANT de la
> grille (`grilleReferenceStudio.ts`, valeur 2026-09) ; chaque règle de métré nouvelle est marquée **[H]** ; chaque
> coefficient a sa source. **Résultat honnête : même aligné, le chiffrage d'Ascain reste SOUS la fourchette** (−8 % sous
> le bas). L'écart restant est dit, chiffré, et renvoyé aux décisions D-BU2-1 à 6.

## 1. Constat (reproduit au centime)

Mission du 26/12 (Ascain, 12 logements R+1, programme souhaité 875,29 m² SDP / 744 m² SHAB, prix ECLN 4 804 €/m² TTC,
foncier saisi 100 000 €, marge cible 10 %). Reproduit par la chaîne réelle M13 + contrôle (lots de la maquette de la
fixture d'Ascain, mis à l'échelle du total de production 1 614 843 € — la fixture donne 1 599 341 €, géométrie synthétique
de même surface) : **marge 21,82 %**, avertissement « 1 774 €/m² SDP retenu, fourchette 1 925 – 2 420 (centre 2 145) »,
**7,2 % au centre**. Identique à la production.

## 2. D'où vient l'écart — poste par poste (Ascain, € HT)

Le contrôle compare **le coût d'un bâtiment** à **une fourchette qui n'est pas sur la même base**. Quatre causes de
mesure, puis des ouvrages manquants, puis un reste.

### 2.1 Causes de MESURE (aucun ouvrage en jeu)

| # | Cause | AVANT | Constat | Effet |
|---|---|---|---|---|
| a | **Surface** : le coût est celui de la maquette dessinée, divisé par la SDP du **programme** | 1 552 926 € / 875 m² = 1 774 €/m² | la maquette proposée dessine 1 093 m² de SDP approchée (SHAB 855 m²) ; SDP réglementaire estimée 1 093 × 0,90 = **984 m²** (art. R.111-22 8° du code de l'urbanisme : −10 % des surfaces d'habitation desservies par des parties communes intérieures ; trémies déjà déduites par planPropose) | 1 579 €/m² sur le même bâtiment. **Le bâtiment chiffré dépasse le programme vendu de 12,4 %** (855 contre 744 m² SHAB) : M07 passe `typologies: null`, planPropose prend sa répartition par défaut |
| b | **Géographie** : fourchette × zone ABC B1 (×1,10), chiffrage × département 64 (×1,03) | — | les deux barèmes sont « France hors IdF / métropole » à ×1 (`couts_construction_reference.perimetre = france_hors_idf` ; grille « France métropolitaine hors coefficient régional »). Le coefficient du département est une estimation recalée à mi-chemin sur l'enquête EPTB 2024 du SDES ; le ×1,10 de zone B1 est une hypothèse (zonage de tension du logement, pas du coût de construction) | centre 2 145 → 2 009 |
| c | **Date** : fourchette avril 2026 non réindexée, grille valeur 2026-09 | — | BT01 2026-09 = 139,1 ; 2026-04 = 137,5 (table `indices_construction`, INSEE BDM 001710986, relue en lecture seule le 26/12) → ×1,0116 | centre 2 009 → **2 032** |
| d | **Rejeu de la marge** : au centre, le contrôle repasse en mode ratio (VRD 6 % + extérieurs 3 % du moteur) au lieu de garder les lots 01/18 chiffrés (61 918 €) | — | deux périmètres VRD dans le même rejeu | aligné : lots 01/18 gardés, seul le bâtiment change |

Périmètre lot par lot, vérifié : la fourchette et le contrôle comptent le bâtiment **hors** lots 01 (VRD) et 18
(extérieurs), **hors** aléas et honoraires ; lot 00 (installation de chantier) **compris** des deux côtés. Les honoraires
de chantier (OPC, CSPS, contrôle technique) sont des honoraires : comptés à part dans le bilan (BET, MOE), ni d'un côté
ni de l'autre — **pas une cause**. Parkings : ligne « collectif R+2 standard » = « parkings de surface » (= VRD /
extérieurs, hors comparaison) — **pas une cause pour Ascain** ; ligne « R+4 standard » = « parking **partiellement
enterré** » — **cause pour le R+4** (D-BU2-4).

### 2.2 Ouvrages que la maquette ne quantifiait pas (prix de la grille, coefficient 1,03, à l'échelle de production ×1,0101)

| Poste | Lot | Règle | € HT | €/m² (984) | Statut |
|---|---|---|---:|---:|---|
| Portes palières (12), porte de hall + contrôle d'accès (3), boîtes aux lettres (12), chape isophonique des étages (526 m²), main courante + signalisation PMR (3 volées), garde-corps des baies en étage (14,4 ml) | 07, 08, 10, 11 | ECART-COLLECTIF-1 (`QUANTITATIF_COLLECTIF_COMPLET`) | 56 948 | 58 | **ajouté** (aligné) |
| Isolation / enduit des façades sur la hauteur d'étage (2,70 m, rive de plancher comprise, au lieu de 2,50 sous plafond) | 06 | écart d'altitude entre niveaux ; voiles NON relevés (la dalle de 20 cm est déjà au prix du plancher) | 8 771 | 9 | **ajouté** |
| Garde-corps de trémie | 08 | **[H]** deux côtés de la boîte de l'escalier dessiné (les deux autres contre la cage), `garde-corps-metal` 330 €/ml | 5 956 | 6 | **ajouté** (la ligne « non chiffrée » disparaît) |
| Placards | 10 | **[H]** un par chambre (24), `placard` 750 € | 18 727 | 19 | **ajouté** |
| Ascenseur | 17 | R+1 : non obligatoire (obligation à partir de R+3) | 0 | 0 | sans objet ici ; R+4 : 1 par cage (ECART-COLLECTIF-1) |
| Volets roulants | 07 | 1 par baie (`volet-roulant` 650 €) — **prestation, pas une obligation** | (34 489) | (35) | **non ajouté** → D-BU2-3 |
| Réseaux enterrés jusqu'en limite | 01 | hors comparaison (lot 01) | — | — | sans effet sur le contrôle |
| Local poubelles / vélos, enduit des plafonds béton, revêtement des marches, descentes EP, sécurité incendie des communs | — | **aucun prix dans la grille** | non estimé | ? | **non inventé** → D-BU2-5 |

### 2.3 Cascade (Ascain, production)

| Étape | Coût bâtiment / SDP | Centre de référence | Écart au centre | Écart au bas |
|---|---:|---:|---:|---:|
| AVANT (contrôle de production) | 1 774 (sur 875 m²) | 2 145 (B1, avril 2026) | −17,3 % | −7,8 % |
| a. même bâtiment (984 m²) | 1 579 | 2 145 | −26,4 % | |
| b. même géographie (×1,03) | 1 579 | 2 009 | −21,4 % | |
| c. même date (BT01 ×1,0116) | 1 579 | 2 032 | −22,3 % | |
| + ouvrages de la grille (2.2) | **1 671** | **2 032** | **−17,8 %** | **−8,4 %** (bas 1 823) |
| *pour mémoire : + volets roulants* | *1 706* | *2 032* | *−16,0 %* | |

**Reste non expliqué : ≈ 361 €/m², ≈ 355 000 € HT.** Candidats : ouvrages sans prix (2.2, dernière ligne) ; forfaits
par logement des lots 14-16 (24 250 € / logement hors coefficient, quelle que soit la taille) ; et la base elle-même, qui
est une hypothèse interne (« barème Mimmoza (hypothèse, à confirmer par devis) », lu en base). Repère extérieur, à titre
indicatif : Banque des Territoires, *Éclairages* n° 33 — logements sociaux en maîtrise d'ouvrage directe, **travaux de
construction 1 790 €/m² de surface utile en 2023** (France entière, hors foncier ; VRD comptés avec le foncier selon
*Éclairages* n° 25 ; base HT/TTC non précisée ; non réindexé). Ce repère est **sous** la base Mimmoza (1 950 €/m² **SDP**
en B2, une SDP étant plus grande qu'une surface utile) : il plaide pour une base haute pour un petit collectif simple —
mais logement social ≠ prestations d'un promoteur privé. **Pas de conclusion forcée : D-BU2-1.**

## 3. Ce qui est livré (derrière `COPILOT_BAREME_ALIGNE`, éteint)

1. **Quantitatif complété** (`quantitatifMaquette.ts`, option `baremeAligne`, constante `QUANTITATIF_BAREME_ALIGNE`) :
   collectif complet d'ECART-COLLECTIF-1 + 3 postes du § 2.2 ; prix et ouvrages de la grille seulement ; maisons
   inchangées. `mission-plans-v1` passe l'option quand l'interrupteur est allumé (M12a / M12b / DPGF).
2. **Bâtiment chiffré transmis** : M12a ajoute `maquette_chiffree` (SDP approchée, SHAB, niveaux, coefficient du
   département, date de valeur) à ses données, allumé seulement.
3. **Contrôle aligné** (`controleCoutTravaux.ts`, entrée `alignement`) : fourchette = BAREME_2026 (B2 = ×1) ×
   coefficient du chiffrage × BT01 2026-09/2026-04 ; coût retenu = bâtiment hors 01/18 ÷ SDP estimée du bâtiment chiffré ;
   phrase « même bâtiment / même géographie / même date » ; phrase d'écart de surface au programme (> 5 %) ; mention
   dédiée. M13 rejoue la marge et la charge foncière « seul le bâtiment change » (lots 01/18 gardés).

Rien n'est aligné pour un bilan au ratio ni pour le chat (`calculer_bilan_financier` avec DPGF du site) : leur coût n'a
pas de « bâtiment chiffré ».

## 4. AVANT / APRÈS sur les cas

### Ascain (production : lots mis à l'échelle de 1 614 843 € ; foncier saisi 100 000 € ; marge cible 10 %)

| | AVANT (éteint) | APRÈS (allumé) | *pour mémoire : bâtiment ramené au programme (875 m²)* |
|---|---:|---:|---:|
| Coût travaux M12a HT hors aléas | 1 614 843 € | 1 705 245 € (+90 402) | *1 462 245 € (bâtiment) + 61 918 € (lot 01)* |
| Coût bâtiment / m² SDP du contrôle | 1 774 (÷ 875) | 1 671 (÷ 984) | *1 671* |
| Fourchette (bas – centre – haut) | 1 925 – 2 145 – 2 420 (B1, avril 2026) | 1 823 – 2 032 – 2 292 (×1,03, BT01) | |
| Verdict | **SOUS la fourchette** | **SOUS la fourchette** (−8,4 % sous le bas) | |
| Marge sur CA HT | 21,8 % | 18,1 % | *25,5 %* |
| Marge si bâtiment au centre | 7,2 % (ratio, VRD en %) | 3,4 % (centre × 984 m², lots 01/18 gardés) | *12,5 % (centre × 875 m²)* |
| Charge foncière admissible (marge 10 %) | 436 307 € | 330 505 € | *542 391 €* |
| CF admissible si bâtiment au centre | 19 895 € | 0 € (inatteignable) | *172 180 €* |

Lecture : aligné, le contrôle ne se « rassure » pas — il dit la même chose, mieux mesurée, et fait apparaître la vraie
anomalie de surface : **la maquette chiffrée est 12,4 % plus grande que le programme vendu** (colonne « pour mémoire » :
si le bâtiment chiffré était celui du programme, marge 25,5 %, et 12,5 % au centre). C'est D-BU2-2.

### R+4, 30 logements (terrain synthétique 60 × 40 m ; programme = maquette, SDP 2 437 m², SHAB 2 136 m² ; même prix, foncier saisi 500 000 € [H])

| | AVANT | APRÈS |
|---|---:|---:|
| Coût travaux HT hors aléas | 3 662 495 € | 4 078 972 € (+416 477, dont 3 ascenseurs 154 500) |
| Coût bâtiment / m² SDP | 1 477 | 1 648 |
| Fourchette (bas – centre – haut) | 2 090 – 2 310 – 2 640 | 1 980 – 2 188 – 2 501 |
| Verdict | SOUS (−29 % sous le bas) | SOUS (−17 % sous le bas) |
| Marge sur CA HT | 34,3 % | 28,4 % |
| Marge si bâtiment au centre | 2,1 % | 9,5 % |
| Charge foncière admissible (marge 10 %) | 2 488 850 € | 2 001 958 € |
| CF admissible si bâtiment au centre | 0 € | 461 715 € |

Ici, surface programme = surface chiffrée : l'alignement ne joue que sur la géographie, la date, le rejeu (lots 01/18) et
les ouvrages. Reste ≈ 540 €/m² sous le centre, dont le **parking partiellement enterré** que la ligne R+4 de la base
inclut et que la maquette n'a pas (D-BU2-4), le désenfumage d'escalier selon la famille du bâtiment (à vérifier, pas de
prix), et le prix de l'ascenseur (D-EC-7).

## 5. AVANT / APRÈS du code (blocs modifiés)

`src/lib/maquette3d-bim/quantitatifMaquette.ts`
AVANT
```ts
  const complet = !maison && (o.collectifComplet ?? QUANTITATIF_COLLECTIF_COMPLET);
```
APRÈS
```ts
  // BAREME-UNIQUE-2 : éteint (défaut) ou maison → `aligne` faux, rien ne change.
  const aligne = !maison && !!(o.baremeAligne ?? QUANTITATIF_BAREME_ALIGNE);
  const complet = !maison && (aligne || (o.collectifComplet ?? QUANTITATIF_COLLECTIF_COMPLET));
```
AVANT
```ts
        acc.ajouter({ lot: "06", ouvrage: sys.ouvrage, unite: "m2", quantite: net, regle: "surface nette des façades (ouvertures déduites)", hypotheses: [sys.regle, `revêtement « ${fin.nom} »`], niveau: n, element: elF,
```
APRÈS
```ts
        const netF = aligne ? Math.max(0, L * hEtage(n, H) - vide) : net;
        acc.ajouter({ lot: "06", ouvrage: sys.ouvrage, unite: "m2", quantite: netF, regle: aligne ? "surface nette des façades sur la hauteur d’étage, rive de plancher comprise (ouvertures déduites)" : "surface nette des façades (ouvertures déduites)", hypotheses: aligne ? [sys.regle, `revêtement « ${fin.nom} »`, HYP_BAREME_ALIGNE] : [sys.regle, `revêtement « ${fin.nom} »`], niveau: n, element: elF,
```
AVANT
```ts
      ajouterEscalier(acc, n, n < niveauMax, maison, null, cleP(centre(e.polygone_m)));
```
APRÈS
```ts
      const bt = boite(e.polygone_m);
      ajouterEscalier(acc, n, n < niveauMax, maison, null, cleP(centre(e.polygone_m)), aligne && n < niveauMax ? (bt[2] - bt[0]) + (bt[3] - bt[1]) : null);
```
AVANT (`ajouterEscalier`)
```ts
  if (!maison && !meuble) acc.ajouter({ lot: "08", ouvrage: null, cle: "garde-corps-tremie", … quantite: null, regle: "pourtour des trémies", niveau: n + 1,
```
APRÈS
```ts
  if (!maison && !meuble && gcTremieMl !== null) acc.ajouter({ lot: "08", ouvrage: "garde-corps-metal", cle: "garde-corps-tremie", designation: "Garde-corps de trémie d’escalier", unite: "ml", quantite: gcTremieMl, source: "estime", … });
  else if (!maison && !meuble) acc.ajouter({ lot: "08", ouvrage: null, cle: "garde-corps-tremie", … quantite: null, regle: "pourtour des trémies", niveau: n + 1,
```
Ajouts : option `baremeAligne`, constantes `QUANTITATIF_BAREME_ALIGNE = false` et `HYP_BAREME_ALIGNE`, fonction locale
`hEtage`, bloc « un placard par chambre » (avant « Ascenseurs »), paramètre `gcTremieMl = null` d'`ajouterEscalier`.

`src/lib/maquette3d-bim/dossierProposition.ts`
AVANT `const q = quantifierMaquette(maquette, { meubles: [] });`
APRÈS `const q = quantifierMaquette(maquette, o.baremeAligne ? { meubles: [], baremeAligne: true } : { meubles: [] });` (+ option `baremeAligne?` d'`OptionsDossier`).

`supabase/functions/mission-plans-v1/logique.ts` / `production.ts`
AVANT `const r = produireLivrables({ …, ...(formatIso ? { formatIso: true } : {}) });`
APRÈS `const aligne = valeurInterrupteur(lire, INTERRUPTEUR_BAREME_ALIGNE) === 'actif';` puis `…, ...(aligne ? { baremeAligne: true } : {}) });` ; `produireLivrables` transmet `baremeAligne` à `dossierDepuisProposition`.

`supabase/functions/_shared/finance/controleCoutTravaux.ts`
AVANT
```ts
  const ref = fourchetteReference(e.typologie ?? null, e.niveaux ?? null, e.gamme ?? null, e.zoneAbc ?? null);
  const sdp = fini(e.sdpM2) && e.sdpM2 > 0 ? e.sdpM2 : 0;
```
APRÈS
```ts
  const al = e.alignement && fini(e.alignement.sdpBatimentM2) && e.alignement.sdpBatimentM2 > 0 && fini(e.alignement.coefGeographique) && e.alignement.coefGeographique >= 0.8 && e.alignement.coefGeographique <= 1.6 ? e.alignement : null;
  const ref0 = fourchetteReference(e.typologie ?? null, e.niveaux ?? null, e.gamme ?? null, al ? 'B2' : e.zoneAbc ?? null);
  const kAl = al ? al.coefGeographique * BT01_GRILLE_SUR_BAREME.coef : 1;
  const ref = al ? { ...ref0, zone: normaliserZone(e.zoneAbc), coefficient_zone: al.coefGeographique, bas_eur_m2_sdp: r2(ref0.bas_eur_m2_sdp * kAl), central_eur_m2_sdp: r2(ref0.central_eur_m2_sdp * kAl), haut_eur_m2_sdp: r2(ref0.haut_eur_m2_sdp * kAl) } : ref0;
  const sdpBilan = fini(e.sdpM2) && e.sdpM2 > 0 ? e.sdpM2 : 0;
  const collectifRef = (e.typologie ?? 'collectif') === 'collectif';
  const sdp = al ? r2(al.sdpBatimentM2 * (collectifRef ? 1 - DEDUCTION_SDP_PARTIES_COMMUNES : 1)) : sdpBilan;
```
Ajouts : `INTERRUPTEUR_BAREME_ALIGNE`, `baremeAligneActif`, `BT01_GRILLE_SUR_BAREME`, `DEDUCTION_SDP_PARTIES_COMMUNES`,
`AlignementControle`, `MENTION_CONTROLE_ALIGNE`, entrée `alignement?`, sortie `alignement?`, deux phrases (allumé seulement).

`supabase/functions/copilot-chat/agent/` — **touché minimalement** (signalé) :
- `mission-plans-maquette.ts` (`donneesChiffrage`) : + `maquette_chiffree` si `COPILOT_BAREME_ALIGNE=actif` ;
- `mission-m13-chiffrage.ts` (`coutDepuisChiffrage`) : + `maquette` lu sans confiance, seulement si présent ;
- `chiffrage-controle-m13.ts` : `alignementM13` (lit l'interrupteur) et rejeu aligné (lots 01/18 gardés) ;
- `mission-carte-reels.ts` : 2 lignes — import, et `...alignementM13(cout)` dans la branche « chiffrage au barème ».

AVANT (`mission-carte-reels.ts`)
```ts
        ? { sourceCout: (coherence ? coutBaremeDuPrealable(c.prealable)?.source : null) ?? null, chiffrageParLot: false, chiffrageAuBareme: true }
```
APRÈS
```ts
        ? { sourceCout: (coherence ? coutBaremeDuPrealable(c.prealable)?.source : null) ?? null, chiffrageParLot: false, chiffrageAuBareme: true, ...alignementM13(cout) }
```

## 6. Tests
- Nouveaux : `src/lib/chiffrage/baremeAligne.test.ts` (7 ; npm test) — interrupteur, éteint = quantitatif identique
  (Ascain 1 599 341,19, R+4 3 662 495,37), allumé (Ascain 1 688 840,45, R+4 4 078 972,00, 24 placards, plus de ligne
  lot 08 sans quantité), dossier identique à l'octet sans l'option, contrôle identique sans `alignement`, contrôle aligné.
  `supabase/functions/copilot-chat/agent/bareme-unique-2.test.ts` (3 ; fonctions) — chaîne réelle M07 → mission-plans-v1
  → M12a → M13 : éteint = constat de production (1 925 – 2 420, 7,2 % au centre, aucune donnée nouvelle) ; allumé
  (984 m², 1 823 – 2 292, sous la fourchette, 18,8 % → 3,4 % au centre) ; garde « copilot-chat allumé sans bâtiment
  transmis » et « éteint avec bâtiment transmis ».
- `npm test` : **2803 / 2787 / 0** (base 2796 / 2780 / 0 + 7).
- Fonctions (Node) : chiffrage-controle-m13, mission-m13-chiffrage, ordre-m12-m13-1, plans-moteur-2, m13b-foncier-1,
  fiabilite-m06-m13-1, controleCoutTravaux, chatBilan, **mission-plans-v1 (dont planches-cpu-1 : empreintes à l'octet de
  mep-61, interrupteur éteint)** : **103 / 103**. Nouveau : 3 / 3.
- `npx tsc -b` : 0 erreur. **Aucun test existant ni golden modifié.**
- `npx vite build` : **tué 2 fois par manque de mémoire** (machine partagée). Le site importe `quantitatifMaquette.ts`
  (vue BIM) : constante éteinte, comportement inchangé ; tsc vert. À relancer sur le poste d'Albé.
- Tailles : `copilot-chat : … copie 334 fichiers, 3978748 octets (3.979 Mo ; plafond 4000000)` (base 3 964 829 ;
  +13 919) ; noms courts : `copie 334 fichiers, 3612826 octets` (base 3 608 802) ;
  `mission-plans-v1 : … copie 40 fichiers, 322607 octets` (base 319 998).

## 7. Interrupteurs
- `COPILOT_BAREME_ALIGNE` (serveur, `valeurInterrupteur`) : lu par **mission-plans-v1** (quantitatif) ET **copilot-chat**
  (données M12a, contrôle de M13). Allumer les deux fonctions ensemble. Allumé d'un seul côté : sans effet dangereux
  (copilot-chat seul : contrôle d'avant ; mission-plans-v1 seul : chiffrage complété, contrôle d'avant).
- `QUANTITATIF_BAREME_ALIGNE` (constante du site, vue BIM) : `false`.

## 8. Ce que verra Albé (allumé)
M12a / DPGF : 4 postes de plus pour un collectif (lots 06, 08, 10 + ceux d'ECART-COLLECTIF-1), hypothèse « BAREME-UNIQUE-2 »
sur chaque ligne. M13 : encart « Contrôle du coût des travaux » au même périmètre, avec la phrase « même bâtiment, même
géographie, même date », et la phrase d'écart de surface au programme quand elle dépasse 5 %.

## 9. Décisions pour Albé
- **D-BU2-1** — La base `couts_construction_reference` (hypothèse interne) est-elle haute pour un petit collectif simple ?
  Même aligné, Ascain reste à −18 % du centre ; le repère Banque des Territoires (social, 1 790 €/m² SU 2023) est sous la
  base. Revoir la ligne collectif R+2 standard, ou la garder et accepter « sous la fourchette » pour ce type d'opération ?
- **D-BU2-2** — **Surface** : la maquette proposée (855 m² SHAB) est 15 % plus grande que le programme vendu (744 m²).
  À corriger côté M07 / planPropose (passer les typologies ou la SHAB cible — périmètre de PMR-OUVERTURE-1), ou
  ramener le coût au programme ? Effet sur Ascain : marge 18,1 % → 25,5 % (colonne « pour mémoire »).
- **D-BU2-3** — Volets roulants dans un collectif proposé (+35 €/m², 34 489 € à Ascain) : défaut « aucun » ou « roulants » ?
- **D-BU2-4** — Ligne R+4 standard « parking partiellement enterré » comparée à une maquette sans parking : ligne sans
  parking, ou parking chiffré à part ?
- **D-BU2-5** — Prix à fournir (absents de la grille) : local poubelles / vélos, enduit des plafonds, marches, descentes EP,
  sécurité incendie, désenfumage d'escalier.
- **D-BU2-6** — Une seule géographie : coefficient du **département** pour le contrôle d'un chiffrage (choix de ce lot,
  sourcé SDES à mi-chemin) ou zone ABC partout ? (= D-BU-4.) Règles [H] à valider : garde-corps de trémie sur deux côtés,
  un placard par chambre, façades sur la hauteur d'étage.

## 10. Sources
- Code de l'urbanisme, art. R.111-22 (déduction de 10 %) — rappel sur service-public.gouv.fr (fiche F2868).
- Banque des Territoires, *Éclairages* n° 33 « Le prix de revient des logements sociaux face aux tensions inflationnistes »
  (2019 – mai 2024) ; *Éclairages* n° 25 (2021, définition « foncier = terrain + VRD »).
- INSEE, index BT01, série 001710986 (table `indices_construction`, lecture seule 26/12/2026).
- Tables `couts_construction_reference` (périmètre `france_hors_idf`, source « barème Mimmoza (hypothèse, à confirmer
  par devis) ») et grille `grille-mimmoza-2026-09-v3` (dépôt).
