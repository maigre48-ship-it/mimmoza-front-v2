# PARCOURS-BANC-7 — journal (11/12/2026)

Agent PARCOURS-BANC-7. Branche `parcours-banc-7`, créée depuis `parcours-banc-6` (a56da140). Fichiers touchés :
`scripts/parcours/`, `tests/parcours/`, une note de correction dans `PARCOURS-BANC-3-journal.md`, et ce journal. Pas de push,
aucun déploiement, aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la base, aucune donnée
inventée. Le dossier principal du site est resté sur `main`. Travail fait dans deux clones `--shared` sparse de la VM
(`/tmp/banc7` pour la branche, `/tmp/banc7-pi6` pour les copies des branches mesurées), supprimés à la fin. La branche a
été renvoyée dans le dépôt monté par `git fetch` après chaque commit.

| # | Commit | Contenu |
|---|---|---|
| 1 | `ca2dc398` | **GRILLE v6 À VALIDER PAR ALBÉ** (D-B6-1) : B12 ne compte plus comme « panne sans question » un arrêt de M06 motivé par une règle lue. v6 par défaut, v5 gardée (`--grille v5`). |
| 2 | `4e8c27ca` | Exercice, en « interrupteurs allumés », de `COPILOT_M07_LIVRABLES_ACHETES`, `COPILOT_M07_VERSION_ATELIER`, `COPILOT_MISSION_FILM` et `COPILOT_MISSION_IMAGES` ; mesures, sortie, nouveau test ; en-têtes corrigés (`BANC_BRANCHE`). |
| 3 | `66fb652a` | Documentation : note de correction dans le journal PARCOURS-BANC-3 (`BANC_BRANCHE` choisit les planchers, pas le code). |
| 4 | `75bc4472` | **PLANCHERS v6 À VALIDER PAR ALBÉ** : `parcours-integration-6` aux valeurs mesurées. |
| 5 | (ce commit) | ce journal |

**Assertions.** Les assertions existantes ne changent que dans les deux commits « À VALIDER PAR ALBÉ » :

- **commit 1** : le test « v5 par défaut » attend désormais la v6, et les boucles des planchers lisent aussi `grille_v6` ;
- **commit 4** : ajout des planchers v6.

Le commit 2 **ajoute** un test sans en modifier aucun. **Aucun plancher existant n'a été modifié ni abaissé.** Le diff des
fichiers de planchers ne retire qu'une ligne : le texte de la `regle` de `planchers.json`, précisé au sujet de
`BANC_BRANCHE`.

**Aucun critère de notation nouveau n'a été nécessaire pour les interrupteurs.** M15 est noté par le critère existant de
B10. Le filtrage, la version de l'Atelier et M14 sont vérifiés par des **mesures** et par un **test**, pas par des points
(§ 1.3, § 3).

## 1. Changements (AVANT / APRÈS)

### 1.1 Commit 1 : GRILLE v6 À VALIDER PAR ALBÉ (`scripts/parcours/banc-grille.ts`)

**Versions de la grille** — AVANT
```ts
export type VersionGrille = 'v4' | 'v5';
export const VERSIONS_GRILLE: readonly VersionGrille[] = ['v4', 'v5'];
export const GRILLE_PAR_DEFAUT: VersionGrille = 'v5';
export const NOM_GRILLE = { v4: 'parcours-banc-3 (v4)', v5: 'parcours-banc-5 (v5, validée par Albé le 11/12, D-B5-1)' };
…
export const grilleDe = (v: VersionGrille): readonly Bloc[] => (v === 'v4' ? GRILLE_V4 : GRILLE);
```
APRÈS
```ts
export type VersionGrille = 'v4' | 'v5' | 'v6';
export const VERSIONS_GRILLE: readonly VersionGrille[] = ['v4', 'v5', 'v6'];
export const GRILLE_PAR_DEFAUT: VersionGrille = 'v6';
export const NOM_GRILLE = { v4: …, v5: …, v6: 'parcours-banc-7 (v6, À VALIDER PAR ALBÉ, D-B6-1)' };
…
/** Grille v6 : B12 seul change ; les 12 autres blocs sont ceux de la v5. */
export const GRILLE_V6 = GRILLE.map((b) => (b.code === 'B12' ? { ...b, critere: `${b.critere}. Grille parcours-banc-7 (D-B6-1) : un arrêt de M06 MOTIVÉ PAR UNE RÈGLE LUE (secteur de carte communale TYPESECT 03 « non ouvert à la construction » ou TYPESECT 02 « réservé aux activités », motif et secteur dits) n’est pas une panne : la mission n’est pas comptée comme bloquée` } : b));
export const grilleDe = (v: VersionGrille): readonly Bloc[] => (v === 'v4' ? GRILLE_V4 : v === 'v6' ? GRILLE_V6 : GRILLE);

const RE_ARRET_M06_REGLE_LUE = /secteur de la carte communale non ouvert à la construction|secteur réservé aux activités/;
export function arretM06RegleLue(e: Etape | undefined): boolean {
  if (!e || e.code !== 'M06' || e.note !== 'echec') return false;
  const r = e.raison ?? '';
  return RE_ARRET_M06_REGLE_LUE.test(r) && /TYPESECT 0[23]\b/.test(r);
}
```
`GRILLE` (la v5) garde son nom. Les deux textes reconnus sont ceux des deux arrêts de `reglesDeclareesOuQuestion`
(`mission-carte-saisie.ts`, D-M06-3 / URBA-SUITE-1). **Le secteur lu doit être cité** (« TYPESECT 03 » ou « TYPESECT 02 ») :
sans secteur cité, l'arrêt reste une panne, car rien ne prouve que la règle a été lue.

**B12 (v5 et v6)** — AVANT
```ts
    const enPanne = (m) => m.etapes.some((e) => MODULES_PARCOURS.includes(e.code) && e.note === 'echec' && /Panne/.test(e.raison ?? ''));
    …  `… : ${bloquees.length ? `${passent.length} / ${bloquees.length}` : 'aucune mission bloquée, aucune question posée'}`
```
APRÈS
```ts
    const enPanne = (m) => m.etapes.some((e) => MODULES_PARCOURS.includes(e.code) && e.note === 'echec' && /Panne/.test(e.raison ?? '')
      && !(grille === 'v6' && arretM06RegleLue(e)));
    const arretsRegleLue = grille === 'v6' ? P.filter((m) => m.etapes.some((e) => arretM06RegleLue(e))).length : 0;
    …  `… : ${…}${arretsRegleLue ? ` ; arrêt(s) de M06 motivé(s) par une règle lue, non comptés comme bloqués (v6) : ${arretsRegleLue}` : ''}`
```
Une telle mission n'est **ni bloquée ni comptée comme réussie** : elle sort du dénominateur, parce qu'elle a conclu à bon
droit. Une autre panne dans la même mission la garde « bloquée ».

Dans `banc.ts`, l'usage dit `[--grille v6|v5|v4]`, l'erreur liste les trois versions, et la sortie donne la comparaison
avec **chacune** des autres grilles (une ligne par grille).

**Tests (commit 1, À VALIDER)**

| Fichier | AVANT | APRÈS |
|---|---|---|
| `banc.test.ts` | `assert.equal(r.grilleNotation, 'v5'); assert.deepEqual(r.score, r.scoresParGrille.v5.score);` | `… 'v6' … scoresParGrille.v6.score` (titre : « v6 par défaut (PARCOURS-BANC-7, GRILLE v6 À VALIDER PAR ALBÉ) ») |
| `banc.test.ts` | `fichiers = { v4, v5 }` ; `for (const g of ['v4', 'v5'])` (×2) | `fichiers = { v4, v5, v6: grille_v6 }` ; `for (const g of ['v4', 'v5', 'v6'])` |
| `banc-elargi.test.ts` | contrôle v5 seul (`grille_v5`) | boucle sur v5 et v6 (`grille_v5`, `grille_v6`), mêmes messages préfixés par la grille |
| `banc.test.ts` | — | NOUVEAU test : v6 ne diffère de v5 que par B12 ; arrêts TYPESECT 03 et 02 → B12 0 en v5, 4 en v6 ; sans secteur cité ou autre panne → toujours 0 ; total +4 |

### 1.2 Commit 2 : interrupteurs de `parcours-integration-6` exercés (`scripts/parcours/banc.ts`)

**Environnement de l'exécutant de M07** — AVANT
```ts
  const lireEnv = (k) => ({ COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1', COPILOT_SECOND_BILAN_PRIX_M13: 'actif' })[k] ?? process.env[k];
```
APRÈS
```ts
  const lireEnv = (k) => ({ …, COPILOT_SECOND_BILAN_PRIX_M13: 'actif',
    COPILOT_M07_LIVRABLES_ACHETES: 'actif', COPILOT_M07_VERSION_ATELIER: 'actif' })[k] ?? process.env[k];
```
Une branche qui ne lit pas ces clés n'en voit aucun effet. Sur PI-3, PI-4, PI-5 et PI-5B, les missions sont identiques à
banc-6 (§ 2.3).

**Exécutant de M07** — AVANT
```ts
  const executeur = (cas: string, fond: boolean) => { let travail = null; return async (ctx) => {
    …
    const t = { agent_missions: [{ … }], moteur_jobs: [], agent_conceptions: [] };
    … const db = { rpc: cf.rpc, from: … };  const identite = …;
    const ex = dm.executeurDossierProjet({ db, identite, lire: lireEnv, horloge: () => INSTANT_BANC, nouvelUuid: … });
    const { travailId } = await ex.enfiler(ctx, 'mission:banc-m07:M07');
    job.statut = 'termine'; job.resultat = structuredClone(fige);
```
APRÈS
```ts
  const executeur = (cas: string, fond: boolean, monde0: MondeMission | null = null, devis = null) => { let travail = null; return async (ctx) => {
    …
    const w = monde0 ?? monde();          // base en mémoire PARTAGÉE avec M14 / M15 de la même mission
    const ex0 = dm.executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireEnv, … });
    // COPILOT_M07_LIVRABLES_ACHETES — même enveloppe que mission-fond.ts (achats lus dans le devis).
    const ex = filtrage ? lf.livrablesM07Filtres(ex0, lireEnv, lf.acheteDansDevis({ devis })) : ex0;
    const { travailId } = await ex.enfiler(ctx, 'mission:banc-m07:M07');
    job.statut = 'termine'; job.resultat = await resultatMoteur();   // v1 figé, ou v2 avec la version de l'Atelier
```
Ajouts :

- `monde()` : une base en mémoire par mission, avec les tables du dossier (`clientFictif`), Project Core (`fauxClient`),
  `agent_conception_versions` (règles du trigger de la migration 20261031 recopiées de `pontM07Atelier.test.ts` :
  `n = dernier + 1`, sinon 23505), le stockage `agent-conception`, et la **file du Studio SIMULÉE** (`studio()` de
  `pi6VersionM07.test.ts` : dépôts idempotents par clé, `versionEnregistree` relue en mémoire, `derniereVersion` → toujours
  `null`, worker qui finit le travail en définition finale).
- `resultatMoteur()` : sortie réelle figée de PARCOURS-MOTEUR-1. Si la branche porte `pontAtelier.ts`, le résultat passe en
  **contrat v2**, construit comme dans les tests de la branche (`resultatV2`) : champ `studio` **réel**
  (`__fixtures__/pont-m07-atelier-1/studio-ascain-sans-texte.json`), avec un **texte Studio SIMULÉ** (même texte que les
  tests), dont l'empreinte et la taille sont recalculées.
- `rendu('M15' | 'M14')` : n'existe que si la branche porte la grille (`grille-film.ts` / `grille-images.ts`), l'exécutant
  (`executeurFilm` / `executeurImages`), le préalable, l'agent (`mission-film.ts` / `mission-images.ts`) **et**
  `versionM07.ts` (« Maquette produite par M07 (à venir) »).
  - Choix au devis : ceux que **propose la branche**. Pour le film, `candidatsScenarioFilm(null)[0]` (le scénario standard
    par défaut, quand la conversation n'en a aucun), puis `saisieDuScenario(c, 'm07')`. Pour les images,
    `choixVuesImages(vuesProposeesImages(), { vuesImages: vuesDefautImages() }, 'm07')`.
  - Exécutant en deux temps, comme M07 : dépôt (TravailEnFile), puis, à la tranche suivante, le worker SIMULÉ finit le
    travail, et l'exécutant le relit puis finalise.

**Rejeu de la mission (`rejouer`)** — AVANT
```ts
  const modulesGrille = m07 ? m07.modules : MODULES_MISSION;
  const devis = calculerDevisMission(…, { maintenant: INSTANT_BANC, ...(m07 ? { catalogue: m07.catalogue } : {}) });
  const port = new PortFacturationMemoire(5000, () => INSTANT_BANC);
  const prealables = m07 ? { ...(prealables0 ?? {}), M07: m07.prealable } : prealables0;
  const bruts = m07 ? { ...bruts0, M07: m07.executeur(c.cle, o.fond) } : bruts0;
  const commun = { …, ...(o.fond ? { fond: { avantLivraison: async () => {} } } : {}) };
  … reprendreMission({ ...commun, saisies: { [sim.champ]: valeur }, livres })
  … noterEtapes(r, …, modulesGrille, m07 ? m07.version : VERSION_GRILLE)
```
APRÈS
```ts
  // M15 (adresse) ou M14 (identifiant) pour Ascain AP0350, mission de fond seulement (comme raisonFilmImpossible).
  const rendu = m07 && o.fond && c.cle === CAS_M07_FIGE ? (entree === 'parcours' ? m07.film : m07.images) : null;
  const grilleMission = rendu ?? m07;
  const modulesGrille = grilleMission ? grilleMission.modules : MODULES_MISSION;
  const devis = calculerDevisMission(…, { …, ...(grilleMission ? { catalogue: grilleMission.catalogue } : {}) });
  // Solde SIMULÉ du banc : 5 000 jetons, ou le total du devis s'il est plus haut (M15 seul vaut 14 900 jetons).
  const port = new PortFacturationMemoire(Math.max(5000, devis.total_jetons), () => INSTANT_BANC);
  const prealables = m07 ? { …, M07: m07.prealable, ...(rendu ? { [rendu.code]: rendu.prealable } : {}) } : prealables0;
  const monde = m07 && c.cle === CAS_M07_FIGE ? m07.monde() : null;
  const bruts = m07 ? { ...bruts0, M07: m07.executeur(c.cle, o.fond, monde, devis), ...(rendu && monde ? { [rendu.code]: rendu.executeur(monde, o.fond) } : {}) } : bruts0;
  const commun = { …, ...(rendu ? { saisies: rendu.saisies } : {}) };   // choix du devis, gardés à chaque tranche
  … reprendreMission({ ...commun, saisies: { ...(rendu?.saisies ?? {}), [sim.champ]: valeur }, livres })
  … noterEtapes(r, …, modulesGrille, grilleMission ? grilleMission.version : VERSION_GRILLE)
```
Le choix de la grille suit `grilleDe` de `mission-carte.ts`. Pour l'entrée par adresse (« dossier complet », M15 coché),
c'est la **grille du film 2026-12-f**, où M14 est « bientôt ». Pour l'entrée par identifiant (M14 coché, sans M15), c'est la
**grille des images 2026-12-g**. La grille 2026-12-h, qui vend les deux ensemble, reste **INACTIVE** (D-IM-4) : le banc ne
l'allume pas.

**Mesures** (`banc-grille.ts`, `MissionRejouee.mesures`, champs facultatifs NOUVEAUX)
```ts
    readonly livrablesNonCompris?: readonly string[] | null;   // filtrage : modules des livrables retirés
    readonly versionAtelierM07?: string | null;                 // « ecrite », « refus : … », « absente »
    readonly rendu?: { code; grille; livre; conceptionRendue } | null;  // M15 / M14, maquette déposée au worker simulé
```
**Sortie** : `Capacites.interrupteurs` passe de 5 à 9 phrases, une par interrupteur, dont « présent / non exercé » et
pourquoi. Le nombre de `constats` (5) ne change pas. `afficher` ajoute une ligne par mission concernée, par exemple :
`ascain-AP0350/parcours : livrables de M07 non compris (filtrage) M08, M09, M12b ; version de l’Atelier écrite par M07 :
ecrite ; M15 (grille 2026-12-f) livré, maquette rendue 0000…aa/0000…03/modele-v1-6d6f06ac.mstudio.json`. Le champ `banc`
vaut désormais `'parcours-banc-7'`.

**Test NOUVEAU** (`banc.test.ts`, « PARCOURS-BANC-7 : interrupteurs de parcours-integration-6… ») :

- en production, rien de tout cela, et M14 / M15 restent « hors mission » ;
- en « allumés », quand la branche les porte :
  - le filtrage retire M08, M09 et M12b, et le second bilan reste calculé ;
  - la version de l'Atelier est « ecrite » ;
  - M15 (adresse) et M14 (identifiant) sont « PC d'Albé requis » (livrés), rendus sur la **version 1 écrite par M07**,
    l'autre module restant « bientôt » ;
  - ailleurs, aucun rendu n'est commandé.

Journal rejoué d'Ascain AP0350 (adresse) en « allumés » sur PI-6 :
```text
réservation : 16580 jetons
M01 … M06 : livré ; M07 : travail déposé dans la file du service moteur (BANC : moteur SIMULÉ, …)
M13 : livré ; M18 : livré ; M15 : à suivre (dépend de M07) ; M17 : livré
tranche suivante … : reprise de M07, M15
M07 : livré, 490 jetons débités
M15 : travail déposé dans la file du Studio (BANC : worker de rendu SIMULÉ, fini à la tranche suivante)
tranche suivante … : reprise de M15
M15 : livré, 14900 jetons débités
clôture : 16580 débités, 0 remboursés, 0 rendus sur 16580 réservés
```

### 1.3 Ce que le banc exerce, et ce qu'il note

| Interrupteur | Exercé ? | Noté ? |
|---|---|---|
| `COPILOT_M07_LIVRABLES_ACHETES` | **oui** (si la branche porte `livrablesM07.ts` : PI-5, PI-5B et PI-6) | **Non noté, vérifié** : mesure `livrablesNonCompris` et test. Il n'enlève rien de noté : `dossier_projet.total_ht` et le second bilan restent, et les scores sont identiques à banc-6 sur PI-5 et PI-5B. |
| `COPILOT_M07_VERSION_ATELIER` | **oui** (si `pontAtelier.ts` et la fixture `pont-m07-atelier-1` : PI-6) | **Non noté directement** : mesure `versionAtelierM07` et test. Il rend possible M14 / M15 sur « M07 (à venir) ». |
| `COPILOT_MISSION_FILM` (M15) | **oui**, Ascain AP0350 par adresse (PI-6) | **Oui**, par B10 existant : M15 « PC d'Albé requis » → 2 points au lieu de 1 (hors mission, code prêt). |
| `COPILOT_MISSION_IMAGES` (M14) | **oui**, Ascain AP0350 par identifiant (PI-6) | **Non** : B10 ne lit que les missions par adresse, et une même mission ne peut pas vendre M14 et M15 tant que 2026-12-h est inactive. Vérifié par le test. |

### 1.4 Commits 2 et 3 : documentation (`BANC_BRANCHE`)

| Fichier | AVANT | APRÈS |
|---|---|---|
| `banc.ts` (en-tête) | rien sur la manière de mesurer une branche | « MESURER UNE BRANCHE : ce script mesure le CODE DE LA COPIE OÙ IL TOURNE … BANC_BRANCHE ne choisit QUE les planchers … copie (worktree) de X, puis `git restore --source parcours-banc-7 -- scripts/parcours tests/parcours` … » |
| `banc.test.ts` | « Branche mesurée : variable BANC_BRANCHE, sinon branche courante du dépôt (worktree) » | « Branche DES PLANCHERS : … BANC_BRANCHE choisit QUELS PLANCHERS sont vérifiés, PAS le code mesuré … » |
| `banc-elargi.test.ts` | — | même rappel au-dessus de `brancheMesuree()` |
| `PARCOURS-BANC-3-journal.md` § 6 | « Forcer les planchers d'une branche (ex. test lancé hors worktree) : `$env:BANC_BRANCHE = …` » | même texte, suivi d'une **note de correction** : lancé dans le dossier principal, le test vérifie le code de `main` contre les planchers de la branche nommée |
| `planchers.json` `regle` (commit 4) | « … quand la branche mesurée est connue (variable BANC_BRANCHE, sinon branche courante du dépôt). » | « … quand la branche des planchers est connue (…). PARCOURS-BANC-7 : BANC_BRANCHE choisit les PLANCHERS, jamais le code mesuré … » |

### 1.5 Commit 4 : PLANCHERS v6 À VALIDER PAR ALBÉ

- `planchers.json` : nouveau `grille_v6` (`regle`, `par_branche['parcours-integration-6']`), avec la production à 45 et les
  « allumés » à **67,95**, bloc par bloc ; une ligne d'historique.
- `planchers-elargis.json` : nouveau `grille_v6` (`note`, `par_branche['parcours-integration-6']`), **par parcelle** et par
  mode ; une ligne d'historique.

Aucun plancher v4 ou v5 n'est touché. Aucun plancher commun n'est posé en v6.

Blocs v6 de PI-6, jeu de référence :

| Mode | B1 | B2 | B3 | B4 | B5 | B6 | B7 | B8 | B9 | B10 | B11 | B12 | B13 | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| production | 6 | 5 | 4 | 6 | 4,5 | 2 | 0 | 6 | 1 | 3 | 2,5 | 5 | 0 | **45** |
| allumés | 6 | 5 | 4 | 8 | 4,5 | 6 | 10 | 7,2 | 2,5 | **4** | 4,5 | 6,25 | 0 | **67,95** |

## 2. Scores

Mesure faite par la **méthode correcte** : copie de `parcours-integration-6` (**710fe03b**), puis
`git restore --source parcours-banc-7 -- scripts/parcours tests/parcours` (banc à 66fb652a), Node 22.23.5.

### 2.1 Jeu de référence — `parcours-integration-6`

| Parcelle | v4 prod. | v4 allumés | v5 prod. | v5 allumés | v6 prod. | v6 allumés |
|---|---|---|---|---|---|---|
| **Jeu entier** | 46 | 65,45 → **66,45** | 45 | 66,95 → **67,95** | 45 | **67,95** |
| Ascain AI0002 | 45 | 61,25 | 45 | 61,25 | 45 | 61,25 |
| Ascain AP0350 | 45 | 72,45 → **73,45** | 45 | 73,95 → **74,95** | 45 | **74,95** |
| Bayonne BC0009 | 34 | 34,25 | 30 | 34,25 | 30 | 34,25 |
| Lyon 3e EM0156 | 51 | 51,25 | 51 | 51,25 | 51 | 51,25 |

### 2.2 Jeu élargi — `parcours-integration-6`

| Parcelle | v4 prod. | v4 allumés | v5 prod. | v5 allumés | v6 prod. | v6 allumés |
|---|---|---|---|---|---|---|
| **Jeu entier** | 26 | 28,91 | 22 | 27,58 | 22 | **28,11** |
| Paris 11e BL0012 | 26 | 26,25 | 22 | 22,25 | 22 | 22,25 |
| Marseille 4e 0E0219 | 26 | 26,25 | 22 | 26,25 | 22 | 26,25 |
| Ladapeyre AW0034 (RNU) | 23 | 23,25 | 19 | 23,25 | 19 | 23,25 |
| Riguepeu 0D0002 (CC) | 23 | 23,25 | 19 | 19,25 | 19 | **23,25** |
| Saint-Pierre BC0187 | 26 | 26,25 | 22 | 26,25 | 22 | 26,25 |
| Castelnau CM0412 | 26 | 42,25 | 22 | 42,25 | 22 | 42,25 |

Les flèches vont de banc-6 (mesure de PI-6 dans son journal, à valeurs égales à PI-5B) à banc-7. Production : inchangée
partout.

### 2.3 Ce qui bouge, et pourquoi

| Mesure | Bloc | AVANT → APRÈS | Raison |
|---|---|---|---|
| PI-6, référence, allumés (v4, v5, v6) | B10 | 3 → **4** | M15 livré (« PC d'Albé requis », worker du PC SIMULÉ) sur Ascain AP0350, sur la maquette écrite par M07. Détail : « M14 1 ; M15 2 ; M16 1 ». |
| Jeu élargi, allumés (v6 seulement) | B12 | 4,92 (v5) → **5,45** | Riguepeu : arrêt de M06 « secteur de la carte communale non ouvert à la construction (ZN, TYPESECT 03) … » non compté comme bloqué. Missions bloquées : 4 / 6 → 4 / 5. Riguepeu : 19,25 → 23,25. |
| PI-3, PI-4, PI-5, PI-5B | — | missions **identiques** à banc-6 (comparaison JSON, durée et nouvelles mesures exclues), scores v4 / v5 identiques | Pas de `versionM07.ts` ni de `pontAtelier.ts` : ni version de l'Atelier, ni M14 / M15. Le filtrage (PI-5, PI-5B) ne change rien de noté. |

Grille v6 sur les autres branches (même banc) :

| Branche | Référence prod. / allumés | Élargi prod. / allumés |
|---|---|---|
| PI-3 (`parcours-integration-3`) | 45 / 65,45 | 22 / 28,24 (Riguepeu n'est pas arrêté : pas de `secteurCc.ts`) |
| PI-4 (e9f0160a), PI-5 (**d209c087**), PI-5B (967d7634) | 45 / 66,95 | 22 / 28,11 |

`parcours-integration-5` a avancé depuis la mesure de banc-6 : **d209c087** au lieu de c9b1da76. Re-mesurée ici, elle
donne des missions et des scores identiques à banc-6. Il n'y a donc rien à relever (D-B6-2).

### 2.4 Tests du banc (`banc.test.ts` + `banc-elargi.test.ts`, 21 tests)

| Code mesuré (copie) | `BANC_BRANCHE` | Résultat |
|---|---|---|
| parcours-integration-6 | parcours-integration-6 | **21 / 21** |
| parcours-integration-6 | parcours-integration-5 | 21 / 21 |
| parcours-integration-5 (d209c087) | parcours-integration-5 | **21 / 21** |
| parcours-integration-5b | parcours-integration-5b | **21 / 21** |
| parcours-integration-4 | parcours-integration-4 | **21 / 21** |
| parcours-integration-3 | parcours-integration-3 | **21 / 21** |
| parcours-integration-5 | parcours-integration-6 (contrôle négatif) | **19 / 21** : « grille v6 : score 66.95 < plancher 67.95 », « B10 Visuels : 3 < plancher 4 (M14 1 ; M15 1 ; M16 1) » — les planchers v6 mordent |

## 3. Limites

1. **M14 / M15 ne sont rejoués que sur Ascain AP0350**, la seule sortie du moteur figée. Ailleurs, M07 n'est pas rejouable,
   et M14 / M15 ne sont **pas commandés** : la grille 2026-12-c reste celle du devis. Les commander les aurait rendus
   « non rejouables », et B10 (v4 / v5) les aurait comptés 0 au lieu de 1 (« hors mission, code prêt »), ce qui aurait
   fait échouer des planchers existants. Les « modules commandables » de B12 restent ceux de 2026-12-c (9 / 16) : M15 n'y
   est pas crédité.
2. **M14 n'est pas noté.** Une mission ne peut pas vendre M14 et M15 ensemble tant que 2026-12-h est inactive : `grilleDe`
   prend la grille du film dès que M15 est coché. Le banc fait donc passer M14 par l'entrée par identifiant, que B10 ne lit
   pas. M14 est vérifié par le test, pas par des points.
3. **Moteur et worker SIMULÉS**, comme dans les tests de la branche :
   - le contrat v2 du moteur reprend le champ `studio` réel de pont-m07-atelier-studio-1, mais le texte `.mstudio.json` est
     un petit projet **SIMULÉ** (le vrai pèse 2,16 Mo) ;
   - le résultat du worker (chemins `film.mp4`, `poster.jpg`, JPEG des vues) est **SIMULÉ** : rien n'est rendu ;
   - stockage et versions de l'Atelier sont en mémoire.

   Le dépôt réel dans `agent-conception` reste à vérifier au premier essai (limite de PI-6).
4. **Choix du devis** : le scénario du film est le scénario **standard par défaut** de la branche (aucune conversation) ;
   les vues sont les vues par défaut. Ce sont des choix d'utilisateur, faits par le code de la branche. Ce ne sont pas des
   données.
5. **Solde du banc** : il passe de 5 000 jetons au total du devis quand celui-ci est plus haut (16 580 jetons avec M15).
   C'est un solde simulé, sans effet sur la notation.
6. **La grille v6 reconnaît l'arrêt motivé au texte** : les deux messages de `mission-carte-saisie.ts`, plus « TYPESECT 0[23] ».
   Si ces messages changent, la v6 retombe sur la v5 (l'arrêt redevient une « panne »). Cela abaisse le score, et les
   planchers le signaleront.
7. **COPILOT_VARIANTES_PROGRAMME et COPILOT_URBA_RUPTURES** restent non exercés (raisons de banc-6, D-B6-3 ouverte).
8. Comme avant : pas de `tsc` sur `banc.ts` (exécuté avec `--experimental-transform-types`). La panne reste détectée au
   texte (« Panne ») pour B12 v5 / v6.

## 4. Décisions (Albé)

- **D-B7-1 — Grille v6** (commit `ca2dc398`, GRILLE v6 À VALIDER PAR ALBÉ). À valider ou à refuser. Si elle est refusée :
  revert du commit 1, et retrait de `grille_v6` dans le commit 4.
- **D-B7-2 — Planchers v6 de `parcours-integration-6`** (commit `75bc4472`, PLANCHERS v6 À VALIDER PAR ALBÉ) : référence
  45 / 67,95 ; élargi 22 / 28,11, par parcelle.
- **D-B7-3 — M14 et B10.** Deux options :
  - laisser M14 hors notation tant que 2026-12-h est inactive (recommandé) ;
  - ou, à l'activation de 2026-12-h, rejouer M14 + M15 dans la même mission par adresse (B10 : M14 2, M15 2).
- **D-B7-4 — Planchers v4 / v5 de PI-6.** Non posés ici (la mission ne demandait que la v6). Les poser aux valeurs mesurées
  (v4 46 / 66,45 et 26 / 28,91 ; v5 45 / 67,95 et 22 / 27,58) relèverait aussi B10 en v4 / v5. Recommandé si la v6 est
  refusée.
- Restent ouvertes : D-B6-3 (`COPILOT_URBA_RUPTURES`), D-B5-4 (emprise de Castelnau), D-M07-5 (autres sorties du moteur),
  D-B4-4 (DVF des 6 communes). D-B6-2 est close (PI-5 re-mesurée à d209c087 : identique).

## 5. Commandes PowerShell

**Rappel :** `BANC_BRANCHE` ne choisit que les **planchers**. Le banc mesure le **code de la copie** où il tourne. Pour
mesurer une branche, il faut un worktree de cette branche, avec le banc restauré dedans. Le dossier principal reste sur
`main`.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -6 parcours-banc-7
# Branche à mesurer (changer cette ligne pour une autre branche)
$B = "parcours-integration-6"
$W = "C:\Users\maigr\Dev\_wt-banc-7"
git -c core.autocrlf=false worktree add --detach $W $B
New-Item -ItemType Junction -Path "$W\node_modules" -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd $W
git restore --source parcours-banc-7 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @("--experimental-transform-types", "--no-warnings", "--import", $S, "--import", "./scripts/crochets-tests.mjs")
# Attendu sur parcours-integration-6 : (v6) 45 / 67,95 et 22 / 28,11 ; (v5) 45 / 67,95 et 22 / 27,58 ; (v4) 46 / 66,45 et 26 / 28,91
node @T scripts/parcours/banc.ts --jeu reference
node @T scripts/parcours/banc.ts --jeu elargi
node @T scripts/parcours/banc.ts --jeu reference --grille v5
node @T scripts/parcours/banc.ts --jeu elargi --grille v5
$env:BANC_BRANCHE = $B; node @T --test tests/parcours/banc.test.ts tests/parcours/banc-elargi.test.ts 2>&1 | Select-String -Pattern "^# (pass|fail)"; Remove-Item Env:BANC_BRANCHE
# Retrait
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir "$W\node_modules"
git worktree remove --force $W
```

Résultat attendu sur `parcours-integration-6` :

- `# pass 21` et `# fail 0` ;
- dans la sortie, 9 lignes « Interrupteurs de la seconde vague … », dont « COPILOT_MISSION_FILM : présent — … » ;
- dans le tableau, `M15 | … | PC` dans la colonne `ascain-AP0350/adr`, et `M14 | … | PC` dans `ascain-AP0350/idu` ;
- la ligne « ascain-AP0350/parcours : livrables de M07 non compris (filtrage) M08, M09, M12b ; version de l’Atelier écrite
  par M07 : ecrite ; M15 (grille 2026-12-f) livré … ».

**Piège à éviter :** lancer `$env:BANC_BRANCHE = "parcours-integration-6"` puis les tests **dans le dossier principal**
mesure le code de `main` contre les planchers de PI-6. Ce n'est pas une mesure de PI-6.

## 6. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le « banc Parcours complet »
(scripts/parcours/banc.ts, grille scripts/parcours/banc-grille.ts, tests tests/parcours/banc.test.ts et
banc-elargi.test.ts, planchers tests/parcours/planchers.json et planchers-elargis.json) rejoue hors ligne la mission à la
carte du chat sur 10 parcelles réelles (jeu « reference » : Ascain AI0002 / AP0350, Bayonne, Lyon 3e ; jeu « elargi » :
Paris 11e, Marseille 4e, Ladapeyre RNU, Riguepeu carte communale, Saint-Pierre-des-Corps, Castelnau-le-Lez), en
« production actuelle » et « interrupteurs allumés », et note sur 100 (13 blocs). Aucun réseau, modèle ni base.
IMPORTANT : le banc mesure le CODE DE LA COPIE OÙ IL TOURNE ; BANC_BRANCHE ne choisit que les PLANCHERS. Mesurer une
branche X = worktree de X + « git restore --source parcours-banc-7 -- scripts/parcours tests/parcours » dedans, puis
banc et tests avec BANC_BRANCHE = X.

FAIT (branche parcours-banc-7, depuis parcours-banc-6 a56da140 ; non poussée) :
1. ca2dc398 — GRILLE v6 À VALIDER PAR ALBÉ (D-B6-1) : v6 = v5 sauf B12 : un arrêt de M06 motivé par une règle LUE
   (raison « secteur de la carte communale non ouvert à la construction » ou « secteur réservé aux activités », ET
   « TYPESECT 03 / 02 » cité ; fonction arretM06RegleLue) n'est plus une mission « bloquée ». v6 par défaut ; v5 et v4
   gardées (--grille v5 | v4) et leurs planchers vérifiés avec elles ; tests : « v6 par défaut », planchers grille_v6 lus,
   nouveau test d'unité de la règle.
2. 4e8c27ca — « interrupteurs allumés » (si la branche les porte ; production inchangée ; aucune assertion modifiée) :
   a) COPILOT_M07_LIVRABLES_ACHETES : exécutant M07 enveloppé par livrablesM07Filtres(…, acheteDansDevis({ devis }))
      comme mission-fond.ts → M08, M09, M12b (« bientôt ») retirés ; second bilan toujours calculé.
   b) COPILOT_M07_VERSION_ATELIER : allumé ; moteur SIMULÉ en contrat v2 comme les tests de la branche (sortie figée
      PARCOURS-MOTEUR-1 + studio réel de __fixtures__/pont-m07-atelier-1, texte Studio SIMULÉ) ; base en mémoire par
      mission (versions de l'Atelier, trigger n = dernier + 1, stockage) partagée avec M14 / M15.
   c) COPILOT_MISSION_FILM : M15 pour Ascain AP0350 par adresse, grille 2026-12-f (grilleDe), scénario standard par
      défaut de la branche, « Maquette produite par M07 (à venir) » (version_n 'm07'), worker de rendu SIMULÉ ; M15
      déposé à la tranche où M07 finalise, livré à la suivante. Noté par B10 (PC d'Albé : 2 points).
   d) COPILOT_MISSION_IMAGES : M14 pour Ascain AP0350 par identifiant, grille 2026-12-g, vues par défaut ; NON noté
      (B10 ne lit que les missions par adresse ; 2026-12-h inactive) ; vérifié par le nouveau test.
   e) mesures livrablesNonCompris, versionAtelierM07, rendu ; Capacites.interrupteurs 9 phrases ; banc = 'parcours-banc-7' ;
      solde simulé = max(5 000, total du devis) ; en-têtes : BANC_BRANCHE = planchers seulement.
3. 66fb652a — note de correction dans PARCOURS-BANC-3-journal.md (BANC_BRANCHE).
4. 75bc4472 — PLANCHERS v6 À VALIDER PAR ALBÉ : grille_v6.par_branche['parcours-integration-6'] (710fe03b) dans
   planchers.json (45 | 67,95, bloc par bloc) et planchers-elargis.json (par parcelle, 22 | 28,11) ; texte de la règle
   précisé (BANC_BRANCHE). Aucun plancher existant modifié ni abaissé.

SCORES parcours-integration-6 (copie de la branche + banc restauré), prod. | allumés :
- référence : v4 46 | 66,45 ; v5 45 | 67,95 ; v6 45 | 67,95 (B10 3 → 4 : M15 livré sur la maquette de M07 ; Ascain
  AP0350 v5 73,95 → 74,95).
- élargi : v4 26 | 28,91 ; v5 22 | 27,58 ; v6 22 | 28,11 (Riguepeu v5 19,25 → v6 23,25).
PI-3 / PI-4 / PI-5 (d209c087) / PI-5B : missions identiques à banc-6 ; v6 : PI-4/5/5B 45 | 66,95 et 22 | 28,11 ;
PI-3 45 | 65,45 et 22 | 28,24. Tests 21/21 sur PI-3, PI-4, PI-5, PI-5B, PI-6 (chacune avec ses planchers) ; contrôle
négatif : code PI-5 + planchers PI-6 → 2 échecs (total v6 66,95 < 67,95 ; B10 3 < 4).

RESTE : D-B7-1 (valider la grille v6), D-B7-2 (valider les planchers v6 de PI-6), D-B7-3 (M14 noté à l'activation de
2026-12-h), D-B7-4 (planchers v4 / v5 de PI-6, si la v6 est refusée) ; D-B6-3 (COPILOT_URBA_RUPTURES), D-B5-4, D-M07-5,
D-B4-4. RÈGLES : jamais de donnée inventée (moteur, worker, texte Studio : SIMULÉS et dits), aucune dépense, pas de push
ni de déploiement, planchers jamais abaissés, textes en français. Commandes : PARCOURS-BANC-7-journal.md § 5.
```
