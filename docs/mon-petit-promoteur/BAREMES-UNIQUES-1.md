# BAREMES-UNIQUES-1 — un seul barème de coût de construction (17/12/2026)

Agent BAREMES-UNIQUES-1, branche `baremes-uniques-1` depuis `mep-54` (fa1ab1fc). `supabase/functions/copilot-chat/` :
**non modifié**. Aucun montant affiché ne change : le seul code branché (`dossierDepuisEntree`) ne calcule rien de
nouveau tant que l'appelant ne passe pas l'option `repereBareme`, et aucun appelant ne la passe.

> ⚠️ Tous les ratios ci-dessous sont des **hypothèses internes Mimmoza à valider par Albé**. Aucune source extérieure
> n'est citée ou inventée. Les seules données lues en base l'ont été en LECTURE SEULE le 17/12/2026.

---

## 1. État des lieux : cinq barèmes, pas quatre

| | Barème | Où | Nature | Base de prix | Géographie | Ce qu'il inclut |
|---|---|---|---|---|---|---|
| a | **Base** | tables `couts_construction_reference` (12 lignes), `couts_zone_coefficient`, `indices_construction` ; fonction `couts-construction-v1` (outil chat `get_couts_construction`, M13 via COHERENCE_1) | ratio €/m² SDP, fourchette min/max | avril 2026 × BT01 (dernier / 2026-04 : 139,1 / 137,5 = ×1,0116 au 17/12) | zone ABC de la commune (`zonage_abc`) : A bis 1,30 · A 1,20 · B1 1,10 · B2 1,00 · C 0,95 | « bâtiment » ; pas de ligne « individuel groupé » |
| b | **Site** | `src/spaces/promoteur/lib/constructionCostModel.ts` (page Simulation travaux) | ratio bâtiment × leviers (niveaux, toiture, volets) + ascenseur obligatoire R+3 | « marché 2025-2026 » (non daté) | 7 **régions** choisies à la main (IDF 1,18 … détendues 0,93) | bâtiment + annexes ; VRD, honoraires, aléas en % à part |
| c | **Contrôle** | `BAREME_2026` dans `_shared/finance/controleCoutTravaux.ts` (COPILOT_CHIFFRAGE_CONTROLE, éteint) | copie de (a) | avril 2026, **non indexée BT01** | zone ABC (copie) | comme (a) |
| d | **Maquette** | `grilleReferenceStudio.ts` × `quantitatifMaquette.ts` → vue BIM, M12a/M12b (`mission-plans-v1`) | **prix unitaires × quantités** (pas un ratio) | grille valeur 2026-09 | coefficient **départemental** (`coefficientsRegionauxStudio.ts`) | lots 00 à 18 dessinés ; ascenseur seulement si gaine dessinée ; garde-corps, réseaux enterrés non comptés |
| e | **Moteur** | `bilan/defauts.ts`, `constructionCostRefs.ts` (`COUT_BATIMENT_REF_EUR_M2_SDP`) | ratio unique **1 850 €/m² SDP** | — | **aucune** | « forfait tout compris », mais le moteur ajoute VRD 6 %, extérieurs 3 %, aléas, MOE, BET, DO |

Trois systèmes géographiques différents (zone ABC, région, département) et trois dates de valeur (avril 2026, sept. 2026,
« 2025-2026 ») : deux causes d'écart indépendantes des ratios eux-mêmes.

Correction au constat d'origine : **Ascain est en zone B1** (`zonage_abc`, 64065), pas B2/C. La fourchette du contrôle
pour Ascain (collectif R+2 standard) est donc 1 925 – 2 420 €/m² SDP (centre 2 145), et non 1 750 – 2 200.

## 2. Tableau comparatif

**Méthode** (code : `src/lib/chiffrage/comparaisonBaremes.ts`, rejouable, testé) :
- 4 cas types, chacun avec SA maquette, dont les surfaces servent à TOUS les barèmes :
  - maison 110 m² SHAB R+1 = maison de démonstration (`public/visite-demo`, 160 m²) **réduite en plan par homothétie**
    (×0,829 ; approximation : ouvertures réduites de même) ;
  - 3 maisons en bande = 3 de ces maisons accolées par les pignons (typologie COLLECTIF-1 : maison, non superposées) ;
  - collectif R+1 12 logements = maquette proposée d'Ascain (`ENTREE_ASCAIN`) ;
  - collectif R+4 30 logements = maquette proposée sur un terrain SYNTHÉTIQUE 60 × 40 m (3 cages, 5 niveaux).
- Zones : commune représentative lue dans `zonage_abc` — A Lyon (69), B1 Ascain (64), B2 Périgueux (24), C Guéret (23).
  Pour (b), région du site **supposée** : Lyon → Rhône-Alpes 1,06 ; Ascain, Périgueux → moyenne nationale 1,00 ;
  Guéret → zones détendues 0,93. Pour (d), coefficient du département : 69 → 1,04 ; 64 → 1,03 ; 24 et 23 → 0,97.
- Gamme **standard** partout. (b) : toiture en pente pour les maisons, plate pour les collectifs ; volets roulants
  manuels (défaut du site) ; VRD, honoraires, aléas, parking, balcons à 0 ; ascenseur compté seulement s'il est
  obligatoire (R+4). (d) : total des lots **hors lots 01 (terrassements-VRD, dont branchements) et 18 (extérieurs)**,
  comme le contrôle du coût ; colonne « lots 01+18 compris » pour mémoire ; lot 00 (installation de chantier) inclus.
- Rien de tout cela n'inclut honoraires, aléas, parking, taxes, foncier.
- Chaque cellule : **€ HT/m² SDP / € HT/m² SHAB** (SHAB = SDP × SDP/SHAB du cas), puis l'écart au **centre de la base (a)**.
  En **gras** : écart au-delà de ±10 % (seuil proposé, § 3.4).

#### Maison individuelle 110 m² SHAB (R+1) — SDP 110 m², SHAB 110 m² (SDP/SHAB 1)

| Zone (commune) | a. base (fourchette) | b. site | c. contrôle | d. maquette | e. moteur | d. maquette lots 01+18 compris |
|---|---:|---:|---:|---:|---:|---:|
| A (Lyon) | 1 942 / 1 942 (1 700–2 246) | 2 136 / 2 136 +10,0 % | 1 920 / 1 920 −1,2 % | 1 705 / 1 705 **−12,2 %** | 1 850 / 1 850 −4,8 % | 1 817 / 1 817 |
| B1 (Ascain) | 1 780 / 1 780 (1 558–2 059) | 2 015 / 2 015 **+13,2 %** | 1 760 / 1 760 −1,2 % | 1 688 / 1 688 −5,2 % | 1 850 / 1 850 +3,9 % | 1 800 / 1 800 |
| B2 (Périgueux) | 1 619 / 1 619 (1 416–1 872) | 2 015 / 2 015 **+24,5 %** | 1 600 / 1 600 −1,2 % | 1 590 / 1 590 −1,8 % | 1 850 / 1 850 **+14,3 %** | 1 695 / 1 695 |
| C (Guéret) | 1 538 / 1 538 (1 345–1 778) | 1 874 / 1 874 **+21,9 %** | 1 520 / 1 520 −1,2 % | 1 590 / 1 590 +3,4 % | 1 850 / 1 850 **+20,3 %** | 1 695 / 1 695 |

#### 3 maisons en bande (3 × 110 m², R+1, mitoyennes) — SDP 330 m², SHAB 330 m² (SDP/SHAB 1)

| Zone (commune) | a. base (fourchette) | b. site | c. contrôle | d. maquette | e. moteur | d. maquette lots 01+18 compris |
|---|---:|---:|---:|---:|---:|---:|
| A (Lyon) | 1 942 / 1 942 (1 700–2 246) | 1 810 / 1 810 −6,8 % | 1 920 / 1 920 −1,2 % | 1 581 / 1 581 **−18,6 %** | 1 850 / 1 850 −4,8 % | 1 639 / 1 639 |
| B1 (Ascain) | 1 780 / 1 780 (1 558–2 059) | 1 708 / 1 708 −4,1 % | 1 760 / 1 760 −1,2 % | 1 566 / 1 566 **−12,0 %** | 1 850 / 1 850 +3,9 % | 1 623 / 1 623 |
| B2 (Périgueux) | 1 619 / 1 619 (1 416–1 872) | 1 708 / 1 708 +5,5 % | 1 600 / 1 600 −1,2 % | 1 475 / 1 475 −8,9 % | 1 850 / 1 850 **+14,3 %** | 1 529 / 1 529 |
| C (Guéret) | 1 538 / 1 538 (1 345–1 778) | 1 588 / 1 588 +3,3 % | 1 520 / 1 520 −1,2 % | 1 475 / 1 475 −4,1 % | 1 850 / 1 850 **+20,3 %** | 1 529 / 1 529 |

#### Collectif R+1, 12 logements (Ascain, maquette proposée) — SDP 1 095 m², SHAB 855 m² (SDP/SHAB 1,28)

| Zone (commune) | a. base (fourchette) | b. site | c. contrôle | d. maquette | e. moteur | d. maquette lots 01+18 compris |
|---|---:|---:|---:|---:|---:|---:|
| A (Lyon) | 2 367 / 3 030 (2 124–2 671) | 1 980 / 2 534 **−16,4 %** | 2 340 / 2 995 −1,2 % | 1 418 / 1 815 **−40,1 %** | 1 850 / 2 368 **−21,8 %** | 1 475 / 1 888 |
| B1 (Ascain) | 2 170 / 2 778 (1 947–2 448) | 1 868 / 2 391 **−13,9 %** | 2 145 / 2 746 −1,2 % | 1 404 / 1 797 **−35,3 %** | 1 850 / 2 368 **−14,7 %** | 1 461 / 1 870 |
| B2 (Périgueux) | 1 973 / 2 525 (1 770–2 226) | 1 868 / 2 391 −5,3 % | 1 950 / 2 496 −1,2 % | 1 322 / 1 692 **−33,0 %** | 1 850 / 2 368 −6,2 % | 1 376 / 1 761 |
| C (Guéret) | 1 874 / 2 399 (1 682–2 114) | 1 737 / 2 223 −7,3 % | 1 853 / 2 372 −1,2 % | 1 322 / 1 692 **−29,4 %** | 1 850 / 2 368 −1,3 % | 1 376 / 1 761 |

#### Collectif R+4, 30 logements (maquette proposée) — SDP 2 715 m², SHAB 2 136 m² (SDP/SHAB 1,27)

| Zone (commune) | a. base (fourchette) | b. site | c. contrôle | d. maquette | e. moteur | d. maquette lots 01+18 compris | d + ascenseurs (1/cage) |
|---|---:|---:|---:|---:|---:|---:|---:|
| A (Lyon) | 2 549 / 3 237 (2 307–2 914) | 2 109 / 2 678 **−17,3 %** | 2 520 / 3 200 −1,2 % | 1 339 / 1 701 **−47,5 %** | 1 850 / 2 350 **−27,4 %** | 1 362 / 1 730 | 1 397 / 1 774 |
| B1 (Ascain) | 2 337 / 2 968 (2 114–2 671) | 1 990 / 2 527 **−14,9 %** | 2 310 / 2 934 −1,2 % | 1 326 / 1 684 **−43,2 %** | 1 850 / 2 350 **−20,8 %** | 1 349 / 1 713 | 1 383 / 1 756 |
| B2 (Périgueux) | 2 124 / 2 697 (1 922–2 428) | 1 990 / 2 527 −6,3 % | 2 100 / 2 667 −1,2 % | 1 249 / 1 586 **−41,2 %** | 1 850 / 2 350 **−12,9 %** | 1 270 / 1 613 | 1 303 / 1 655 |
| C (Guéret) | 2 018 / 2 563 (1 826–2 307) | 1 850 / 2 350 −8,3 % | 1 995 / 2 534 −1,2 % | 1 249 / 1 586 **−38,1 %** | 1 850 / 2 350 −8,3 % | 1 270 / 1 613 | 1 303 / 1 655 |

Contrôle : le collectif R+1 en B1 donne **1 599 341,19 € HT** lots compris, exactement le chiffrage d'Ascain de
COLLECTIF-1 (1 870,57 €/m² SHAB ; 1 461 €/m² SDP). Variante R+4 « + ascenseurs » : 1 ascenseur par cage au prix de la
grille (35 000 € + 3 arrêts supplémentaires × 5 000 €, × coefficient du département) — la maquette proposée ne dessine
pas de gaine, le quantitatif le signale (lot 17) sans le chiffrer.

### Lecture

1. **(c) = (a) à 1,2 % près partout** : seule différence, l'indexation BT01 que la fonction applique et que la copie
   du contrôle n'applique pas. Une seule vraie source, deux états d'indexation.
2. **La maquette (d) concorde avec la base pour les maisons** (−12 % à +3 %), mais est **29 à 48 % sous la base pour
   les collectifs**. Ramenée au m² SDP, Ascain vaut 1 404 €/m² (hors lots 01/18) contre 2 145 au centre de la base B1 :
   c'est le vrai écart, masqué par la comparaison « 1 871 €/m² SHAB contre une fourchette en m² SDP ». Les ascenseurs
   n'expliquent que ~35 €/m² SDP sur le R+4. Postes que la maquette déclare elle-même non comptés : ascenseur sans gaine
   (lot 17), garde-corps des baies en étage et de trémie (lot 08), réseaux enterrés jusqu'en limite (lot 01). L'écart
   restant (≈ 600 à 900 €/m² SDP) n'est **pas expliqué** à ce stade : soit la base est haute pour un collectif simple,
   soit le quantitatif oublie des postes du collectif. **À trancher par Albé** (D-BU-2) avant toute convergence.
3. **Le site (b)** est au-dessus de la base pour la maison isolée (+10 à +25 % : 1 950 contre 1 600 en B2) et en dessous
   pour le collectif (−5 à −17 % : 1 850 + leviers contre 1 950 / 2 100). L'individuel groupé du site (1 650) est le
   plus proche de la base « maison » — la base n'a pas de ligne individuel groupé.
4. **Le défaut du moteur (e)**, sans zone : juste en zone C pour un collectif R+1, −15 à −27 % en zone A/B1 pour un
   collectif, +14 à +20 % en B2/C pour une maison. C'est le mécanisme de l'incident du 15/12 (coût trop bas en zone tendue).
5. Les coefficients géographiques divergent entre eux : Guéret (C) et Périgueux (B2) ont le même coefficient maquette
   (0,97) ; Lyon (A, ×1,20 en base) n'a que ×1,04 dans la maquette et ×1,06 sur le site.

## 3. Proposition : UNE source de vérité

### 3.1 Laquelle
**La base (a)** — `couts_construction_reference` × `couts_zone_coefficient` × BT01 — pour tout coût **au ratio**
(€ HT/m² SDP). Pourquoi :
- c'est la seule en **base** : modifiable sans déploiement, millésimée, calée sur un indice (BT01) relu à chaque appel ;
- elle est **zonée par commune** (`zonage_abc`), ce que ni le site ni la maquette ni le moteur ne font ;
- elle est **déjà servie** au chat (`get_couts_construction`) et à M13, et **déjà copiée** dans le contrôle (c) ;
- elle porte des **fourchettes** (bas / centre / haut), indispensables au contrôle et aux scénarios banque.

La **grille de la maquette (d) reste la source des prix UNITAIRES** (chiffrage détaillé par lot) : elle ne remplace pas
le ratio, elle s'y **confronte** (repère barème, § 4). Un chiffrage détaillé hors fourchette n'est pas faux par
principe : il doit dire pourquoi (postes non comptés, prestations).

### 3.2 Conversion SHAB ↔ SDP (explicite, `baremeUnique.ts`)
- Tout coût affiché l'est **dans les deux unités**, avec la règle dite.
- **Mesurées** quand la maquette existe : SDP approchée du dessin (nu intérieur des façades, refends, halls et paliers
  compris, AVANT les déductions de l'art. R.111-22 dont 10 % des surfaces desservies par des parties communes
  intérieures) et SHAB (pièces des logements). Mesuré : **1,281** (Ascain), **1,271** (R+4).
- **Hypothèse** sinon (`SDP_SUR_SHAB_HYPOTHESE`, à valider) : collectif **1,28** (les mesures ci-dessus) ; maison
  **1,00** (la maquette d'une maison dessine des pièces jointives : SDP et SHAB confondues ; un ratio réel plus élevé est
  probable).
- €/m² SHAB = €/m² SDP × (SDP / SHAB). La SDP approchée étant AVANT déductions, la SDP réglementaire serait plus
  petite → le €/m² SDP réglementaire de la maquette serait plus élevé (écart à la base un peu réduit).

### 3.3 Plan de convergence (lots, chacun derrière un interrupteur éteint)

| Lot | Contenu | Interrupteur | Touche copilot-chat ? |
|---|---|---|---|
| **BU-1 (ce lot)** | module pur `baremeUnique.ts` (référence = fonction du contrôle, conversion SHAB↔SDP, repère barème, seuil), option `repereBareme` du dossier M12, comparaison des 5 barèmes + test de cohérence à registre | `COPILOT_BAREME_UNIQUE`, `VITE_BAREME_UNIQUE` (déclarés, lus par personne) | non |
| BU-2 | **Brancher le repère** : `mission-plans-v1` passe `repereBareme` (zone ABC de la commune, BT01 lu en base) ; vue BIM du site affiche « soit X €/m² SDP — barème Y–Z (zone …) » | idem | non (mission-plans-v1 + site) |
| BU-3 | **Contrôle du coût indexé** : la fourchette du contrôle reçoit le coefficient BT01 (ou est servie par `couts-construction-v1`) → (c) = (a) ; quand le coût vient de la DPGF de la maquette (M12, vue BIM), surface de comparaison = SDP mesurée de la maquette et postes non comptés rappelés | `COPILOT_BAREME_UNIQUE` | oui (chatBilan / M13) |
| BU-4 | **Défaut du moteur** : quand la commune est connue, le défaut 1 850 est remplacé par le centre de la base (typologie, niveaux, zone) — le chat n'aurait plus de bilan « sans zone » | idem | oui |
| BU-5 | **Site** : `RATIO_BATIMENT` lu de la base (ou de la copie unique) et zone ABC à la place des régions ; leviers (complexité, toiture, volets, ascenseur) gardés comme modificateurs | `VITE_BAREME_UNIQUE` | non |
| BU-6 | **Réconcilier la grille collectif et la base** après la décision D-BU-2 : postes du collectif manquants dans le quantitatif, ou ratios de la base revus ; retirer les lignes du registre au fur et à mesure | — | non |
| BU-7 | **Une seule géographie** (D-BU-4) ; ligne « individuel groupé » dans la base (migration préparée dans `migrations_a_decider/`) si Albé la veut (D-BU-3) | — | non |

### 3.4 Seuil X
**X = 10 %** (`SEUIL_ECART_BAREMES_PCT`) : c'est à peu près la demi-largeur des fourchettes de la base (collectif R+2
standard 1 750 – 2 200 autour de 1 950 : −10 % / +13 %). Au-delà, deux barèmes ne disent plus la même chose pour un
promoteur. Proposition à valider (D-BU-1).

## 4. Lot livré (BU-1)

### Fichiers
| Fichier | Nature |
|---|---|
| `supabase/functions/_shared/finance/baremeUnique.ts` | **nouveau**, pur : interrupteurs, `SEUIL_ECART_BAREMES_PCT`, `SDP_SUR_SHAB_HYPOTHESE`, `surfacesSdpShab`, `referenceBareme` (= `fourchetteReference` du contrôle, + indexation si donnée), `ecartPct`, `LOTS_HORS_BAREME`, `repereBareme` |
| `src/lib/maquette3d-bim/dossierProposition.ts` | modifié : option `repereBareme`, champ `repere_bareme` (absents par défaut) |
| `src/lib/chiffrage/comparaisonBaremes.ts` | **nouveau**, pur : les 4 maquettes des cas types, `comparerBaremes` (tableau § 2) ; importé par les tests seulement |
| `src/lib/chiffrage/baremeUnique.test.ts` | **nouveau**, 6 tests |
| `src/lib/chiffrage/baremesCoherence.test.ts` | **nouveau**, 5 tests (registre des divergences) |

`controleCoutTravaux.ts`, `couts-construction-v1`, `constructionCostModel.ts`, la grille et le quantitatif : **non
modifiés** (la copie BAREME_2026 reste unique ; `baremeUnique.ts` la relit par `fourchetteReference`).

### AVANT / APRÈS — `src/lib/maquette3d-bim/dossierProposition.ts`

Imports — AVANT
```ts
import { planMasseSvg, plancheNiveauSvg, type PlancheSvg } from "./plancheSvg.ts";
```
APRÈS
```ts
import { planMasseSvg, plancheNiveauSvg, type PlancheSvg } from "./plancheSvg.ts";
// BAREMES-UNIQUES-1 : repère « barème au ratio » (même source que le contrôle du coût), seulement si l'appelant le demande.
import { LOTS_HORS_BAREME, repereBareme, type RepereBareme } from "../../../supabase/functions/_shared/finance/baremeUnique.ts";
```

`DossierProposition` — AVANT
```ts
  readonly constats: readonly string[];
  readonly mention: string;
}
```
APRÈS
```ts
  readonly constats: readonly string[];
  readonly mention: string;
  /** BAREMES-UNIQUES-1 : présent SEULEMENT avec l'option `repereBareme` (aucun appelant ne la passe encore). */
  readonly repere_bareme?: RepereBareme;
}
```

`OptionsDossier` — AVANT
```ts
  readonly reunir?: (geo: unknown) => unknown;
}
```
APRÈS
```ts
  readonly reunir?: (geo: unknown) => unknown;
  /** BAREMES-UNIQUES-1 (…) Absente : dossier identique à l'octet (testé). */
  readonly repereBareme?: { readonly zone?: string | null; readonly gamme?: "economique" | "standard" | "premium" | null; readonly coefIndexation?: number | null } | null;
}
```

Fin de `dossierDepuisEntree` — AVANT
```ts
  return {
    ok: true,
    dossier: {
      version: VERSION_DOSSIER_PROPOSITION, empreinte, maquette, bilan: r.bilan, departement, chiffrage, dpgf,
      dpgfCsv: dpgfEnCsv(dpgf, { nom: titre }), planches, constats, mention: MENTION_PROPOSITION,
    },
  };
```
APRÈS
```ts
  // BAREMES-UNIQUES-1 : option absente → rien calculé, rien ajouté (sortie d'avant).
  const repere = o.repereBareme ? repereBareme({
    montantHT: chiffrage.total_ht,
    lotsExclusHT: chiffrage.corps_etat.filter((l) => LOTS_HORS_BAREME.includes(l.lot)).reduce((s, l) => s + l.montant_ht, 0),
    sdpM2: r.bilan.sdp_approchee_m2, shabM2: r.bilan.shab_m2,
    typologie: q.typologie.typologie, niveaux: r.bilan.niveaux,
    gamme: o.repereBareme.gamme ?? null, zone: o.repereBareme.zone ?? null, coefIndexation: o.repereBareme.coefIndexation ?? null,
    nonChiffres,
  }) : null;
  if (repere) constats.push(...repere.phrases.slice(0, 2));
  return {
    ok: true,
    dossier: {
      version: VERSION_DOSSIER_PROPOSITION, empreinte, maquette, bilan: r.bilan, departement, chiffrage, dpgf,
      dpgfCsv: dpgfEnCsv(dpgf, { nom: titre }), planches, constats, mention: MENTION_PROPOSITION,
      ...(repere ? { repere_bareme: repere } : {}),
    },
  };
```

Exemple de repère (Ascain, zone B1, option donnée — non affiché aujourd'hui) :
« Repère barème : 1 537 424 € HT hors lots 01 et 18 (61 918 € HT comptés à part), soit 1 404 €/m² SDP et 1 798 €/m² SHAB.
SDP 1 095 m² et SHAB 855 m² mesurées (SDP / SHAB = 1,28). » — « Barème Mimmoza au ratio (collectif jusqu’à R+2, gamme
standard, zone B1) : 1 925 – 2 420 €/m² SDP (centre 2 145), soit 2 746 €/m² SHAB au centre ; écart au centre −34,5 %
(au-delà de ±10 %). »

### Test de cohérence (`baremesCoherence.test.ts`)
Compare (b), (c), (d), (e) à (a) sur les 16 cas × zones. Il **échoue** si une **nouvelle** paire dépasse ±10 %, ou si une
divergence inscrite au **registre** (27 paires, valeurs du tableau) s'aggrave de plus de 5 points ou change de sens.
Une divergence qui se résorbe ne fait pas échouer : la retirer du registre dans le lot qui la résorbe. Il vérifie aussi
qu'Ascain B1 = 1 599 341,19 € HT et que (c) × BT01 = (a) à 1 € près. Conséquence pour les autres lots : un changement
de la grille, du quantitatif, du modèle du site ou du défaut du moteur qui **creuse** un écart fera rougir ce test —
c'est voulu ; le registre se met à jour dans un commit « À VALIDER PAR ALBÉ ».

### Tests
- `npm test` : **2687 tests / 2670 réussis / 1 échec / 16 ignorés** (base 2676 / 2660 / 0 + 11 nouveaux). L'échec est
  `livrablesUx1Front.test.ts` « A2 — BOUT EN BOUT site … (< 20 s) » : 47 s sous la charge de la machine (agents en
  parallèle) ; **relancé seul : 6 / 6 réussis**. Non lié (chronométrage).
- Nouveaux : `node --import ./scripts/crochets-tests.mjs --test src/lib/chiffrage/*.test.ts` → 11 / 11.
- `npx tsc -b` : **0 erreur**.
- Fonctions (Node) : controleCoutTravaux, mission-plans-v1/logique, plans-moteur-2, couts-construction-v1/zone,
  sousSolBilan → **35 / 35**.
- `npx vite build` : **non mené à terme ici** — tué 4 fois par le noyau (mémoire de la machine partagée avec les autres
  agents de nuit). Sans effet attendu : aucun fichier modifié ou ajouté n'est importé par le site (`dossierProposition.ts`
  n'est importé que par `mission-plans-v1` et les tests ; `src/lib/chiffrage/*` par les tests seulement). À relancer
  sur le poste d'Albé (commande dans le script de vérification).
- Tailles :
  - `mission-plans-v1 : sources 39 fichiers, 662681 octets -> copie 29 fichiers, 215773 octets (0.216 Mo ; plafond 4000000)`
    (avant : copie 26 fichiers, 207815 octets ; +3 fichiers : baremeUnique, controleCoutTravaux, interrupteurs).
  - `copilot-chat : … copie 328 fichiers, 3895224 octets` : **inchangé** (copilot-chat n'importe ni baremeUnique ni dossierProposition).

### Interrupteurs
- `COPILOT_BAREME_UNIQUE` (serveur, `valeurInterrupteur`) et `VITE_BAREME_UNIQUE` (site) : **déclarés, éteints, lus par
  aucun appelant dans ce lot**. Ne pas les allumer : sans effet tant que BU-2 n'est pas livré.

### Ce que verra Albé
Rien à l'écran. Seul effet de déploiement : `mission-plans-v1` embarque 3 petits fichiers de plus (sortie identique,
testée). Le déploiement de `mission-plans-v1` n'est **pas nécessaire** pour ce lot (à faire avec BU-2).

## 5. Décisions pour Albé
- **D-BU-1** — Seuil de divergence X = **10 %** ? (proposé : demi-largeur des fourchettes de la base.)
- **D-BU-2** — Collectifs : la maquette est 29–48 % sous la base. Qui a raison ? (a) la base est haute pour un petit
  collectif simple ; (b) le quantitatif oublie des postes du collectif (lesquels ? parties communes, balcons, garde-corps,
  VMC collective, désenfumage…) ; (c) les deux. Décision nécessaire avant BU-6.
- **D-BU-3** — Ligne « individuel groupé » dans la base ? (Aujourd'hui : barème « maison » appliqué, le site a 1 650 €
  standard.) Si oui, valeurs à fixer par Albé.
- **D-BU-4** — Une seule géographie : zone ABC (base), département (maquette) ou région (site) ? Proposition : zone ABC
  pour le ratio, coefficient départemental gardé pour la grille de prix unitaires, et région du site retirée (BU-5).
- **D-BU-5** — SDP/SHAB par défaut : collectif 1,28 (mesuré sur 2 maquettes, avant déductions R.111-22) et maison 1,00 ?
- **D-BU-6** — Le défaut du moteur (1 850 €) : le remplacer par le centre de la base dès que la commune est connue (BU-4) ?

## 6. Récapitulatif pour Codex
Voir le compte rendu de l'agent (bloc autonome).
