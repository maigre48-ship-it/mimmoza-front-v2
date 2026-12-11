# PARCOURS-INTEGRATION-5 — journal (11/12/2026)

Agent PARCOURS-INTEGRATION-5. Branche **`parcours-integration-5`**, créée depuis **`parcours-integration-4`** (`e9f0160a`).
C'est une PROPOSITION : pas de push, aucun déploiement, aucune migration appliquée, aucune dépense, aucun appel à l'API
Anthropic, au chat de production ni à la base, aucun outil MCP Supabase, aucun prix actif changé (grille active
2026-12-b, empreinte `99a1fa79`, inchangée), aucune donnée inventée (identifiants et vues des nouveaux tests = données
d'ESSAI nommées comme telles). Dossier principal du site laissé sur `main`. Travail fait dans un clone `--shared` sparse
de la VM (`/tmp/pi5`, supprimé à la fin), branche renvoyée par `git fetch` dans le dépôt monté.

Journaux lus avant les fusions (`docs/mon-petit-promoteur/`) : `SECOND-BILAN-RECALC-1`, `M07-FILTRAGE-1`,
`FILM-PONT-ATELIER-1`, `IMAGES-MISSION-1`, `GRILLE-UNIQUE-1`, `FILM-L5-1` (§ 0), `PARCOURS-INTEGRATION-4`.

Décisions d'Albé appliquées : celles du 11/12 à 9 h 24 (D-L5-1, D-PI4-2, D-SBR-4, D-FPA-3, D-IM-4 ; D-IM-1 et goldens :
rien à changer) et D-GU-3 (11/12, 9 h 55). Chaque modification d'assertion est dans un commit « DÉCISION ALBÉ 11/12 : … ».
Hormis ces décisions, **aucune assertion existante modifiée** et **aucun golden régénéré**.

## 1. Commits

| # | Commit | Contenu | Conflits |
|---|---|---|---|
| 1 | `406e2fd4` | fusion `second-bilan-recalc-1` (469b0df1) | aucun |
| 2 | `979c5d79` | fusion `m07-filtrage-1` (417fc862) | aucun |
| 3 | `6fff5ec5` | fusion `film-pont-atelier-1` (cbd1031d) | aucun |
| 4 | `99e533a0` | fusion `images-mission-1` (67afee1c) | **7 fichiers**, deux côtés gardés (§ 2) |
| 5 | `9ef06974` | DÉCISION ALBÉ 11/12 : **D-L5-1** | — |
| 6 | `38df1f93` | DÉCISION ALBÉ 11/12 : **D-PI4-2** | — |
| 7 | `22508ba2` | DÉCISION ALBÉ 11/12 : **D-SBR-4** | — |
| 8 | `eb9e0cbc` | DÉCISION ALBÉ 11/12 : **D-FPA-3** (+ 5 tests, aucune assertion modifiée) | — |
| 9 | `01710f33` | DÉCISION ALBÉ 11/12 : **D-IM-4** (+ 1 test) | — |
| 10 | `cad3eae7` | fusion `grille-unique-1` (a3f1fc4c) + raccord § 7 + renommage de la migration des images | `mission-carte.ts` (§ 4) |
| 11 | `c9b1da76` | DÉCISION ALBÉ 11/12 : **D-GU-3** | — |
| 12 | `1dad8970` | test de rendu D-FPA-3 (`pi5VersionImagesFront.test.ts`, 2/2) | — |
| 13 | (ce commit) | ce journal | — |

**Rien perdu (vérifié mécaniquement).** Pour chaque branche, chaque ligne AJOUTÉE par son diff (base commune → branche,
hors `docs/`) a été cherchée telle quelle dans la tête : `m07-filtrage-1` 2 987/2 987 ; `second-bilan-recalc-1` 395/401 ;
`film-pont-atelier-1` 748/760 ; `images-mission-1` 2 060/2 085 ; `grille-unique-1` 662/676. Les lignes absentes sont
TOUTES des lignes réécrites par une résolution de conflit (§ 2, § 4) ou par une décision (§ 3) : heure UTC (D-SBR-4),
imbrications `avecVuesImages(avecVersionsAtelier(…))` et listes de clés fusionnées, `versionAtelierRequise` (D-FPA-3),
`ChoixImages` / `saisieDesVues` / appel de `conceptionARendre` (D-FPA-3), `vuesDefautImages` (D-IM-4), `PACKS_MISSION` de
`grille-images.ts` (raccord § 7), chemin de la migration des images (renommée), empreinte `55c054db` et mention de M07
(D-GU-3), ligne M14 inconditionnelle de `impossiblesUnique` (raccord § 7).

## 2. Conflits de la fusion `images-mission-1` (AVANT/APRÈS)

Tous attendus par les journaux FILM-PONT-ATELIER-1 § 7 et IMAGES-MISSION-1 § 6.5 (`tranche.ts` et `mission-fond.ts` en
plus : SECOND-BILAN-RECALC-1 et M07-FILTRAGE-1 touchaient les mêmes lignes). Règle : garder les deux côtés.

### 2.1 `supabase/functions/_shared/mission-file/tranche.ts`

AVANT (côté `parcours-integration-5`, après second-bilan-recalc-1) / côté `images-mission-1` :
```ts
import type { Bloc } from '../conversation/blocs.ts';              |  import type { LigneDevis } from '../billing/mission.ts';
…ExecuteurLong { …; recalculer?(r): Promise<ComplementRecalcule | null>; }   |  …ExecuteurLong { …; reglementPartiel?(resultat, ligne): ReglementPartiel | null; }
export interface ComplementRecalcule { blocs; donnees; le; declencheur; journal }
```
APRÈS
```ts
import type { Bloc } from '../conversation/blocs.ts';
import type { LigneDevis } from '../billing/mission.ts';
export interface ExecuteurLong { …; recalculer?(…): Promise<ComplementRecalcule | null>; reglementPartiel?(resultat: ResultatModule, ligne: LigneDevis): ReglementPartiel | null; }
export interface ComplementRecalcule { … }          // inchangée
```
Le reste (`recalculsApresLivraison` en fin de tranche ; `portReglementPartiel` et `reglementPartiel` dans
`executeurDeFileAvecDelais`) a fusionné sans conflit : zones distinctes.

### 2.2 `supabase/functions/copilot-chat/agent/mission-fond.ts` (route planifiée)

AVANT : `import { acheteDansDevis, acheteSurPort, livrablesM07Filtres } …` | `import { DELAIS_IMAGES, MODULE_IMAGES, executeurImages, missionImagesActive, reglementVues } …` + `import { prealablesImages } …`
```ts
prealables: { …prealablesM07(d.lire), ...prealablesFilm(d.lire) },                          // M07-FILTRAGE-1
...(moteurDossierActif(d.lire) || missionFilmActive(d.lire) ? { longs: {
  ...(moteurDossierActif(d.lire) ? { [MODULE_DOSSIER_PROJET]: livrablesM07Filtres(executeurDossierProjet(…), d.lire, acheteDansDevis(m.point)) } : {}),
// côté images : …prealablesFilm(d.lire), ...prealablesImages(d.lire) } ; condition + missionImagesActive ; executeurDossierProjet(…) nu
```
APRÈS (les deux imports ; filtre M07 ET exécutant M14)
```ts
prealables: { …prealablesM07(d.lire), ...prealablesFilm(d.lire), ...prealablesImages(d.lire) },
...(moteurDossierActif(d.lire) || missionFilmActive(d.lire) || missionImagesActive(d.lire) ? { longs: {
  ...(moteurDossierActif(d.lire) ? { [MODULE_DOSSIER_PROJET]: livrablesM07Filtres(executeurDossierProjet(…), d.lire, acheteDansDevis(m.point)) } : {}),
```

### 2.3 `supabase/functions/copilot-chat/index.ts`

AVANT (film-pont-atelier-1) / (images-mission-1)
```ts
    versions: () => listerVersionsAtelier(getAdmin(), auth?.userId ?? null, <conversation_id>),
  })) as ToolResult;                                           |    }), (k) => Deno.env.get(k))) as ToolResult;
```
APRÈS
```ts
    // FILM-PONT-ATELIER-1 (D-FM-2) : versions enregistrées de l'Atelier 3D du projet de la conversation (lecture seule).
    versions: () => listerVersionsAtelier(getAdmin(), auth?.userId ?? null, <conversation_id>),
  }), (k) => Deno.env.get(k))) as ToolResult;                 // avecMissionImages(avecMissionFilm(…, { scenarios, versions }), lire)
```

### 2.4 `supabase/functions/_shared/conversation/blocs.ts`

AVANT : `BlocConfigurateurMission` gagnait `versionsAtelier?` / `versionAtelierDefaut?` + `VersionAtelierDevis` +
`RE_CLE_VERSION_ATELIER` d'un côté ; `vuesImages?` / `vuesImagesDefaut?` + `VueImageDevis` + `RE_VUE_DEVIS` de l'autre ;
liste des clés admises du bloc différente ; validation de l'un ou l'autre champ.
APRÈS : les quatre champs (versions puis vues), les deux interfaces, les deux expressions ; clés admises :
```ts
[…, 'scenariosFilm', 'scenarioFilmDefaut', 'versionsAtelier', 'versionAtelierDefaut', 'vuesImages', 'vuesImagesDefaut']
```
puis la validation des versions suivie de celle des vues (champs absents : bloc identique à avant).

### 2.5 `supabase/functions/_shared/mission-carte/configurateur.ts`

AVANT : `ValidationMission.versionAtelier?` | `ValidationMission.vuesImages?` ; `version_atelier` | `vues_images` dans
l'action ; relecture `cleVersionAtelierNette(c.version_atelier)` | `vuesImagesNettes(c.vues_images)`.
APRÈS : les deux champs, les deux clés de contexte (`version_atelier` puis `vues_images`), les deux relectures, les deux
retours (`versionAtelier`, `vuesImages`).

### 2.6 `supabase/functions/copilot-chat/agent/mission-carte.ts`

AVANT (film-pont-atelier-1) / (images-mission-1)
```ts
import { RAISON_SANS_VERSION_ATELIER, …, type VersionAtelier } from '…/versionsAtelier.ts';   |  import { CODE_M14, VERSION_GRILLE_IMAGES, grilleImages } …; choixVuesImages …
const bloc = avecVersionsAtelier(versionsFilm, await avecScenariosFilm(reel, blocConfigurateur({…})));   |  const bloc = avecVuesImages(reel, await avecScenariosFilm(reel, blocConfigurateur({…})));
noteScenarioFilm(bloc) + noteVersionAtelier(bloc),                                                       |  noteScenarioFilm(bloc) + noteVuesImages(bloc),
const devis = devisDeSelection(validation.selection, { maintenant, ...options(gv) });                    |  const quantites = reel.images ? quantitesDeValidation(validation) : undefined; const devis = devisDeSelection(…, { …, ...(quantites ? { quantites } : {}) });
const nouveau = async (t) => avecVersionsAtelier(versionsFilm, await avecScenariosFilm(…));              |  const nouveau = async (t) => avecVuesImages(reel, await avecScenariosFilm(…));
// fonctions avecVersionsAtelier / noteVersionAtelier / choixVersionAtelier   |  // fonctions avecVuesImages / noteVuesImages
```
APRÈS
```ts
// les deux blocs d'import
const bloc = avecVuesImages(reel, avecVersionsAtelier(versionsFilm, await avecScenariosFilm(reel, blocConfigurateur({…}))));
noteScenarioFilm(bloc) + noteVersionAtelier(bloc) + noteVuesImages(bloc),
const quantites = reel.images ? quantitesDeValidation(validation) : undefined;
const devis = devisDeSelection(validation.selection, { maintenant: o.maintenant, ...options(gv), ...(quantites ? { quantites } : {}) });
const nouveau = async (titre) => avecVuesImages(reel, avecVersionsAtelier(versionsFilm, await avecScenariosFilm(reel, blocConfigurateur({…}))));
// les cinq fonctions, à la suite
```
Une parenthèse fermante ajoutée aux deux appels imbriqués. `avecVersionsAtelier` (grille du film) et `avecVuesImages`
(grille des images) agissent sur des grilles différentes : l'ordre d'imbrication est sans effet.

### 2.7 `src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx`

AVANT : en-tête de fichier, import de `versionAtelierParDefaut, versionAtelierRequise` | `VUES_IMAGES_DEVIS_MAX,
vuesImagesParDefaut, vuesImagesRequises` ; `peutValider = … && (!versionRequise || versionChoisie !== null)` | `… && vuesOk` ;
`versionAtelier` | `vuesImages` dans la validation ; fieldset « Version de l'Atelier 3D à filmer » | fieldset « Vues des images ».
APRÈS : les deux commentaires d'en-tête, les deux imports,
```tsx
const peutValider = aJour && … && (!filmRequis || scenarioChoisi !== null)
  && (!versionRequise || versionChoisie !== null) && vuesOk;
…(versionChoisie ? { versionAtelier: versionChoisie.cle } : {}),
…(imagesRequises && vuesImages.length ? { vuesImages } : {}),
{versionRequise && (<fieldset …versions…>…</fieldset>)}
{imagesRequises && (<fieldset …vues…>…</fieldset>)}
```
Bloc sans versions ni vues : HTML d'avant (vérifié par `configM07Front1`, `filmL51Front`, `filmPontAtelierFront`, `rendu`).

## 3. Décisions appliquées (AVANT/APRÈS)

### 3.1 D-L5-1 — `copilot-chat/agent/mission-film.test.ts` (commit `9ef06974`, correctif de FILM-L5-1 § 0)

l. 65 AVANT `assert.equal(SCENARIO_AU_DEVIS_OUVERT, false, 'lot L5 non fait : M15 ne se vend pas encore dans le chat');`
APRÈS
```ts
  // FILM-L5-1 : lot L5 fait ; sans source de scénarios branchée (cas de ce test), M15 reste « impossible ici », même raison.
  assert.equal(SCENARIO_AU_DEVIS_OUVERT, true, 'lot L5 fait (FILM-L5-1)');
```
l. 88 AVANT `assert.equal(raisonFilmImpossible(env()), 'choix du scénario du film au devis pas encore ouvert');`
APRÈS
```ts
  assert.equal(raisonFilmImpossible(env()), null);
  assert.equal(raisonFilmImpossible(env(), { scenarioAuDevis: false }), 'choix du scénario du film au devis pas encore ouvert');
```
Résultat : **6/6** (4/6 avant).

### 3.2 D-PI4-2 — `copilot-chat/allegement-deploiement.test.ts` n° 4 (commit `38df1f93`)

AVANT
```ts
  if (EFFACEMENT_DISPONIBLE) assert(g.copie.total < 3_600_000, `copie de ${g.copie.total} octets : l'allègement n'a pas eu lieu`);
```
APRÈS (imports ajoutés : `compacterJson`, `readFileSync`, `Buffer`)
```ts
  // DÉCISION ALBÉ 11/12 (D-PI4-2) : témoin RELATIF … ; le plafond de 4 000 000 octets reste tenu.
  if (EFFACEMENT_DISPONIBLE) {
    let sansAllegement = 0;
    for (const { chemin } of g.source.fichiers) {         // TAILLE-1 seul : compacterScript / compacterJson, types gardés
      const brut = readFileSync(resolve(RACINE, chemin));
      sansAllegement += /\.(ts|tsx|mts|js|mjs|jsx)$/.test(chemin) ? Buffer.byteLength(compacterScript(chemin, brut.toString('utf8')), 'utf8')
        : chemin.endsWith('.json') ? Buffer.byteLength(compacterJson(chemin, brut.toString('utf8')), 'utf8') : brut.length;
    }
    assert(g.copie.total < sansAllegement, `… pas plus petite que sans allègement (${sansAllegement}) : l'allègement n'a pas eu lieu`);
  }
  assert(g.copie.total < 4_000_000, `copie de ${g.copie.total} octets : plafond de 4 000 000 octets dépassé`);
```
« Copie sans allègement » = la copie de TAILLE-1 seul (même procédé que le repli de `compacterFichier`), sur les mêmes
fichiers source atteints. Mesure finale : **3 690 092 < 4 636 915** ; test **4/4**. Le témoin n'est pas aveugle : sans
effacement des types ni resserrement, la copie vaudrait le témoin et le test rougirait.

### 3.3 D-SBR-4 — `_shared/mission-file/dossierMoteur.ts` + `secondBilanRecalc.test.ts` (commit `22508ba2`)

AVANT
```ts
/** « 11/12/2026 à 14:02 UTC » (pur ; jamais l'heure locale du serveur). */
export function dateRecalcul(iso: string): string {
  … return `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} à ${z(d.getUTCHours())}:${z(d.getUTCMinutes())} UTC`;
}
```
APRÈS
```ts
const FORMAT_DATE_PARIS = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function dateRecalcul(iso: string): string {
  … for (const x of FORMAT_DATE_PARIS.formatToParts(d)) p[x.type] = x.value;
  return `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute} (heure de Paris)`;
}
```
Tests : 3 assertions « 14:02 UTC » → « 15:02 (heure de Paris) » (10/12/2026, UTC+1) ; + 2 témoins ajoutés (heure d'été :
`2026-07-01T12:05Z` → « 01/07/2026 à 14:05 (heure de Paris) » ; passage d'année : `2026-12-31T23:30Z` → « 01/01/2027 à
00:30 (heure de Paris) »). **6/6**. `m07Filtrage.test.ts` (qui dépend de la forme du second bilan) : 10/10.

### 3.4 D-FPA-3 — une seule version de l'Atelier pour M14 et M15 (commit `eb9e0cbc`, raccord IMAGES-MISSION-1 § 6)

`_shared/mission-file/imagesMission.ts`
```ts
// AVANT
export interface ChoixImages { readonly vues: VueCatalogue[]; readonly conceptionId: string | null }
return { ok: true, choix: { vues: v.vues, conceptionId: typeof c === 'string' ? c : null } };          // lireChoixImages
export function saisieDesVues(vues, conceptionId?) { return { images_vues: { vues, ...(conceptionId ? { conception_id } : {}) } }; }
return Promise.resolve({ images: { vues: l.choix.vues, conception_id: l.choix.conceptionId } });       // prealableImages
const version = await conceptionARendre({ db, identite, port }, choix.conceptionId);                   // enfiler
// APRÈS
export interface ChoixImages { readonly vues; readonly conceptionId; readonly versionN: number | null }
// lireChoixImages : version_n facultatif ; présent → entier 1..999 999 ET conception_id, sinon « version de l'Atelier 3D invalide »
export function saisieDesVues(vues, conceptionId?, versionN?) { … ...(conceptionId && versionN ? { version_n: versionN } : {}) }
return Promise.resolve({ images: { vues, conception_id, ...(versionN !== null ? { version_n } : {}) } });
const version = choix.versionN !== null && choix.conceptionId
  ? await versionEnregistree(port, choix.conceptionId, choix.versionN)     // port.versionEnregistree ; null → PanneModule motivée, aucun dépôt
  : await conceptionARendre({ db, identite, port }, choix.conceptionId);   // règle d'avant (saisie sans version)
```
`copilot-chat/agent/mission-images.ts` : `choixVuesImages(proposees, v, version?)` → `saisieDesVues(vues, conceptionId, n)`.

`_shared/mission-carte/configurateur.ts`
```ts
// AVANT
export function versionAtelierRequise(selection, b) { return selection.includes(CODE_M15) && !!b.versionsAtelier?.length; }
// APRÈS
export const MODULES_VERSION_ATELIER: readonly string[] = ['M14', CODE_M15];
export function versionAtelierRequise(selection, b) { return MODULES_VERSION_ATELIER.some((c) => selection.includes(c)) && !!b.versionsAtelier?.length; }
```
`copilot-chat/agent/mission-carte.ts`
```ts
// AVANT (avecVersionsAtelier)
if (!versions?.length || bloc.versionGrille !== VERSION_GRILLE_FILM || M15 impossible) return bloc;
// APRÈS : versions aussi dans la grille des images quand M14 y est vendable (grille du film : condition d'avant)
const film = bloc.versionGrille === VERSION_GRILLE_FILM && vendable(CODE_M15);
const images = bloc.versionGrille === VERSION_GRILLE_IMAGES && vendable(CODE_M14);
if (!versions?.length || !(film || images)) return bloc;
// noteVersionAtelier : bloc de la grille des images → « Images (M14) : le CHOIX DE LA VERSION DE L'ATELIER 3D à rendre est OBLIGATOIRE … »
// valider, bloc M14 — AVANT : const choix = choixVuesImages(reel.images.vues, validation);
// APRÈS : si versionsFilm?.length → version OBLIGATOIRE (même clé `versionAtelier` que le film), relue par
//   choisirVersionAtelier(versionsFilm, validation.versionAtelier) ; absente ou inconnue → refus AVANT réservation ;
//   const choix = choixVuesImages(reel.images.vues, validation, versionImages ? { conceptionId, n } : null);
```
Avec M14 et M15 dans la même mission (grille unique active), les deux saisies `images_vues` et `film_scenario` portent la
MÊME `{ conception_id, version_n }` (un seul choix dans le configurateur, relu deux fois sur la même liste).

`ConfigurateurMission.tsx` : `const versionFilmee = selection.includes('M15');` → M15 coché : légende, alerte et
confirmation d'avant (« à filmer », « Maquette filmée ») à l'identique ; M14 seul : « Version de l'Atelier 3D à rendre en
images (obligatoire) », « Maquette rendue en images : … ».

Nouveaux tests : `copilot-chat/agent/pi5-version-atelier-images.test.ts` (5 ici + 1 au § 3.5 = **6/6**) — requise pour
M14 ou M15 ; saisie / préalable avec et sans version (forme d'avant identique) ; exécutant : v2 rendue alors que v3
existe, version disparue → panne motivée sans dépôt, témoin sans version → v3 ; devis M14 avec versions (grille g,
consigne « à rendre ») et sans source (bloc d'avant) ; validation : version posée dans `images_vues`, non choisie /
inconnue → refus avant réservation, source absente → saisie d'avant. Site : `rendu/pi5VersionImagesFront.test.ts` **2/2**.

### 3.5 D-IM-4 — vue par défaut = 3/4 gauche seule (commit `01710f33`)

AVANT
```ts
export function vuesDefautImages(proposees = vuesProposeesImages()): string[] { return proposees.length ? [proposees[0].id] : []; }
```
APRÈS
```ts
export const VUE_IMAGES_PAR_DEFAUT = 'trois_quarts_gauche';
export function vuesDefautImages(proposees = vuesProposeesImages()): string[] {
  if (proposees.some((v) => v.id === VUE_IMAGES_PAR_DEFAUT)) return [VUE_IMAGES_PAR_DEFAUT];
  return proposees.length ? [proposees[0].id] : [];
}
```
Comportement actuel inchangé (la 3/4 gauche était déjà la première vue du catalogue) ; elle ne dépend plus de l'ordre du
catalogue. Testé (ordre inversé, vue absente, liste vide, bloc réel).

### 3.6 D-IM-1 et goldens — rien à changer

Règle de débit partiel `min(prix catalogue de k vues, forfait × k / n)` : celle du code (`jetonsPourVuesLivrees`),
inchangée. Goldens validés (`0602932f` faisa-variantes-1 `etat-reference.json`, `eteint-avant.json`) : non touchés.

### 3.7 D-GU-3 — mention « à valider par un professionnel » sur M07 dans 2026-12-h (commit `c9b1da76`)

`_shared/billing/grille-2026-12-h.ts`
```ts
// AVANT
if (m.code === 'M07') return { ...m, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const };
// APRÈS
if (m.code === 'M07') return { ...m, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const, mentionProfessionnel: true };
```
Empreinte de 2026-12-h : **`55c054db` → `934e55fe`**. Migration à décider `20261211120000_grille_unique_2026_12_h.sql` :
bloc régénéré par `catalogueEnSql(grilleH())` (ligne M07 : `"mention_professionnel":true`) et empreinte remplacée
(4 endroits) — non appliquée. `grille-2026-12-h.test.ts` : `EMPREINTE_H` ; test 5 `mentionProfessionnel` `false` → `true` ;
test 4 : la comparaison « seul le statut change » admet la mention pour M07 et vérifie que tous les autres modules gardent
la mention de 2026-12-b. **12/12**. Grille toujours INACTIVE.
Vérification demandée : les modules qui portaient la mention dans 2026-12-b la gardent dans h (M03, M06, M08, M09, M10,
M11, M12a, M12b, M17, M19 : `true`). **M14 et M15 ne la portaient PAS** dans 2026-12-b (`false`) : ils restent à `false`
(rien changé sans décision ; voir D-PI5-3).

## 4. Fusion `grille-unique-1` et raccord § 7 (commit `cad3eae7`)

`grille-images.ts` (figer 2026-12-g, comme c et f)
```ts
// AVANT
import { PACKS_MISSION, empreinteCatalogue, … } from './catalogue.ts';
  memo ??= { version: VERSION_GRILLE_IMAGES, modules: modulesGrilleImages(), packs: PACKS_MISSION };
// APRÈS
import { PACKS_MISSION_2026_12_B, empreinteCatalogue, … } from './catalogue.ts';
  memo ??= { version: VERSION_GRILLE_IMAGES, modules: modulesGrilleImages(), packs: PACKS_MISSION_2026_12_B };
```
Conflit `mission-carte.ts` — AVANT (PI-5) / (grille-unique-1)
```ts
const impossiblesImages = […];                                      |  const unique = grilleUniqueActive();
const grilleDe = (sel) => (reel.film && M15 ? grilleFilm()          |  const impossiblesUnique = [...impossiblesFilm, ...(!reel.film ? [M15 …] : []), { code: 'M14', raison: 'perspectives non ouvertes sur ce serveur' }];
  : reel.images && M14 ? grilleImages() : reel.m07 && M07 ? grilleM07() : undefined);   |  const grilleDe = (sel) => (unique ? unique : reel.film && M15 ? grilleFilm() : reel.m07 && M07 ? grilleM07() : undefined);
const options = (g) => (FILM ? … : IMAGES ? … : g ? … : base);      |  const options = (g) => (unique && g === unique ? impossiblesUnique : FILM ? … : g ? … : base);
const gv = … : reel.images && g ? grilleImages() : reel.m07 && c ? grilleM07() : undefined;  |  const gv = … : reel.m07 && c ? grilleM07() : unique;
```
APRÈS
```ts
const impossiblesImages = […];                                       // inchangé
const unique = grilleUniqueActive();
const impossiblesUnique = [
  ...impossiblesFilm,
  ...(!reel.film ? [{ code: CODE_M15, raison: 'film non ouvert sur ce serveur' }] : []),
  ...(!reel.images ? [{ code: CODE_M14, raison: 'perspectives non ouvertes sur ce serveur' }]
    : reel.images.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }] : []),
];
const grilleDe = (sel) => (unique ? unique : reel.film && M15 ? grilleFilm() : reel.images && M14 ? grilleImages() : reel.m07 && M07 ? grilleM07() : undefined);
const options = (g) => (unique && g === unique ? { grille: g, impossibles: impossiblesUnique } : FILM ? … : IMAGES ? … : g ? … : base);
const gv = … : reel.images && g ? grilleImages() : reel.m07 && c ? grilleM07() : unique;
// + quantites / nouveau de la fusion images (§ 2.6)
```
Choix noté : interrupteur des images allumé mais M14 « impossible ici » pour une autre raison (tâche de fond, reprise
planifiée, M07) → cette raison est dite aussi dans h (comme dans g), au lieu de vendre M14 sans exécutant.
`avecVuesImages` AVANT `bloc.versionGrille !== VERSION_GRILLE_IMAGES` → APRÈS
`!(bloc.versionGrille === VERSION_GRILLE_IMAGES || bloc.versionGrille === grilleUniqueActive()?.version)` (comme
`avecScenariosFilm`). Même ajout dans `avecVersionsAtelier` (h : versions si M14 OU M15 vendable) et dans
`noteVersionAtelier` (h sans M15 → consigne « Images (M14) »). Grille h inactive : `grilleUniqueActive()` vaut `undefined`,
code d'avant à l'identique.

**Horodatage des migrations.** `20261211120000_grille_unique_2026_12_h.sql` et
`20261211120000_images_mission_reglement_par_vue.sql` portaient la même version : la CLI Supabase identifie une migration
par son horodatage (clé de `supabase_migrations.schema_migrations`) ; deux fichiers de même version ne peuvent pas être
appliqués tous les deux. **Renommée** : `supabase/migrations_a_decider/20261211120100_images_mission_reglement_par_vue.sql`
(contenu inchangé sauf la ligne 1 qui cite son propre chemin) ; référence mise à jour dans
`_shared/mission-carte/port-supabase.ts` (commentaire). Le `_rollback.sql` de la grille garde 20261211120000 : c'est un
retour arrière, jamais appliqué comme migration.

## 5. Grilles : état (rien activé)

| Grille | Fichier | Rôle | Empreinte | État |
|---|---|---|---|---|
| 2026-12-b | `catalogue.ts` | grille ACTIVE | `99a1fa79` | inchangée |
| 2026-12-c | `grille-m07.ts` | M07 (MISSION-M07-1) | `08e6c3cc` | figée sur b (GRILLE-UNIQUE-1), relit les devis émis |
| 2026-12-f | `grille-film.ts` | film | `0dbc9c63` | figée sur b |
| 2026-12-d | `grille-2026-12-d.ts` + migration `20261210120000` | packs (OFFRE-GRILLE-1) | — | **REMPLACÉE** par h, ne pas appliquer |
| 2026-12-g | `grille-images.ts` | images (IMAGES-MISSION-1) | `b64a6d32` | **figée sur b** (ce lot) ; candidate du chat derrière `COPILOT_MISSION_IMAGES` |
| 2026-12-h | `grille-2026-12-h.ts` + migration `20261211120000` | grille unique | **`934e55fe`** (D-GU-3) | **INACTIVE** (`GRILLE_2026_12_H_ACTIVE = false`) |

Le conflit « M14 et M15 dans une même mission » reste celui des grilles candidates (f prioritaire sur g quand les deux
interrupteurs sont allumés et que h est inactive) : il disparaît quand h est active (M14 et M15 vendables ensemble, même
version de l'Atelier). Non résolu ici, comme demandé.

## 6. Tests (VM Linux, Node 22, copie `/tmp`, aucun appel réseau ni modèle)

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <f>` ;
site : `ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

### 6.1 Tout éteint = `parcours-integration-3`

| Contrôle | Résultat |
|---|---|
| `filmMissionEteint` (`__fixtures__/film-mission-1/eteint-avant.json`) | **2/2, à l'octet près** |
| `imagesMissionEteint` (même fichier ; film ET images éteints) | **3/3** |
| `m07Filtrage` (`__fixtures__/m07-filtrage-1/eteint-avant.json`) | **10/10** |
| `mission-m06-1` (`__fixtures__/mission-m06-1/eteint-avant.json`) | **11/11** |
| `urba-suite-1` agent | **5/5** ; `parcours-integration-3` **4/4** |
| fichiers `eteint-avant.json` | identiques octet pour octet à leur branche d'origine (film-mission-1 et mission-m06-1 = PI-3 ; m07-filtrage-1 = 417fc862) |

### 6.2 Nouveaux tests des branches et du lot

`secondBilanRecalc` 6/6 · `m07Filtrage` 10/10 · `film-pont-atelier-1` 8/8 · `filmPontAtelierFront` 3/3 (+1 sauté) ·
`grille-images` 2/2 · `imagesMission` 11/11 · `imagesMissionEteint` 3/3 · `fileStudioServeurImages` 4/4 · `mission-images` 7/7
· `imagesMissionFront` 5/5 · `grille-2026-12-h` 12/12 · `pi5-version-atelier-images` 6/6 · `pi5VersionImagesFront` 2/2.

### 6.3 Décisions

`mission-film` **6/6** · `allegement-deploiement` **4/4** (3 690 092 < 4 636 915 ; < 4 000 000) · `taille-deploiement`
**5/5** : copie déployée de copilot-chat **3 690 092 octets** (264 fichiers ; sources 6 462 155 octets, 284 fichiers),
marge 309 908 octets (PI-4 : 3 633 697).

### 6.4 Existants

- Mission / billing / goldens (fichier par fichier) : `registre-golden` **17/17**, `mission-carte-golden` **11/11**,
  `urbanisme-golden` **11/11** (aucun régénéré) ; billing `mission` 21, `catalogue-table` 10, `grille-2026-12-b` 7 (+4
  sautés), `grille-2026-12-d` 10, `grille-m07` 3, `grille-film` 2, `integration14-packs` 3 ; `film-l5-1` 10, `filmMission` 11,
  `tranche` 6, `bilanSecondPrix` 6, `mission` 48, `mission-fond` 6, `faisa-variantes-1` 10, `configurateur` 7, `blocs` 12.
- **Serveur complet** (`copilot-chat/*`, `copilot-chat/agent/*`, `_shared/{mission-carte, mission-file, projet, billing,
  conversation, moteur}`, `_shared/*/tests`, 188 fichiers) : **1 266 tests, 1 246 réussis, 12 échecs, 8 sautés**. Les 12
  échecs sont **exactement les 12 préexistants** de PI-3 / PI-4 : 10 fichiers SQL (paquet `npm:@electric-sql/pglite`
  absent de la VM : `conception-c9` 1 test, `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04-sql`,
  `vis10-sql`, `vis14-sql`, `vis18b-sql`, `vis19-temoins-sql`) ; `lecture-reponses` n° 7 et `securite-p0-bilan` n° 7
  (câblage d'index.ts, « expected 3, actual 4 »). Plus aucun échec « attendu » (D-L5-1, D-PI4-2 réglés).
- **Urbanisme** `_shared/urbanisme/*.test.ts` (20 fichiers) **110/110** ; `gpu-parcelle-v1` `logique` + `logique-urba3` 4/4.
- **Site** (15 fichiers : `filmL51Front`, `configM07Front1`, `parcoursAffichage1`, `rendu`, `configurateur`,
  `configurateurPrix`, `suiviRenduChat`, `reponseMission`, `livrablesMission`, `agentLogique`, `journalMission`,
  `grilleValidee`, `grilleCatalogue`, `filmPontAtelierFront`, `imagesMissionFront`) : **102 tests, 99 réussis, 0 échec,
  3 sautés** (aperçus facultatifs) ; + `pi5VersionImagesFront` 2/2.

### 6.5 tsc `--strict`, ESLint

- `tsconfig.index.json` (copilot-chat/index.ts entier et ses imports) : **0 erreur** (après chaque fusion et en fin).
- Ciblé (mêmes options + déclaration minimale, hors dépôt, de `https://deno.land/std@0.224.0/assert/mod.ts`) : index.ts +
  13 fichiers de test (pi5, film-pont-atelier-1, mission-images, mission-film, allegement-deploiement, secondBilanRecalc,
  m07Filtrage, imagesMission, imagesMissionEteint, fileStudioServeurImages, grille-images, grille-2026-12-h,
  instantaneM07Filtrage) : **0 erreur** hors une **préexistante** : `allegement-deploiement.test.ts` importe
  `scripts/preparer-deploiement.mjs` sans déclaration de types (TS7016, ligne d'import déjà présente avant D-PI4-2).
- Site (options de `tsconfig.app.json`, types node, alias) : `ConfigurateurMission.tsx`, `RapportMission.tsx`,
  `PanneauMissions.tsx`, `agent/images/*`, `imagesSite.ts` + 3 tests de rendu : **0 erreur**.
- ESLint (configuration du dépôt, mêmes versions de paquets installées hors du montage) sur les 11 fichiers du site touchés
  depuis PI-4 : **2 problèmes, tous deux déjà connus** (`PanneauMissions.tsx` l. 71 et 134, `react-hooks/set-state-in-effect`).
  Pour information, 15 fichiers serveur touchés : 1 seul problème, déjà connu (`configurateur.ts`, `no-irregular-whitespace`).

### 6.6 Banc `parcours-banc-5` (293b24f1) contre `parcours-integration-5`

`scripts/parcours` et `tests/parcours` extraits de `parcours-banc-5` dans la copie (NON versionnés ici, retirés après).

| Jeu / grille | Production | Interrupteurs allumés | + 3 de PI-4 | + PI-4 + PI-5 (`COPILOT_M07_LIVRABLES_ACHETES`, `COPILOT_MISSION_IMAGES`) | PI-3 / PI-4 |
|---|---|---|---|---|---|
| référence, v5 | **45** | **65,45** | **65,45** | **65,45** | 45 / 65,45 |
| référence, v4 | **46** | **65,45** | **65,45** | **65,45** | 46 / 65,45 |
| élargi, v5 | **22** | **28,24** | **28,24** | **28,24** | 22 / 28,24 |
| élargi, v4 | **26** | **28,91** | **28,91** | **28,91** | 26 / 28,91 |

Par parcelle : identique à PI-4. Tests du banc : `BANC_BRANCHE=parcours-integration-3` **19/19** ;
`BANC_BRANCHE=parcours-integration-5` **19/19**. Le banc ne mesure aucun des nouveaux lots (M07 rejoué avant M13 de façon
synchrone ; M14 / M15 hors banc, B10 = 1 par module).

## 7. Limites

1. **Aucun essai réel** : ni chat de production, ni base, ni worker ; images et film restent simulés.
2. **M14 seul, film éteint** : la source des versions de l'Atelier est branchée par `avecMissionFilm` (lue derrière
   `COPILOT_MISSION_FILM`). Images allumées et film éteint → pas de choix de version, règle d'avant (dernière version de la
   conception du pont) — voir D-PI5-2.
3. **Second bilan recalculé, chemin du chat** (constat, non corrigé) : dans `avecMissionDeFond` (`mission-fond.ts`, chat),
   l'exécutant M07 est enveloppé par `{ enfiler, lire, finaliser }` seulement : la méthode facultative `recalculer`
   (SECOND-BILAN-RECALC-1) n'y passe pas. Le recalcul a lieu dans les tranches de la route planifiée
   (`construireMissionDeFond`, exécutant complet), pas dans une reprise faite dans le chat (réponse à la question de M13).
   Interrupteur éteint : sans effet. Voir D-PI5-4.
4. Le conflit « M14 et M15 dans une même mission » subsiste tant que h est inactive (f prioritaire sur g).
5. Migrations des images et de la grille : NON appliquées ; la migration des images a changé de nom (§ 4).
6. Banc de fiabilité (`evals/copilot/fiabilite`) non relancé (aucun de ses fichiers n'a changé).
7. Tests site lents (`rapportExport`, `vis16Plaquette`, `rendu/export/*`) non relancés.
8. Les fetch vers le dépôt monté laissent des fichiers `.git/objects/pack/pack-*.keep` (suppression interdite dans la VM) :
   non touchés, à supprimer quand aucune commande git ne tourne.
9. Le journal GRILLE-UNIQUE-1 cite encore l'empreinte `55c054db` : historique, remplacée par `934e55fe` (D-GU-3).

## 8. Liste unique : déploiements, secrets, migrations, interrupteurs — ordre recommandé

Tous ÉTEINTS par défaut ; seule la valeur exacte indiquée les allume. Préproduction d'abord, UN PAR UN. Mise en
production : AUTRE conversation. Retour arrière : `supabase secrets unset <NOM>` (et le retour arrière de chaque migration).

| # | Action | Lu par / cible | Effet | Source |
|---|---|---|---|---|
| 0 | **Redéployer** `copilot-chat`, `gpu-parcelle-v1`, `plu-reglement-v1`, `dvf-comparables-v1` + **site** depuis `parcours-integration-5` | — | code présent, tout éteint = PI-3 | PI-3, PI-4, PI-5 |
| 0 b | `COPILOT_MISSION_CARTE=actif` | copilot-chat | mission à la carte ; prérequis | CONFIG-1 |
| 1 | `COPILOT_MISSION_FOND_SECRET=<≥ 32 car.>` + Vault `mission_fond_secret` + **migration à décider** `20261209150000_pa1_mission_carte_avancer_cron.sql` (+ `.verification.sql`) | copilot-chat, cron | route de fond | PI-1 |
| 2 | `COPILOT_MISSION_ASYNC=actif` | copilot-chat | mission de fond | PI-1 |
| 3 | `COPILOT_INSEE_ARRONDISSEMENT=actif`, `DVF_ARRONDISSEMENT_FOURNI=actif` | copilot-chat, dvf-comparables-v1 | arrondissements | PI-1 |
| 4 | `COPILOT_URBA_CHIFFRES=actif` | copilot-chat, plu-reglement-v1 | règles chiffrées | PI-2 |
| 5 | `COPILOT_VARIANTES_PROGRAMME=actif` (+ `_OFFRE`) | copilot-chat | trois programmes | FAISA-VARIANTES-1 |
| 6 | `COPILOT_URBA_RUPTURES=actif` | plu-reglement-v1 | ruptures | URBA-RUPTURES-1 |
| 7 | `COPILOT_URBA_RNU=actif` (après relecture Légifrance ; exige le n° 0) | plu-reglement-v1, gpu-parcelle-v1, copilot-chat | RNU / carte communale | URBA-RNU-1, URBA-SUITE-1 |
| 8 | `COPILOT_MISSION_PLAFOND_SAISI=actif` | copilot-chat | M06 « au plus N » | PI-1 |
| 9 | `COPILOT_MISSION_M06_QUESTION=actif` | copilot-chat | question de M06 | MISSION-M06-1 |
| 10 | `COPILOT_MISSION_REPLI_ECLN=actif` | copilot-chat | repli ECLN de M13 | PARCOURS-MISSION-1 |
| 11 | `PROJET_CORE_ACCEPTER_V2=1` puis `COPILOT_MISSION_PONT_PROJET=actif` | fonctions projet, copilot-chat | pont mission → projet | PI-1 |
| 12 | `COPILOT_MISSION_MOTEUR_DOSSIER=actif` (+ service moteur sur le PC) | copilot-chat | exécutant long M07 | PI-1 |
| 13 | **Grille unique 2026-12-h** : ligne d'activation `export const GRILLE_2026_12_H_ACTIVE = true as boolean;` (`_shared/billing/catalogue.ts`) + adapter dans le MÊME commit les tests listés au § 6.3 de GRILLE-UNIQUE-1 ; puis **migration à décider** `migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql` (empreinte **`934e55fe`**) ; puis **juste après** redéployer `copilot-chat` + site | base, copilot-chat, site | packs, M07 « Maquette 3D et volumétrie » (mention professionnel), M14 + M15 ensemble | GRILLE-UNIQUE-1, D-GU-3 |
| ~~13 (PI-4)~~ | ~~`20261210120000_offre_grille_2026_12_d.sql`~~ — **REMPLACÉE par le n° 13, NE PAS APPLIQUER** ; `GRILLE_2026_12_D_ACTIVE` reste `false` | — | — | OFFRE-GRILLE-1 |
| 14 | `COPILOT_MISSION_M07=actif` **et** `COPILOT_M07_LIVRABLES_ACHETES=actif` — après 1, 2, 12, 13 | copilot-chat | M07 vendu ; sorties du moteur filtrées selon les modules achetés | MISSION-M07-1, M07-FILTRAGE-1 |
| 15 | `COPILOT_SECOND_BILAN_PRIX_M13=actif` — avec 14 (et 10) | copilot-chat (exécutant M07) | second bilan au prix de M13 + recalcul unique à la livraison de M13 (date en heure de Paris) | BILAN-SECOND-PRIX-1, SECOND-BILAN-RECALC-1 |
| 16 | **Migration à décider** `migrations_a_decider/20261210160000_film_mission_studio_jobs_idempotence.sql` (couvre aussi les images, clé `mission:<clé>:M14`) | base | idempotence des dépôts film + images | FILM-MISSION-1 |
| 17 | `COPILOT_MISSION_FILM=actif` — après 14 et 16 | copilot-chat | M15 + scénario + version de l'Atelier choisie au devis | FILM-MISSION-1, FILM-L5-1, FILM-PONT-ATELIER-1 |
| 18 | Site : `MISSION_FILM_SITE_ACTIF`, `FILM_4K_SITE_ACTIF` → `true` + redéploiement ; worker `WORKER_VIDEO_4K=1` | site, worker | film dans le rapport | FILM-L5-1 |
| 19 | **Migration à décider** `migrations_a_decider/20261211120100_images_mission_reglement_par_vue.sql` (**renommée**, ex-`20261211120000_…`) ; retour : `drop function if exists public.mission_module_terminer_vues(uuid, integer, uuid[], text);` | base | débit par vue livrée | IMAGES-MISSION-1 (D-IM-2) |
| 20 | `COPILOT_MISSION_IMAGES=actif` — après 14, 16, 19 (et 13 pour vendre M14 avec M15) | copilot-chat | M14 par vue, version de l'Atelier commune avec M15 | IMAGES-MISSION-1, D-FPA-3 |
| 21 | Site : `MISSION_IMAGES_SITE_ACTIF` → `true` + redéploiement | site | images dans le rapport | IMAGES-MISSION-1 |

Fonctions **non** à redéployer : `agent-proactif-v1`, `relire-plan-v1` (n'importent de `catalogue.ts` que des constantes
inchangées) ; `import-plans-v1` (n'utilise de `fileMoteur.ts` que des fonctions inchangées).
Secrets nouveaux depuis PI-4 : `COPILOT_M07_LIVRABLES_ACHETES`, `COPILOT_MISSION_IMAGES` (aucun autre).

## 9. Décisions restantes (Albé)

Nouvelles :
- **D-PI5-2 — version de l'Atelier pour M14 quand le film est éteint** : brancher aussi la source `listerVersionsAtelier`
  dans `avecMissionImages` (recommandé : un seul choix de version quel que soit l'interrupteur) ou garder la règle d'avant.
- **D-PI5-3 — mention « professionnel » sur M14 et M15** : `false` dans 2026-12-b et dans h (rendus non contractuels,
  légende « Rendu du projet — non contractuel ») ; les passer à `true` changerait encore l'empreinte de h.
- **D-PI5-4 — recalcul du second bilan dans le chat** (limite 3) : exposer `recalculer` dans l'enveloppe de
  `avecMissionDeFond` (une ligne, seulement interrupteur allumé, éteint inchangé) — recommandé.
Reprises : D-IM-2 (migration des images), D-IM-5 (plus de 6 vues), D-FPA-1, D-FPA-2, D-FPA-4 (pont M07 → Atelier),
D-MF-2 à D-MF-5 (D-MF-1 réglé par le libellé de h), D-SBR-1 à D-SBR-3, D-BSP-1 à D-BSP-3, D-GU-5, D-GU-6, D-OG-4 (Stripe),
D-L5-2 à D-L5-5, D-PI4-3, D-A, D-F1, D-F3, D-US1-1 à 3, URBA-RNU-1 ; rouges préexistants `lecture-reponses` 7,
`securite-p0-bilan` 7.

## 10. Vérifier sous Windows (PowerShell)

Worktree `C:\Users\maigr\Dev\_wt-pi5`, jonction `node_modules`, puis retrait. Le dossier principal reste sur `main`.

```powershell
$env:GIT_PAGER = "cat"
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -14 parcours-integration-5
git diff --stat parcours-integration-4 parcours-integration-5
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-pi5 parcours-integration-5
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-pi5\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-pi5
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")

# 1) Éteint = PI-3, nouveaux tests, décisions, billing, mission, goldens, taille — attendu : fail 0 partout
$L = @(
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/m07Filtrage.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/urba-suite-1.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts",
  "supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts",
  "supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts",
  "supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts",
  "supabase/functions/_shared/billing/grille-images.test.ts",
  "supabase/functions/_shared/mission-file/imagesMission.test.ts",
  "supabase/functions/_shared/rendu/tests/fileStudioServeurImages.test.ts",
  "supabase/functions/copilot-chat/agent/mission-images.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-h.test.ts",
  "supabase/functions/copilot-chat/agent/pi5-version-atelier-images.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-b.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-d.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/_shared/billing/integration14-packs.test.ts",
  "supabase/functions/_shared/billing/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-mission-1.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts",
  "supabase/functions/copilot-chat/allegement-deploiement.test.ts"
)
foreach ($t in $L) { Write-Host "== $t"; node @T --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 2) Urbanisme (110 attendus) et gpu-parcelle-v1 (4 attendus)
node @T --test (Get-ChildItem supabase/functions/_shared/urbanisme/*.test.ts).FullName 2>&1 | Select-String -Pattern "^# (pass|fail)"
node @T --test supabase/functions/gpu-parcelle-v1/logique.test.ts supabase/functions/gpu-parcelle-v1/logique-urba3.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"

# 3) Site (attendu fail 0)
$F = @(
  "src/spaces/copilot/rendu/filmL51Front.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "src/spaces/copilot/rendu/filmPontAtelierFront.test.ts",
  "src/spaces/copilot/rendu/imagesMissionFront.test.ts",
  "src/spaces/copilot/rendu/pi5VersionImagesFront.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts",
  "src/lib/billing/grilleValidee.test.ts",
  "src/lib/billing/grilleCatalogue.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 4) tsc strict (attendu : aucune ligne) et ESLint (attendu : 2 problèmes déjà connus, PanneauMissions.tsx l. 71 et 134)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
$E = git diff --name-only parcours-integration-4 parcours-integration-5 -- src | Where-Object { $_ -match '\.(ts|tsx)$' }
node node_modules/eslint/bin/eslint.js $E

# 5) Banc parcours-banc-5 contre cette branche (fichiers du banc NON versionnés ici)
#    Attendu (v5) 45 / 65,45 et 22 / 28,24 ; (v4) 46 / 65,45 et 26 / 28,91 ; tests 19 / 19
git restore --source parcours-banc-5 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
node @T scripts/parcours/banc.ts --jeu reference --grille v4
node @T scripts/parcours/banc.ts --jeu elargi --grille v4
$env:COPILOT_SECOND_BILAN_PRIX_M13 = "actif"; $env:COPILOT_VARIANTES_PROGRAMME = "actif"; $env:COPILOT_URBA_RNU = "actif"
$env:COPILOT_M07_LIVRABLES_ACHETES = "actif"; $env:COPILOT_MISSION_IMAGES = "actif"
node @T scripts/parcours/banc.ts --jeu reference --mode allumes
node @T scripts/parcours/banc.ts --jeu elargi --mode allumes
Remove-Item Env:COPILOT_SECOND_BILAN_PRIX_M13, Env:COPILOT_VARIANTES_PROGRAMME, Env:COPILOT_URBA_RNU, Env:COPILOT_M07_LIVRABLES_ACHETES, Env:COPILOT_MISSION_IMAGES
$env:BANC_BRANCHE = "parcours-integration-3"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
$env:BANC_BRANCHE = "parcours-integration-5"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE

# 6) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-pi5\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-pi5
git worktree prune
```
`--force` : fichiers du banc restaurés depuis `parcours-banc-5`, non suivis dans cette branche.

## 11. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt mimmoza-front-v2 ; Supabase Edge Functions en Deno, site Vite/React).
Branche parcours-integration-5 (NON poussée), créée depuis parcours-integration-4 (e9f0160a). Tout est derrière des
interrupteurs ÉTEINTS ; rien déployé, aucune migration appliquée, aucun prix actif changé (grille active 2026-12-b,
empreinte 99a1fa79).

FUSIONS (--no-ff, dans l'ordre) :
  406e2fd4 second-bilan-recalc-1 (469b0df1) : second bilan de M07 recalculé une fois quand M13 est livré après M07
           (tranche.ts ExecuteurLong.recalculer, point.ts marque recalcul), COPILOT_SECOND_BILAN_PRIX_M13.
  979c5d79 m07-filtrage-1 (417fc862) : sorties du moteur filtrées selon M08/M09/M12b achetés (livrablesM07.ts),
           COPILOT_M07_LIVRABLES_ACHETES ; fixture m07-filtrage-1/eteint-avant.json.
  6fff5ec5 film-pont-atelier-1 (cbd1031d) : version de l'Atelier 3D choisie au devis pour M15 (versionsAtelier.ts,
           portStudioServeur.versionEnregistree), derrière COPILOT_MISSION_FILM.
  99e533a0 images-mission-1 (67afee1c) : M14 par vue en mission de fond (imagesMission.ts, mission-images.ts, grille
           candidate 2026-12-g), COPILOT_MISSION_IMAGES + MISSION_IMAGES_SITE_ACTIF ; 7 conflits (tranche.ts,
           mission-fond.ts, index.ts, blocs.ts, configurateur.ts, mission-carte.ts, ConfigurateurMission.tsx) résolus en
           gardant les deux côtés.
  cad3eae7 grille-unique-1 (a3f1fc4c) : grille unique 2026-12-h INACTIVE (GRILLE_2026_12_H_ACTIVE = false) ; raccord :
           grille-images.ts figée sur PACKS_MISSION_2026_12_B ; mission-carte.ts « unique ? unique : … » en tête, M14
           impossible dans h seulement si !reel.images, avecVuesImages / avecVersionsAtelier acceptent la version de h ;
           migration des images renommée 20261211120100_images_mission_reglement_par_vue.sql (même horodatage que celle
           de h).

DÉCISIONS D'ALBÉ APPLIQUÉES (commits « DÉCISION ALBÉ 11/12 : … ») :
  D-L5-1  mission-film.test.ts l. 65 / 88 → 6/6.
  D-PI4-2 allegement-deploiement n° 4 : copie allégée < copie sans allègement (TAILLE-1 seul) + plafond 4 000 000.
  D-SBR-4 dateRecalcul en heure de Paris (Intl, Europe/Paris) : « 10/12/2026 à 15:02 (heure de Paris) ».
  D-FPA-3 une version de l'Atelier pour M14 et M15 : ChoixImages.versionN, lireChoixImages lit version_n, enfiler →
          versionEnregistree(conceptionId, n) (sinon règle d'avant), choisirVersionAtelier à la validation de M14,
          versionAtelierRequise ['M14','M15'] ; textes « à rendre en images » dans le configurateur si M15 non coché.
  D-IM-4  VUE_IMAGES_PAR_DEFAUT = 'trois_quarts_gauche' (seule).
  D-GU-3  mention professionnel = true sur M07 dans 2026-12-h ; empreinte h 55c054db → 934e55fe ; bloc SQL de la
          migration 20261211120000_grille_unique_2026_12_h.sql régénéré (non appliquée).
  D-IM-1, goldens : rien à changer.

TESTS — tout éteint = PI-3 (3 eteint-avant.json à l'octet). Serveur complet 188 fichiers : 1 266 tests, 1 246 pass,
12 fail = les 12 préexistants (10 SQL pglite absent, lecture-reponses 7, securite-p0-bilan 7), 8 sautés. mission-film 6/6,
allegement 4/4, taille 5/5 (3 690 092 octets < 4 000 000). Nouveaux : pi5-version-atelier-images 6/6,
pi5VersionImagesFront 2/2 + tous ceux des branches verts. Urbanisme 110/110, gpu 4/4, site 99 pass 0 fail (+2). Goldens
17/11/11. tsc --strict 0 erreur (hors TS7016 préexistant d'un import .mjs) ; ESLint : 2 problèmes déjà connus.
Banc parcours-banc-5 : identique à PI-3/PI-4 (45 / 65,45 ; 22 / 28,24 ; v4 46 / 65,45 ; 26 / 28,91 ; 19/19).

MISE EN SERVICE (journal § 8) : … 13 grille h (ligne d'activation + migration 20261211120000 + copilot-chat et site
juste après ; migration 2026-12-d REMPLACÉE, ne pas appliquer) ; 14 COPILOT_MISSION_M07 + COPILOT_M07_LIVRABLES_ACHETES ;
15 COPILOT_SECOND_BILAN_PRIX_M13 ; 16 migration 20261210160000 ; 17 COPILOT_MISSION_FILM ; 18 constantes film du site ;
19 migration 20261211120100 (images) ; 20 COPILOT_MISSION_IMAGES ; 21 MISSION_IMAGES_SITE_ACTIF.

RESTE (Albé) : D-PI5-2 (versions de l'Atelier pour M14 quand le film est éteint), D-PI5-3 (mention professionnel M14/M15,
false aujourd'hui), D-PI5-4 (exposer `recalculer` dans l'enveloppe M07 du chat, mission-fond.ts) ; D-IM-2, D-IM-5,
D-FPA-1/2/4, D-MF-2..5, D-SBR-1..3, D-BSP-1..3, D-GU-5, D-GU-6, D-OG-4, D-L5-2..5, D-PI4-3.
```
