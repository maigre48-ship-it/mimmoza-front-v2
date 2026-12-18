# M10-M19-PERMIS-1 — Contrôle PMR (M10) et pièces préparatoires au permis (M19)

Branche `m10-m19-permis-1`, partie de `gh/main` = `ba209ba4` (production). 18/12/2026.

## 1. État des lieux

- **M08 « Plans d'architecte »** (maquette proposée, PLANS-MOTEUR-2) : `copilot-chat/agent/mission-plans-maquette.ts` appelle la
  fonction réservée au serveur `mission-plans-v1`, qui redessine la proposition de M07 (`dossierDepuisProposition` : niveaux,
  logements, halls et paliers communs, escaliers, portes, murs) et dépose un PDF de planches + des SVG. Les données transmises
  aux modules suivants ne portent que `plans.travail_id = maquette:<empreinte>` et `source = 'maquette_proposee'` : aucune
  géométrie. Le contrôle PMR doit donc **redessiner** la même proposition (même empreinte) : il tourne dans `mission-plans-v1`.
- **PMR existant** : `src/lib/maquette3d/pmr.ts` (cercle de 1,50 m dans WC / salles d'eau, meubles posés, vue 3D du site) —
  importé sans extension `.ts`, inutilisable tel quel par une fonction Deno, et limité au cercle. Rien sur les portes, les
  circulations, les escaliers, l'ascenseur ni le stationnement.
- **Constat sur les plans de principe** (mesuré, signalé par M10, NON corrigé ici car hors de ce lot) : la volée droite de
  `planPropose.ts` a 15 marches pour 2,70 m d'étage → **contremarche 18 cm** (> 17 cm) et **giron 27 cm** (< 28 cm) —
  arrêté du 24 décembre 2015, art. 6. Correction possible plus tard : 16 marches (16,9 cm) et giron 28 cm (volée 4,48 m).
- Les plans de principe n'ont **ni ascenseur, ni WC séparé, ni stationnement, ni altimétrie** : ces points sortent
  « non contrôlable » (ou « non conforme » pour l'ascenseur au-delà de R+2).

## 2. Ce qui est livré

### Fichiers neufs
| Fichier | Rôle |
|---|---|
| `supabase/functions/_shared/plans/pmr/controlePmr.ts` | M10 pur : 17 points (cheminement, accès, stationnement, circulations communes, portes d'entrée / palières / intérieures, escalier largeur / contremarche / giron, ascenseur, logements accessibles-évolutifs, circulations des logements, unité de vie, WC, chambre, salle d'eau), chacun `conforme` / `non_conforme` / `non_controlable` avec la valeur mesurée et l'article cité. Jamais de verdict global ; réserve « contrôleur technique ou architecte ». |
| `supabase/functions/_shared/permis/piecesPermis.ts` | M19 pur : pièces PC1 à PC8, PC16-1 (RE2020), étude PPR, secteur protégé (ABF), accessibilité ; notice PC4 pré-remplie ; règle de l'architecte (R.431-2, loi n° 77-2 art. 3 et 4) ; alertes. |
| `supabase/functions/_shared/permis/pagesPermis.ts` | Pages A4 SVG (texte paginé, coupe de principe PC3) pour `pdfPlanches.ts`. |
| `supabase/functions/_shared/permis/__fixtures__/propositionEssai.ts` | Proposition M07 synthétique (assiette d'essai des tests de mission-plans-v1). |
| `supabase/functions/mission-plans-v1/complements.ts` | Livrables `pmr` et `permis` : redessin, contrôle, PDF déposés dans `bim-livrables/<user>/missions/permis/<empreinte>/`. |
| `supabase/functions/copilot-chat/agent/mission-m10-m19.ts` | Exécutants M10 / M19, interrupteurs, raisons « impossible ici », lecture sans confiance, servitudes relevées par M03. |
| Tests : `controlePmr.test.ts`, `piecesPermis.test.ts`, `mission-plans-v1/complements.test.ts`, `copilot-chat/agent/mission-m10-m19.test.ts` | 17 tests, tous verts. |

### Fichiers existants modifiés (branchement strict)

**`supabase/functions/mission-plans-v1/logique.ts`** (fichier aussi travaillé par M09-M11-BIM-1 : 3 lignes)

AVANT :
```ts
import { produireLivrables, LIVRABLES_DEMANDABLES, MIME, type LivrableDemande, type NatureFichier } from './production.ts';
…
  if (!userId) return json(400, { ok: false, raison: 'user_id absent ou illisible' });
  const livrables = (Array.isArray(corps.livrables) ? …
```
APRÈS :
```ts
import { produireLivrables, LIVRABLES_DEMANDABLES, MIME, type LivrableDemande, type NatureFichier } from './production.ts';
// M10-M19-PERMIS-1 : livrables « pmr » (M10) et « permis » (M19), traités à part (complements.ts).
import { demandeComplements, traiterComplements } from './complements.ts';
…
  if (!userId) return json(400, { ok: false, raison: 'user_id absent ou illisible' });
  if (demandeComplements(corps.livrables)) return await traiterComplements(corps, userId, d.deposer);
  const livrables = (Array.isArray(corps.livrables) ? …
```
Les livrables `plans` / `chiffrage` / `dpgf` (et `ifc`) ne passent jamais par `complements.ts` ; `['plans','pmr']` mêlés → 400.

**`supabase/functions/copilot-chat/agent/mission-carte-reels.ts`**

AVANT :
```ts
import { MESSAGE_TRACE_ILLISIBLE, communeDeLAdresse, lireTerrainCadastral, m01CommuneGardeeActif, verifierCommune } from '../../_shared/mission-carte/commune-gardee.ts';
…
  return [...MODULES_BRANCHES, ...MODULES_DOCUMENTS, ...MODULES_LIVRABLES_MOTEUR, ...(raisons.has('M13b') ? ['M13b' as const] : [])].filter((c) => raisons.has(c)).map((code) => ({ code, raison: raisons.get(code)! }));
…
  const tous00: Executeurs = { ...executeursDocuments(o.m17SousReserve ?? m17SousReserveActif(o.lire)), ...executeursLivrablesMoteur(o.lire, o.plansMaquette), ...ext, ...base };
```
APRÈS :
```ts
import { MESSAGE_TRACE_ILLISIBLE, communeDeLAdresse, lireTerrainCadastral, m01CommuneGardeeActif, verifierCommune } from '../../_shared/mission-carte/commune-gardee.ts';
// M10-M19-PERMIS-1 (COPILOT_MISSION_M10_PMR / COPILOT_MISSION_M19_PERMIS, éteints : rien d'ajouté) : contrôle PMR et pièces du permis.
import { MODULES_PERMIS, executeursPermis, raisonPermisImpossible } from './mission-m10-m19.ts';
…
  // M10-M19-PERMIS-1 : M10 / M19, seulement s'ils sont DISPONIBLES dans la grille active (« bientôt » aujourd'hui : rien d'ajouté).
  for (const code of MODULES_PERMIS) {
    if (moduleMission(code)?.statutOffre !== 'disponible') continue;
    const raison = raisonPermisImpossible(code, raisons, lire);
    if (raison) raisons.set(code, raison);
  }
  return [...MODULES_BRANCHES, ...MODULES_DOCUMENTS, ...MODULES_LIVRABLES_MOTEUR, ...(raisons.has('M13b') ? ['M13b' as const] : []), ...MODULES_PERMIS].filter((c) => raisons.has(c)).map((code) => ({ code, raison: raisons.get(code)! }));
…
  // M10-M19-PERMIS-1 (interrupteurs éteints : {} → même objet qu'avant ; une extension garde la priorité).
  const tous00: Executeurs = { ...executeursDocuments(o.m17SousReserve ?? m17SousReserveActif(o.lire)), ...executeursLivrablesMoteur(o.lire, o.plansMaquette), ...executeursPermis(o.lire, { userId: o.plansMaquette?.userId ?? null }), ...ext, ...base };
```
`supabase/functions/copilot-chat/index.ts` : **non touché**. Aucun golden, aucun test existant modifié.

## 3. Interrupteurs (éteints par défaut ; valeur « actif » dans `COPILOT_INTERRUPTEURS`)

| Interrupteur | Effet allumé | Prérequis (déjà existants) |
|---|---|---|
| `COPILOT_MISSION_M10_PMR` | exécutant M10 | `COPILOT_MISSION_PLANS_MAQUETTE`, `COPILOT_MISSION_M08`, `COPILOT_M07_MAQUETTE`, `COPILOT_MAQUETTE_3D` |
| `COPILOT_MISSION_M19_PERMIS` | exécutant M19 | les mêmes + M10 |

Éteints (ou prérequis absents) : `executeursPermis` rend `{}` et `modulesImpossiblesServeur` est identique (testé). Tant que la
grille déclare M10 / M19 « bientôt », rien n'est vendu même allumés. Ouverts dans la grille sans interrupteur : « impossible
ici » avec la raison (jamais vendus pour rien).

## 4. Ce que verra Albé (une fois allumé et publié « disponible »)

- **M10** : tableau « Point | Exigence (texte) | Mesuré sur le plan | Résultat » ; décompte conformes / non conformes / non
  contrôlables, « aucun verdict global », réserve en gras ; PDF « Contrôle PMR indicatif ». Sur la proposition d'essai (R+1,
  12 logements) : 9 conformes, 2 non conformes (contremarche 18 cm, giron 27 cm), 6 non contrôlables. Sur un R+3 : ascenseur
  « non conforme » (aucun dessiné) et tous les logements concernés.
- **M19** : rappel « dossier préparatoire, aucun Cerfa rempli », alertes (ABF si AC1 / AC2 / AC4 relevés, PPR, non-conformités
  PMR, architecte obligatoire), tableau des pièces (PC1 à PC8, PC16-1, étude PPR, secteur protégé, accessibilité) avec
  « brouillon Mimmoza » / « à fournir » / « requise ici » / « selon la situation », notice PC4 pré-remplie, PDF de 6 pages
  (pièces, notice, contrôle PMR, sources, coupe de principe PC3, plan de masse PC2). Pour Ascain (PPRI + AC1 + AC2 relevés par
  M03) : avis de l'ABF et PPR signalés en tête.
- Pannes avant affichage (remboursées) : M08 absent ou tiré du service moteur, plans redessinés différents de ceux de M08,
  service injoignable, réponse illisible, PDF absent ; M19 sans M10 ou M03.

## 5. Tests

- `npm test` : **2747 / 2731 / 0** (inchangé, 16 ignorés).
- Fonctions, ensemble ciblé (43 fichiers : mission*, plans-*, m17-reserve-1, tout-en-ligne-1*, grille-h-1, mission-plans-v1,
  _shared/plans, _shared/permis, _shared/fichiers, admin-tarifs-v1) : **382 / 378 / 0**.
- Fonctions, suite complète (480 fichiers, 3 en parallèle) : 3390 tests, 3353 verts, 18 rouges = les rouges connus (fichiers
  PGlite / Deno, C9 PGlite, MM5) + `allegement-deploiement.test.ts` tué par manque de mémoire (SIGKILL) pendant la suite
  complète — ses 4 tests passent seul (4 / 4) avec ce lot.
- `npx tsc -b` : 0 erreur (n'inclut pas supabase/functions) ; contrôle à part des fichiers neufs (tsconfig temporaire,
  supprimé) : aucune erreur hors `Deno` / `node:test` (attendues hors Deno).

## 6. Déploiement (rien n'a été déployé)

1. `mission-plans-v1` (verify_jwt = false, contrôle de la clé de service dans le code) :
   `copie 37 fichiers, 272704 octets`.
2. `copilot-chat` (verify_jwt = false) : `copie 333 fichiers, 3939786 octets` (+12 229 octets ; plafond 4 000 000).
Aucune migration (seau `bim-livrables` existant, dossier du propriétaire en tête).

## 7. Décisions pour Albé

1. Allumer `COPILOT_MISSION_M10_PMR` puis `COPILOT_MISSION_M19_PERMIS` (liste `COPILOT_INTERRUPTEURS`) après déploiement.
2. Administration › Tarifs : passer **M10 (49 € HT)** puis **M19 (290 € HT)** de « bientôt » à « disponible » — seulement si
   M08 est lui-même disponible (M10 en dépend ; M19 dépend de M08, M03, M10).
3. Corriger l'escalier des plans de principe (`planPropose.ts`, 16 marches / giron 28 cm) dans un lot séparé ? Les goldens
   des plans et de la DPGF bougeraient : décision à prendre.
4. Hypothèses du contrôle (à valider) : chambre = lit 1,40 × 1,90 + cercle 1,50 + un passage de 0,90 le long du lit ;
   salle d'eau « non contrôlable » dès que le cercle tient dans la pièce vide (équipements non posés) ; « logements concernés »
   = rez-de-chaussée, ou tous si l'ascenseur est dessiné ou exigé.
