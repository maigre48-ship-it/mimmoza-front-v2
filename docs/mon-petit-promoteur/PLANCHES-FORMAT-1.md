# PLANCHES-FORMAT-1 — planches M08 sur feuille ISO A (19/12/2026)

Base : `mep-60` (470519e8, = production main). Branche `planches-format-1`. Périmètre : `src/lib/maquette3d-bim/plancheSvg.ts`,
`dossierProposition.ts`, `supabase/functions/mission-plans-v1/` (logique.ts, production.ts). Rien dans copilot-chat ni planPropose.ts.

## Constat (mission 5cadb14d, 19/12, Ascain, 2 parcelles, 3 bâtiments, COPILOT_PLANS_REDRESSES allumé)
Livrable M08 : « Plan de masse (215 × 293 mm) ; Rez-de-chaussée (173 × 656 mm) ; R+1 (173 × 656 mm) ».

Reproduit À L'IDENTIQUE (173 × 656 mm) en relançant `produireLivrables` sur la proposition M07 de la mission (lue en
lecture seule dans `copilot_tool_calls`, non commitée), puis par une fixture SYNTHÉTIQUE (bande de 95 × 24 m inclinée de
56°, 2 parcelles) qui donne exactement le même 173 × 656 mm.

## Cause
1. Les 3 bâtiments sont réellement ALIGNÉS le long de la bande de terrain (vrai plan de masse : rangée inclinée à ~56°).
2. PLANS-ORIENTATION-1 tourne le plan de −angle, angle ramené dans ]−45°, 45°] (ici ~34°) : les façades deviennent
   d'équerre, mais la RANGÉE devient verticale. Or la rotation de −angle ± 90° redresse les façades tout autant ; elle
   n'était jamais envisagée.
3. La planche était « taille libre » : cadre englobant × 10 mm/m + 2 × 25 mm de marge + 34 mm de cartouche
   → 12,3 m × 57,2 m → 173 × 656 mm, aucun format ISO, « format A1 » annoncé dans le cartouche (plus petit A qui la
   contient en portrait) mais une bande de papier de 17 cm de large.
   Le plan de masse (215 × 293) n'était pas non plus un format ISO (largeur minimale forcée à 215 mm).

## Correction (interrupteur COPILOT_PLANCHES_FORMAT_ISO, ÉTEINT)
- `choisirFeuilleIso(largeurM, hauteurM, echelles)` : première échelle possible (niveaux 1/100 puis 1/200 ; masse 1/500 puis
  1/1000), et sur cette échelle la plus petite feuille dans l'ordre A3 paysage, A3 portrait, A2 paysage, A2 portrait,
  A1 paysage, A1 portrait ; marges 20 mm (cotes à 7 mm + texte ; bandeau PDF à 9 mm du haut) + cartouche 34 mm.
  Rien ne tient (au-delà de l'A1 au 1/200) → taille libre d'avant.
- Plans de niveau : mise en page COMMUNE à tous les niveaux (cadre de toute la maquette) → feuilles superposables, dessin
  centré. Avec le redressement : on essaie −angle et −angle ± 90° (flèche du nord toujours dans la moitié haute), on garde
  celle qui tient sur la meilleure feuille (égalité : −angle, comme avant). Rotation rigide : positions relatives réelles
  des bâtiments conservées (testé : distances papier = distances réelles × 10 au 1/100).
- Cartouche : « Rez-de-chaussée — échelle 1/100 (imprimer à 100 %, format A1 paysage) ».
- Livrable (production.ts → `planches[].format`, lu tel quel par M08, ≤ 40 car.) : « A1 paysage, 1/100, 841 × 594 mm ».
- Géométrie, surfaces, maquette, chiffrage, DPGF (octets), IFC (octets), empreinte, constats : identiques (testé).

Résultat sur la mission du 19/12 (même proposition) : Plan de masse A3 paysage 1/500 ; RDC et R+1 A1 paysage 1/100
(rangée horizontale de 57,2 × 12,3 m ; l'A2 paysage est trop juste de 18 mm avec les marges de cotes).
Aperçus : /home/claude/b/planches-format-1-apercu/ (avant 173 × 656, après A1 paysage, plan de masse A3, après sans redressement).

## AVANT / APRÈS (blocs modifiés)

### plancheSvg.ts — repère papier
AVANT
```ts
interface Repere { readonly k: number; readonly x0: number; readonly y1: number; readonly marge: number; readonly cos?: number; readonly sin?: number }
const px = (r: Repere, p0: Pt): [number, number] => { const p = tourner(r, p0); return [r.marge + (p[0] - r.x0) * r.k, r.marge + (r.y1 - p[1]) * r.k]; };
```
APRÈS
```ts
interface Repere { readonly k: number; readonly x0: number; readonly y1: number; readonly marge: number; readonly cos?: number; readonly sin?: number; readonly ox?: number; readonly oy?: number }
const px = (r: Repere, p0: Pt): [number, number] => { const p = tourner(r, p0); return [(r.ox ?? r.marge) + (p[0] - r.x0) * r.k, (r.oy ?? r.marge) + (r.y1 - p[1]) * r.k]; };
```

### plancheSvg.ts — plancheNiveauSvg (cadre et taille)
AVANT
```ts
  const redressement = o.redresser ? angleRedressement(m) : 0;
  const rot = redressement ? { cos: ..., sin: ... } : null;
  const [x0, y0, x1, y1] = rot ? cadre(pointsDuCadre(m, niveau).map((p) => tourner(rot, p))) : cadreMaquette(m, niveau);
  const k = ECHELLE_NIVEAU_MM_PAR_M;
  const r: Repere = rot ? { k, x0, y1, marge: MARGE_MM, ...rot } : { k, x0, y1, marge: MARGE_MM };
  const largeur = (x1 - x0) * k + 2 * MARGE_MM;
  const hauteur = (y1 - y0) * k + 2 * MARGE_MM + CARTOUCHE_MM;
```
APRÈS
```ts
  const iso = o.formatIso ? miseEnPageIso(m, !!o.redresser) : null;
  const feuille = iso?.feuille ?? null;
  const redressement = iso ? -iso.rotDeg : o.redresser ? angleRedressement(m) : 0;
  const rot = redressement ? { cos: ..., sin: ... } : null;
  const [x0, y0, x1, y1] = iso && feuille ? iso.cadre : rot ? cadre(pointsDuCadre(m, niveau).map((p) => tourner(rot, p))) : cadreMaquette(m, niveau);
  const k = feuille ? 1000 / feuille.echelle : ECHELLE_NIVEAU_MM_PAR_M;
  const r: Repere = { k, x0, y1, marge: MARGE_MM, ...(rot ?? {}), ...(feuille ? origineCentree(feuille, x1 - x0, y1 - y0) : {}) };
  const largeur = feuille ? feuille.largeurMm : (x1 - x0) * k + 2 * MARGE_MM;
  const hauteur = feuille ? feuille.hauteurMm : (y1 - y0) * k + 2 * MARGE_MM + CARTOUCHE_MM;
```
Cartouche : AVANT `` `${libelle} — échelle 1/100 (imprimer à 100 %, format ${formatPapier(largeur, hauteur)})…` `` ;
APRÈS, avec feuille : `` `${libelle} — échelle 1/${feuille.echelle} (imprimer à 100 %, format ${feuille.format} ${feuille.orientation})…` `` (sans : inchangé).
Même schéma pour planMasseSvg (1/500 → 1/1000). Ajouts : `FeuilleIso`, `FEUILLES_ISO`, `MARGE_ISO_MM`, `choisirFeuilleIso`,
`libelleFeuille`, `miseEnPageIso`, `origineCentree`, champ `PlancheSvg.feuille` (présent seulement avec l'option).

### dossierProposition.ts
AVANT
```ts
  try { planches.push(planMasseSvg(maquette, { titre, date })); } catch (err) { … }
  for (const n of niveaux) planches.push(plancheNiveauSvg(maquette, n, o.redresserPlans ? { titre, date, redresser: true } : { titre, date }));
```
APRÈS
```ts
  const iso = o.formatIso ? { formatIso: true } : {};
  try { planches.push(planMasseSvg(maquette, { titre, date, ...iso })); } catch (err) { … }
  for (const n of niveaux) planches.push(plancheNiveauSvg(maquette, n, o.redresserPlans ? { titre, date, redresser: true, ...iso } : { titre, date, ...iso }));
```

### mission-plans-v1/logique.ts
AVANT
```ts
  const r = produireLivrables({ proposition: corps.proposition, livrables, emisLe, ...(redresser ? { redresserPlans: true } : {}) });
```
APRÈS
```ts
  const formatIso = valeurInterrupteur(lire, INTERRUPTEUR_PLANCHES_FORMAT_ISO) === 'actif';
  const r = produireLivrables({ proposition: corps.proposition, livrables, emisLe, ...(redresser ? { redresserPlans: true } : {}), ...(formatIso ? { formatIso: true } : {}) });
```

### mission-plans-v1/production.ts
AVANT
```ts
  const planches = d.planches.map((x) => ({ libelle: x.libelle, fichier: sansExtension(x.fichier), format: `${x.largeurMm} × ${x.hauteurMm} mm` }));
```
APRÈS
```ts
  const planches = d.planches.map((x) => ({ libelle: x.libelle, fichier: sansExtension(x.fichier), format: x.feuille ? libelleFeuille(x.feuille) : `${x.largeurMm} × ${x.hauteurMm} mm` }));
```
(+ option `formatIso` passée à dossierDepuisProposition.)

## Tests
- Nouveaux : `src/lib/maquette3d-bim/plancheFormatIso.test.ts` (4, dans npm test) ;
  `supabase/functions/mission-plans-v1/planches-format-1.test.ts` (7 : choix de feuille, constat 173 × 656 reproduit,
  éteint = octets de mep-60 (empreintes relevées sur 470519e8, bande redressée ou non, et par HTTP), allumé = DPGF/IFC/
  chiffrage/constats identiques, rangée horizontale A1 paysage 1/100 et rigidité, cas 1/200, ligne M08 par HTTP).
- `npm test` : 2794 / 2778 / 0 (base 2790 / 2774 / 0 + 4). Fonctions ciblées (mission-plans-v1, plans-moteur-2, fichiers,
  pmr) : 53 / 53. `npx tsc -b` : 0 erreur. `npx vite build` : OK.
- Aucun test existant ni golden modifié.

## Déploiement
- Fonction `mission-plans-v1` (verify_jwt comme aujourd'hui) : `copie 40 fichiers, 318688 octets`. copilot-chat : non touché.
- Site : rien de visible (option jamais passée par le site).
- Interrupteur : `COPILOT_PLANCHES_FORMAT_ISO=actif` pour allumer (indépendant de COPILOT_PLANS_REDRESSES ; ensemble, la
  rangée de bâtiments est mise à l'horizontale).

## Décisions pour Albé
1. Ordre retenu : on garde le 1/100 tant que l'A1 suffit (Ascain → A1 paysage 1/100). Alternative : préférer A3 paysage
   au 1/200 (feuille imprimable au bureau) dès que l'A3/A2 au 1/100 ne suffit pas. Une constante à changer (ECHELLES_NIVEAU_ISO / ordre).
2. Le plan de masse passe aussi sur feuille ISO (A3 paysage 1/500 à Ascain) ; il est réutilisé par la PC2 des
   compléments (non touchée : elle n'active pas l'option).
3. Marges ISO de 20 mm : A2 paysage refusé à 18 mm près pour Ascain. Réduire à 10 mm ferait tenir l'A2 mais les cotes
   (7 mm + texte) frôleraient le bord.
