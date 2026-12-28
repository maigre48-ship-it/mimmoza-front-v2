# BAREME-UNIQUE-3 — décisions d'Albé du 28/12 sur le contrôle du coût des travaux (28/12/2026)

Agent BAREME-UNIQUE-3, branche `bareme-unique-3` depuis `mep-64` (838ee9ad = production). Tout est derrière
**`COPILOT_BAREME_ALIGNE`** (serveur, éteint ; seule la valeur « actif » allume). **Éteint : sorties identiques** (testé :
M12a, M13, quantitatif, dossier). Aucun nouvel interrupteur.

Décisions appliquées : **D-BU2-1** (ligne « petit collectif simple »), **D-BU2-3** (volets roulants par défaut),
**D-BU2-4** (R+4 comparé sans parking, parking en poste à part). D-BU2-2 (maquette au programme) est chez
MAQUETTE-PROGRAMME-1 : non traitée ici.

> Règle suivie : aucune valeur choisie pour « tomber dans la fourchette ». Le centre de la nouvelle ligne vient d'une
> source publique, convertie et indexée par un calcul écrit et testé ; tout ce qui n'a pas de source est marqué **[H]**
> (hypothèse à valider par Albé).

## 1. Sources (lues le 28/12/2026)

| # | Source | Ce qu'on en prend | Unité / base |
|---|---|---|---|
| S1 | Banque des Territoires, *Éclairages* n° 33 « Le prix de revient des logements sociaux face aux tensions inflationnistes » (2024) — https://www.banquedesterritoires.fr/ressources/etude/eclairages-ndeg33-le-prix-de-revient-des-logements-sociaux-face-aux-tensions-inflationnistes (PDF : https://www.banquedesterritoires.fr/sites/default/files/mz2_migrations/publications/documents/116737.pdf) | maîtrise d'ouvrage directe, poste **construction 1 790 €/m² de surface utile en 2023** (1 470 en 2019) ; foncier = terrain + VRD + dépollution ; honoraires et taxes dans « autres charges » ; ≈ 66 m² SU par logement ; échantillon 334 500 logements / 16 800 opérations (≈ 20 logements par opération) | **€/m² SU**, euros courants 2023, France entière (toutes zones), collectif et individuel mêlés, **HT/TTC non précisé** |
| S2 | Arrêté du 9 mai 1995 (surfaces annexes) — https://www.financement-logement-social.logement.gouv.fr/IMG/pdf/03_arrete_du_9_mai_1995_cle07b13b.pdf ; définition de la SU rappelée par la MEL — https://www.lillemetropole.fr/sites/default/files/2022-10/PTZMEL%20-%20Attestation%20SU_0.pdf | **SU = SHAB (CCH R.111-2) + ½ des surfaces annexes** (caves, celliers, balcons… à usage exclusif, ≥ 1,80 m) | définition |
| S3 | INSEE, index BT01 (série 001710986) : 2023 mensuel (128,4 · 129,7 · 130,6 · 130,5 · 130,3 · 130,3 · 129,7 · 130,6 · 130,2 · 130,3 · 130,3 · 130,6), relevé https://www.weblex.fr/chiffres-cles/indice-national-du-batiment-bt-01-tous-corps-d-etat-annee-2023 ; 2026-04 = 137,5 et 2026-09 = 139,1 (table `indices_construction`, lecture seule) | moyenne 2023 = **130,125** ; ×137,5 / 130,125 = **×1,0567** | indice base 2010 |
| S4 | Cerema, compte rendu GT1 du Réseau national des aménageurs (4/07/2019, chiffres Sareco) — https://www.reseaunationalamenageurs.logement.gouv.fr/IMG/pdf/cr_gt1_rna_juillet_2019_-_tee_parkings_-_vf.pdf | **souterrain 20 à 40 k€ HT la place** (hors très grandes villes) ; **parc au sol 2 à 5 k€ HT** ; silo 10 à 15 k€ HT. Aucun chiffre pour le semi-enterré | € HT / place, 2019, non réindexé |
| repère | Rapport Rivaton sur la RE2020 (juillet 2025) — https://www.vie-publique.fr/files/rapport/pdf/299511.pdf | observatoire Action Logement (bailleurs sociaux) : 1 797 €/m² en 2023 → 2 570 €/m² sur les 5 premiers mois de 2025 ; « 1 435 € par m² de surface de plancher » comme base d'un surcoût | **unité, type et base non précisés** : cité pour mémoire, **non utilisé** |

Cherché sans résultat exploitable (pas de prix de construction neuve collectif) : DREAL Grand Est (rénovation),
Cerema RE2020 Occitanie (maison seule), chiffres clés OLS 2023, jeu CDC data.gouv (coût TOTAL, pas la construction),
rapport du Sénat r25-120. **Aucune source publique trouvée pour un collectif PRIVÉ** : d'où le [H].

## 2. D-BU2-1 — ligne « petit collectif simple » [H] (€ HT/m² SDP, base B2 ×1, avril 2026, comme la base)

```
centre = 1 790 €/m² SU (S1, 2023) × SU/SHAB 1,05 [H] ÷ SDP/SHAB 1,15 [H] × BT01 137,5 / 130,125 (S3)
       = 1 790 × 0,9130 × 1,0567 = 1 727 → 1 730
bas  = 1 730 × 1 750 / 1 950 = 1 553 → 1 550      (même largeur relative que la ligne « collectif R+2 standard ») [H]
haut = 1 730 × 2 200 / 1 950 = 1 952 → 1 950      (= le CENTRE de la ligne R+2 standard, qui reste pour le collectif courant)
```
- SU/SHAB 1,05 [H] : SU = SHAB + ½ annexes (S2) ; 5 % d'annexes pondérées supposés (balcons, celliers). Sensibilité :
  1,00 → 1 645 ; 1,10 → 1 809.
- SDP/SHAB 1,15 [H] : **mesuré sur les maquettes Mimmoza** après la déduction de 10 % de l'art. R.111-22 (Ascain
  984 / 855 = 1,151 ; R+4 2 437 / 2 136 = 1,141).
- Limites dites : logement social (prestations ≠ promoteur privé), collectif ET individuel mêlés, France entière (zones A
  et A bis comprises : l'équivalent B2 serait plutôt plus bas), HT/TTC non précisé (si TTC à TVA réduite, l'HT est plus bas),
  BT01 a progressé moins vite que le coût de construction mesuré par S1 (+17 % contre +22 % sur 2019-2023).
- **Règle de choix (testée)** : collectif, gamme standard, **au plus 3 niveaux (R+2)**, **nombre de logements connu et
  ≤ 20** (≈ taille moyenne d'opération de S1 [H]), **ascenseur absent** et **sous-sol absent**, aucun parking enterré
  (un parking en surface ne l'exclut pas : il est en VRD). Une donnée **inconnue** ou une condition manquée → ligne
  « collectif R+2 standard » (1 750 – 1 950 – 2 200), raison dite dans une phrase « Ligne de référence (BAREME-UNIQUE-3) ».
  Économique / premium, maison, niveaux inconnus : lignes de la base, inchangées.
- Données du programme : M12a transmet (allumé) `logements` (dessinés), `ascenseur` (lot 17 chiffré > 0) et
  `sous_sol: false` (la maquette PROPOSÉE de planPropose ne dessine aucun niveau enterré) ; M13 les lit sans confiance.

## 3. D-BU2-4 — R+4 sans parking ; parking en poste à part

```
déduction = ½ place semi-enterrée [H] × 1 place / logement [H] × 18 000 € HT (COUT_PLACE_SOUS_SOL.bas, hypothèse Mimmoza ;
            cohérent sous le bas de S4 « souterrain 20 à 40 k€ ») ÷ (66 m² SU × 1,15 / 1,05 = 72,3 m² SDP / logement)
          = 9 000 / 72,3 = 124,5 → 125 €/m² SDP
R+4 standard sans parking = (1 900 ; 2 100 ; 2 400) − 125 = 1 775 – 1 975 – 2 275  [H]
```
Ordre obtenu, cohérent : petit collectif simple 1 730 < R+2 courant 1 950 < R+4 sans parking 1 975 < R+4 avec parking 2 100.
**Poste à part** (aligné seulement), quand le programme a du stationnement (`alignement.parking`, ou places en sous-sol
déclarées) : jamais dans le bâtiment comparé ; « déjà compté dans le bilan » si un poste stationnement / sous-sol existe,
sinon ordre de grandeur et fourchette par place : **sous-sol 20 000 – 25 000 [H] – 40 000** (S4) ; **semi-enterré
18 000 – 18 000 – 25 000 [H]** (aucune source publique) ; **en surface 2 000 – 3 500 [H] – 5 000** (S4). Sans parking :
la ligne sans parking s'applique, rien n'est ajouté. La phrase d'avant « le barème suppose déjà un parking partiellement
enterré » n'est plus dite en mode aligné. M12a de la maquette proposée ne transmet pas de parking (planPropose n'en dessine pas).

## 4. D-BU2-3 — volets roulants par défaut
Avec `baremeAligne` (mission-plans-v1 allumé), le dossier de la maquette proposée passe `voletsParDefaut: "roulants"` au
quantitatif : **1 volet roulant par fenêtre ou baie de façade**, ouvrage `volet-roulant` de la grille (650 € HT × coefficient
du département). Seulement pour un collectif et seulement si aucun réglage « Extérieur » n'est donné (choix de
l'utilisateur gardé ; la vue BIM du site passe ses réglages : inchangée). Texte : hypothèse « volets roulants inclus par
défaut » sur chaque ligne, constat du dossier repris en M12a / M12b :
« Volets roulants inclus par défaut : 51 (un par fenêtre ou baie de façade), 34 145 € HT ; modifiables (réglages « Extérieur ») ».

## 5. Résultats (fixtures synthétiques ; chaîne réelle M07 → mission-plans-v1 → M12a → M13)

Montants au niveau de la fixture (BAREME-UNIQUE-2 donnait aussi ceux « à l'échelle de production » ×1,0101 : les €/m²
de ce tableau sont ceux de la fixture, 1 654 au lieu de 1 671 pour BU-2).

### Ascain — 12 logements R+1, programme 875,29 m² SDP / 744 m² SHAB ; maquette chiffrée SDP 984 m² (1 093 × 0,9), SHAB 855 ; foncier saisi 100 000 €

| | Éteint (production) | BU-2 allumé | **BU-3 allumé** |
|---|---:|---:|---:|
| M12a HT hors aléas | 1 599 341,19 | 1 688 840,45 | **1 722 984,95** (+34 144,50 volets) |
| Coût bâtiment / m² SDP | 1 756 (÷ 875) | 1 654 (÷ 984) | **1 689** (÷ 984) |
| Ligne | collectif R+2, zone B1 | collectif R+2 standard ×1,03 ×BT01 | **petit collectif simple** ×1,03 ×BT01 |
| Fourchette bas – centre – haut | 1 925 – 2 145 – 2 420 | 1 823 – 2 032 – 2 292 | **1 615 – 1 803 – 2 032** |
| Position | SOUS (−8,8 % sous le bas) | SOUS (−9,3 % sous le bas) | **BAS de fourchette** (+4,6 % sur le bas, −6,3 % sous le centre) |
| Marge sur CA HT | 22,5 % | 18,8 % | **17,4 %** |
| Marge si bâtiment au centre | 7,2 % | 3,4 % | **12,8 %** (3,4 % en haut) |
| Charge foncière admissible (marge 10 %) | 454 442 € | — | **309 734 €** |

Rappel : le bâtiment chiffré reste 12,4 % plus grand que le programme (D-BU2-2, chez MAQUETTE-PROGRAMME-1) ; le €/m²
ne dépend presque pas de cette surface, la marge si.

### R+4, 30 logements — terrain synthétique 60 × 40 m ; SDP 2 437 m² (2 708 × 0,9), SHAB 2 136 ; foncier saisi 500 000 € [H]

| | Éteint | BU-2 allumé | **BU-3 allumé** |
|---|---:|---:|---:|
| Coût travaux HT hors aléas | 3 662 495,37 | 4 078 972 | **4 167 346** (+88 374 volets) |
| Coût bâtiment / m² SDP | 1 477 | 1 648 | **1 684** |
| Ligne | R+3 et plus (parking partiellement enterré), B1 | idem ×1,03 ×BT01 | **R+4 sans parking** ×1,03 ×BT01 |
| Fourchette | 2 090 – 2 310 – 2 640 | 1 980 – 2 188 – 2 501 | **1 850 – 2 058 – 2 371** |
| Position | SOUS (−29 %) | SOUS (−17 %) | **SOUS (−8,9 % sous le bas, −18,1 % sous le centre)** |
| Marge sur CA HT | 34,3 % | 28,4 % | **27,1 %** |
| Marge si bâtiment au centre | 2,1 % | 9,5 % | **14,1 %** (3,1 % en haut) |
| Charge foncière admissible (marge 10 %) | 2 488 850 € | 2 001 958 € | **1 898 604 €** |
| Parking | — | — | aucun dans le bâtiment chiffré → pas de poste à part |

Le R+4 reste sous la fourchette : reste à expliquer ≈ 375 €/m² sous le centre (ouvrages sans prix D-BU2-5, désenfumage,
prix de l'ascenseur D-EC-7). Pas de chiffre forcé.

## 6. AVANT / APRÈS du code

`supabase/functions/_shared/finance/controleCoutTravaux.ts`
AVANT
```ts
  const ref0 = fourchetteReference(e.typologie ?? null, e.niveaux ?? null, e.gamme ?? null, al ? 'B2' : e.zoneAbc ?? null);
```
APRÈS
```ts
  const refB = fourchetteReference(e.typologie ?? null, e.niveaux ?? null, e.gamme ?? null, al ? 'B2' : e.zoneAbc ?? null);
  // BAREME-UNIQUE-3 : aligné seulement — ligne « petit collectif simple » ou « R+4 sans parking » selon le programme.
  const nivA = fini(e.niveaux) && e.niveaux > 0 ? Math.round(e.niveaux) : null;
  const choix = al ? ligneAlignee(e.typologie ?? 'collectif', refB.gamme, nivA, al) : null;
  const ref0 = choix?.ligne ? { ...refB, typologie: LIBELLE_ALIGNEE[choix.ligne], bas_eur_m2_sdp: BAREME_ALIGNE_3[choix.ligne].bas, central_eur_m2_sdp: BAREME_ALIGNE_3[choix.ligne].central, haut_eur_m2_sdp: BAREME_ALIGNE_3[choix.ligne].haut, note: BAREME_ALIGNE_3[choix.ligne].note } : refB;
```
AVANT
```ts
  if (sousSol) {
    phrases.push(sousSol.compte_dans_bilan
```
APRÈS
```ts
  if (parkingAPart) {
    const lib = COUT_PLACE_PARKING_ALIGNE[parkingAPart.type].libelle;
    phrases.push(parkingAPart.compte_dans_bilan ? `Stationnement : … poste à part déjà compté dans le bilan ; la fourchette de référence est sans parking …`
      : `Stationnement : … poste à part NON compté dans le bilan : ordre de grandeur … La fourchette de référence est sans parking.`);
  } else if (sousSol) {
    phrases.push(sousSol.compte_dans_bilan
```
Ajouts : `SEUIL_LOGEMENTS_PETIT_COLLECTIF`, `DERIVATION_PETIT_COLLECTIF`, `DEDUCTION_PARKING_R4`, `BAREME_ALIGNE_3`,
`COUT_PLACE_PARKING_ALIGNE`, `TypeParking`, `ligneAlignee` ; champs optionnels `logements`, `ascenseur`, `sousSol`,
`parking` d'`AlignementControle` ; sortie `parking_a_part?` ; phrase « Ligne de référence (BAREME-UNIQUE-3) ».
`BAREME_2026` (copie de la base) : **inchangé**.

`src/lib/maquette3d-bim/quantitatifMaquette.ts`
AVANT
```ts
  const R = o.exterieur ?? EXTERIEUR_DEFAUT;
  …
  const maison = typologie.typologie === "maison";
```
APRÈS
```ts
  const maison = typologie.typologie === "maison";
  // BAREME-UNIQUE-3 : option absente, maison ou réglages donnés → réglages d'avant (R identique).
  const voletsDefaut = !maison && !o.exterieur && o.voletsParDefaut && o.voletsParDefaut !== EXTERIEUR_DEFAUT.volets ? o.voletsParDefaut : null;
  const R = voletsDefaut ? { ...EXTERIEUR_DEFAUT, volets: voletsDefaut } : o.exterieur ?? EXTERIEUR_DEFAUT;
```
(+ option `voletsParDefaut`, `HYP_VOLETS_DEFAUT` sur chaque volet ajouté, hypothèse générale.)

`src/lib/maquette3d-bim/dossierProposition.ts`
AVANT `const q = quantifierMaquette(maquette, o.baremeAligne ? { meubles: [], baremeAligne: true } : { meubles: [] });`
APRÈS `const q = quantifierMaquette(maquette, o.baremeAligne ? { meubles: [], baremeAligne: true, voletsParDefaut: "roulants" } : { meubles: [] });`
(+ constat `CONSTAT_VOLETS_DEFAUT` quand des volets ont été ajoutés par défaut.)

`supabase/functions/copilot-chat/agent/mission-plans-maquette.ts` (allumé seulement)
AVANT `…, departement: r.departement, date_valeur: r.dpgf.date_valeur } } : {}),`
APRÈS `…, departement: r.departement, date_valeur: r.dpgf.date_valeur, ...programmeChiffre(r) } } : {}),`
(+ `programmeChiffre` : logements, ascenseur = lot 17 > 0, sous_sol: false ; + ligne « Volets roulants inclus par défaut »
dans le tableau M12a / M12b, reprise du constat de mission-plans-v1, interrupteur allumé seulement.)

`supabase/functions/copilot-chat/agent/mission-m13-chiffrage.ts`
AVANT `…, dateValeur: tx(mq.date_valeur, 20) } : null;`
APRÈS `…, dateValeur: tx(mq.date_valeur, 20), ...programmeDuChiffrage(mq) } : null;` (lecture sans confiance).

## 7. Tests
- Nouveaux : `src/lib/chiffrage/baremeUnique3.test.ts` (12, npm test) — dérivations recalculées, règle de choix (12 cas),
  contrôle sans `alignement` identique, Ascain / R+4 alignés, parking à part (non compté / compté), volets (option absente
  = identique, maison et réglages donnés sans effet, 51 volets = 34 144,50 €), constat du dossier.
  `supabase/functions/copilot-chat/agent/bareme-unique-3.test.ts` (4, fonctions) — chaîne réelle Ascain et R+4, éteint / allumé.
- **Modifiés (commit séparé « À VALIDER PAR ALBÉ », cas ALLUMÉS seulement)** :
  - `src/lib/chiffrage/baremeAligne.test.ts` — AVANT `assert.equal(c.dossier.chiffrage.total_ht, 1_688_840.45);`
    APRÈS `assert.equal(c.dossier.chiffrage.total_ht, 1_722_984.95);` (volets).
  - `supabase/functions/copilot-chat/agent/bareme-unique-2.test.ts` (test « allumé ») — AVANT `maquette_chiffree` sans
    programme, total 1 688 840,45, fourchette [1823.47, 2031.87, 2292.37], 1 654 €/m², `sous_fourchette`, marge 18,8 %,
    au centre 3,4 % ; APRÈS `maquette_chiffree` + `logements: 12, ascenseur: false, sous_sol: false`, 1 722 984,95,
    [1615.08, 1802.63, 2031.87], 1 689 €/m², `bas_de_fourchette`, 17,4 %, 12,8 %. Les tests « éteint » : inchangés.
- `npm test` : **2824 / 2808 / 0** (base 2812 / 2796 / 0 + 12).
- Fonctions (Node, ciblés) : chiffrage-controle-m13, fiabilite-m06-m13-1, m13b-foncier-1, mission-m13-chiffrage,
  ordre-m12-m13-1, plans-moteur-2, chatBilan, controleCoutTravaux, mission-plans-v1 (7 fichiers dont planches-cpu-1),
  bareme-unique-2, bareme-unique-3 : **110 / 110**.
- `npx tsc -b` : 0 erreur. `npx vite build` : OK (3 min 18 s), dist supprimé.
- Tailles (base mep-64 → branche) :
  - `copilot-chat : … copie 335 fichiers, 3999049 octets (3.999 Mo ; plafond 4000000)` (base 3 993 981 ; +5 068 ;
    **951 octets de marge** sans options)
  - noms courts : `copilot-chat : … copie 335 fichiers, 3631401 octets (3.631 Mo ; plafond 3900000)` (base 3 626 733)
  - `mission-plans-v1 : … copie 40 fichiers, 329349 octets (0.329 Mo ; plafond 4000000)` (base 328 142)

## 8. Interrupteurs
`COPILOT_BAREME_ALIGNE` seul, lu par **mission-plans-v1** (quantitatif, volets) et **copilot-chat** (données M12a,
contrôle M13). À allumer ensemble. Un seul côté : sans effet dangereux (copilot-chat seul → pas de programme transmis →
ligne R+2 standard de BU-2 ; mission-plans-v1 seul → volets chiffrés, contrôle d'avant).

## 9. Décisions pour Albé
- **[H] à valider** : SU/SHAB 1,05 ; SDP/SHAB 1,15 ; largeur de la ligne petit collectif (1 550 – 1 950) ; seuil
  20 logements ; R+4 : ½ des places en semi-enterré, 1 place / logement, 18 000 € / place (−125 €/m²) ; prix du
  semi-enterré et centres des fourchettes de parking.
- Gammes économique / premium : non touchées (la ligne R+4 premium dit « sous-sol complet ») — à décider si besoin.
- **Pas encore décidés (rien changé)** : **D-BU2-5** (prix absents de la grille : local poubelles / vélos, enduit des
  plafonds, revêtement des marches, descentes EP, sécurité incendie, désenfumage) ; **D-BU2-6** (géographie :
  coefficient du département gardé pour le contrôle d'un chiffrage, ou zone ABC partout).
