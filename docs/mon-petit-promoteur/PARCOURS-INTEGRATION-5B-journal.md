# PARCOURS-INTEGRATION-5B — journal (11/12/2026)

Agent PARCOURS-INTEGRATION-5B. Branche **`parcours-integration-5b`**, créée depuis **`parcours-integration-5`**
(`d209c087`). C'est une PROPOSITION : pas de push, aucun déploiement, aucune migration appliquée, aucune dépense, aucun
appel à l'API Anthropic, au chat de production ni à la base, aucun outil MCP Supabase, aucun prix changé, aucune grille
activée (grille active 2026-12-b, empreinte `99a1fa79`, inchangée ; 2026-12-h toujours INACTIVE), aucune donnée inventée
(identifiants des nouveaux tests = données d'ESSAI nommées comme telles ; prix saisi 5 200 € HT = valeur SIMULÉE déjà
utilisée par `parcours-mission-1.test.ts`). Dossier principal du site laissé sur `main`. Travail fait dans un clone
`--shared` sparse de la VM (`/tmp/pi5b`, supprimé à la fin), branche renvoyée par `git fetch` dans le dépôt monté.

Trois points signalés par le journal PARCOURS-INTEGRATION-5 (§ 7 limites 2 et 3, § 9) : D-GU-3 étendu (décision d'Albé),
D-PI5-4 et D-PI5-2. Hormis D-GU-3 (commit « DÉCISION ALBÉ 11/12 : D-GU-3 partout »), **aucune assertion existante
modifiée** et **aucun golden régénéré**.

## 1. Commits

| # | Commit | Contenu |
|---|---|---|
| 1 | `6408a954` | DÉCISION ALBÉ 11/12 : **D-GU-3 partout** (grille 2026-12-h, migration h régénérée, test h mis à jour) |
| 2 | `bee058cc` | **D-PI5-4** : `recalculer` dans l'enveloppe M07 du chat + `pi5b-recalcul-chat.test.ts` (3/3) |
| 3 | `f62b4c36` | **D-PI5-2** : versions de l'Atelier branchées dès que M14 ou M15 est vendable + `pi5b-versions-m14.test.ts` (7/7) |
| 4 | (ce commit) | ce journal |

## 2. D-GU-3 étendu — « laisser PARTOUT à valider par un professionnel pour se couvrir » (Albé, 11/12, 9 h 55)

Modules de 2026-12-b qui portaient déjà la mention (gardée dans h) : M03, M06, M08, M09, M10, M11, M12a, M12b, M17, M19.
Modules qui ne la portaient pas et la reçoivent dans **2026-12-h** (11 modules) :

| Module | Libellé | Résultat livré |
|---|---|---|
| M01 | Identification foncière et cadastre | lecture cadastrale, surface, références |
| M02 | Lecture du plan déposé | lecture d'un plan (bientôt) |
| M04 | Risques | lecture des risques (Géorisques) |
| M05 | Étude de marché | prix et références DVF |
| M07 | Maquette 3D et volumétrie | (déjà fait par PI-5) |
| M13 | Bilan promoteur | bilan chiffré, charge foncière |
| M13b | Trésorerie et TRI | calcul financier (bientôt) |
| **M14** | Perspective photoréaliste | rendu (demandé explicitement) |
| **M15** | Film 60 s | rendu (demandé explicitement) |
| M16 | Visite virtuelle 360° | rendu (bientôt) |
| M18 | Brochure commerciale (hors images) | document chiffré tiré du programme |

Après h, **les 22 modules** portent la mention. M16 et M18 sont les cas limites (rendu / document commercial) : je les ai
inclus pour suivre « partout » ; les retirer = retirer leur code de `MENTION_PROFESSIONNEL_AJOUTEE_H` **avant**
publication (nouvelle empreinte, bloc SQL à régénérer, test 4 à ajuster).

`supabase/functions/_shared/billing/grille-2026-12-h.ts`

AVANT
```ts
/** Applique 2026-12-h aux modules de 2026-12-b (idempotent ; aucun prix, aucune dépendance ne change). */
export function modulesGrilleH(base: readonly ModuleMission[], options: OptionsGrilleH = OPTIONS_GRILLE_H): ModuleMission[] {
  return base.map((m) => {
    // DÉCISION ALBÉ 11/12 (D-GU-3) : …
    if (m.code === 'M07') return { ...m, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const, mentionProfessionnel: true };
    if (m.code === 'M15') return { ...m, statutOffre: 'disponible' as const };
    if (m.code === 'M14' && options.ouvrirM14) return { ...m, statutOffre: 'disponible' as const };
    return m;
  });
}
```
APRÈS
```ts
export const MENTION_PROFESSIONNEL_AJOUTEE_H: readonly string[] = [
  'M01', 'M02', 'M04', 'M05', 'M07', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M18',
];

/** Applique 2026-12-h aux modules de 2026-12-b (idempotent ; aucun prix, aucune dépendance ne change). */
export function modulesGrilleH(base: readonly ModuleMission[], options: OptionsGrilleH = OPTIONS_GRILLE_H): ModuleMission[] {
  return base.map((m) => {
    // DÉCISION ALBÉ 11/12 (D-GU-3) : la mention « à valider par un professionnel » est mise PARTOUT …
    const n = MENTION_PROFESSIONNEL_AJOUTEE_H.includes(m.code) ? { ...m, mentionProfessionnel: true } : m;
    if (m.code === 'M07') return { ...n, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const };
    if (m.code === 'M15') return { ...n, statutOffre: 'disponible' as const };
    if (m.code === 'M14' && options.ouvrirM14) return { ...n, statutOffre: 'disponible' as const };
    return n;
  });
}
```
(+ en-tête du fichier : « (false) gardée » → « (false) remplacée par true — D-GU-3 étendue ».)

**Empreinte de 2026-12-h : `934e55fe` → `dee883f6`.**

`supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql` (NON appliquée) : bloc entre
`-- >>> CATALOGUE GÉNÉRÉ` et `-- <<< FIN DU CATALOGUE GÉNÉRÉ` régénéré par `catalogueEnSql(grilleH())` (11 lignes de module :
`"mention_professionnel":false` → `true`) ; empreinte remplacée aux 4 endroits (commentaire l. 15, `values ('2026-12-h',
'dee883f6', 0.1)`, contrôle `is distinct from 'dee883f6'` et son message) ; une ligne de commentaire ajoutée dans
« Changements par rapport à 2026-12-b » :
```sql
--   · mention « à valider par un professionnel » sur TOUS les modules (D-GU-3, décision d'Albé du 11/12 à 9 h 55 :
--     « partout ») : M01, M02, M04, M05, M07, M13, M13b, M14, M15, M16, M18 passent de false à true ;
```
Le retour arrière (`…_rollback.sql`) ne cite pas d'empreinte : inchangé.

`supabase/functions/_shared/billing/grille-2026-12-h.test.ts` (commit « DÉCISION ALBÉ 11/12 : D-GU-3 partout »)
```ts
// AVANT
const EMPREINTE_H = '934e55fe'; // … (mention « professionnel » sur M07)
assert.deepEqual(changes, ['M07', 'M14', 'M15']);
//   M07/M14/M15 : seul le statut change (et la mention pour M07) ; M14/M15 : mention de 2026-12-b gardée ; autres : identiques
assert.deepEqual({ ...m14, statutOffre: 'bientot' }, MODULES_MISSION_2026_12_B.find((m) => m.code === 'M14'));
// APRÈS
const EMPREINTE_H = 'dee883f6'; // … 55c054db → 934e55fe (M07) → dee883f6 (mention « professionnel » partout)
assert.deepEqual(MENTION_PROFESSIONNEL_AJOUTEE_H, ['M01', 'M02', 'M04', 'M05', 'M07', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M18']);
assert.deepEqual(changes, ['M01', 'M02', 'M04', 'M05', 'M07', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M18']);
assert.deepEqual(b.modules.filter((m) => !m.mentionProfessionnel).map((m) => m.code), [...MENTION_PROFESSIONNEL_AJOUTEE_H]);
//   chaque module : mentionProfessionnel === true ; M07/M14/M15 : seuls statut et mention changent ;
//   les 8 autres ajoutés : seule la mention change ; les autres : identiques à 2026-12-b
assert.equal(m14.mentionProfessionnel, true, 'D-GU-3');
assert.deepEqual({ ...m14, statutOffre: 'bientot', mentionProfessionnel: false }, MODULES_MISSION_2026_12_B.find((m) => m.code === 'M14'));
```
Tout le reste du test est inchangé (prix, packs, devis c / f figés, activation simulée, bloc SQL à l'octet) : **12/12**.
Grilles **c** (`08e6c3cc`), **f** (`0dbc9c63`), **g** (`b64a6d32`) et **b** active (`99a1fa79`) : non touchées, empreintes
vérifiées par ce même test.

## 3. D-PI5-4 — second bilan recalculé aussi lors d'une reprise dans le chat

`supabase/functions/copilot-chat/agent/mission-fond.ts` (`avecMissionDeFond`)

AVANT
```ts
import { MODULE_DOSSIER_PROJET, RETENIR_BILAN, executeurDossierProjet, moteurDossierActif } from '../../_shared/mission-file/dossierMoteur.ts';
…
    return { [MODULE_DOSSIER_PROJET]: { enfiler: (c, k) => vrai().enfiler(c, k), lire: (t) => vrai().lire(t), finaliser: (r, c) => vrai().finaliser(r, c) }, ...(film ?? {}) };
```
APRÈS
```ts
import { MODULE_DOSSIER_PROJET, RETENIR_BILAN, executeurDossierProjet, moteurDossierActif, secondBilanPrixM13Actif } from '../../_shared/mission-file/dossierMoteur.ts';
…
    // PARCOURS-INTEGRATION-5B (D-PI5-4) : `recalculer` (SECOND-BILAN-RECALC-1) passe aussi dans l'enveloppe du chat …
    return { [MODULE_DOSSIER_PROJET]: { enfiler: (c, k) => vrai().enfiler(c, k), lire: (t) => vrai().lire(t), finaliser: (r, c) => vrai().finaliser(r, c), ...(secondBilanPrixM13Actif(o.lire) ? { recalculer: (r: Parameters<NonNullable<ExecuteurLong['recalculer']>>[0]) => vrai().recalculer?.(r) ?? Promise.resolve(null) } : {}) }, ...(film ?? {}) };
```
Pourquoi la condition : l'enveloppe est paresseuse (l'exécutant n'est construit qu'au premier appel) ; `tranche.ts` ne
cherche que la présence de `recalculer`. La clé n'est donc posée que si `COPILOT_SECOND_BILAN_PRIX_M13=actif`, la condition
même sous laquelle `executeurDossierProjet` expose `recalculer` (`dossierMoteur.ts` l. 246). Éteint : enveloppe d'avant à
l'identique. Le filtrage de M07-FILTRAGE-1 (`livrablesM07Filtres`) enveloppe déjà `recalculer` : il s'applique aussi.

Nouveau test `supabase/functions/copilot-chat/agent/pi5b-recalcul-chat.test.ts` (**3/3**) — même chaîne que
`secondBilanRecalc.test.ts` (Ascain AP0350, sorties figées, moteur SIMULÉ), tranche 1 = lancement (M07 déposé, M13 en
question), **tranche 2 = `deps.reel.fond.reprendre` du chat** (exécutant M07 construit par `avecMissionDeFond`, point
dans la table fictive `agent_missions`) :
1. allumé : M07 finalisé avant M13 (refus d'avant), puis `recalcul = { le: 2026-12-11T14:02Z, declencheur: 'M13' }`,
   2 émissions de M07, titre « Second bilan (recalculé) … », « Recalculé le 11/12/2026 à 15:02 (heure de Paris) … aucun
   nouveau débit », une ligne de journal ;
2. éteint : pas de `recalculer`, aucune marque, une seule émission ;
3. forme de la ligne de l'enveloppe.
**Sans le correctif** (fichier d'avant remis le temps d'un essai) : tests 1 et 3 **rouges**, 2 vert — le test prouve bien
le défaut.

## 4. D-PI5-2 — versions de l'Atelier branchées dès que M14 ou M15 est vendable (suit D-FPA-3)

Règle appliquée :
- **une source, une lecture** par appel : celle du film si `COPILOT_MISSION_FILM` l'a branchée (calcul d'avant), sinon
  celle des images (`COPILOT_MISSION_IMAGES`) ; aucune → `undefined`, calcul d'avant ;
- **M14 seul (film éteint)** : versions proposées au devis (grille 2026-12-g), choix **obligatoire** à la validation (règle
  D-FPA-3 d'avant, désormais atteinte) ; **aucune version** (ou lecture en erreur) → M14 « impossible ici » avec
  `RAISON_SANS_VERSION_ATELIER` (ou `RAISON_VERSIONS_ILLISIBLES`) et **la consigne Atelier** sous M14 ; une validation qui
  porte M14 est refusée AVANT réservation (« enregistrer d'abord une version dans l'Atelier 3D ») ;
- **M15 seul** : identique à l'octet (sorties comparées au câblage d'avant) ;
- **M14 + M15** : source du film lue une fois (celle des images jamais appelée), même liste, même version posée dans
  `film_scenario` et `images_vues` ; grille h inactive → le film garde la priorité (limite connue de PI-5, § 7.4).
  Aucune version : M15 « impossible ici » (d'avant) ; M14 aussi (source des images branchée) ;
- **M14 et M15 éteints** : `avecMissionImages` / `avecMissionFilm` rendent le MÊME objet, source jamais lue ; les 3
  `eteint-avant.json` passent à l'octet.

`supabase/functions/copilot-chat/index.ts`

AVANT
```ts
    versions: () => listerVersionsAtelier(getAdmin(), auth?.userId ?? null, /* conversation_id */),
  }), (k) => Deno.env.get(k))) as ToolResult;
```
APRÈS
```ts
    versions: () => listerVersionsAtelier(getAdmin(), auth?.userId ?? null, /* conversation_id */),
  }), (k) => Deno.env.get(k), {
    // PARCOURS-INTEGRATION-5B (D-PI5-2, D-FPA-3) : MÊME source branchée aussi par les images (derrière COPILOT_MISSION_IMAGES) …
    versions: () => listerVersionsAtelier(getAdmin(), auth?.userId ?? null, /* conversation_id */),
  })) as ToolResult;
```

`supabase/functions/copilot-chat/agent/mission-images.ts`

AVANT
```ts
export function avecMissionImages(deps: DependancesMissionCarte, lire: (k: string) => string | undefined): DependancesMissionCarte {
  …
      images: { raisonImpossible: raisonImagesImpossible(lire, { fond: !!reel.fond }), vues, vuesDefaut: vuesDefautImages(vues) },
```
APRÈS
```ts
import type { VersionAtelier } from '../../_shared/mission-file/versionsAtelier.ts';
export function avecMissionImages(
  deps: DependancesMissionCarte, lire: (k: string) => string | undefined,
  o: { readonly versions?: () => Promise<readonly VersionAtelier[]> } = {},
): DependancesMissionCarte {
  …
      images: {
        raisonImpossible: raisonImagesImpossible(lire, { fond: !!reel.fond }), vues, vuesDefaut: vuesDefautImages(vues),
        ...(o.versions ? { versions: o.versions } : {}),
      },
```

`supabase/functions/copilot-chat/agent/mission-carte.ts`

AVANT
```ts
  readonly images?: { readonly raisonImpossible: string | null; readonly vues: readonly VueImageDevis[]; readonly vuesDefaut: readonly string[] };
…
  const versionsFilm: readonly VersionAtelier[] | null | undefined = reel.film?.versions ? await reel.film.versions().catch(() => null) : undefined;
  const raisonVersions = …;
  …
    ...(reel.film?.raisonImpossible ? [{ code: CODE_M15, raison: reel.film.raisonImpossible }] : raisonVersions ? [{ code: CODE_M15, raison: raisonVersions }] : []),
  …
    ...(reel.images?.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }] : []),          // impossiblesImages
  …
    ...(!reel.images ? [{ code: CODE_M14, raison: 'perspectives non ouvertes sur ce serveur' }]
      : reel.images.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }] : []),         // impossiblesUnique
```
APRÈS
```ts
  readonly images?: {
    readonly raisonImpossible: string | null; readonly vues: readonly VueImageDevis[]; readonly vuesDefaut: readonly string[];
    readonly versions?: () => Promise<readonly VersionAtelier[]>;   // D-PI5-2
  };
…
  const sourceVersions = reel.film?.versions ?? reel.images?.versions;
  const versionsFilm: readonly VersionAtelier[] | null | undefined = sourceVersions ? await sourceVersions().catch(() => null) : undefined;
  const raisonVersions = …;                                                       // inchangé
  const raisonVersionsImages = reel.images?.versions && !reel.images.raisonImpossible ? raisonVersions : null;
  …
    ...(reel.film?.raisonImpossible ? [{ code: CODE_M15, raison: reel.film.raisonImpossible }] : reel.film && raisonVersions ? [{ code: CODE_M15, raison: raisonVersions }] : []),
  …
    ...(reel.images?.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }] : raisonVersionsImages ? [{ code: CODE_M14, raison: raisonVersionsImages }] : []),
  …
    ...(!reel.images ? [{ code: CODE_M14, raison: 'perspectives non ouvertes sur ce serveur' }]
      : reel.images.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }]
      : raisonVersionsImages ? [{ code: CODE_M14, raison: raisonVersionsImages }] : []),
```
(`reel.film && raisonVersions` : avant, `raisonVersions` ne pouvait être non nul que si `reel.film.versions` existait ;
la garde garde ce sens maintenant que la source peut venir des images.)
Validation, nouveau refus placé juste après celui du film (AVANT : rien) :
```ts
    if (raisonVersionsImages && validation.selection.includes(CODE_M14)) {
      const raison = `Les images (M14) sont impossibles ici : ${raisonVersionsImages}.`;
      const bloc = await nouveau('Nouveau devis');
      return { status: 'error', source: SOURCE_REEL, message: `${raison} Rien n’est lancé ni débité. Un nouveau configurateur est affiché (sans les images) : dis à l’utilisateur d’enregistrer d’abord une version dans l’Atelier 3D.`, data: { …, refus: raison, … } };
    }
```

`supabase/functions/_shared/mission-carte/configurateur.ts` (partagé avec le site : consigne sous le module)

AVANT
```ts
  return code === CODE_M15 && raison === RAISON_SANS_VERSION_ATELIER ? CONSIGNE_ATELIER_FILM : null;
```
APRÈS
```ts
  return MODULES_VERSION_ATELIER.includes(code) && raison === RAISON_SANS_VERSION_ATELIER ? CONSIGNE_ATELIER_FILM : null;
```
(`MODULES_VERSION_ATELIER = ['M14', 'M15']`, D-FPA-3 ; le texte de la consigne ne nomme pas le film.)

Nouveau test `supabase/functions/copilot-chat/agent/pi5b-versions-m14.test.ts` (**7/7**), câblage identique à index.ts :
M14 seul — versions proposées + consigne « à rendre » + une lecture (témoin : câblage d'avant = aucune version) ; choix
obligatoire posé dans `images_vues`, non choisi / inconnu → refus sans lancement ; aucune version → M14 « impossible ici »
+ consigne Atelier + validation refusée, lecture en erreur → « illisibles » ; M15 seul — sorties et lancements identiques
au câblage d'avant (versions, liste vide, erreur ; devis et deux validations) ; M14 + M15 — une lecture, mêmes sorties
qu'avant quand il y a des versions, même version posée pour le film et les images, aucune version → M14 et M15
impossibles ; éteints — mêmes objets, source jamais lue.

## 5. Tests (VM Linux, Node 22.23.5, copie `/tmp`, aucun appel réseau ni modèle)

Serveur : `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <f>` ;
site : `ESBUILD_MODULE=<esbuild 0.28.2 Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

| Contrôle | Résultat |
|---|---|
| `filmMissionEteint` / `imagesMissionEteint` / `m07Filtrage` / `mission-m06-1` (les 3 `eteint-avant.json`, non modifiés : `git diff d209c087` vide) | **2/2, 3/3, 10/10, 11/11** à l'octet |
| `urba-suite-1` / `parcours-integration-3` | 5/5 ; 4/4 |
| **Nouveaux** `pi5b-recalcul-chat` / `pi5b-versions-m14` | **3/3** ; **7/7** |
| **`mission-film`** | **6/6** |
| **`grille-2026-12-h`** | **12/12** (empreinte `dee883f6`, bloc SQL à l'octet) |
| `pi5-version-atelier-images` / `film-pont-atelier-1` / `mission-images` / `film-l5-1` | 6/6 ; 8/8 ; 7/7 ; 10/10 |
| `secondBilanRecalc` / `bilanSecondPrix` / `imagesMission` / `fileStudioServeurImages` / `filmMission` / `tranche` | 6 ; 6 ; 11 ; 4 ; 11 ; 6 — fail 0 |
| billing : `catalogue-table` / `grille-2026-12-b` / `-d` / `grille-m07` / `grille-film` / `grille-images` / `integration14-packs` / `mission` | 10 ; 7 (+4 sautés) ; 10 ; 3 ; 2 ; 2 ; 3 ; 21 — fail 0 |
| mission : `agent/mission` / `mission-fond` / `mission-m07` / `parcours-mission-1` | 48 ; 6 ; 5 ; 14 — fail 0 |
| goldens `registre-golden` / `mission-carte-golden` / `urbanisme-golden` (aucun régénéré) | 17 ; 11 ; 11 |
| **`allegement-deploiement`** | **4/4** (copie allégée 3 691 553 < sans allègement 4 638 776 ; < 4 000 000) |
| **`taille-deploiement`** | **5/5** : copie 3 691 553 octets (264 fichiers ; sources 6 466 680, 284 fichiers), marge 308 447 (PI-5 : 3 690 092) |
| Serveur complet (190 fichiers, mêmes dossiers que PI-5) | **1 276 tests, 1 256 réussis, 12 échecs, 8 sautés** ; les 12 = **exactement les préexistants** (10 SQL `pglite` absent : `conception-c9` 1, `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b-sql`, `vis19-temoins-sql` ; `lecture-reponses` 7 et `securite-p0-bilan` 7 « expected 3, actual 4 », sorties identiques octet pour octet sur `d209c087`) ; +10 = les nouveaux |
| Urbanisme (20 fichiers) / `gpu-parcelle-v1` | 110/110 ; 4/4 |
| Site (16 fichiers : `filmL51Front` 7, `configM07Front1` 6, `filmPontAtelierFront` 3, `imagesMissionFront` 5, `pi5VersionImagesFront` 2, `parcoursAffichage1` 7, `rendu` 19, `configurateur` 6, `configurateurPrix` 3, `suiviRenduChat` 11, `reponseMission` 3, `livrablesMission` 2, `agentLogique` 18, `journalMission` 2, `grilleValidee` 3, `grilleCatalogue` 4) | **101 réussis, 0 échec, 3 sautés** |
| tsc `--strict` `tsconfig.index.json` (index.ts et ses imports) | **0 erreur** |
| tsc ciblé (mêmes options ; index.ts + `pi5b-versions-m14`, `pi5b-recalcul-chat`, `pi5-version-atelier-images`, `film-pont-atelier-1`, `mission-fond`, `grille-2026-12-h`, `secondBilanRecalc` tests) | **0 erreur** |
| ESLint (configuration du dépôt, mêmes versions installées hors du montage) sur les 9 fichiers `.ts` touchés | 2 problèmes, **tous deux déjà présents sur `d209c087`** : `configurateur.ts` `no-irregular-whitespace` (l. 341 → 342), `index.ts` l. 93 `OUTIL_STUDIO_COMMANDER_DEF` inutilisé |

### Banc `parcours-banc-6` (a56da140) contre `parcours-integration-5b`

`scripts/parcours` et `tests/parcours` restaurés depuis `parcours-banc-6` dans la copie (NON versionnés ici, retirés après).

| Jeu / grille | Production | Interrupteurs allumés | Planchers PI-5 (banc-6) |
|---|---|---|---|
| référence, v5 | **45** | **66,95** | 45 / 66,95 |
| élargi, v5 | **22** | **27,58** | 22 / 27,58 |
| référence, v4 | **46** | **65,45** | — |
| élargi, v4 | **26** | **28,91** | — |

Par parcelle : identique à PI-5 (banc-6 § 3). Tests du banc : `BANC_BRANCHE=parcours-integration-5b` **19/19** (planchers
communs : la branche n'a pas d'entrée propre) ; **`BANC_BRANCHE=parcours-integration-5` 19/19** (planchers de PI-5 tenus
par le code de 5b). Le banc n'exerce ni M14/M15 (B10 = 1 par module) ni la reprise de M13 dans le chat.

## 6. Limites

1. **Aucun essai réel** : ni chat de production, ni base, ni worker ; images et film restent simulés.
2. **D-GU-3** : avec h active, chaque ligne du devis portera « à valider par un professionnel » (22 modules) ; la liste
   `mentions` du devis devient longue. M16 et M18 inclus par choix (« partout ») — à retirer avant publication si Albé le
   juge excessif. Le journal PARCOURS-INTEGRATION-5 cite encore `934e55fe` (et GRILLE-UNIQUE-1 `55c054db`) : historique.
3. **D-PI5-2, M14 + M15** : tant que h est inactive, une sélection M14 + M15 est chiffrée dans la grille du film (M14
   « bientôt ») — limite 4 de PI-5, inchangée. Le test « M14 + M15 » vérifie la source unique, la même version posée pour
   chaque module et l'identité avec le câblage d'avant ; la vente commune n'est testable qu'avec h active.
4. **D-PI5-2, changement de règle quand les deux interrupteurs sont allumés** : M14 sans aucune version enregistrée était
   vendu (règle d'avant : dernière version de la conception du pont) ; il est désormais « impossible ici » avec la consigne
   Atelier, comme M15 (une seule version, D-FPA-3). Aucun test existant ne couvrait ce cas (les tests de PI-5 ne branchent
   la source que par le film : comportement inchangé pour eux).
5. **D-PI5-4** : vérifié avec un port de facturation en mémoire et des tables fictives ; le port Supabase réel
   (`rattacher`) n'est pas rejoué.
6. Les fetch vers le dépôt monté laissent des fichiers `.git/objects/pack/pack-*.keep` (suppression interdite dans la VM) :
   non touchés.
7. Tests site lents (`rapportExport`, `vis16Plaquette`, `rendu/export/*`) et banc de fiabilité non relancés (aucun de leurs
   fichiers n'a changé).

## 7. Liste unique de mise en service — changements par rapport à PARCOURS-INTEGRATION-5 § 8

Seules deux lignes changent ; tout le reste (ordre, secrets, migrations) est celui de PI-5 § 8.

| # | Avant (PI-5) | Après (PI-5B) |
|---|---|---|
| 0 | Redéployer `copilot-chat`, `gpu-parcelle-v1`, `plu-reglement-v1`, `dvf-comparables-v1` + **site** depuis `parcours-integration-5` | idem depuis **`parcours-integration-5b`** (copilot-chat : index.ts, mission-carte.ts, mission-images.ts, mission-fond.ts ; site : `configurateur.ts` partagé, consigne sous M14) |
| 13 | … migration à décider `20261211120000_grille_unique_2026_12_h.sql` (empreinte **`934e55fe`**) … | … même fichier, empreinte **`dee883f6`** (mention « professionnel » sur tous les modules, D-GU-3) … |

Effets nouveaux, sans nouveau secret : n° 15 (`COPILOT_SECOND_BILAN_PRIX_M13`) recalcule désormais aussi le second bilan
dans une reprise faite dans le chat ; n° 20 (`COPILOT_MISSION_IMAGES`) branche à lui seul le choix de version de
l'Atelier pour M14 (M14 « impossible ici » sans version enregistrée), même film éteint.

## 8. Vérifier sous Windows (PowerShell)

Worktree `C:\Users\maigr\Dev\_wt-pi5b`, jonction `node_modules`, puis retrait. Le dossier principal reste sur `main`.

```powershell
$env:GIT_PAGER = "cat"
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -5 parcours-integration-5b
git diff --stat parcours-integration-5 parcours-integration-5b
git -c core.autocrlf=false worktree add --detach C:\Users\maigr\Dev\_wt-pi5b parcours-integration-5b
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\_wt-pi5b\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-pi5b
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")

# 1) Nouveaux tests, éteint à l'octet, décisions, billing, mission, goldens, taille — attendu : fail 0 partout
$L = @(
  "supabase/functions/copilot-chat/agent/pi5b-recalcul-chat.test.ts",
  "supabase/functions/copilot-chat/agent/pi5b-versions-m14.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-h.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/m07Filtrage.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m06-1.test.ts",
  "supabase/functions/copilot-chat/agent/urba-suite-1.test.ts",
  "supabase/functions/copilot-chat/agent/parcours-integration-3.test.ts",
  "supabase/functions/copilot-chat/agent/pi5-version-atelier-images.test.ts",
  "supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-images.test.ts",
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/_shared/mission-file/secondBilanRecalc.test.ts",
  "supabase/functions/_shared/mission-file/bilanSecondPrix.test.ts",
  "supabase/functions/_shared/mission-file/imagesMission.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/billing/catalogue-table.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-b.test.ts",
  "supabase/functions/_shared/billing/grille-2026-12-d.test.ts",
  "supabase/functions/_shared/billing/grille-m07.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/_shared/billing/grille-images.test.ts",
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

# 2) Site (attendu fail 0)
$F = @(
  "src/spaces/copilot/rendu/filmPontAtelierFront.test.ts",
  "src/spaces/copilot/rendu/imagesMissionFront.test.ts",
  "src/spaces/copilot/rendu/pi5VersionImagesFront.test.ts",
  "src/spaces/copilot/rendu/configurateur.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts",
  "src/lib/billing/grilleValidee.test.ts",
  "src/lib/billing/grilleCatalogue.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 3) tsc strict (attendu : aucune ligne) et ESLint (attendu : 2 problèmes déjà connus, configurateur.ts et index.ts l. 93)
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
$E = git diff --name-only parcours-integration-5 parcours-integration-5b | Where-Object { $_ -match '\.(ts|tsx)$' }
node node_modules/eslint/bin/eslint.js $E

# 4) Banc parcours-banc-6 contre cette branche (fichiers du banc NON versionnés ici)
#    Attendu (v5) 45 / 66,95 et 22 / 27,58 ; (v4) 46 / 65,45 et 26 / 28,91 ; tests 19 / 19 deux fois
git restore --source parcours-banc-6 --worktree -- scripts/parcours tests/parcours
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
node @T scripts/parcours/banc.ts --jeu reference --grille v4
node @T scripts/parcours/banc.ts --jeu elargi --grille v4
$env:BANC_BRANCHE = "parcours-integration-5b"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
$env:BANC_BRANCHE = "parcours-integration-5"; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE

# 5) Retrait : la jonction d'abord (rmdir ne supprime QUE le lien), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-pi5b\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-pi5b
git worktree prune
```
`--force` : fichiers du banc restaurés depuis `parcours-banc-6`, non suivis dans cette branche.

## 9. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt mimmoza-front-v2 ; Supabase Edge Functions en Deno, site Vite/React).
Branche parcours-integration-5b (NON poussée), créée depuis parcours-integration-5 (d209c087). Tout est derrière des
interrupteurs ÉTEINTS ; rien déployé, aucune migration appliquée, aucun prix changé, aucune grille activée (grille active
2026-12-b, empreinte 99a1fa79 ; grille unique 2026-12-h INACTIVE).

COMMITS :
  6408a954 DÉCISION ALBÉ 11/12 : D-GU-3 partout — _shared/billing/grille-2026-12-h.ts : nouvelle constante
           MENTION_PROFESSIONNEL_AJOUTEE_H = M01, M02, M04, M05, M07, M13, M13b, M14, M15, M16, M18 ; modulesGrilleH met
           mentionProfessionnel = true sur ces modules (tous les modules de h portent la mention). Empreinte h
           934e55fe → dee883f6. Migration à décider supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql :
           bloc régénéré par catalogueEnSql(grilleH()), empreinte remplacée (4 endroits), NON appliquée.
           grille-2026-12-h.test.ts : EMPREINTE_H, test 4 (modules changés, mention partout), test M14 — 12/12.
           Grilles b, c (08e6c3cc), f (0dbc9c63), g (b64a6d32) inchangées.
  bee058cc D-PI5-4 — copilot-chat/agent/mission-fond.ts (avecMissionDeFond) : l'enveloppe M07 du chat expose aussi
           `recalculer` (SECOND-BILAN-RECALC-1), seulement COPILOT_SECOND_BILAN_PRIX_M13=actif ; le second bilan est donc
           recalculé aussi lors d'une reprise dans le chat (réponse à la question de M13). Test
           copilot-chat/agent/pi5b-recalcul-chat.test.ts 3/3 (rouge sans le correctif).
  f62b4c36 D-PI5-2 (suit D-FPA-3) — index.ts passe la MÊME source listerVersionsAtelier à avecMissionImages (3e argument
           { versions }) ; ModeReelMissionCarte.images.versions ; mission-carte.ts : une source, une lecture
           (reel.film?.versions ?? reel.images?.versions) ; raisonVersionsImages → M14 « impossible ici »
           (RAISON_SANS_VERSION_ATELIER / RAISON_VERSIONS_ILLISIBLES) dans impossiblesImages et impossiblesUnique, refus
           de validation avant réservation ; garde `reel.film && raisonVersions` pour M15 ;
           _shared/mission-carte/configurateur.ts : consigneModuleImpossible donne CONSIGNE_ATELIER_FILM pour M14 et M15.
           M15 seul identique à l'octet, éteints = mêmes objets. Test copilot-chat/agent/pi5b-versions-m14.test.ts 7/7.

TESTS — 3 eteint-avant.json à l'octet (non modifiés). Serveur complet 190 fichiers : 1 276 tests, 1 256 pass, 12 fail =
les 12 préexistants (10 SQL pglite absent, lecture-reponses 7, securite-p0-bilan 7), 8 sautés. mission-film 6/6,
grille-2026-12-h 12/12, allegement 4/4, taille 5/5 (3 691 553 octets < 4 000 000). Goldens 17/11/11. Site 101 pass 0 fail.
tsc --strict 0 erreur ; ESLint : 2 problèmes déjà présents sur d209c087. Banc parcours-banc-6 : 45 / 66,95 ; 22 / 27,58 ;
v4 46 / 65,45 ; 26 / 28,91 ; tests 19/19 avec BANC_BRANCHE=parcours-integration-5b et =parcours-integration-5.

MISE EN SERVICE : liste de PARCOURS-INTEGRATION-5 § 8 inchangée sauf n° 0 (redéployer copilot-chat et site depuis
parcours-integration-5b) et n° 13 (migration h : empreinte dee883f6). Aucun nouveau secret.

LIMITES : M14 + M15 vendus ensemble seulement grille h active (sinon grille du film, M14 « bientôt ») ; avec les deux
interrupteurs, M14 sans version enregistrée devient « impossible ici » (avant : dernière version de la conception) ;
mention professionnelle sur M16 et M18 incluse par « partout » (à retirer avant publication si jugé excessif).
RESTE (Albé) : décisions reprises de PI-5 § 9 (D-IM-2, D-IM-5, D-FPA-1/2/4, D-MF-2..5, D-SBR-1..3, D-BSP-1..3, D-GU-5,
D-GU-6, D-OG-4, D-L5-2..5, D-PI4-3) ; D-PI5-2, D-PI5-3 (→ D-GU-3 partout) et D-PI5-4 réglés ici.
```
