# SURFACE-TERRAIN-1 — une seule surface de terrain dans la notice PC4 et le plan de masse PC2 de M19 (28/12/2026)

Base : `mep-64` (838ee9ad, = production main). Branche `surface-terrain-1`. Interrupteur nouveau
`COPILOT_SURFACE_TERRAIN_UNIQUE`, éteint par défaut.

## 1. Constat (mission 82270369 du 28/12, Ascain, unité foncière de plusieurs parcelles)
Notice PC4 : « Emprise au sol : 605 m² (24,3 % du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² ».
- 24,3 % = 605 / **2 490 m²** : aire du contour réuni, mesurée par le dessin (`planPropose.ts`, `surfacePolygone` du
  contour projeté en mètres → `bilan.surface_parcelle_m2`).
- 939 m² = 40 % × **2 348 m²** (arrondi inférieur, `empriseDepuisChiffres`) : surface de l'enveloppe de M03
  (`enveloppe.surface_terrain_m2`). Sur une unité foncière appliquée, c'est `calculerUniteFonciere(…).surface_totale_m2`
  = **somme des contenances cadastrales** (champ `contenance` de l'API Carto IGN, lu par `chercherContourParcelle`) ;
  une parcelle seule : sa contenance. Repli seulement si une contenance n'est pas publiée : aire du contour.
- La référence de M03 EST donc la contenance cadastrale (cas nominal) : la règle demandée s'applique sans arbitrage.

## 2. Où une surface du terrain ou un « % du terrain » est affiché

| Module | Valeur affichée | Source |
|---|---|---|
| M01 Identification | « surface totale **2 348 m²** (somme des contenances cadastrales) » ; parcelle seule : « Contenance cadastrale : … » | `markdownUnite` : `surface_totale_m2` (contenances) ; repli « somme des aires des contours, indicative » |
| M03 Urbanisme | « Terrain : 2 348 m² (somme des contenances cadastrales de N parcelles) » ; emprise max 939 m² | `enveloppe.surface_terrain_m2` = contenances (repli : aire du contour) |
| M04 Risques | aucune surface | — |
| M05 Étude de marché | aucune surface de terrain | — |
| M06 Programme et faisabilité | « 40 % de l’unité foncière de 2 348 m², soit 939 m² » (emprise déclarée en %) ; contrôles | `terrainDuPourcentage` : surface de M03, sinon contenances de M01 — **cohérent** |
| M07 Maquette 3D | emprise **en %** transmise au dessin (40 %), appliquée par `planPropose` sur le **contour** (2 490 m² → 996 m² possibles) | `mission-m07-maquette.ts` l. 110 + `planPropose.ts` l. 684 — **écart non corrigé** (§ 6) |
| M08 Plans de principe | « À savoir » : « Emprise au sol 605 m² soit 24,3 % (maximum 40 %) ; reste 75,7 % non bâti » ; planche plan de masse : « Terrain 2 490,x m² ; emprise 605 m² (24,3 %) » ; constat « (2 4xx m² de contour) » | contour dessiné (`planPropose`, `planMasseSvg`, `aire_contours_m2`) — **écart non corrigé** (§ 6) |
| M09 IFC, M12a / M12b chiffrage, DPGF | aucune surface de terrain affichée | — |
| M10 PMR, M11 Structure | aucune | — |
| M13 Bilan | surface du terrain du pont mission | `pontMission.ts` : `m03.surface_terrain_m2` — **cohérent** |
| M17 Dossier banque, M18 Brochure | « Parcelle `IDU`, N m² » | `mission-carte-documents.ts` l. 95 : `M01.contenance_m2` = contenance de la **seule parcelle de référence** sur une unité — **écart non corrigé** (§ 6) |
| M19 notice PC4 « Terrain » | « 2 490 m² mesurés sur le contour cadastral » | `bilan.surface_parcelle_m2` (contour) — **corrigé** |
| M19 notice PC4 « Emprise au sol » | « 605 m² (24,3 % du terrain) ; règle lue … 939 m² » | `bilan.emprise_pct` (contour) + M03 — **corrigé** |
| M19 plan de masse PC2 (PDF) | « Terrain 2 490,x m² ; emprise … (24,3 %) » | planche de M08 — **corrigé** (redessiné dans le PDF M19) |
| M19 Cerfa | Mimmoza ne remplit pas le Cerfa ; la case « superficie du terrain » est à remplir par le demandeur avec la contenance (= la surface de référence désormais dite dans la notice) | — |

## 3. Règle appliquée (interrupteur allumé)
UNE surface de référence du terrain = celle de M03 (contenance cadastrale, ou somme des contenances de l'unité). Les %
« du terrain » de M19 se calculent sur elle. La surface mesurée sur le contour n'est écrite qu'une fois, en note, si elle
s'écarte de plus de 2 % : « surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale ».
Si M03 s'est rabattue sur une autre surface, elle est dite « surface retenue par la synthèse d’urbanisme (M03) » et la
note dit « avec la surface de référence » (jamais « contenance » à tort).

## 4. AVANT / APRÈS

### Textes (Ascain synthétique, mêmes chiffres que la mission du 28/12)
AVANT (et interrupteur éteint) :
```
- Terrain : unité foncière de 2 parcelles 64065000AI0002, 64065000AI0001 à Ascain — 2 490 m² mesurés sur le contour cadastral
- Emprise au sol : 605 m² (24,3 % du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² (…) — c’est aussi le plafond retenu par Mimmoza
Plan de masse PC2 : Terrain 2490,x m² ; emprise des bâtiments 605,0 m² (24,3 %) ; recul mesuré le plus court …
```
APRÈS (interrupteur allumé) :
```
- Terrain : unité foncière de 2 parcelles 64065000AI0002, 64065000AI0001 à Ascain — 2 348 m² (somme des contenances cadastrales des 2 parcelles), surface de référence de toute la mission ; surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale
- Emprise au sol : 605 m² (25,8 % des 2 348 m² du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² (…) — c’est aussi le plafond retenu par Mimmoza
Plan de masse PC2 : Terrain 2348,0 m² (contenance cadastrale) ; emprise des bâtiments 605,0 m² (25,8 % du terrain) ; recul mesuré le plus court …
                    Surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale
```
Vérification : 605 / 2 348 = 25,77 % → 25,8 % ; 40 % × 2 348 = 939,2 → 939 m².

### Code
`supabase/functions/_shared/permis/piecesPermis.ts` — AVANT :
```ts
    { libelle: 'Terrain', valeur: `${e.parcelles.length > 1 ? `unité foncière de ${e.parcelles.length} parcelles` : 'parcelle'} ${e.parcelles.join(', ')}${e.commune ? ` à ${e.commune}` : ''}${b.surface_parcelle_m2 ? ` — ${m2(b.surface_parcelle_m2)} mesurés sur le contour cadastral` : ''}`, source: 'M01 / cadastre' },
    …
    { libelle: 'Emprise au sol', valeur: `${b.emprise_m2 !== null ? `${m2(b.emprise_m2)}${b.emprise_pct !== null ? ` (${fr(b.emprise_pct)} % du terrain)` : ''}` : 'non mesurée'}${maximaUrbanisme(u, 'emprise')}`, source: 'M08 / M03' },
```
APRÈS :
```ts
  const ref = e.surface_reference ?? null;
  const designation = `${e.parcelles.length > 1 ? `unité foncière de ${e.parcelles.length} parcelles` : 'parcelle'} ${e.parcelles.join(', ')}${e.commune ? ` à ${e.commune}` : ''}`;
  const noteMesure = ref ? noteSurfaceMesuree(ref, b.surface_parcelle_m2) : null;
  const ligneTerrain: LigneNotice = ref
    ? { libelle: 'Terrain', valeur: `${designation} — ${m2(ref.m2)} (${ref.source}), surface de référence de toute la mission${noteMesure ? ` ; ${noteMesure}` : ''}`, source: 'M01 / M03 (cadastre)' }
    : { libelle: 'Terrain', valeur: `${designation}${b.surface_parcelle_m2 ? ` — ${m2(b.surface_parcelle_m2)} mesurés sur le contour cadastral` : ''}`, source: 'M01 / cadastre' };
  const empriseTexte = b.emprise_m2 === null ? 'non mesurée'
    : ref ? `${m2(b.emprise_m2)} (${fr(pctDuTerrain(b.emprise_m2, ref.m2))} % des ${m2(ref.m2)} du terrain)`
    : `${m2(b.emprise_m2)}${b.emprise_pct !== null ? ` (${fr(b.emprise_pct)} % du terrain)` : ''}`;
  …
    ligneTerrain,
    …
    { libelle: 'Emprise au sol', valeur: `${empriseTexte}${maximaUrbanisme(u, 'emprise')}`, source: 'M08 / M03' },
```
+ champ d'entrée facultatif `surface_reference?: SurfaceReference | null`.

`supabase/functions/copilot-chat/agent/mission-m10-m19.ts` (M19) — AVANT :
```ts
    const permis = { ...urbanismePermisDeM03(u), situations: situationsDeM03(c), perspective: c.livres.has('M14') };
```
APRÈS :
```ts
    const surface = o.surfaceUnique ? surfaceReferenceDeMission(u, c.livres.get('M01')?.donnees) : null;
    const permis = { ...urbanismePermisDeM03(u), situations: situationsDeM03(c), perspective: c.livres.has('M14'), ...(surface ? { surface_terrain: surface } : {}) };
```
et `executeursPermis` : AVANT `const opt = o ?? { userId: null };` — APRÈS
```ts
  const o0 = o ?? { userId: null };
  const opt: OptionsComplements = o0.surfaceUnique === undefined && surfaceTerrainUniqueActif(lire) ? { ...o0, surfaceUnique: true } : o0;
```
(+ `OptionsComplements.surfaceUnique?: boolean`).

`supabase/functions/mission-plans-v1/complements.ts` — AVANT :
```ts
      perspective: e.perspective === true,
    });
    …
    const masse = d.planches.find((x) => x.libelle === 'Plan de masse');
```
APRÈS :
```ts
    const surfaceRef = lireSurfaceReference(e.surface_terrain);
    …
      perspective: e.perspective === true,
      ...(surfaceRef ? { surface_reference: surfaceRef } : {}),
    });
    …
    const masseM08 = d.planches.find((x) => x.libelle === 'Plan de masse');
    const masse = surfaceRef && masseM08
      ? planMasseSvg(d.maquette, { titre: p.titre, date: emisLe.slice(0, 10), terrainReference: { m2: surfaceRef.m2, libelle: surfaceRef.contenance ? 'contenance cadastrale' : 'surface de référence M03', note: noteSurfaceMesuree(surfaceRef, b.surface_parcelle_m2) } })
      : masseM08;
```

`src/lib/maquette3d-bim/plancheSvg.ts` (`planMasseSvg`) — AVANT :
```ts
      `Terrain ${m2(terrain)} ; emprise des bâtiments ${m2(emprise)} (${terrain > 0 ? (Math.round((emprise / terrain) * 1000) / 10).toFixed(1).replace(".", ",") : "?"} %)${recul !== null ? ` ; recul mesuré le plus court ${metres(recul)}` : ""}`,
```
APRÈS :
```ts
      ...(o.terrainReference ? [
        `Terrain ${m2(o.terrainReference.m2)} (${o.terrainReference.libelle}) ; emprise des bâtiments ${m2(emprise)} (${(Math.round((emprise / o.terrainReference.m2) * 1000) / 10).toFixed(1).replace(".", ",")} % du terrain)${recul !== null ? ` ; recul mesuré le plus court ${metres(recul)}` : ""}`,
        ...(o.terrainReference.note ? [o.terrainReference.note.charAt(0).toUpperCase() + o.terrainReference.note.slice(1)] : []),
      ] : [`Terrain ${m2(terrain)} ; emprise des bâtiments ${m2(emprise)} (${terrain > 0 ? (Math.round((emprise / terrain) * 1000) / 10).toFixed(1).replace(".", ",") : "?"} %)${recul !== null ? ` ; recul mesuré le plus court ${metres(recul)}` : ""}`]),
```
(+ option facultative `OptionsPlanche.terrainReference`). Planches de M08 inchangées (l'option n'est passée que par M19).

Nouveau : `supabase/functions/_shared/urbanisme/surfaceTerrain.ts` (interrupteur, `surfaceReferenceDeMission`,
`lireSurfaceReference`, `noteSurfaceMesuree`, `pctDuTerrain`, seuil 2 %).

## 5. Éteint = identique ; compatibilité de déploiement
- Interrupteur éteint : copilot-chat n'ajoute aucun champ à la requête M19 ; mission-plans-v1 sans champ
  `permis.surface_terrain` (ou champ illisible) produit la sortie d'avant. Vérifié : empreintes SHA-256 (réponse JSON +
  fichiers déposés) des livrables `permis`, `pmr`, `plans` sur 1 et 2 parcelles **identiques** entre `mep-64` et cette branche.
- mission-plans-v1 seul déployé : rien ne change (copilot-chat ancien n'envoie pas le champ).
- copilot-chat seul déployé et interrupteur allumé : champ ignoré par l'ancien mission-plans-v1 → notice d'avant.
- **Déployer les deux, puis allumer** (`COPILOT_SURFACE_TERRAIN_UNIQUE` dans `COPILOT_INTERRUPTEURS`).

## 6. Écarts relevés, NON corrigés ici (décisions pour Albé)
1. **M07 / M08** : la maquette applique l'emprise maximale EN % sur le contour (2 490 m² → 996 m² admis) alors que M03
   plafonne à 939 m² sur la contenance. Sans conséquence à Ascain (605 m²), mais un programme dense pourrait être
   dessiné au-delà du plafond M03. Proposition : M07 transmet au dessin l'emprise en m² de M03 (ou le % recalculé sur le
   contour : 939 / 2 490 = 37,7 %) — change les plans, donc lot à part avec essais.
2. **M08** : « À savoir » (« Emprise au sol 605 m² soit 24,3 % (maximum 40 %) ; reste 75,7 % non bâti ») et cartouche du
   plan de masse en % du contour. Même correction possible que M19 (passer la surface de M03 à la requête des plans).
3. **M17 / M18** : « Parcelle `IDU`, N m² » donne la contenance de la seule parcelle de référence sur une unité
   foncière (`M01.contenance_m2`), pas la surface de l'unité.

## 7. Tests
- Nouveaux : `supabase/functions/copilot-chat/agent/surface-terrain-1.test.ts` (7 tests : interrupteur, référence,
  note ≤ / > 2 %, notice allumée « 605 m² (25,8 % des 2 348 m² du terrain) » + note, notice éteinte à l'identique,
  chaîne M19 → mission-plans-v1 en mémoire allumée / éteinte, plan de masse PC2) ;
  `src/lib/maquette3d-bim/plancheSurfaceTerrain.test.ts` (2 tests, option absente / présente).
- Ciblés (piecesPermis, pagesPermis, complements, plans-multi-1, mission-m10-m19, textes-permis-1, interrupteurs,
  surface-terrain-1) : 41 / 42 ; le rouge (`interrupteurs.test.ts` statique, `mission-m13b.ts`) est déjà rouge sur `mep-64`.
- `npm test` : 2814 / 2798 / 0 (base 2812 / 2796 / 0, + 2). `npx tsc -b` : 0 erreur.
- `npx vite build` : tué par manque de mémoire (2 essais, machine partagée) — non vérifié ; seul `src/` touché : `plancheSvg.ts` (option facultative), couvert par tsc.
- Aucun test existant ni golden modifié.

## 8. Copies
- `copilot-chat : … copie 336 fichiers, 3628096 octets` (commande allégée `--noms-courts --fusion-declarations
  --max 3900000` ; base 3 625 355, + 2 741 octets).
- `mission-plans-v1 : … copie 41 fichiers, 330882 octets`.
