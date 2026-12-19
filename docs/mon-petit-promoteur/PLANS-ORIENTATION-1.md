# PLANS-ORIENTATION-1 — plans de niveau M08 redressés selon l'axe des bâtiments (19/12/2026)

Base : `mep-59` (61cd179f). Branche `plans-orientation-1`. Interrupteur **COPILOT_PLANS_REDRESSES** (ÉTEINT).

## Constat (capture d'Albé du 18/12, Ascain sur 2 parcelles)

Les plans de principe cotés de M08 dessinent la maquette dans le repère du cadastre (x = est, y = nord, nord en haut).
L'assiette d'Ascain étant inclinée d'environ 35°, les trois bâtiments sortent en biais sur la feuille : murs obliques,
cotes en biais, planche plus grande qu'il ne faut (538 × 417 mm au lieu de 446 × 370 mm sur la fixture).

## Ce qui change (interrupteur allumé seulement)

1. **Angle de redressement** — `angleRedressement(maquette)` (src/lib/maquette3d-bim/plancheSvg.ts) : direction moyenne
   des côtés des dalles (contour extérieur des bâtiments, tous niveaux, balcons exclus), pondérée par leur longueur,
   modulo 90° (calcul sur 4θ : un côté et son perpendiculaire votent pour le même axe). Résultat dans ]−45°, 45°] (on
   tourne au plus court : le nord reste dans le quart supérieur de la feuille). Repli sur les murs de façade, puis sur
   les murs explicites. **0** (pas de redressement, sortie d'avant) si l'écart est < 0,05°, si rien n'est mesurable, ou si
   les bâtiments ne s'accordent pas sur un axe (cohérence < 0,6 : par exemple un bâtiment à 0° et un autre à 45°).
   Un seul angle pour toute la maquette : tous les niveaux ont la même orientation.
2. **Plans de niveau** : rotation de MISE EN PAGE seulement (le repère papier tourne les points avant la mise à
   l'échelle ; la maquette n'est jamais modifiée). Échelle 1/100 inchangée, cadre recalculé sur le dessin redressé
   (format papier recalculé, cartouche identique en texte). Étiquettes des pièces horizontales ; cotes : mêmes longueurs,
   textes à 0° ou −90° (cote verticale lue de la droite, de bas en haut, usage NF EN ISO 129), jamais à l'envers.
3. **Flèche du nord** tournée de −angle (bâtiment à +35° → flèche à −35°, pointe vers la droite), « N » toujours droit,
   mention « plan redressé de 36,1° » sous la flèche. Coordonnées absolues (M / L / Z) : traduites telles quelles en PDF.
4. **Plan de masse : nord en haut (inchangé)** — c'est l'usage le plus courant pour le plan de masse (pièce PC2 lue avec
   le plan de situation et l'extrait cadastral, superposable au cadastre) ; le redressement est l'usage des plans par
   niveau. Il n'existe pas de coupe dans M08 aujourd'hui : rien à redresser.
5. **DXF** : M08 ne produit aucun DXF aujourd'hui (seulement PDF + SVG). Décision proposée pour le jour où il existera :
   **coordonnées réelles (Lambert 93) conservées** dans le fichier — c'est ce qu'attendent géomètres et architectes pour
   superposer cadastre et relevés ; le redressement est une affaire de présentation (vue / SCU tourné dans le logiciel de
   DAO), pas de données. Rien n'est cassé côté superposition cadastrale (le plan de masse n'est pas touché).
6. **Aucun constat ajouté** (le redressement est écrit sur la planche) : la DPGF (onglet « Constats » compris) reste
   identique à l'octet.

## AVANT / APRÈS (blocs modifiés)

### src/lib/maquette3d-bim/plancheSvg.ts — repère papier

AVANT
```ts
interface Repere { readonly k: number; readonly x0: number; readonly y1: number; readonly marge: number }
const px = (r: Repere, p: Pt): [number, number] => [r.marge + (p[0] - r.x0) * r.k, r.marge + (r.y1 - p[1]) * r.k];
```
APRÈS
```ts
interface Repere { readonly k: number; readonly x0: number; readonly y1: number; readonly marge: number; readonly cos?: number; readonly sin?: number }
const tourner = (r: Pick<Repere, "cos" | "sin">, p: Pt): Pt => (r.cos === undefined || r.sin === undefined ? p : [p[0] * r.cos - p[1] * r.sin, p[0] * r.sin + p[1] * r.cos]);
const px = (r: Repere, p0: Pt): [number, number] => { const p = tourner(r, p0); return [r.marge + (p[0] - r.x0) * r.k, r.marge + (r.y1 - p[1]) * r.k]; };
```

### plancheNiveauSvg — cadre

AVANT
```ts
  const [x0, y0, x1, y1] = cadreMaquette(m, niveau);
  const k = ECHELLE_NIVEAU_MM_PAR_M;
  const r: Repere = { k, x0, y1, marge: MARGE_MM };
```
APRÈS
```ts
  const redressement = o.redresser ? angleRedressement(m) : 0;
  const rot = redressement ? { cos: Math.cos((-redressement * Math.PI) / 180), sin: Math.sin((-redressement * Math.PI) / 180) } : null;
  const [x0, y0, x1, y1] = rot ? cadre(pointsDuCadre(m, niveau).map((p) => tourner(rot, p))) : cadreMaquette(m, niveau);
  const k = ECHELLE_NIVEAU_MM_PAR_M;
  const r: Repere = rot ? { k, x0, y1, marge: MARGE_MM, ...rot } : { k, x0, y1, marge: MARGE_MM };
```

### plancheNiveauSvg — cotes et nord

AVANT
```ts
      morceaux.push(cote(px(r, a), px(r, b), Math.hypot(b[0] - a[0], b[1] - a[1]), c));
  ...
  morceaux.push(nord(largeur - 10, 14, !!m.nordSource));
```
APRÈS
```ts
      morceaux.push(rot ? cote(px(r, a), px(r, b), Math.hypot(b[0] - a[0], b[1] - a[1]), c, 7, true) : cote(px(r, a), px(r, b), Math.hypot(b[0] - a[0], b[1] - a[1]), c));
  ...
  morceaux.push(nord(largeur - 10, 14, !!m.nordSource, -redressement));
```
(+ `nord(…, angleDeg)` : branche d'avant intacte si angle 0 ; `cote(…, iso)` : branche d'avant intacte si `iso` faux ;
nouvelles fonctions `angleRedressement`, `pointsDuCadre` ; champ `nordDeg` du résultat présent seulement si redressé.)

### src/lib/maquette3d-bim/dossierProposition.ts

AVANT
```ts
  for (const n of niveaux) planches.push(plancheNiveauSvg(maquette, n, { titre, date }));
```
APRÈS
```ts
  for (const n of niveaux) planches.push(plancheNiveauSvg(maquette, n, o.redresserPlans ? { titre, date, redresser: true } : { titre, date }));
```
(+ option `redresserPlans?: boolean` dans `OptionsDossier`.)

### supabase/functions/mission-plans-v1/production.ts

AVANT
```ts
  const r = dossierDepuisProposition(p, { emisLe: entree.emisLe, ...(terrain ? { reunir: () => terrain.geo } : {}) });
```
APRÈS
```ts
  const r = dossierDepuisProposition(p, { emisLe: entree.emisLe, ...(terrain ? { reunir: () => terrain.geo } : {}), ...(entree.redresserPlans ? { redresserPlans: true } : {}) });
```
(+ champ `redresserPlans?` de l'entrée de `produireLivrables`.)

### supabase/functions/mission-plans-v1/logique.ts

AVANT
```ts
  const r = produireLivrables({ proposition: corps.proposition, livrables, emisLe });
```
APRÈS
```ts
  const redresser = valeurInterrupteur(lire, INTERRUPTEUR_PLANS_REDRESSES) === 'actif';
  const r = produireLivrables({ proposition: corps.proposition, livrables, emisLe, ...(redresser ? { redresserPlans: true } : {}) });
```
(+ `export const INTERRUPTEUR_PLANS_REDRESSES = 'COPILOT_PLANS_REDRESSES';`)

## Tests

Nouveau : `supabase/functions/mission-plans-v1/plans-orientation-1.test.ts` (5 tests, fixtures synthétiques) :
- angle : 0°, 35°, −20°, 125° → 35°, 60° → −30°, deux axes incompatibles → 0, repli sur les murs ;
- bâtiment tourné de 35° : `nordDeg` = −35, `data-angle="-35"`, pointe à droite, toutes les lignes horizontales ou
  verticales, mêmes cotes, textes à 0° / −90°, mêmes textes de cartouche, échelle 1/100, planche plus petite ; bâtiment
  droit : planche identique à l'octet ; plan de masse jamais tourné ;
- **interrupteur éteint : fichiers identiques à l'octet à ceux de mep-59** (empreintes sha256 relevées sur 61cd179f :
  PDF, plan de masse, RDC, R+1, DPGF d'Ascain 1 599 341,19 € HT), aussi par la requête HTTP (absent, ou valeur ≠ « actif ») ;
- **interrupteur allumé** : chiffrage, bilan, DPGF (résumé et classeur à l'octet), empreinte, constats, maquette et CSV
  identiques ; plan de masse identique à l'octet ; Ascain reste à 1 599 341,19 € HT ;
- Ascain 2 parcelles tournées de 35° : 3 bâtiments, flèche entre −34° et −37° (−36,1° : la fixture a déjà ~1° de biais),
  murs horizontaux / verticaux, PDF sans élément ignoré.

Aucun test existant modifié, aucun golden touché (interrupteur éteint = sortie d'avant à l'octet) : pas de commit
« À VALIDER PAR ALBÉ ».

## Ce que verra Albé (interrupteur allumé)

Plans du RDC / R+1 : bâtiments droits sur la feuille, flèche du nord inclinée avec « plan redressé de 36,1° » ;
plan de masse inchangé (nord en haut). Aperçu : `/home/claude/b/plans-orientation-1-apercu/`.

## Déploiement

`mission-plans-v1` seulement (verify_jwt = false, inchangé) — copie 40 fichiers, 307 757 octets (avant 305 015).
copilot-chat non touché. Pour allumer : ajouter `COPILOT_PLANS_REDRESSES=actif` dans COPILOT_INTERRUPTEURS (ou secret
individuel `COPILOT_PLANS_REDRESSES=actif`) des secrets des fonctions.
