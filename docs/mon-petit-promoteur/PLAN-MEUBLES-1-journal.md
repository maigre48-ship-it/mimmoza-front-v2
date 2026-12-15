# PLAN-MEUBLES-1 — vrais symboles de meubles sur le plan 2D d'aménagement

Demande d'Albé (02/12/2026, 10 h 20) : « il faut que je voie les meubles, là je ne vois que des carrés ».
Lot réalisé le 02/12/2026 par Claude (agent). Rien n'a été poussé ni déployé.

## 0. Résultat en bref

- Le plan « Plan » de la page **Aménager l'intérieur** du Studio dessine maintenant chaque meuble par son **symbole
  conventionnel vu de dessus** : lit avec oreillers et retour de couette, canapé avec dossier, accoudoirs et coussins
  (méridienne pour le canapé d'angle), fauteuil, chaises, table rectangulaire ou ronde, linéaire de cuisine avec
  égouttoir, évier, lave-vaisselle et plaque, îlot, frigo, lave-linge, douche (bac, évacuation), baignoire, vasque,
  lave-mains, WC, armoire (tringle, cintres, portes battantes ou coulissantes), dressing, bureau à caisson, meuble TV,
  bibliothèque, commode, chevet, tapis à franges, plante, lampadaire. Un type inconnu reçoit un symbole générique
  propre avec son nom en petit.
- Traits fins gris/noirs, remplissage léger (le mobilier garde un soupçon de sa finition), **équipements fixes**
  (cuisine, sanitaires, électroménager) en gris-bleu clair. **Échelle exacte** et **orientation exacte** (testées).
- Le meuble sélectionné reste en violet, un meuble en conflit en rouge. Glisser-déposer, clavier, dépôt depuis la
  bibliothèque : inchangés (le rectangle de saisie est conservé, transparent).
- Le **plan de vente** (export PDF / PNG) utilise la même bibliothèque de symboles.
- « Ajout impossible … sans déplacer d'autres meubles » propose maintenant quoi faire : remplacer le meuble du même
  genre déjà présent (« La pièce a déjà « Canapé convertible 2 places … » : retirez-le (touche Suppr sur le plan) pour
  le remplacer, ou faites de la place en glissant un meuble sur le plan, puis réessayez. »), sinon faire de la place.

## 1. Composant trouvé

L'écran de la capture d'Albé (Plot A, A101, onglets « Plan / 3D », panneau « Ajouter dans : Séjour / cuisine »,
« ★ sur les images ») est rendu **côté Studio** (`mimmozia-studio`), pas côté site :

| Rôle | Fichier |
|---|---|
| Page « Aménager l'intérieur » (onglets Plan / 3D, bibliothèque « Ajouter dans : … ») | `src/ui/interieur/PageInterieur.tsx` |
| Le plan interactif (les « carrés ») | `src/ui/interieur/PlanAtelier.tsx` → `DessinPlanAtelier` |
| Plan meublé du panneau détaillé | `src/ui/interieur/PlanInterieur2D.tsx` → `PlanMeubleSvg` |
| Géométrie des meubles (rectangle, centre, devant) | `src/core/interieurArchitecte/plan2d.ts` → `planMeuble2D` |
| Plan de vente (export PDF / PNG du lot) | `src/core/delivery/commercial/planVente.ts` |
| Message « Ajout impossible » | `src/ui/interieur/sessionInterieur.ts` → `ajouterMeuble` |

Côté site (`mimmoza-front-v2`) : aucun rendu de plan meublé (`src/spaces/copilot/studio3d/**` n'a pas de plan
2D meublé ; le moteur d'intérieur y est copié dans `supabase/functions/interior-architect-v1/moteur`, sans dessin).
**Aucun code du site n'est modifié**, rien n'est ajouté à `scripts/synchroniser-copies-site.mjs` : la bibliothèque est
hors du dossier `moteur/` copié, et copilot-chat n'est pas touché (TAILLE-1 préservé). Les plans d'architecte
(BIM-09, planches) ne dessinent pas de mobilier : non concernés.

Bibliothèque unique : `src/core/interieurArchitecte/symbolesMeubles.ts` (pure, seul import : le catalogue), rendue à
l'écran par `src/ui/interieur/SymboleMeubleSvg.tsx` et dans le plan de vente par `planVente.ts`.

## 2. Dépôts, branches, commits

| Dépôt | Branche | Base | Commit | Worktree |
|---|---|---|---|---|
| Studio | `plan-meubles-1` | `mpp-integration-4` c1a3ba7 | **f401d4d** | `C:\Users\maigr\Dev\mimmozia-studio-meubles` |
| Site | `plan-meubles-1` | `mpp-integration-4` 054be145 | (ce journal seulement, voir § 9) | aucun (pas de code du site modifié) |

Worktree Studio : `worktree add` à la main (`.git` et `gitdir` en chemins Windows), index construit hors montage,
mêmes 2 191 fichiers en `skip-worktree` que `-integ4` (docs, assets/archviz, public/assets, textures),
`checkout-index` par lots : **3 834 / 3 834 fichiers contrôlés au SHA-1**. `.env` copié depuis `-integ4` (ignoré).
Lien `node_modules` de la VM renommé `node_modules.lien-vm` ; **la jonction Windows est à créer** (§ 7, étape 0).
Commit par plomberie (`hash-object` → `update-index --cacheinfo` → `write-tree` → `commit-tree` → `update-ref`) ;
les 9 blobs ont le même SHA-1 dans la VM et dans le conteneur de test.

Verrous : `update-ref` a laissé `worktrees/mimmozia-studio-meubles/HEAD.lock` (suppression interdite) → renommé
`stale-HEAD-lock-plan-meubles-1`. Un `.git/packed-refs.lock` daté du 02/12 11:44 UTC existe dans le dépôt Studio :
**il n'est pas de ce lot** (aucune commande de ce lot à cette heure) ; il n'a pas été touché. À vérifier avant toute
suppression de branche (`git branch -d`) dans le Studio.

## 3. Blocs AVANT → APRÈS

### 3.1 `src/ui/interieur/PlanAtelier.tsx` — un meuble du plan interactif

AVANT
```tsx
        const lw = m.rect.x1 - m.rect.x0, lh = m.rect.z1 - m.rect.z0;
        const conflit = enConflit.has(m.id);
        const tient = !m.tapis && m.libelle.length * fsMeuble * 0.56 < lw * 0.95 && lh > fsMeuble * 1.4;
        return (
          <g key={m.id} data-meuble={m.id} className={...} transform={...} onPointerDown={...} style={...}>
            <rect x={m.rect.x0} y={m.rect.z0} width={lw} height={lh} rx={0.04} fill={m.fond} fillOpacity={m.tapis ? 0.5 : 0.96}
              stroke={choisi ? '#7c3aed' : conflit ? '#dc2626' : m.trait} strokeWidth={(choisi ? 3 : conflit ? 2.2 : 1) / pxm}
              strokeDasharray={m.tapis && !choisi ? `${4 / pxm} ${2 / pxm}` : undefined}>
              <title>{`${m.libelle}${conflit ? ' — gêne un passage ou une porte' : ''}`}</title>
            </rect>
            {!m.tapis && <line x1={m.centre.x} y1={m.centre.z} x2={m.devant.x} y2={m.devant.z} stroke={choisi ? '#7c3aed' : '#b45309'} ... />}
            {tient && (<text ...>{m.libelle}</text>)}
          </g>
```

APRÈS
```tsx
        const lw = m.rect.x1 - m.rect.x0, lh = m.rect.z1 - m.rect.z0;
        const conflit = enConflit.has(m.id);
        return (
          <g key={m.id} data-meuble={m.id} className={...} transform={...} onPointerDown={...} style={...}>
            <SymboleMeubleSvg m={m} pxm={pxm} />
            <rect x={m.rect.x0} y={m.rect.z0} width={lw} height={lh} rx={0.03} fill={choisi ? '#7c3aed' : 'transparent'} fillOpacity={choisi ? 0.1 : 1}
              stroke={choisi ? '#7c3aed' : conflit ? '#dc2626' : 'none'} strokeWidth={(choisi ? 2.5 : 2.2) / pxm}>
              <title>{`${m.libelle}${conflit ? ' — gêne un passage ou une porte' : ''}`}</title>
            </rect>
          </g>
```
Et : les noms des pièces (« Chambre 1 · 11,6 m² ») sont dessinés **après** les meubles (liseré blanc) — avant, un
chevet ou une plante les masquait (« Ch… », « …jour / cuisine »). `fsMeuble` supprimé (plus utilisé).

### 3.2 `src/ui/interieur/PlanInterieur2D.tsx` — plan meublé du panneau

AVANT : même rectangle coloré + trait `#b55` vers le devant + libellé tronqué à 14 caractères.

APRÈS
```tsx
      {p.meubles.map((m) => (
        <g key={m.id} data-meuble={m.id}>
          <SymboleMeubleSvg m={m} pxm={pxm} />
          <title>{m.libelle}</title>
        </g>
      ))}
```

### 3.3 `src/core/delivery/commercial/planVente.ts` — plan de vente

AVANT
```ts
    for (const m of ctl.gardes) {
      const anneau = anneauR(m.rect);
      if (m.tapis) { /* rectangle en tirets */ continue; }
      const cat = categorieDe(m);
      if (cat === 'plante') { /* deux cercles */ continue; }
      els.push({ type: 'surface', anneaux: [anneau], fond: MEUBLE_FOND });
      els.push({ type: 'trait', points: anneau, ferme: true, couleur: MEUBLE_TRAIT, epaisseurMm: 0.13 });
      els.push(...symboleMeuble(m, cat, Q));   // symboles sommaires (lit, canapé, WC…), rien pour table, chaise, armoire…
    }
```

APRÈS
```ts
    /* PLAN-MEUBLES-1 — chaque meuble par son symbole vu de dessus (bibliothèque commune avec le plan de l'écran). */
    for (const m of ctl.gardes) els.push(...symboleMeuble(m, categorieDe(m), Q, k));
```
`symboleMeuble` traduit désormais les formes de `symbolesMeubles.ts` en éléments du dessin (contour `#8c8279`,
fond blanc ou `#f1f4f6` pour les équipements fixes, détails `#b3aca4`, textes « Frigo » / « LV » à la police du plan).

### 3.4 `src/core/interieurArchitecte/plan2d.ts`

AVANT
```ts
  readonly centre: Point2D;
  readonly devant: Point2D;
}
```
APRÈS
```ts
  readonly centre: Point2D;
  readonly devant: Point2D;
  /** PLAN-MEUBLES-1 — posé en symétrie par le moteur (`Placement.mirrored`) : le symbole est retourné (méridienne, évier…). */
  readonly miroir?: boolean;
}
```
et `planMeuble2DBrut` ajoute `...(p.mirrored === true ? { miroir: true } : {})`.

### 3.5 `src/ui/interieur/sessionInterieur.ts` — « Ajout impossible »

AVANT
```ts
  if (!r.ok) {
    const raison = `${libelle} — ${nom} : ${r.raison}`;
```
APRÈS
```ts
  if (!r.ok) {
    const conseil = conseilAjoutImpossible(courant.layout.placements, roomId, specId, r.raison);
    const raison = `${libelle} — ${nom} : ${r.raison}${conseil ? ` ${conseil}` : ''}`;
```
`conseilAjoutImpossible` (nouvelle, pure, exportée) : seulement pour un refus « sans déplacer d'autres meubles ».
Le moteur ne déplace toujours aucun meuble de lui-même (choix INT-09f conservé) ; on dit quoi faire.

### 3.6 Nouveaux fichiers

- `src/core/interieurArchitecte/symbolesMeubles.ts` : `familleDe`, `categorieDuMeuble`, `symboleLocal` (repère local
  u en travers, v du dos vers l'avant), `repereMeuble`, `symboleSurPlan`, `empriseSymbole`, `corpsTexte`,
  `CATEGORIES_FIXES`, `habillage`, `teinteClaire`, `ENCRE_SYMBOLE`, `libelleCourt`.
- `src/ui/interieur/SymboleMeubleSvg.tsx` : polygones et polylignes SVG, épaisseurs constantes à l'écran,
  `pointerEvents="none"`, attributs `data-symbole` / `data-fixe`.
- `tests/planMeubles1Symboles.test.ts` (9 tests), `tests/planMeubles1Captures.test.ts` (captures ; ne fait rien sans
  la variable `CAPTURES_PLAN_MEUBLES`).

Aucun test existant modifié.

## 4. Captures avant / après

Rendu par le vrai composant (`DessinPlanAtelier`, rendu serveur, 70 px/m, capture Chrome ×1,6), aménagement réel du
moteur (`amenagerLogement`, graine 1) ; le canapé est sélectionné. Plan de vente : `planVenteDemonstration()` →
`composerPlanVente` → `dessinEnRvba` (150 dpi).

| Cas | Avant | Après |
|---|---|---|
| T1 de collectif | `plan-meubles-avant-t1.png` | `plan-meubles-apres-t1.png` |
| T3 de collectif | `plan-meubles-avant-t3.png` | `plan-meubles-apres-t3.png` |
| Maison (T4, 11 × 9 m) | `plan-meubles-avant-maison.png` | `plan-meubles-apres-maison.png` |
| Plan de vente (A101, T3) | `plan-meubles-avant-plan-vente.png` | `plan-meubles-apres-plan-vente.png` |

Dossier : `C:\Users\maigr\Dev\mimmozia-studio-meubles\_to_delete\plan-meubles-1\captures\` (et SVG sources dans
`…\_to_delete\plan-meubles-1\avant\` et `…\apres\`).

Corrections faites après contrôle à l'œil : cintres d'armoire d'abord trop serrés (effet « échelle ») → tringle
pleine et cintres espacés de 17 cm ; noms de pièces masqués par les meubles → dessinés au-dessus.

## 5. Tests

| Commande | Où | Résultat |
|---|---|---|
| `vitest run tests/planMeubles1Symboles.test.ts` | VM du PC d'Albé (worktree `-meubles`) | **9 / 9** (83 s) |
| idem | conteneur (copie de l'arbre c1a3ba7 + mes 9 fichiers, `node_modules` copié du PC, aucune installation) | 9 / 9 |
| `vitest run tests/interieurArchitecte/plan2d.test.ts` | conteneur | 10 / 10 |
| `vitest run tests/interieurArchitecte tests/worker tests/vis tests/interieursUnreal.test.ts tests/quartierInterieurs.test.ts tests/publierInterieurs.test.ts tests/bim08PlansInterieurs.test.ts tests/bim09PlansArchitecte.test.ts tests/dessinD tests/planMeubles1 tests/atelierVisite` | conteneur | 1 034 réussis, 71 échecs, 5 ignorés ; **les 71 mêmes échecs SANS mes changements** (mêmes 40 fichiers relancés sur la base : liste identique, `diff` vide) |
| `tsc -p tsconfig.app.json --noEmit` | conteneur | 74 erreurs **avant comme après** (même liste, `diff` vide) : JSON d'assets non copiés, `tesseract.js` absent → **0 nouvelle erreur** |
| `oxlint` (lint du Studio) sur les 9 fichiers | conteneur | 0 avertissement, 0 erreur |

Ce que je n'affirme PAS :
- Suite vitest **complète** du Studio : lancée dans le conteneur, **coupée** au bout de 50 min (code 124) ; elle ne
  vaut rien (assets et Blender absents de la copie, délais dépassés sous charge). Sur la VM, la lecture par le
  montage rend une suite complète impossible dans les 85-180 s d'un appel.
- `vitest run tests/interieurArchitecte/plan2d.test.ts tests/interieurArchitecte/editionInterieur.test.ts` sur la VM :
  **coupé** (180 s), pas de résultat.
- Les 71 échecs communs du conteneur viennent de l'environnement (assets photoréalistes / GLB absents de la copie,
  empreintes de scène dépendant de ces assets) ; ils sont à revérifier sur le PC (§ 7).
- Pas de `npm test` du site : le site n'est pas modifié.

## 6. Contrôle de non-impact

- copilot-chat : aucun fichier importé par copilot-chat n'est modifié (le site n'est pas touché).
- `assets/photorealisme-decisions.json` : non modifié.
- Symboles dessinés par le code (rectangles, ellipses, segments) ; aucun dessin copié.

## 7. Voir le résultat en local (PowerShell)

```powershell
# 0. Jonction node_modules du worktree (le lien créé par la VM a été renommé node_modules.lien-vm)
cd C:\Users\maigr\Dev\mimmozia-studio-meubles
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules

# 1. Vérifier la branche et le commit
git status
git log --oneline -2          # f401d4d PLAN-MEUBLES-1 … / c1a3ba7 …

# 2. Tests du lot puis tests voisins
npx vitest run tests/planMeubles1Symboles.test.ts
npx vitest run tests/interieurArchitecte tests/vis23PageInterieurRendu.test.ts tests/worker/vis11PlanVente.test.ts tests/worker/vis14PlanVente.test.ts

# 3. Le Studio en local
npm run dev
```
Puis ouvrir **http://localhost:5174/** → étape **4 Aménagement** → **Intérieur** → choisir le logement (ex. Plot A,
A101) → onglet **Plan**. (Si un Studio tourne déjà sur 5174, l'arrêter d'abord : le port est fixe.)

Régénérer les captures (facultatif) :
```powershell
$env:CAPTURES_PLAN_MEUBLES = "C:\Users\maigr\Dev\mimmozia-studio-meubles\_to_delete\plan-meubles-1\captures-pc"
npx vitest run tests/planMeubles1Captures.test.ts
Remove-Item Env:\CAPTURES_PLAN_MEUBLES
```

## 8. Reste à faire / pistes

- Intégration : fusionner `plan-meubles-1` (Studio, f401d4d) dans la prochaine branche d'intégration.
- Le plan de l'atelier « Visite » (`src/ui/atelier/PlanAtelier.tsx`, autre modèle de données : `asset.catalogueId`)
  dessine encore des rectangles : hors de l'écran signalé, non traité.
- Piste UX : un bouton « Remplacer » dans le message d'ajout impossible (aujourd'hui : texte qui dit quoi faire).

## 9. Récapitulatif pour Codex

```text
PLAN-MEUBLES-1 (02/12/2026) — Symboles de meubles vus de dessus sur le plan 2D d'aménagement.

Dépôt : mimmozia-studio. Branche plan-meubles-1 (base mpp-integration-4 c1a3ba7), commit f401d4d.
Worktree : C:\Users\maigr\Dev\mimmozia-studio-meubles (créer la jonction node_modules vers
C:\Users\maigr\Dev\mimmozia-studio\node_modules avant npm). Site (mimmoza-front-v2) : aucun code modifié ;
branche plan-meubles-1 (base 054be145) = ce journal seul.

Écran concerné : Studio, page « Aménager l'intérieur » (src/ui/interieur/PageInterieur.tsx), onglet Plan =
DessinPlanAtelier dans src/ui/interieur/PlanAtelier.tsx. Avant : chaque meuble = rectangle coloré + trait orange.

Nouveau :
- src/core/interieurArchitecte/symbolesMeubles.ts (pur) : familleDe(specId, catégorie) → famille de symbole ;
  symboleLocal({specId, categorie, libelle, W, D, miroir}) → formes en repère local (u ∈ [−W/2, W/2] en travers,
  v ∈ [0, D] du dos vers l'avant) ; repereMeuble / symboleSurPlan(Meuble2D) → formes en (x, z) du plan ;
  empriseSymbole ; CATEGORIES_FIXES (cuisine_lineaire, ilot, refrigerateur, lave_vaisselle, lave_linge,
  meuble_vasque, douche, baignoire, wc, lave_mains) ; habillage(style, fixe, fond) pour les couleurs à l'écran.
  Styles : corps, detail, creux, pointille, sombre, vegetal, tapis. Rotations du moteur 0/90/180/270.
- src/ui/interieur/SymboleMeubleSvg.tsx : rendu SVG (pointerEvents none, data-symbole, data-fixe).

Modifié :
- PlanAtelier.tsx : <SymboleMeubleSvg/> + rectangle de saisie transparent (violet si choisi, rouge si conflit) ;
  plus de flèche ni de libellé ; noms de pièces dessinés après les meubles.
- PlanInterieur2D.tsx (PlanMeubleSvg) : symboles.
- core/delivery/commercial/planVente.ts : symboleMeuble(m, cat, Q, k) traduit la même bibliothèque en
  ElementDessin (plan de vente PDF/PNG).
- core/interieurArchitecte/plan2d.ts : Meuble2D.miroir? (= Placement.mirrored).
- ui/interieur/sessionInterieur.ts : conseilAjoutImpossible(placements, roomId, specId, raison) ajouté au message
  « Ajout impossible » quand le refus est « sans déplacer d'autres meubles » (remplacer le meuble du même genre,
  sinon faire de la place sur le plan).

Tests : tests/planMeubles1Symboles.test.ts (9 : couverture du catalogue, fixes/mobiles, emprise exacte locale et
sur plan aux 4 rotations avec miroir, orientation dos/devant, T3 réel, rendu DessinPlanAtelier, conseil d'ajout) ;
tests/planMeubles1Captures.test.ts (captures si CAPTURES_PLAN_MEUBLES est défini). 9/9 sur la VM du PC.
tsc : 0 nouvelle erreur ; oxlint : 0. Suite complète non passée (coupée) ; suites voisines : mêmes échecs avant/après
dans un environnement sans assets.

Interdits respectés : pas de push, pas de déploiement, copilot-chat non touché, photorealisme-decisions.json non
touché, aucun test existant modifié, symboles dessinés par le code.
```
