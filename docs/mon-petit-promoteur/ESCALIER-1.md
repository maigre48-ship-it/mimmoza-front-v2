# ESCALIER-1 — escalier commun conforme dans les plans de principe (18/12/2026)

Base : `gh/main` f7e0be04 (production MEP 58). Branche `escalier-1`.

## État des lieux (constat M10)

`src/lib/maquette3d/planPropose.ts` (« Mimmoza dessine », plans de principe M07/M08, maquette, IFC, chiffrage M12a, DPGF M12b,
contrôle PMR M10) dessinait la volée de chaque cage avec **15 marches pour 2,70 m** d'étage :

- hauteur de marche 2,70 ÷ 15 = **18 cm** (maximum 17 cm pour un escalier des parties communes) ;
- giron **27 cm** (minimum 28 cm) ; longueur dessinée 15 × 0,27 = 4,05 m ; largeur 1,20 m.

M10 l'affichait en « non conforme » (deux points) sur chaque dossier proposé.

## Règle retenue

- marches = ⌈hauteur d'étage ÷ 0,17⌉ = ⌈15,88⌉ = **16** → hauteur de marche **16,875 cm** ;
- giron **28 cm** ;
- **Blondel** 2h + g = 2 × 16,875 + 28 = **61,75 cm** (fourchette usuelle 60–64 cm : bon) ;
- longueur dessinée = marches × giron = **4,48 m** — même convention que le contrôle M10 (giron = longueur ÷ marches), la
  3D (`scene.ts`) et l'IFC (`ifcMaquette.ts`) : une marche extrudée par giron ;
- largeur de volée 1,20 m = **1,00 m d'emmarchement entre deux mains courantes** de 0,10 m ;
- palier d'arrivée : de 7,27 m à la façade avant, toute la largeur de la cage (2,80 m).

**La volée conforme tient dans la cage actuelle** (3 m d'axe en axe, 2,80 m utiles ; 12 m de profondeur, 11,70 m utiles) :
la cage n'est PAS agrandie, aucune surface de logement ne change.

## AVANT / APRÈS (code)

AVANT (`planPropose.ts`) :

```ts
/** Volée droite de la cage : marches de ≈ 17,5 cm (15 pour 2,70 m), giron 0,27 m, largeur 1,20 m. */
const MARCHES_ETAGE = Math.max(12, Math.round(HAUTEUR_ETAGE_REFERENCE_M / 0.175));
const LONGUEUR_VOLEE_M = Math.round(MARCHES_ETAGE * 0.27 * 100) / 100;
const LARGEUR_VOLEE_M = 1.2;
```

APRÈS :

```ts
export const CONTREMARCHE_MAX_M = 0.17;
export const GIRON_ESCALIER_M = 0.28;
export const LARGEUR_VOLEE_M = 1.2;
export const MAIN_COURANTE_M = 0.1;
export const MARCHES_ETAGE = Math.max(12, Math.ceil(HAUTEUR_ETAGE_REFERENCE_M / CONTREMARCHE_MAX_M - 1e-9));
export const LONGUEUR_VOLEE_M = Math.round(MARCHES_ETAGE * GIRON_ESCALIER_M * 100) / 100;
export const HAUTEUR_MARCHE_M = HAUTEUR_ETAGE_REFERENCE_M / MARCHES_ETAGE;
export const BLONDEL_M = 2 * HAUTEUR_MARCHE_M + GIRON_ESCALIER_M;
```

AVANT (constats de la proposition) : rien sur l'escalier.
APRÈS : une ligne ajoutée après les hypothèses validées :
« Escalier commun : volée droite de 16 marches de 16,9 cm (≤ 17 cm), giron 28 cm (≥ 28 cm), 1,20 m de large (1 m entre
mains courantes) ; Blondel 2h + g = 61,75 cm. »

Le placement est inchangé (départ à 0,25 m de la façade arrière, montée vers l'avant).

## Ce qui suit la nouvelle géométrie (vérifié par `src/lib/maquette3d/escalier1.test.ts`, nouveau)

| Chaîne | Résultat |
|---|---|
| Plan (M08) et maquette 3D | 3 volées de 16 marches, 4,48 × 1,20 m (Ascain) |
| IFC (`ifcMaquette.ts`) | chaque `IfcStair` = 16 marches extrudées de 0,28 m (48 profils de 0,28 m pour Ascain) |
| Contrôle PMR M10 | hauteur de marche, giron, largeur, circulations communes : **conformes** |
| Quantitatif / chiffrage M12a / DPGF M12b | une volée béton (`escalier-ba-volee`, à l'unité) par cage : **total Ascain inchangé au centime** |

## Tableau AVANT / APRÈS des valeurs changées (commit « À VALIDER PAR ALBÉ »)

| Valeur | AVANT | APRÈS | Pourquoi |
|---|---|---|---|
| Nombre de marches par étage | 15 | **16** | ⌈2,70 ÷ 0,17⌉ |
| Hauteur de marche | 18,0 cm | **16,875 cm** (affiché « 17 cm » par M10, « 16,9 cm » dans le constat) | 2,70 ÷ 16 |
| Giron | 27 cm | **28 cm** | minimum réglementaire |
| Longueur de volée dessinée | 4,05 m | **4,48 m** | 16 × 0,28 |
| Blondel 2h + g | 63 cm | **61,75 cm** | dans 60–64 |
| **Total Ascain HT (interrupteur collectif complet éteint, production)** | 1 599 341,19 € | **1 599 341,19 € (inchangé)** | la volée est chiffrée à l'unité ; les dalles de la proposition n'ont pas de trous dessinés |
| Surfaces des logements Ascain (SHAB) | 855 m² | **855 m² (inchangé)** | cage non agrandie |
| Parties communes Ascain | 197 m² | 197 m² (inchangé) | idem |
| Emprise Ascain | 605 m² | 605 m² (inchangé) | idem |
| SDP approchée Ascain (`bilan.sdp_approchee_m2`) | 1 095 m² | **1 093 m²** | trémies de 1,20 × 4,48 au lieu de 1,20 × 4,05 déduites à l'étage (3 cages) |
| SDP approchée cas type collectif R+4 (tableau des barèmes) | 2 715 m² | **2 708 m²** | idem, 4 étages |
| Repère barème Ascain (€/m² SDP) | 1 404,04 | **1 406,61** | même montant ÷ SDP 1 093 |
| Main courante escalier, Ascain, collectif complet ALLUMÉ | 14,33 ml | **15,45 ml** | rampant de la volée plus longue |
| Total Ascain, collectif complet ALLUMÉ (interrupteur éteint en production) | 1 655 616,45 € | **1 655 720,28 €** (+103,83 €) | main courante |
| Total collectif R+4, collectif complet ALLUMÉ | 3 987 335,59 € | **3 987 747,15 €** (+411,56 €) | main courante |
| M10 (proposition d'essai) : `escalier_contremarche` / `escalier_giron` | non conforme / non conforme | **conforme / conforme** | |
| M10 : nombre de points non conformes (Ascain) | 2 | **0** | |

Tests existants modifiés (commit séparé « À VALIDER PAR ALBÉ », chaque ligne commentée dans le test) :

- `supabase/functions/_shared/plans/pmr/controlePmr.test.ts` — test « plans de principe de la proposition d'essai » :
  il lit la nouvelle géométrie ; attendus passés de `non_conforme` à `conforme` (seul changement dans ce dossier) ;
- `supabase/functions/copilot-chat/agent/mission-m10-m19.test.ts` — M10 : « ≈ 27 cm … non conforme » → « ≈ 28 cm … conforme »,
  `non_conforme >= 2` → `non_conforme === 0` ;
- `supabase/functions/mission-plans-v1/complements.test.ts` — `escalier_giron` attendu `conforme` ;
- `src/lib/chiffrage/baremeUnique.test.ts` — repère Ascain 1 404,04 → 1 406,61 €/m² SDP ;
- `src/lib/chiffrage/baremesCoherence.test.ts` — SDP [1 095, 2 715] → [1 093, 2 708] ;
- `src/lib/maquette3d-bim/collectifComplet.test.ts` — main courante 14,33 → 15,45 ml ; totaux allumés (ci-dessus).

Aucun golden régénéré par script ; `plans-moteur-2.test.ts` (Ascain 1 599 341,19 €) passe sans changement.

## Points restants (décision d'Albé)

1. **Palier de départ** : comme avant, la volée part contre la façade arrière ; on accède à la première marche par les
   passages latéraux de 0,80 m (2,80 − 1,20 = 1,60 m au total, ce que M10 compte comme « 1,60 m de passage libre »).
   Les volées sont superposées à l'identique d'un étage à l'autre (plan de principe). Une vraie cage demande :
   - **option A (recommandée)** : escalier à **deux volées droites parallèles avec palier intermédiaire** (demi-tournant),
     8 + 8 marches, 2 × 1,20 m + jour de 0,20 m = 2,60 m ≤ 2,80 m utiles ; bloc de 1,20 + 2,24 + 1,20 ≈ 4,64 m au fond de la
     cage, paliers d'étage devant (portes palières dégagées). Tient dans la cage actuelle, surfaces inchangées. Mais il
     faut adapter le contrôle M10 (`controlePmr.ts` lit un escalier comme UNE volée droite : giron = longueur ÷ marches ;
     dossier tenu par PMR-ARTICLES-1) et l'IFC (forme « demi_tournant » exportée par son emprise seule aujourd'hui) ;
   - option B : garder la volée droite et décaler le départ de 1,20 m (palier de départ) : la trémie longe alors
     entièrement les portes palières (passages de 0,80 m) ;
   - option C : laisser tel quel (plan de principe, mentionné).
2. Les portes palières (6,55 à 7,45 m de la façade avant) longent maintenant le bout de la trémie sur 0,18 m (la volée
   finit à 7,27 m au lieu de 7,70 m).
3. Le quantitatif ne déduit pas les trémies des dalles de la proposition (dalles sans `trous_m`) : pré-existant, non
   changé (sinon le total d'Ascain bougerait).
4. Les escaliers SANS nombre de marches (plans importés) gardent le repli `hauteur ÷ 0,18` dans `scene.ts` /
   `ifcMaquette.ts` (maisons) : non changé ici.

## Chambre de l'unité de vie (information de PMR-ARTICLES-1, non implémentée)

Exigence relevée : au moins une chambre de **3,20 × 3,40 m ou 2,80 × 4,10 m** (lit 1,40 × 1,90, passages, cercle de 1,50 m)
dans chaque logement accessible (≥ 20 % et au moins un, ici les 6 logements du rez concernés → au moins 2). Les chambres
dessinées font **2,70 à 2,80 × 4,20 m** (nu intérieur) : la profondeur suffit, la largeur manque de 0,05 à 0,10 m.
Le contrôle M10 actuel les dit « conformes » (règle plus souple dans `controlePmr.ts`, dossier de PMR-ARTICLES-1).

Ce qu'il faudrait changer dans `planPropose.ts` : `LARGEUR_CHAMBRE_TRAVERSANT_M` (largeur d'axe par chambre) de 2,90 à
**3,00 m** — mesuré sur Ascain (essai non commité) :

| `LARGEUR_CHAMBRE_TRAVERSANT_M` | Chambres (nu intérieur) | SHAB | Emprise | SDP approchée | Total Ascain HT |
|---|---|---|---|---|---|
| 2,90 (actuel) | 2,70–2,80 × 4,20 | 855 m² | 605 m² | 1 093 m² | 1 599 341,19 € |
| **3,00** | **2,80–2,90 × 4,20** (≥ 2,80 × 4,10) | **882 m²** (+27) | 620 m² | 1 121 m² | **1 608 937,51 €** (+9 596,32) |
| 3,05 | 2,87–2,97 × 4,20 | 898 m² | 629 m² | 1 137 m² | 1 627 090,84 € |

Variante plus économe : n'élargir qu'UNE chambre des logements du rez (les seuls concernés sans ascenseur), à décider.

## Tests

- `npm test` : 2762 / 2742 / 0 échec, 16 ignorés (base 2756 / 2740 / 0 ; +6 tests ESCALIER-1).
- Fonctions (`node --experimental-transform-types … --test` sur les 483 fichiers) : mêmes rouges connus qu'à la base
  (SQL/PGlite, extractionPdf, agent-action-envoyer, todo AD1/MS2/MEP 28) ; `taille-chat-1-noms-courts.test.ts` tué
  par manque de mémoire pendant `tsc`, relancé seul : 6/6.
- `npx tsc -b` : 0 erreur. `npx vite build` : OK (dist supprimé).

## Fonctions

- `mission-plans-v1` (importe `planPropose.ts`) : `copie 40 fichiers, 303744 octets` (303 107 avant). À redéployer pour
  que M08/M10 serveur dessinent le nouvel escalier (verify_jwt inchangé).
- `copilot-chat` : `copie 334 fichiers, 3964814 octets` — inchangé (n'importe pas `planPropose.ts`).
- Site (Vercel) : la maquette proposée et la vue BIM changent au prochain déploiement du site.

Pas d'interrupteur : correction de conformité demandée explicitement ; les valeurs changées sont toutes dans le commit
« À VALIDER PAR ALBÉ ».
