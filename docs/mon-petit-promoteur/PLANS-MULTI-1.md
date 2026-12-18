# PLANS-MULTI-1 — plans, chiffrage et DPGF sur une unité foncière de plusieurs parcelles (18/12/2026)

Branche `plans-multi-1`, partie de `gh/main` = `2a9a0c05` (production).

## Constat de départ (mission 911ef322, Ascain, 18/12)

Mission à la carte sur 2 parcelles contiguës (64065000AI0001, 66 m², et 64065000AI0002, 2 283 m², toutes deux en zone UC,
d'un seul tenant). M01, M03 (enveloppe calculée sur l'union), M06, M07 (maquette sur les 2 parcelles), M13, M17 et M18
sont livrés. M08, M12a et M12b sont refusés puis remboursés avec ce message :
« impossible ici : plusieurs parcelles — leur réunion en un seul terrain n'est pas encore disponible pour les plans et la DPGF ».

## D'où venait le refus

Il y avait deux verrous :

1. **copilot-chat** — `supabase/functions/copilot-chat/agent/mission-plans-maquette.ts`, `propositionDeM07` : tout refus
   dès que la proposition de M07 avait plus d'une parcelle (c'est ce message qu'Albé a vu).
2. **mission-plans-v1** — `production.ts` appelait `dossierDepuisProposition` sans fonction `reunir` (décision D6 de
   PLANS-MOTEUR-1 : turf n'est pas chargé côté serveur), donc refus 422 « plusieurs parcelles : leur réunion en un seul
   terrain n'est pas disponible ici ».

## Le terrain que M03 utilise déjà

M03 (outil `synthese_urbanisme`, `copilot-chat/agent/urbanisme.ts`, `uniteDeLEntree`) relit les contours au cadastre et
appelle `calculerUniteFonciere` (`_shared/mission-carte/unite-fonciere.ts`). Ce calcul est pur et n'utilise pas turf :
il fait l'union des contours en retirant les limites communes, et il ne la rend que si elle redonne la somme des aires.
Ensuite `decisionUnite` vérifie trois conditions : un seul tenant, contour réuni, même zone du PLU lue pour chaque
parcelle. Le résultat est rangé dans `M03.donnees.unite_fonciere.appliquee` (avec `motif` sinon).
M07 livre un contour cadastral par parcelle (`parcelles_geo`, `properties.idu`). La page /maquette-3d du site les réunit
avec turf (`unirParcelles`).

**Choix** : mission-plans-v1 réunit les `parcelles_geo` de M07 avec ce **même** `calculerUniteFonciere`. On obtient donc
le même contour que l'enveloppe de M03, sans ajouter turf à la fonction. Un test vérifie que le dessin et le total au
centime sont identiques à ceux de la réunion turf du site (/maquette-3d) sur la fixture.

## AVANT / APRÈS

### 1. `supabase/functions/copilot-chat/agent/mission-plans-maquette.ts` (pas `index.ts`)

AVANT
```ts
  const parcelles = Array.isArray(p.parcelles) ? p.parcelles.length : 0;
  const geo = Array.isArray(p.parcelles_geo) ? p.parcelles_geo.length : 0;
  if (parcelles > 1 || geo > 1) throw new PanneModule(`${code} impossible ici : plusieurs parcelles — leur réunion en un seul terrain n’est pas encore disponible pour les plans et la DPGF`);
```
APRÈS
```ts
  const refus = refusUnitePlans(c, p);
  if (refus) throw new PanneModule(`${code} impossible ici : plusieurs parcelles qui ne forment pas un terrain d’un seul tenant dans une même zone du PLU (${refus}) — les plans et la DPGF ne sont produits que sur une unité foncière contiguë, dans une seule zone`.slice(0, 400));
```
avec, nouveau :
```ts
export const RESERVE_PROPRIETAIRE_PLANS = `Une unité foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — ${MENTION_UF}.`;
export function refusUnitePlans(c, p): string | null {
  // une parcelle → null ; contours ≠ parcelles → « contour cadastral lu pour X parcelle(s) sur N » ;
  // M03.donnees.unite_fonciere.appliquee === true → null ; sinon motif de M03 (ex. « unité à cheval sur 2 zones du PLU (UC, UB) »),
  // ou « unité foncière non vérifiée par l’urbanisme (M03 ne l’a pas appliquée) ».
}
export function noteUnitePlans(c): string | null  // « **Terrain : unité foncière de 2 parcelles contiguës** (`…` + `…`) … » + réserve
```
Dans M08, M12a et M12b, juste après la phrase d'introduction :

AVANT (M12a ; M12b est construit de la même façon)
```ts
      `Montants par lot mesurés et chiffrés sur la ${sourceMaquette(r)} ; …`,
      `\n${tableauChiffrageMaquette(r)}`,
      `\n${MENTION_FIN}`,
    ].join('\n');
```
APRÈS
```ts
      `Montants par lot mesurés et chiffrés sur la ${sourceMaquette(r)} ; …`,
      noteUnitePlans(c) ? `\n${noteUnitePlans(c)}` : '',
      `\n${tableauChiffrageMaquette(r)}`,
      `\n${MENTION_FIN}`,
    ].filter(Boolean).join('\n');
```
Avec une seule parcelle, `noteUnitePlans` rend null : le texte est identique à l'octet (aucune ligne d'avant n'était vide).

### 2. `supabase/functions/mission-plans-v1/production.ts`

AVANT
```ts
  // Pas de réunion des parcelles côté serveur (turf non chargé ici, décision D6 de PLANS-MOTEUR-1) : refus motivé.
  const r = dossierDepuisProposition(p, { emisLe: entree.emisLe });
  …
    constats: d0.constats.map(sansStudio),
```
APRÈS
```ts
  // PLANS-MULTI-1 : plusieurs parcelles → réunies par calculerUniteFonciere (même terrain que M03) ; une seule : inchangé.
  const t = terrainReuni(p);
  if (!t.ok) return { ok: false, raison: t.raison };
  const terrain = t.terrain;
  const r = dossierDepuisProposition(p, { emisLe: entree.emisLe, ...(terrain ? { reunir: () => terrain.geo } : {}) });
  …
    constats: [...(terrain ? [terrain.constat] : []), ...d0.constats.map(sansStudio)],
  …
      ...(terrain ? { unite_fonciere: { parcelles, aire_contour_m2, reserve: RESERVE_PROPRIETAIRE_UF } } : {}),
```
La nouvelle fonction `terrainReuni(p)` est pure. Avec une parcelle, elle rend `terrain: null`. Elle refuse (422, rien
n'est déposé), avec un motif écrit, dans ces cas :
- nombre de contours différent du nombre de parcelles ;
- contours qui ne correspondent pas un à un aux parcelles (contour en double, contour d'une autre parcelle) ;
- contour illisible ;
- **parcelles NON contiguës** : groupes et distance mesurée (un simple coin commun ne compte pas) ;
- contours qui se touchent sans se raccorder en un contour unique.

Quand elle accepte, le premier constat devient : « Terrain : unité foncière de N parcelles contiguës (… + …) réunies en un
seul contour, limites communes retirées (X m² de contour) — le même terrain que l'enveloppe d'urbanisme. Une unité
foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — à valider par un
professionnel. » Ce constat apparaît dans « À savoir » de M08 et dans l'onglet « Constats » du classeur DPGF.

### 3. `supabase/functions/mission-plans-v1/logique.ts`
Commentaire d'en-tête seulement (motifs du 422).

## Où vit chaque garde

| Cas | Où | Résultat |
|---|---|---|
| 1 parcelle | — | inchangé (Ascain 1 599 341,19 € HT, aucun champ `unite_fonciere`, constats identiques) |
| ≥ 2 parcelles, M03 « unité appliquée » (contiguës, même zone, union faite) | copilot-chat → mission-plans-v1 | M08 / M12a / M12b livrés sur le contour réuni, réserve « même propriétaire » |
| ≥ 2 parcelles, M03 non appliquée (non contiguës, plusieurs zones, zone non lue, M03 muet) | copilot-chat | panne avant affichage, **remboursé**, motif de M03 dit, service jamais appelé |
| M03 dit « appliquée » mais les contours de M07 ne se touchent pas (défense) | mission-plans-v1 | 422 → « M08 non produit : plusieurs parcelles NON contiguës … » → remboursé |

## Tests

- Nouveaux : `supabase/functions/mission-plans-v1/plans-multi-1.test.ts` (5 tests) et
  `supabase/functions/copilot-chat/agent/plans-multi-1.test.ts` (4 tests, de M07 réel jusqu'à M08, M12a et M12b).
  Les fixtures sont **synthétiques** : un rectangle de 48 × 47,5 m et une parcelle de 6 × 11 m accolée sur 11 m, soit
  2 346 m² d'un seul tenant. Ce ne sont ni le cadastre réel ni les plans Kaufman & Broad. Cas couverts : union identique
  à celle de M03 ; dessin et total identiques à la réunion turf du site ; refus pour parcelles séparées de 5 m ou
  touchant par un coin ; contour manquant, en double ou d'une autre parcelle ; superposition ; refus côté copilot
  (plusieurs zones, non contiguës, M03 muet) ; garde défensive du service.
- **Modifié — commit séparé « À VALIDER PAR ALBÉ »** : `mission-plans-v1/logique.test.ts`, cas `p2`. Il porte deux fois
  le contour de AI0002 pour deux parcelles désignées. Il reste refusé (422), mais le motif change : « plusieurs
  parcelles : les contours reçus ne correspondent pas une à une aux parcelles désignées — … ».
- `plans-moteur-2.test.ts` n'est pas modifié et passe : total Ascain **1 599 341,19 € HT** inchangé, aucun golden touché.
- `npm test` : 2735 / 2719 / 0, comme la base. `npx tsc -b` : 0 erreur.
- Tests des fonctions sous Node (ensemble) : 3362 tests, 3325 réussis, 18 en échec. Ce sont les 16 rouges connus
  (Deno / PGlite / interior-architect), plus `logique.test.ts` avant son commit « À VALIDER » (vert après), plus
  `market-study-promoteur-v1/marche-melanges-5.test.ts` « MM5 — Ascain figé ». Ce dernier échoue aussi sans ce lot (vérifié
  avec les sources de `gh/main`) : il est sans rapport avec ce lot.

## Interrupteurs

Aucun nouvel interrupteur. Le comportement reste sous les interrupteurs existants :
- `COPILOT_MISSION_PLANS_MAQUETTE` (+ M07 maquette) pour M08, M12a et M12b tirés de la maquette ;
- `COPILOT_MISSION_MULTI_PARCELLES` pour les missions à plusieurs parcelles.

Avec ces deux interrupteurs allumés en production, le refus est remplacé par la production des livrables. C'est ce que
demandait la mission. Si Albé veut un interrupteur dédié, il s'ajoute facilement (décision ci-dessous).

## Déploiement

Fonctions à redéployer, toutes les deux :
- `mission-plans-v1` (verify_jwt = false, contrôle de la clé de service dans le code) :
  `mission-plans-v1 : sources 43 fichiers, 738399 octets -> copie 33 fichiers, 231267 octets (0.231 Mo ; plafond 4000000)`
  (avant : 29 fichiers, 220 902 octets).
- `copilot-chat` (verify_jwt inchangé) :
  `copilot-chat : sources 354 fichiers, 7762283 octets -> copie 329 fichiers, 3914149 octets (3.914 Mo ; plafond 4000000)`
  (avant : 3 912 787 octets ; + 1 362 octets ; marge restante ≈ 85,9 Ko).

Ordre conseillé : **mission-plans-v1 d'abord**. Si copilot-chat est déployé seul, le service encore ancien répond par
un 422 « réunion non disponible ». Le module est alors remboursé, comme aujourd'hui.

## Ce que verra Albé

Sur une mission à 2 parcelles contiguës dans une même zone (cas d'Ascain), M08, M12a et M12b sont livrés.
- Le texte de chaque livrable dit : « Terrain : unité foncière de 2 parcelles contiguës (`…AI0002` + `…AI0001`), réunies en
  un seul contour (limites communes retirées) — le même terrain que l'enveloppe d'urbanisme (M03) et la maquette (M07).
  Une unité foncière suppose un même propriétaire (ou une même indivision) : Mimmoza ne le vérifie pas — à valider par un
  professionnel. »
- Le cartouche des plans porte le titre de M07 (« parcelles … + … »).

Sur des parcelles non contiguës ou dans deux zones, le module est remboursé avec un message qui dit pourquoi.

## Décisions pour Albé

1. **Valider** le commit « À VALIDER PAR ALBÉ » (motif du test `p2`).
2. Faut-il un **interrupteur dédié** (`COPILOT_PLANS_MULTI_PARCELLES`) ? Aujourd'hui, la réunion est active dès que les
   interrupteurs existants le sont.
3. Le **bandeau du PDF** (mention « non contractuel » en haut de chaque page) ne porte pas la réserve « même
   propriétaire ». Elle figure dans le texte du livrable et dans l'onglet « Constats » du classeur. Le bandeau tient sur une
   ligne de 3 mm : il faudrait choisir une formule courte si Albé la veut aussi sur le PDF.
