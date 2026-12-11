# GRILLE-UNIQUE-1 — journal (11/12/2026)

Branche `grille-unique-1`, partie de `parcours-integration-4` (e9f0160a). Commits du code : `629cc494` (grille, gel de c
et f, migration, tests), puis `fc7614b3` (décisions d'Albé du 11/12 à 9 h 24 : M14 ouvert, M18 retiré de Commercialisation).
Ce journal est dans des commits séparés. Rien n'est poussé, déployé ni appliqué. Aucun prix actif n'a changé. Aucune assertion existante
n'a été modifiée. Aucun golden n'a bougé, donc il n'y a pas de commit « GOLDEN À VALIDER PAR ALBÉ ».

Objet : écrire la grille unique recommandée par PARCOURS-INTEGRATION-4 (D-PI4-1), **inactive**, et figer les grilles
2026-12-c (M07) et 2026-12-f (film) pour qu'elles ne dérivent plus quand une autre grille devient active.

**Décisions d'Albé du 11/12/2026 à 9 h 24, intégrées (la grille reste INACTIVE)** : D-PI4-1 grille unique, nom `2026-12-h` ;
D-OG-1 P2 2 290 € (P1 790 €, P3 3 690 €) ; D-OG-2 Dossier banque 359 € ; D-OG-3 option A (M07 seul 49 €, « Maquette 3D et
volumétrie », Dossier projet 390 €) ; D-OG-4 paiement direct obligatoire au-delà de 500 €, P1 à P3 « bientot » jusqu'à
Stripe ; D-OG-5 activer avec l'ouverture de M07 ; D-OG-6 M18 retiré du pack Commercialisation ; D-IM-3 grille commune
M14 + M15 (M14 vendable dans la même mission que M15) ; D-IM-1 débit partiel des vues (exécutant M14, hors grille).

## 0. Nom de la grille : `2026-12-h` et non `2026-12-g`

D-PI4-1 proposait le nom `2026-12-g`. Or IMAGES-MISSION-1 (branche `images-mission-1`, 67afee1c, **non fusionnée**) a
déjà créé une grille candidate sous ce nom, dans `_shared/billing/grille-images.ts` : 2026-12-c plus M14 « disponible »,
empreinte `b64a6d32` (mesurée sur sa branche). Deux contenus sous un même numéro sont interdits (procédure MC-0 : « une
grille publiée ne se modifie pas »). La grille unique s'appelle donc **`2026-12-h`**. Un test vérifie qu'un seul fichier
de facturation déclare `2026-12-h`.

| Lettre | Grille | État |
|---|---|---|
| a | packs de jetons MC-0 | publiée (historique) |
| b | grille ACTIVE (M17 / M18) | active, empreinte `99a1fa79` |
| c | M07 (MISSION-M07-1) | candidate, **figée ici** (`08e6c3cc`), relecture seulement |
| d | packs (OFFRE-GRILLE-1) | candidate, **remplacée par h** |
| e | — | libre (jamais utilisée) |
| f | film M15 (FILM-MISSION-1) | candidate, **figée ici** (`0dbc9c63`), relecture seulement |
| g | images M14 (IMAGES-MISSION-1) | candidate sur une autre branche (`b64a6d32`), à figer à la fusion (§ 7) |
| **h** | **grille unique (ce lot)** | **validée, INACTIVE, empreinte `55c054db`** |

## 1. Prix : grille active (2026-12-b) et grille unique 2026-12-h

Montants HT. 1 jeton = 0,10 € HT. **Aucun prix de module ne change** ; seuls des statuts changent, ainsi que les packs
(2026-12-d option A, plus Commercialisation sans M18).

### 1.1 Modules

| Module | Libellé (b → h) | Prix € | Jetons | Statut b | Statut h |
|---|---|---|---|---|---|
| M01 | Identification foncière et cadastre | 9 | 90 | disponible | disponible |
| M02 | Lecture du plan déposé | 0 | 0 | bientot | bientot |
| M03 | Urbanisme et PLU (réduit 9 € = 90 j.) | 19 | 190 | disponible | disponible |
| M04 | Risques | 5 | 50 | disponible | disponible |
| M05 | Étude de marché | 29 | 290 | disponible | disponible |
| M06 | Programme et faisabilité | 49 | 490 | disponible | disponible |
| **M07** | **Maquette 3D et volumétrie** (identique à b ; c disait « Conception 3D, plans, IFC et DPGF par le moteur ») | 49 | 490 | bientot | **disponible** |
| M08 | Plans d'architecte | 149 | 1 490 | bientot | bientot |
| M09 | Maquette BIM (IFC) | 149 | 1 490 | bientot | bientot |
| M10 | Contrôle PMR | 49 | 490 | bientot | bientot |
| M11 | Structure (prédimensionnement) | 49 | 490 | bientot | bientot |
| M12a | Chiffrage par corps d'état | 79 | 790 | bientot | bientot |
| M12b | DPGF | 149 | 1 490 | bientot | bientot |
| M13 | Bilan promoteur | 39 | 390 | disponible | disponible |
| M13b | Trésorerie et TRI | 29 | 290 | bientot | bientot |
| **M14** | Perspective photoréaliste (par vue ; palier 5 vues 590 € = 5 900 j.) | 149 | 1 490 | bientot | **disponible** (D-IM-3) |
| **M15** | Film 60 s | 1 490 | 14 900 | bientot | **disponible** |
| M16 | Visite virtuelle 360° (6 mois) | 1 490 | 14 900 | bientot | bientot |
| M17 | Dossier banque | 0 | 0 | disponible | disponible |
| M18 | Brochure commerciale (hors images) | 0 | 0 | disponible | disponible |
| M19 | Pièces préparatoires au permis | 290 | 2 900 | bientot | bientot |

### 1.2 Packs de mission

| Pack | Composition | Somme des modules | b : prix € / jetons | h : prix € / jetons | Statut h |
|---|---|---|---|---|---|
| express | M01 M03 M04 | 33 € | 29 / 290 | 29 / 290 | disponible |
| faisabilite | M01 M03 M04 M05 M06 M13 | 150 € | 119 / 1 190 | 119 / 1 190 | disponible |
| dossier_banque | b : + M07 M12a M13b M17 M14 ; h : **M17 retiré** | 456 € | 479 / 4 790 | **359 / 3 590** | bientot |
| commercialisation | b : M07, M14 × 5, M15, M16, M18 ; h : **M18 retiré** (D-OG-6) | 3 619 € | 3 390 / 33 900 | 3 390 / 33 900 | bientot (M16 fermé) |
| dossier_etude (P1) | 14 calculs + M14 | 1 001 € | — | **790 / 7 900** | bientot (jusqu'à Stripe, D-OG-4) |
| dossier_complet (P2) | 14 calculs + M14 × 5 + M15 | 2 932 € | — | **2 290 / 22 900** | bientot (jusqu'à Stripe) |
| dossier_complet_lancement (P3) | 14 calculs + M14 × 5 + M15 + M16 | 4 422 € | — | **3 690 / 36 900** | bientot (jusqu'à Stripe) |
| dossier_projet | M07 M08 M09 M12b | 496 € | — | **390 / 3 900** | bientot |

Packs de jetons et actes à l'unité : inchangés. Empreintes : b `99a1fa79` (active, inchangée), h `55c054db`, h sans M14
`0d167a3d` (pour information, non publiée).

## 2. Changements (AVANT / APRÈS)

### 2.1 `supabase/functions/_shared/billing/grille-2026-12-h.ts` (nouveau)

AVANT : absent.
APRÈS : `VERSION_GRILLE_H = '2026-12-h'`, `LIBELLE_M07_H = 'Maquette 3D et volumétrie'`,
`OPTIONS_GRILLE_H = { ouvrirM14: true }` (D-IM-3), `modulesGrilleH` (M07, M14 et M15 passent à « disponible », statut
seulement), `RETIRES_DE_COMMERCIALISATION_H = ['M18']`, `packsGrilleH` (= `packsGrilleD(…, 'A')`, puis Commercialisation
sans M18, D-OG-6), `construireGrilleH(modulesB, packsB, options)`.
Le fichier n'importe que des types de `catalogue.ts`, donc il n'y a pas de cycle à l'exécution.

### 2.2 `supabase/functions/_shared/billing/catalogue.ts`

AVANT :
```ts
export const GRILLE_2026_12_D_ACTIVE = false as boolean;
export const VERSION_GRILLE = GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-b';
const MODULES_MISSION_2026_12_B: readonly ModuleMission[] = [ … ];
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_D_ACTIVE
  ? modulesGrilleD(MODULES_MISSION_2026_12_B, OPTION_M07_D)
  : MODULES_MISSION_2026_12_B;
const PACKS_MISSION_2026_12_B: readonly PackMission[] = [ … ];
export const PACKS_MISSION: readonly PackMission[] = GRILLE_2026_12_D_ACTIVE
  ? packsGrilleD(MODULES_MISSION, PACKS_MISSION_2026_12_B, OPTION_M07_D)
  : PACKS_MISSION_2026_12_B;
```
APRÈS :
```ts
export const GRILLE_2026_12_D_ACTIVE = false as boolean;
export const GRILLE_2026_12_H_ACTIVE = false as boolean;   // ← LA ligne d'activation
export const VERSION_GRILLE = GRILLE_2026_12_H_ACTIVE ? VERSION_GRILLE_H : GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-b';
export const MODULES_MISSION_2026_12_B: readonly ModuleMission[] = [ … ];   // exporté, contenu inchangé
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_H_ACTIVE
  ? construireGrilleH(MODULES_MISSION_2026_12_B, [], OPTIONS_GRILLE_H).modules
  : GRILLE_2026_12_D_ACTIVE
  ? modulesGrilleD(MODULES_MISSION_2026_12_B, OPTION_M07_D)
  : MODULES_MISSION_2026_12_B;
export const PACKS_MISSION_2026_12_B: readonly PackMission[] = [ … ];       // exporté, contenu inchangé
export const PACKS_MISSION: readonly PackMission[] = GRILLE_2026_12_H_ACTIVE
  ? construireGrilleH(MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, OPTIONS_GRILLE_H).packs
  : GRILLE_2026_12_D_ACTIVE
  ? packsGrilleD(MODULES_MISSION, PACKS_MISSION_2026_12_B, OPTION_M07_D)
  : PACKS_MISSION_2026_12_B;
// + deux fonctions :
export function grilleH(options = OPTIONS_GRILLE_H): GrilleMission  // 2026-12-h construite sur b FIGÉE
export function grilleUniqueActive(): GrilleMission | undefined       // grilleActive() si h est active, sinon undefined
```
Commentaire ajouté : 2026-12-h REMPLACE 2026-12-d ; ne plus passer `GRILLE_2026_12_D_ACTIVE` à true.

### 2.3 `supabase/functions/_shared/billing/grille-m07.ts` (2026-12-c figée)

AVANT :
```ts
import { MODULES_MISSION, PACKS_MISSION, … } from './catalogue.ts';
export function modulesGrilleM07(base: readonly ModuleMission[] = MODULES_MISSION): ModuleMission[] {
  memo ??= { version: VERSION_GRILLE_M07, modules: modulesGrilleM07(), packs: PACKS_MISSION };
```
APRÈS :
```ts
import { MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, … } from './catalogue.ts';
export function modulesGrilleM07(base: readonly ModuleMission[] = MODULES_MISSION_2026_12_B): ModuleMission[] {
  memo ??= { version: VERSION_GRILLE_M07, modules: modulesGrilleM07(), packs: PACKS_MISSION_2026_12_B };
```
Le libellé de 2026-12-c (« Conception 3D, plans, IFC et DPGF par le moteur ») **n'est pas** changé, parce qu'un devis déjà
émis doit être relu tel qu'il a été émis. D-MF-1 est réglé dans 2026-12-h, qui garde « Maquette 3D et volumétrie ».

### 2.4 `supabase/functions/_shared/billing/grille-film.ts` (2026-12-f figée)

AVANT : `import { PACKS_MISSION, … }` et `packs: PACKS_MISSION`.
APRÈS : `import { PACKS_MISSION_2026_12_B, … }` et `packs: PACKS_MISSION_2026_12_B`. La base des modules, `modulesGrilleM07()`,
est déjà figée par le changement 2.3.

### 2.5 `supabase/functions/copilot-chat/agent/mission-carte.ts` (strict nécessaire pour lire la grille)

Quand h est inactive (aujourd'hui), `unique` vaut `undefined` et le comportement est **exactement** celui d'avant (testé
par les goldens et les tests de mission). Quand h est active, un **nouveau** devis est fait dans h et les interrupteurs
ne choisissent plus la grille.

AVANT :
```ts
import { packMission } from '../../_shared/billing/catalogue.ts';
…
  const grilleDe = (sel: readonly string[]) => (reel.film && sel.includes(CODE_M15) ? grilleFilm() : reel.m07 && sel.includes(CODE_M07) ? grilleM07() : undefined);
  const options = (g: ReturnType<typeof grilleDe>) => (g && g.version === VERSION_GRILLE_FILM ? { grille: g, impossibles: impossiblesFilm } : g ? { grille: g, impossibles: impossiblesM07 } : { impossibles: impossiblesBase });
…
      : reel.m07 && validation.versionGrille === VERSION_GRILLE_M07 ? grilleM07() : undefined;
…
  if (!source || bloc.versionGrille !== VERSION_GRILLE_FILM || (bloc.impossibles ?? []).some((i) => i.code === CODE_M15)) return bloc;
```
APRÈS :
```ts
import { grilleUniqueActive, packMission } from '../../_shared/billing/catalogue.ts';
…
  const unique = grilleUniqueActive();
  const impossiblesUnique: readonly ModuleImpossible[] = [
    ...impossiblesFilm,
    ...(!reel.film ? [{ code: CODE_M15, raison: 'film non ouvert sur ce serveur' }] : []),
    { code: 'M14', raison: 'perspectives non ouvertes sur ce serveur' },   // exécutant M14 absent de cette branche
  ];
  const grilleDe = (sel: readonly string[]) => (unique ? unique : reel.film && sel.includes(CODE_M15) ? grilleFilm() : reel.m07 && sel.includes(CODE_M07) ? grilleM07() : undefined);
  const options = (g: ReturnType<typeof grilleDe>) => (unique && g === unique ? { grille: g, impossibles: impossiblesUnique } : g && g.version === VERSION_GRILLE_FILM ? { grille: g, impossibles: impossiblesFilm } : g ? { grille: g, impossibles: impossiblesM07 } : { impossibles: impossiblesBase });
…
      : reel.m07 && validation.versionGrille === VERSION_GRILLE_M07 ? grilleM07() : unique;
…
  const grilleDuFilm = bloc.versionGrille === VERSION_GRILLE_FILM || bloc.versionGrille === grilleUniqueActive()?.version;
  if (!source || !grilleDuFilm || (bloc.impossibles ?? []).some((i) => i.code === CODE_M15)) return bloc;
```
Quand h est active :
- M07 est « disponible » dans le catalogue, mais il reste « impossible ici » tant que `COPILOT_MISSION_M07` est éteint
  (raison « maquette 3D non ouverte sur ce serveur », reprise de `impossiblesFilm`).
- M15 reste « impossible ici » tant que `COPILOT_MISSION_FILM` est éteint (« film non ouvert sur ce serveur »).
- M14 est « impossible ici » sur cette branche, parce que son exécutant (IMAGES-MISSION-1) n'y est pas. À la fusion, la
  ligne devient `...(!reel.images ? [{ code: 'M14', … }] : [])` (§ 7).
- Les scénarios du film sont proposés dans un bloc h, comme dans un bloc 2026-12-f.
- Une validation 2026-12-c ou 2026-12-f déjà émise est relue dans la grille figée si son interrupteur est allumé (même
  règle qu'avant). Sinon elle est recalculée dans h et refusée (grille changée, rien débité).

Fichiers non touchés : exécutant M14 et fichiers d'IMAGES-MISSION-1, `_shared/urbanisme/**`, exécutants de mission,
`grille-2026-12-d.ts` et sa migration (conservés, voir § 5).

### 2.6 Migration unique (à décider, NON appliquée)

- `supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql` : contrôles préalables (MC-0 et 2026-12-b
  présentes ; **refus si 2026-12-d est active**) ; bloc `catalogueEnSql(grilleH())` généré, identique à l'octet près
  (testé) ; activation en deux temps ; contrôles après coup (active = h, empreinte `55c054db`, 8 packs, modules
  disponibles `M01,M03,M04,M05,M06,M07,M13,M14,M15,M17,M18`).
- `…_2026_12_h_rollback.sql` : réactive 2026-12-b ; supprime h si aucune mission ni aucun pack de jetons n'y renvoie,
  sinon la garde inactive. Aucun solde touché.
- Les grilles c, f et g (images) n'ont aucune ligne en base et n'en reçoivent pas (leurs devis sont calculés côté serveur).

## 3. Tests (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau ni modèle)

### 3.1 Nouveau : `_shared/billing/grille-2026-12-h.test.ts` — **12/12**

Ce fichier est nouveau dans cette branche. Ses assertions 4, 6 et 9 et l'empreinte attendue (`d430db8e` → `55c054db`) ont
été mises à jour dans `fc7614b3` pour suivre les décisions du 11/12 (M14 ouvert, M18 retiré de Commercialisation). Aucune
assertion **préexistante** n'a été modifiée.

| # | Vérifie |
|---|---|
| 1 | grille active **strictement** identique : h et d inactives, `VERSION_GRILLE = '2026-12-b'`, empreinte `99a1fa79`, mêmes objets, même SQL ; `grilleUniqueActive()` = undefined |
| 2 | devis existants identiques : 26 devis de la grille active (`1e17fc2f` / `056b8fd4`, batterie d'OFFRE-GRILLE-1) ; 5 devis 2026-12-c et 4 devis 2026-12-f (`7ae3a2ab` / `b7e4f644`, figés sur e9f0160a **avant** modification) |
| 3 | c et f figées : empreintes `08e6c3cc` / `0dbc9c63` ; packs = 2026-12-b ; aucun `grille-(m07\|film\|images).ts` ne lit `MODULES_MISSION` / `PACKS_MISSION` |
| 4 | contenu de h : seuls M07, M14 et M15 changent (statut seulement) ; packs = 2026-12-d A sauf Commercialisation (M18 seul retiré) ; P1 à P3 « bientot » ; aucun prix de module changé ; empreinte `55c054db` ; idempotente |
| 5 | libellé de M07 dans h = « Maquette 3D et volumétrie », 49 € = 490 jetons, mention de b gardée ; ligne SQL correspondante |
| 6 | M14 ouvert (option allumée, D-IM-3) : par rapport à h sans M14, seul le statut de M14 change (149 € la vue, unité vue, palier 5 → 590 €) |
| 7 | `2026-12-h` déclarée par un seul fichier de facturation |
| 8 | chaque pack est moins cher que la somme de ses modules (33 / 150 / 456 / 3 619 / 1 001 / 2 932 / 4 422 / 496 €) |
| 9 | bon pack choisi : h telle quelle (faisabilite 1 190 j., express, M07 seul 490 j. sans pack, M08/M09/M12b indisponibles, M15 vendable, **M14 × 5 + M15 dans la même mission** = 22 060 j.) ; tout ouvert : **chaque** pack est choisi pour sa composition, Commercialisation comprise (avec M18 commandé à côté) ; M07 seul ne déclenche jamais Dossier projet |
| 10 | **activation simulée** (copie de `billing/`, `mission-carte/configurateur.ts`, `conversation/blocs.ts` dans un dossier temporaire, ligne d'activation à `true`) : grille active = h, `55c054db`, SQL actif = bloc de la migration ; c et f mêmes lignes, prix et empreintes ; grille « images » g figée = `b64a6d32` avant et après (non figée, elle dériverait) |
| 11 | activation simulée : devis c et f **relus à l'identique** par `grilleDuBloc` + `grilleAJour` + `devisDeSelection` ; un bloc h est à jour ; un vieux bloc 2026-12-b ne l'est plus ; une empreinte c altérée ne désigne pas c |
| 12 | migration : bloc à l'octet près, empreinte, activation, cite la migration d remplacée, hors `supabase/migrations/`, ancien fichier d **présent**, retour arrière, aucun solde |

### 3.2 Tests relancés

| Groupe | Résultat |
|---|---|
| Billing : `catalogue-table` 10, `grille-2026-12-b` 7, `grille-2026-12-d` 10, `grille-m07` 3, `grille-film` 2, `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 | **0 échec** |
| Éteint : `filmMissionEteint` 2/2 (à l'octet près), `mission-m06-1` 11/11, `parcours-integration-3` 4/4, `urba-suite-1` (agent) 5/5 | **0 échec** |
| Mission : `agent/mission` 48, `mission-m07` 5, `mission-fond` 6, `parcours-mission-1` 14, `film-l5-1` 10, `filmMission` 11, `bilanSecondPrix` 6, `faisa-variantes-1` 10 | **0 échec** |
| `agent/mission-film.test.ts` | 4 réussis / **2 échecs connus** (n° 2 et 3, l. 65 et 88, décision D-L5-1) — **non modifiés** |
| Goldens : `registre-golden` 17, `mission-carte-golden` 11, `urbanisme-golden` 11 | **0 échec**, aucun golden changé |
| `taille-deploiement` | **5/5** |
| `allegement-deploiement` | 3 / 1 échec connu (n° 4, seuil fixe 3,6 Mo, D-PI4-2) ; copie **3 635 846** octets (PI-4 : 3 633 697, + 2 149) |
| Site : `configM07Front1` 6 (+1 sauté), `filmL51Front` 7 (+1), `parcoursAffichage1` 7, `rendu` 19, `grilleValidee` 3, `grilleCatalogue` 4 | **0 échec** |
| tsc `--strict` : `tsconfig.index.json` (copilot-chat/index.ts et ses imports) | **0 erreur** |
| tsc `--strict` ciblé : `grille-2026-12-h.ts` (+ test), `catalogue.ts`, `grille-m07.ts`, `grille-film.ts`, `mission-carte.ts`, `configurateur.ts` | **0 erreur** |

Limite des tests : le chemin `mission-carte.ts` avec h **active** n'est pas exécuté de bout en bout (il faudrait copier tout
l'agent pour simuler l'activation). Il est couvert par la relecture (test 11 : `grilleDuBloc`, `grilleAJour`,
`devisDeSelection`) et par tsc. À l'activation réelle, les tests « grille active » listés au § 6.3 changeront.

## 4. Décisions (Albé)

Tranchées par Albé le 11/12/2026 à 9 h 24 (transmis par le coordinateur) et intégrées dans `fc7614b3` :

| Décision | Contenu | Dans h |
|---|---|---|
| D-PI4-1 (= D-GU-1) | grille unique, une seule migration, c et f figées | oui |
| D-GU-2 | nom `2026-12-h` (« g » prise par IMAGES-MISSION-1 ; on ne la renomme pas : elle a pu être montrée en test) | oui |
| D-OG-1 / D-OG-2 / D-OG-3 | P1 790 €, P2 2 290 €, P3 3 690 € ; Dossier banque 359 € ; option A (M07 seul 49 €, « Maquette 3D et volumétrie », Dossier projet 390 €) | oui |
| D-OG-4 | paiement direct obligatoire au-delà de 500 € ; P1 à P3 « bientot » jusqu'à Stripe | statuts « bientot » (la règle de paiement, `modePaiementD`, reste à brancher avec Stripe) |
| D-OG-5 | activer h en même temps que l'ouverture de M07 | ordre du § 5 |
| D-OG-6 | M18 retiré du pack Commercialisation | oui (prix 3 390 € inchangé) |
| D-IM-3 | grille commune M14 + M15, M14 vendable dans la même mission que M15 | oui (`ouvrirM14: true`) |
| D-IM-1 | débit partiel des vues `min(prix catalogue de k vues, forfait × k / n)` | hors grille (exécutant M14, IMAGES-MISSION-1) |

Restent ouvertes (ma recommandation) :
- **D-GU-3 — mention « à valider par un professionnel » sur M07** : 2026-12-c la portait (plans, DPGF). Dans h, M07 ne
  livre que maquette et volumétrie (filtrage M07-FILTRAGE-1), donc h garde la valeur de b (`false`). Le second bilan, s'il
  est montré, porte la mention de M13. **Recommandation : `false`.** Sinon, une ligne dans `modulesGrilleH`, à changer
  **avant** publication (nouvelle empreinte, bloc SQL à régénérer).
- **D-GU-5 — M15 et M14 « disponibles » dans h même si film et images ne sont pas prêts** : sans risque. M15 reste
  « impossible ici » tant que `COPILOT_MISSION_FILM` est éteint ; M14 l'est sur cette branche, puis tant que
  `COPILOT_MISSION_IMAGES` est éteint après la fusion. **Recommandation : oui** (pas de grille de plus le jour du film
  ou des images).
- **D-GU-6 — migration 2026-12-d** : conservée, **REMPLACÉE** (ne plus l'appliquer). Si elle a été appliquée entre-temps,
  appliquer son retour arrière avant celle de h (h refuse de s'appliquer si d est active). **Recommandation : la retirer
  du dossier dans un lot de ménage, après la publication de h.**

### Fichier remplacé

| Fichier | État |
|---|---|
| `supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql` | **REMPLACÉ** par `20261211120000_grille_unique_2026_12_h.sql` — ne pas appliquer ; conservé (non supprimé) |
| `supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d_rollback.sql` | conservé ; seulement si d avait été appliquée |
| `GRILLE_2026_12_D_ACTIVE` (catalogue.ts) | à laisser à `false` définitivement |

## 5. Ligne d'activation et ordre de mise en service

Ligne d'activation, dans `supabase/functions/_shared/billing/catalogue.ts` :
```ts
export const GRILLE_2026_12_H_ACTIVE = false as boolean;   →   export const GRILLE_2026_12_H_ACTIVE = true as boolean;
```

Ordre (remplace l'étape 13 de la liste unique de PARCOURS-INTEGRATION-4) :
1. Décisions prises le 11/12 (§ 4). Reste D-GU-3 (mention de M07), à trancher **avant** la publication.
2. Fusionner `grille-unique-1`. Si `images-mission-1` est fusionnée aussi : faire le raccord du § 7 (une ligne).
3. Passer la ligne d'activation à `true`, puis lancer `grille-2026-12-h.test.ts`. Les tests 1, 2 et 3 « grille active »
   rougissent comme prévu (§ 6.3). Les adapter dans le **même** commit d'activation, avec l'accord d'Albé.
4. Appliquer `migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql` dans l'éditeur SQL. **Ne pas** appliquer
   celle de 2026-12-d.
5. **Juste après**, déployer `copilot-chat` et le site. Entre 4 et 5, tout devis est refusé (CATALOGUE_DESYNCHRONISE,
   rien débité).
6. `COPILOT_MISSION_M07=actif` (et `COPILOT_M07_LIVRABLES_ACHETES=actif` pour le filtrage, M07-FILTRAGE-1) : M07 se vend.
7. Plus tard, `COPILOT_MISSION_FILM=actif` : M15 se vend, sans nouvelle grille.
8. Retour arrière : remettre la ligne à `false`, déployer, appliquer `…_2026_12_h_rollback.sql`.

## 6. Notes

### 6.1 Pourquoi figer c et f suffit

c et f ne relisent plus que `MODULES_MISSION_2026_12_B` / `PACKS_MISSION_2026_12_B`, écrits en dur. Le test 10 le
mesure, grille h active : empreintes `08e6c3cc` / `0dbc9c63` et devis identiques. Avant ce lot, l'activation de d ou de h
les aurait fait passer à `fbfc0ae3` / `693fcf84` (mesure de PI-4).

### 6.2 Mode simulation

Sans `deps.reel` (démonstration, tests), le configurateur n'a pas d'« impossibles ». Avec h active, M07 et M15 y
apparaîtraient donc cochables, en **fictif**. C'est sans effet sur la facturation.

### 6.3 Tests qui changeront le jour de l'activation (à adapter dans le commit d'activation)

`grille-2026-12-h` n° 1, 2 (batterie active) ; `catalogue-table` n° 1, 3, 6, 7 ; `grille-2026-12-b` n° 1, 3, 6, 9 ;
`integration14-packs` n° 2, 3 ; `billing/mission` n° 10 ; `grille-2026-12-d` n° 1, 2 ; `grille-m07` n° 2 (il compare à la
grille active) ; `grille-film` n° 1 ; goldens de `mission-carte` (version et empreinte de grille).

## 7. Raccord IMAGES-MISSION-1 (branche non fusionnée, rien fusionné ici)

- **Nom** : sa grille `2026-12-g` garde son nom ; la grille unique devient `2026-12-h` (§ 0).
- **Figer g à la fusion**, comme c et f, dans `grille-images.ts` (une ligne) :
  AVANT : `memo ??= { version: VERSION_GRILLE_IMAGES, modules: modulesGrilleImages(), packs: PACKS_MISSION };`
  APRÈS : `memo ??= { version: VERSION_GRILLE_IMAGES, modules: modulesGrilleImages(), packs: PACKS_MISSION_2026_12_B };`
  (et l'import correspondant). `modulesGrilleM07()` est déjà figée par ce lot. L'empreinte reste `b64a6d32` (test 10).
  Tant que ce n'est pas fait, le test 3 de `grille-2026-12-h.test.ts` **rougit après la fusion** : c'est voulu.
- **Conflit de fusion attendu** dans `copilot-chat/agent/mission-carte.ts`. Les deux branches modifient `grilleDe`,
  `options`, `gv` et la garde des scénarios (images : l. 295, 297, 355, 465). Résolution : garder `unique ? unique : …`
  en tête. Dans `impossiblesUnique`, remplacer la ligne M14 inconditionnelle par
  `...(!reel.images ? [{ code: 'M14', raison: 'perspectives non ouvertes sur ce serveur' }] : [])` (D-IM-3 : M14 et M15
  dans la même mission, en h).
  `avecVuesImages` doit accepter aussi `bloc.versionGrille === grilleUniqueActive()?.version`, comme `avecScenariosFilm`.
  `grilleDuBloc` (configurateur) : la ligne images s'insère entre film et M07, sans conflit de logique.
- **Prix M14** : identiques partout (149 € la vue, palier 5 vues 590 €). La règle de débit partiel
  `min(prix catalogue de k vues, forfait × k / n)` (D-IM-1) dépend de l'exécutant, pas de la grille.

## 8. Vérifier sous Windows (PowerShell)

Worktree `C:\Users\maigr\Dev\_wt-grille-unique`, jonction `node_modules`, puis retrait. Le dossier principal reste sur `main`.

```powershell
$env:GIT_PAGER = "cat"
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 grille-unique-1
git diff --stat parcours-integration-4 grille-unique-1
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-grille-unique grille-unique-1
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-grille-unique\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-grille-unique
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")

# 1) Grille unique (attendu 12 pass / 0 fail), billing, éteint, mission, goldens, taille
#    Attendu : fail 0 partout SAUF mission-film.test.ts (4 pass / 2 fail, D-L5-1) et allegement-deploiement (3 / 1, D-PI4-2)
$L = @(
  "supabase/functions/_shared/billing/grille-2026-12-h.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-b.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-d.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/_shared/billing/integration14-packs.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/_shared/billing/tarifsFonctionnalites.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts",
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts",
  "supabase/functions/copilot-chat/allegement-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node @T --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 2) Site (attendu fail 0)
$F = @(
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "src/spaces/copilot/rendu/filmL51Front.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts",
  "src/lib/billing/grilleValidee.test.ts",
  "src/lib/billing/grilleCatalogue.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 3) tsc strict (attendu : aucune ligne)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json

# 4) Empreintes (attendu : 99a1fa79 55c054db 08e6c3cc 0dbc9c63)
@'
import { empreinteCatalogue, grilleH } from "./supabase/functions/_shared/billing/catalogue.ts";
import { empreinteGrilleM07 } from "./supabase/functions/_shared/billing/grille-m07.ts";
import { empreinteGrilleFilm } from "./supabase/functions/_shared/billing/grille-film.ts";
console.log(empreinteCatalogue(), empreinteCatalogue(grilleH()), empreinteGrilleM07(), empreinteGrilleFilm());
'@ | Set-Content -Encoding utf8 _empreintes.ts
node --experimental-transform-types --no-warnings _empreintes.ts
Remove-Item _empreintes.ts

# 5) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-grille-unique\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-grille-unique
git worktree prune
```

## 9. Récapitulatif pour Codex

```
Projet : Mimmoza (site mimmoza-front-v2 ; Supabase Edge Functions en Deno/TypeScript ; front Vite/React).
Branche : grille-unique-1, partie de parcours-integration-4 (e9f0160a). Commits : 629cc494 (grille, gel de c et f, migration,
tests), fc7614b3 (décisions d'Albé du 11/12 à 9 h 24), puis le journal docs/mon-petit-promoteur/GRILLE-UNIQUE-1-journal.md.
Rien de poussé, déployé ni appliqué. Aucun prix actif changé. La grille reste INACTIVE.

BUT : une seule grille de prix, publiée en même temps que l'ouverture de M07 (D-OG-5), au lieu de grilles candidates qui
dérivaient (2026-12-c M07, 2026-12-f film, 2026-12-d packs). c et f étaient calculées sur la grille ACTIVE : activer une
autre grille changeait leur empreinte sans changer leur version, et les devis déjà émis auraient été refusés.

NOM : 2026-12-h (2026-12-g est prise par la grille candidate d'IMAGES-MISSION-1 : grille-images.ts, empreinte b64a6d32,
branche images-mission-1 non fusionnée).

DÉCISIONS D'ALBÉ INTÉGRÉES (11/12, 9 h 24) : D-PI4-1 grille unique « h » ; D-OG-1 P1 790 / P2 2 290 / P3 3 690 € ;
D-OG-2 Dossier banque 359 € ; D-OG-3 option A (M07 seul 49 €, libellé « Maquette 3D et volumétrie », pack Dossier projet
390 €) ; D-OG-4 P1 à P3 « bientot » jusqu'à Stripe ; D-OG-5 activer avec M07 ; D-OG-6 M18 retiré du pack Commercialisation ;
D-IM-3 M14 ouvert avec M15 dans la même grille.

FAIT :
1. _shared/billing/grille-2026-12-h.ts (nouveau) : 2026-12-h = 2026-12-b + packs de 2026-12-d option A + Commercialisation
   sans M18 (3 390 € inchangé) + M07, M14 et M15 « disponible » (statut seulement ; M07 49 €, M14 149 € la vue avec palier
   5 vues 590 €, M15 1 490 €). Empreinte 55c054db. Aucun prix de module changé. Construite sur 2026-12-b figée.
2. catalogue.ts : ligne d'activation `export const GRILLE_2026_12_H_ACTIVE = false as boolean;` (true = h active) ;
   MODULES_MISSION_2026_12_B et PACKS_MISSION_2026_12_B exportés ; grilleH() ; grilleUniqueActive(). Grille active
   inchangée : 2026-12-b, 99a1fa79, mêmes objets. GRILLE_2026_12_D_ACTIVE reste false (d remplacée par h).
3. grille-m07.ts et grille-film.ts FIGÉES sur 2026-12-b écrite en dur : empreintes 08e6c3cc / 0dbc9c63 identiques quelle
   que soit la grille active ; elles ne servent plus qu'à relire les devis déjà émis.
4. copilot-chat/agent/mission-carte.ts : si h est active, tout nouveau devis est fait dans h. M07 / M15 restent
   « impossibles ici » tant que COPILOT_MISSION_M07 / COPILOT_MISSION_FILM sont éteints ; M14 aussi sur cette branche
   (exécutant absent). Scénarios du film proposés aussi en h. h inactive : comportement identique à avant.
5. supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql (+ _rollback.sql) : bloc
   catalogueEnSql(grilleH()) à l'octet près, refus si 2026-12-d est active, contrôles après coup. REMPLACE
   20261210120000_offre_grille_2026_12_d.sql (conservée, à ne plus appliquer).

TESTS : grille-2026-12-h.test.ts 12/12, dont une activation SIMULÉE (copie des fichiers dans un dossier temporaire,
ligne à true). Elle vérifie : grille active = h ; c et f mêmes prix et empreintes ; devis c et f relus à l'identique ;
grille images g figée = b64a6d32. Elle vérifie aussi : packs moins chers que leurs modules ; bon pack choisi
(Commercialisation compris) ; M14 × 5 + M15 dans la même mission. Billing, éteint, mission, goldens,
taille-deploiement, site, tsc strict : 0 échec. Échecs connus non modifiés : mission-film.test.ts n° 2 et 3 (D-L5-1),
allegement-deploiement n° 4 (D-PI4-2, copie 3 635 846 octets).

RESTE (Albé) : D-GU-3 mention pro de M07 (recommandé false, à trancher avant publication).

MISE EN SERVICE : fusion → ligne à true (et tests « grille active » adaptés dans le même commit) → migration h dans
l'éditeur SQL → déployer copilot-chat + site JUSTE APRÈS → COPILOT_MISSION_M07=actif (+ COPILOT_M07_LIVRABLES_ACHETES=actif)
→ plus tard COPILOT_MISSION_FILM=actif, COPILOT_MISSION_IMAGES=actif (sans nouvelle grille). Retour arrière : ligne à
false, déployer, _rollback.sql.

RACCORD IMAGES-MISSION-1 (à la fusion) : dans grille-images.ts, packs: PACKS_MISSION → PACKS_MISSION_2026_12_B (figer g ;
sinon le test 3 de grille-2026-12-h rougit). Conflit attendu dans mission-carte.ts : garder `unique ? unique : …` en tête ;
M14 impossible seulement si !reel.images ; avecVuesImages accepte aussi la version de grilleUniqueActive().
```
