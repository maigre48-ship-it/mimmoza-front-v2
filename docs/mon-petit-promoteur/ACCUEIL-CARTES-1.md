# ACCUEIL-CARTES-1 — état des cartes d'accueil lu dans la grille active (18/12/2026)

Branche `accueil-cartes-1`, partie de `main` df4c0f34 (MEP 55). Aucun interrupteur, aucune migration, aucune fonction serveur.

## Problème
La grille d'accueil de /mimmozia affichait « bientôt » en dur sur 6 cartes qui marchent en production (grille 2026-12-l) :
Mission complète, Faisabilité et programme, Maquette BIM et coût travaux, Plans d'architecte, Perspectives/film/visite,
Déposer un plan. Deux textes étaient faux (« Plans d'architecte : coupes, façades, contrôle PMR » ; « IFC »).

## Règle
- Au démarrage, `main.tsx` applique la grille ACTIVE publiée (`grilleActiveNavigateur.ts`) ; `grillePublieeEnVigueur()` dit
  si c'est fait. La page passe alors `grilleActive().modules` aux cartes.
- Une carte est **disponible** si au moins un de ses modules est « disponible » dans la grille active, sinon **bientôt** :
  Déposer un plan = M02 (ou `VITE_MIMMO_LECTURE_PLANS=actif`, inchangé) ; Mission complète = M01…M19 ; Faisabilité = M06 ;
  Maquette 3D et coût travaux = M07, M12a, M12b ; Plans de principe cotés = M08 ; Perspectives, film et visite = M14, M15, M16.
  Terrain, marché, bilan : toujours disponibles (comme avant).
- Grille non chargée (lente > 1,5 s, panne, refusée) : **exactement le comportement d'avant** (testé).

## AVANT / APRÈS

`src/spaces/copilot/MimmozIAPage.tsx`
```tsx
// AVANT
            lecturePlans={lecturePlansActive(import.meta.env as unknown as Record<string, unknown>)}
            onPreremplir=...
// APRÈS
            lecturePlans={lecturePlansActive(import.meta.env as unknown as Record<string, unknown>)}
            grille={grillePublieeEnVigueur() ? grilleActive().modules : null}
            onPreremplir=...
```

`src/spaces/copilot/accueil/cartesAccueil.ts`
```ts
// AVANT
export function cartesAccueil(o: { readonly lecturePlans: boolean }): readonly CarteAccueil[] {
  return [ /* 9 cartes, états en dur */ ];
}
// APRÈS
export function cartesAccueil(o: OptionsCartesAccueil): readonly CarteAccueil[] {
  if (o.grille) return cartesDepuisGrille(o.lecturePlans, o.grille);
  return cartesSansGrille(o);           // l'ancienne liste, inchangée
}
// + MODULES_GRILLE_PAR_CARTE, unModuleDisponible(), cartesDepuisGrille()
```

`src/spaces/copilot/accueil/AccueilCartes.ts` : prop facultative `grille` transmise à `cartesAccueil`.

Textes (grille chargée) :

| Carte | AVANT | APRÈS |
|---|---|---|
| Plans | « Plans d'architecte » — « Niveaux, coupes, façades, contrôle PMR. » | « Plans de principe cotés » — « Plan de masse et plans cotés par niveau, à reprendre par un architecte. » |
| Maquette | « Maquette BIM et coût travaux » — « IFC, chiffrage par lots, DPGF. » | « Maquette 3D et coût travaux » — « Maquette 3D, chiffrage par lot, DPGF. » |
| Faisabilité | « Règles de constructibilité aujourd'hui ; programme de logements bientôt. » | « Constructibilité, programme de logements et variantes. » |
| Visuels | « Visuels du projet, avec devis avant tout lancement. » | M16 fermé : « Perspectives et film, avec devis avant tout lancement ; visite 360° bientôt. » |
| Déposer un plan | (bientôt sans l'interrupteur) | M02 ouvert sans interrupteur : « DXF ou PDF + adresse : la lecture du plan est incluse dans une mission à la carte. » |

Les cartes devenues disponibles (maquette, plans) **préremplissent** une demande au lieu d'« expliquer » ; rien n'est envoyé.

## Tests
- Nouveau : `src/spaces/copilot/accueil/accueilGrille.test.ts` (6 tests : sans grille = avant ; grille l = 9 disponibles ;
  textes ; règle « un module suffit » ; clics ; branchement de la page).
- `accueil.test.ts` **non modifié** (il teste le cas sans grille, toujours valable).

| Contrôle | main df4c0f34 | accueil-cartes-1 |
|---|---|---|
| `npm test` | ≈ 2729 / 2713 / 0 | 2735 / 2719 / 0 (16 ignorés) |
| `npx tsc -b` | 0 | 0 |
| `npx vite build` | OK | OK |

## Vérification après mise en production
Recharger /mimmozia (nouvelle session) : aucune carte « bientôt » si la grille 2026-12-l est active ; « Plans de principe
cotés » et « Maquette 3D et coût travaux » affichés. Si des « bientôt » réapparaissent : la grille n'a pas été appliquée
(console : `[grille] prix du code affichés : …`) — comportement d'avant, sans gravité.

## Retour arrière
`git revert` des commits de la branche (aucune donnée, aucun secret).
