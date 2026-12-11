# FILM-PONT-ATELIER-1 — journal (11/12/2026)

Branche **`film-pont-atelier-1`**, créée depuis **`film-l5-1`** (`b43edaec`). C'est une PROPOSITION : pas de push, aucun
déploiement, aucune migration (ni écrite ni appliquée), aucune dépense, aucun appel à l'API Anthropic, au chat de
production ni à la base, aucun outil MCP Supabase, aucun prix changé, aucune donnée inventée (identifiants, parcelles et
chemins des tests = données d'ESSAI nommées comme telles). Dossier principal du site laissé sur `main`. Travail fait dans
un clone `--shared` sparse de la VM (`/tmp/film-pont-atelier-1`, supprimé à la fin), branche renvoyée par `git fetch`.

Décision appliquée : **D-FM-2 (recommandée) — au devis, le client choisit une version de l'Atelier 3D du projet.** Le pont
automatique M07 → Atelier n'est PAS codé (documenté au § 6).

Fichiers interdits **non touchés** : filtrage des livrables M07, `dossierMoteur.ts` (seulement lu), second bilan,
exécutant M14, `_shared/billing/**`, `_shared/urbanisme/**`. Pour M14 : fonctions réutilisables exposées (§ 2.1, § 7).

| Commit | Contenu |
|---|---|
| `119622d7` | code : version de l'Atelier au devis + film de la version choisie |
| `492fa472` | tests (8 serveur + 3 rendu + aperçu visuel facultatif) |
| (ce commit) | ce journal |

Aucun golden créé ni régénéré (registre 17/17, mission-carte 11/11, urbanisme 11/11 ; `eteint-avant.json` identique à
l'octet près). **Aucune assertion existante modifiée.** Les 2 assertions de `mission-film.test.ts` (l. 65 et 88, décision
D-L5-1 en attente, voir FILM-L5-1 § 0) échouent toujours, exactement comme sur `film-l5-1` : non touchées.

## 1. Constat de départ (vérifié dans le code)

- `filmMission.ts` (`enfiler`) trouvait la maquette ainsi : `choix.conceptionId` (jamais rempli par le devis de FILM-L5-1)
  sinon `lirePont(...).conceptionId` (conception « fille » écrite par le pont de la mission), puis
  `port.derniereVersion(conceptionId)` = dernière ligne de `agent_conception_versions` (n décroissant) avec un `modele_ref`
  dans le dossier du propriétaire (`rendu/fileStudioServeur.ts`).
- La conception fille créée par le pont n'a **aucune version** (le moteur M07 produit une version de projet v2 + IFC/plans/
  DPGF, pas un projet Studio `.mstudio.json`) : d'où « aucune version enregistrée » → M15 remboursé.
- Une version de l'Atelier = ligne `agent_conception_versions` (`conception_id`, `n`, `modele_ref`
  `<user>/<conception>/modele-v<n>[-hex].mstudio.json`, `cree_le`, `resume`) écrite par l'Atelier 3D
  (`AtelierConception.tsx` → `enregistrerVersion`, bouton « Enregistrer cette version » du bilan vivant).
- Rattachement au projet de la conversation : `agent_conceptions.mission_id` (mission de conception) ou
  `mission_origine_id` (mission à la carte / prospection), missions qui portent `conversation_id`.

## 2. AVANT → APRÈS

### 2.1 NOUVEAU — `supabase/functions/_shared/mission-file/versionsAtelier.ts` (réutilisable, M14 compris)

AVANT : aucun fichier (aucune liste des versions côté serveur).

APRÈS
```ts
export interface ClientVersionsAtelier { from(table: string): Requete }
export const VERSIONS_ATELIER_MAX = 8;
export const RAISON_VERSIONS_ILLISIBLES = 'versions de l’Atelier 3D illisibles pour le moment : redemandez le devis dans un instant';
export { RAISON_SANS_VERSION_ATELIER, RE_CLE_VERSION_ATELIER, type VersionAtelierDevis };   // définis dans configurateur.ts / blocs.ts
export interface VersionAtelier { conceptionId; n; modeleRef; creeLe; idu; commune; resume }
export const cleVersionAtelier = (conceptionId, n) => `va1-${conceptionId}-v${n}`;
export function lireCleVersionAtelier(v: unknown): { conceptionId; n } | null;            // sans confiance
export async function listerVersionsAtelier(db, userId, conversationId, max = 8): Promise<VersionAtelier[]>;
//   agent_missions (user_id, conversation_id) → agent_conceptions (user_id, statut ≠ archive, mission_id OU
//   mission_origine_id ∈ missions) → agent_conception_versions (user_id, conception_id ∈ …, modele_ref non nul ET dans le
//   dossier du propriétaire : modeleDuProprietaire) ; tri : cree_le décroissant puis n décroissant. Erreur → levée.
export function versionsAtelierDevis(versions): VersionAtelierDevis[];   // « Version n · parcelle IDU (commune) · résumé »
export function choisirVersionAtelier(versions, cle): VersionAtelier | null;   // relue parmi celles proposées MAINTENANT
```

### 2.2 Dépôt serveur — `_shared/rendu/fileStudioServeur.ts`

AVANT
```ts
export interface PortStudioServeur {
  derniereVersion(conceptionId: string): Promise<ConceptionFilmee | null>;
  deposerFilm(d: DemandeFilmServeur): Promise<{ deja: boolean; job: TravailStudioLu }>;
```
APRÈS (méthode FACULTATIVE ajoutée ; les ports existants restent valides)
```ts
  derniereVersion(conceptionId: string): Promise<ConceptionFilmee | null>;
  versionEnregistree?(conceptionId: string, n: number): Promise<ConceptionFilmee | null>;
  deposerFilm(…)
// portStudioServeur : identité de mission valide, conception DU propriétaire, ligne (conception_id, n) du propriétaire,
// modele_ref dans son dossier ; sinon null. Mêmes contrôles que derniereVersion et que deposerFilm.
```

### 2.3 Contrat des blocs — `_shared/conversation/blocs.ts`

AVANT
```ts
  readonly scenarioFilmDefaut?: string;
}
… base(o, chemin, [..., 'scenariosFilm', 'scenarioFilmDefaut'])
```
APRÈS (champs facultatifs ; absents : bloc et validation identiques)
```ts
  readonly scenarioFilmDefaut?: string;
  readonly versionsAtelier?: readonly VersionAtelierDevis[];   // 1 à 8
  readonly versionAtelierDefaut?: string;                      // « va1-<uuid>-v<n> »
}
export interface VersionAtelierDevis { cle; n (1..999 999, entier); libelle (≤ 160); creeLe (ISO ou null) }
export const RE_CLE_VERSION_ATELIER = /^va1-<uuid>-v[1-9][0-9]{0,5}$/;
… base(o, chemin, [..., 'scenarioFilmDefaut', 'versionsAtelier', 'versionAtelierDefaut'])   // clé ou date mal formée → bloc refusé
```

### 2.4 Configurateur pur — `_shared/mission-carte/configurateur.ts`

AVANT
```ts
export interface ValidationMission { …; readonly scenarioFilm?: string; }
contexte: { …, ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film } : {}) }
return { …, ...(scenario ? { scenarioFilm: scenario } : {}) }
```
APRÈS
```ts
export function versionAtelierRequise(selection, b) { return selection.includes('M15') && !!b.versionsAtelier?.length; }
export function versionAtelierParDefaut(b) { … défaut s'il est dans la liste, sinon le premier, sinon null }
export function cleVersionAtelierNette(v) { … « va1-… » ou undefined }
export const RAISON_SANS_VERSION_ATELIER = 'aucune version enregistrée dans l’Atelier 3D pour ce projet : enregistrez d’abord une version dans l’Atelier 3D';
export const CONSIGNE_ATELIER_FILM = 'Ouvrez l’Atelier 3D (panneau Missions, onglet Conception), cliquez « Enregistrer cette version », puis demandez un nouveau devis à Mimmo.';
export function consigneModuleImpossible(code, raison) { M15 + RAISON_SANS_VERSION_ATELIER → CONSIGNE_ATELIER_FILM ; sinon null }
export interface ValidationMission { …; readonly scenarioFilm?: string; readonly versionAtelier?: string; }
contexte: { …, ...(cleVersionAtelierNette(v.versionAtelier) ? { version_atelier } : {}) }      // actionValidation
return { …, ...(versionAtelier ? { versionAtelier } : {}) }                                    // lireValidation (clé mal formée ignorée)
```

### 2.5 Ouverture de M15 — `copilot-chat/agent/mission-film.ts`

AVANT
```ts
export function saisieDuScenario(c) { return { film_scenario: { empreinte, scenario } }; }
export function avecMissionFilm(deps, lire, o: { scenarios?: … } = {}) {
  … film: { raisonImpossible, ...(source ? { scenarios } : {}) } … }
```
APRÈS (éteint : MÊME objet rendu, inchangé)
```ts
export function saisieDuScenario(c, version?: VersionAtelier | null) {
  return { film_scenario: { empreinte, scenario, ...(version ? { conception_id: version.conceptionId, version_n: version.n } : {}) } };
}
export function avecMissionFilm(deps, lire, o: { scenarios?: …; versions?: () => Promise<readonly VersionAtelier[]> } = {}) {
  … film: { raisonImpossible, ...(source ? { scenarios } : {}), ...(o.versions ? { versions: o.versions } : {}) } … }
```

### 2.6 Outil `mission_carte` — `copilot-chat/agent/mission-carte.ts`

AVANT
```ts
readonly film?: { raisonImpossible; scenarios? };
const impossiblesFilm = [..., ...(reel.film?.raisonImpossible ? [{ code: 'M15', raison }] : [])];
const bloc = await avecScenariosFilm(reel, blocConfigurateur({ … }));      // message : … + noteScenarioFilm(bloc)
const nouveau = async (titre) => await avecScenariosFilm(reel, blocConfigurateur({ … }));
if (reel.film && devis M15) { choix du scénario … ; saisieFilm = saisieDuScenario(choix.candidat); }
```
APRÈS (`reel.film.versions` absent = source non branchée ou interrupteur éteint : chemins identiques)
```ts
readonly film?: { raisonImpossible; scenarios?; versions?: () => Promise<readonly VersionAtelier[]> };
const versionsFilm = reel.film?.versions ? await reel.film.versions().catch(() => null) : undefined;   // lu une fois
const raisonVersions = versionsFilm === null ? RAISON_VERSIONS_ILLISIBLES : versionsFilm && !versionsFilm.length ? RAISON_SANS_VERSION_ATELIER : null;
const impossiblesFilm = [..., ...(reel.film?.raisonImpossible ? [{ M15, raisonImpossible }] : raisonVersions ? [{ M15, raisonVersions }] : [])];
const bloc = avecVersionsAtelier(versionsFilm, await avecScenariosFilm(reel, blocConfigurateur({ … })));
//   message : … + noteScenarioFilm(bloc) + noteVersionAtelier(bloc)  (« CHOIX DE LA VERSION … OBLIGATOIRE … par défaut, la plus récente »)
// valider :
if (reel.film && versionsFilm !== undefined && raisonVersions && validation.selection.includes('M15'))
  → refus « Le film (M15) est impossible ici : <raison>. » AVANT toute réservation + nouveau configurateur (sans le film)
if (reel.film && devis M15) {
  choix du scénario (inchangé) ;
  if (versionsFilm !== undefined) { v = choixVersionAtelier(versionsFilm, validation);   // obligatoire, relue MAINTENANT
    if (!v.ok) → refus motivé AVANT réservation + nouveau configurateur ; version = v.version }
  saisieFilm = saisieDuScenario(choix.candidat, version);   // film_scenario.conception_id + version_n
}
```
`avecVersionsAtelier` n'ajoute les versions que si la liste n'est pas vide, que le bloc est en grille 2026-12-f et que M15 y
est vendable. Refus possibles : aucune version / illisibles ; version non choisie ; version **inconnue** (clé bien formée
mais absente de la liste du projet, ex. version d'une autre conversation ou numéro inventé).

### 2.7 Branchement — `copilot-chat/index.ts`

AVANT
```ts
… avecMissionFilm(avecMissionM07(…), lire, { scenarios: () => sourceScenariosFilm(…) })
```
APRÈS
```ts
import { listerVersionsAtelier } from '../_shared/mission-file/versionsAtelier.ts';
… avecMissionFilm(avecMissionM07(…), lire, {
    scenarios: () => sourceScenariosFilm(…),
    versions: () => listerVersionsAtelier(getAdmin(), auth?.userId ?? null, <conversation_id du contexte>),
  })
```
Lecture seule (client service_role, toujours filtrée par `user_id` = JWT vérifié). Éteint : `avecMissionFilm` ne lit pas
`o.versions` (même objet rendu).

### 2.8 Exécutant du film — `_shared/mission-file/filmMission.ts`

AVANT
```ts
export interface ChoixFilm { scenario; empreinte; conceptionId: string | null }
// lireChoixFilm : … return { ok: true, choix: { scenario, empreinte, conceptionId } };
// prealableFilm → { film: { scenario, empreinte, conception_id } }
const conceptionId = choix.conceptionId ?? (await lirePont(…)).conceptionId ?? null;
const version = await port.derniereVersion(conceptionId);
if (!version) throw new PanneModule('aucune maquette à filmer : la conception n’a aucune version enregistrée dans l’Atelier 3D');
```
APRÈS
```ts
export interface ChoixFilm { scenario; empreinte; conceptionId: string | null; versionN: number | null }
// lireChoixFilm : version_n facultatif ; présent → entier 1..999 999 ET conception_id présent, sinon
//   « maquette du devis : version de l’Atelier 3D invalide » (panne motivée → remboursé)
// prealableFilm → { film: { scenario, empreinte, conception_id, ...(versionN ? { version_n }) } }
if (choix.versionN !== null) {
  const choisie = port.versionEnregistree ? await port.versionEnregistree(conceptionId, choix.versionN) : null;
  if (!choisie) throw new PanneModule(`la version ${n} de l’Atelier 3D choisie au devis est introuvable chez le propriétaire : rien n’est filmé`);
  → deposerFilm({ conception: choisie, … })            // JAMAIS une autre version
}
// saisie d'avant (sans version_n) : derniereVersion, exactement comme avant.
```

### 2.9 Configurateur du chat — `src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx`

AVANT : modules, scénario du film (FILM-L5-1), total, confirmation ;
`peutValider = … && (!filmRequis || scenarioChoisi !== null)`.

APRÈS
- si `versionAtelierRequise(selection, bloc)` : fieldset « **Version de l’Atelier 3D à filmer (obligatoire)** » (boutons
  radio, libellé, « (la plus récente, proposée par défaut) », « enregistrée le jj/mm/aaaa » fuseau de Paris), la plus
  récente pré-choisie ; sans choix : alerte et « Valider la mission » inactif ;
  `peutValider = … && (!versionRequise || versionChoisie !== null)` ; la validation porte `versionAtelier` ;
- confirmation : « Maquette filmée : <libellé> (version enregistrée dans l’Atelier 3D ; une version enregistrée plus tard
  ne sera pas filmée). » ;
- M15 « Impossible ici » faute de version : sous la raison, la consigne `CONSIGNE_ATELIER_FILM` (case désactivée, comme
  tout module impossible).
- Bloc sans `versionsAtelier` et sans cette raison : HTML identique (vérifié : `configM07Front1`, `filmL51Front`, `rendu`).

## 3. Interrupteurs

| Interrupteur | Défaut | Effet allumé |
|---|---|---|
| `COPILOT_MISSION_FILM=actif` (serveur, existant) | éteint | + § 2.5-2.7 (versions lues, choix au devis), avec ceux de M07 |
| (aucun nouvel interrupteur) | — | la source de versions est branchée dans index.ts, lue seulement derrière `COPILOT_MISSION_FILM` |

Éteint : `avecMissionFilm` rend le même objet → aucune lecture des versions, bloc, devis, messages et missions identiques ;
`filmMissionEteint.test.ts` : `eteint-avant.json` **identique à l'octet près**.

## 4. Tests

Lancés dans la VM (clone sparse), un fichier par appel. Serveur :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <f>`.
Site : `ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

Nouveaux :
- `supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts` — **8/8** :
  1. source : versions du projet de la conversation (conception du chat ET conception fille par `mission_origine_id`),
     plus récentes d'abord ; exclues : version sans modèle, modèle hors du dossier du propriétaire, autre conversation,
     conception archivée, autre utilisateur ; clés « va1-… » ; panne de lecture levée ;
  2. éteint : même objet ;
  3. **devis avec version** : versions dans le bloc, la plus récente par défaut, consigne « OBLIGATOIRE » au modèle, bloc
     valide au contrat (clé mal formée → bloc refusé), choix requis seulement avec M15 ;
  4. **devis sans aucune version** : M15 « impossible ici » avec la raison, non coché, consigne vers l'Atelier ; validation
     contenant M15 → refusée, **rien lancé** ; lecture en panne → « illisibles », impossible ici aussi ;
  5. validation : aller-retour du message (`version_atelier`), version choisie posée dans `film_scenario`
     (`conception_id`, `version_n`), acceptée par `prealableFilm` ; sans version → refusée ; **version inconnue**
     (autre conversation, numéro inventé) → refusée, rien lancé ;
  6. saisie : `version_n` exige une conception et un entier ≥ 1 ; saisie d'avant acceptée ;
  7. **le film filme la version choisie** : vrai exécutant + vrai dépôt serveur (faux client en mémoire) → fiche du travail
     `conception = { C1, n: 2, modele-v2 }` alors que v3 existe ; témoin sans `version_n` → v3 (règle d'avant) ;
  8. version choisie disparue ou modèle hors du dossier → panne motivée, **aucun dépôt**.
- `src/spaces/copilot/rendu/filmPontAtelierFront.test.ts` — **3/3** (+1 aperçu facultatif `FILM_PONT_APERCU`, lancé ici :
  2 pages écrites) : configurateur réel avec versions (fieldset, défaut coché, date, bouton actif) ; sans version (M15
  « Impossible ici », case désactivée, raison + consigne) ; source non branchée (rien de plus).

Existants, SANS modification :
- serveur — **`film-l5-1` 10/10**, **`mission-film` 4/6 (l. 65 et 88 : D-L5-1 en attente, inchangé)**,
  **`filmMission` 11/11**, **`filmMissionEteint` 2/2 (octet près)**, `fileStudioServeur` 7, `configurateur` 7, `blocs` 12,
  `mission-carte` 5, `mission-carte-reel` 8, `-interrupteur` 3, `-tick` 2, `-documents` 9 (+4 sautés), `mission-m07` 5,
  `mission-fond` 6, `mission` 48, `mission-m06-1` 11, `parcours-mission-1` 14, `parcours-integration-1` 4, `-2` 6, `-3` 4,
  `studio-mission` 2, `vis46-films-chat` 9, `film-titre-1` 9, `branchements-chat-2` 6 ; mission-file `fond` 3, `tranche` 6,
  `missionM07` 6, `parcoursIntegration` 5, `parcoursIntegration2` 4 ; **goldens** `registre-golden` 17,
  `mission-carte-golden` 11, `urbanisme-golden` 11.
- site — **`filmL51Front` 7 (+1 sauté)**, `configM07Front1` 6 (+1 sauté), `configurateur` 6, `configurateurPrix` 3,
  `parcoursAffichage1` 7, `rendu` 19, `reponseMission` 3.

`taille-deploiement` **5/5** : copie déployée de copilot-chat **3 596 155 → 3 607 125 octets** (+10 970 ; 254 → 255
fichiers), sous 4 000 000.

tsc `--strict --noEmit` : `copilot-chat/index.ts` entier + `film-pont-atelier-1.test.ts` + `versionsAtelier.ts`
(`tsconfig.index.json`) **0 erreur** ; `ConfigurateurMission.tsx` + `filmPontAtelierFront.test.ts` (options de
`tsconfig.app.json`, alias `@/` et `@shared/`, types node) **0 erreur**.

ESLint (configuration du dépôt, mêmes versions de paquets installées hors du montage pour la vitesse) sur les 10 fichiers
touchés/créés + `index.ts` : **aucun problème nouveau**. Problème déjà présent, inchangé : `configurateur.ts` l. 290
(`no-irregular-whitespace`, espaces insécables de `prixSaisiNet`) ; `index.ts` : 1 problème avant, 1 après.

## 5. Limites

1. **Aucun essai réel** : ni chat de production, ni base, ni worker. Les requêtes `listerVersionsAtelier`
   (`.in`, `.neq`, `.not('modele_ref','is',null)`, `.order`) sont vérifiées sur un faux client qui les interprète ; la
   première lecture réelle se fera à l'essai L0.
2. **Le client doit enregistrer une version dans l'Atelier 3D AVANT le devis.** Pour une mission à la carte neuve (M07 +
   M15 dans le même devis), la conception fille n'existe pas encore au devis : M15 n'est vendable que si la conversation
   a déjà une conception avec une version (mission de conception du chat). Le pont M07 → Atelier (§ 6) lèvera cette limite.
3. « Projet de la conversation » = missions portant ce `conversation_id`. Une conception ouverte depuis une autre
   conversation n'est pas proposée (choix volontaire : pas de fuite entre projets).
4. Une version enregistrée APRÈS le devis n'est pas filmée (la version choisie est figée dans la saisie). Dit dans la
   confirmation. Si la version choisie est supprimée avant le tournage : panne motivée → remboursé (jamais une autre).
5. Au plus 8 versions proposées (les plus récentes, toutes conceptions du projet confondues).
6. Le lien vers l'Atelier est une **consigne** (texte), pas un bouton : le configurateur (`rendu/`) ne dépend d'aucun
   magasin de l'agent ; ouvrir le panneau demanderait d'importer `agentUi.store` dans le rendu des blocs (D-FPA-2).
7. Saisie de mission d'avant (sans `version_n`) : comportement de FILM-L5-1 conservé (dernière version via le pont).

## 6. Pont M07 → Atelier (DOCUMENTÉ, non codé)

But : que la maquette produite par le moteur (M07) devienne une **version enregistrée de l'Atelier**, filmable par M15
sans action du client, et proposée au devis (« la maquette que produira M07 »).

**Ce que M07 produit aujourd'hui** (`dossierMoteur.ts`, `projet/pontMission.ts`) : une version de projet **Project Core
v2** (ProjectGraph, bâtiment créé par `creer-batiment` du moteur) dans le projet de la mission (`etat.mission_pont.projetId`
/ `versionId`), plus les livrables du travail moteur (DPGF chiffrée, IFC, plans) et `donnees.maquette`/`dossierProjet`
(SDP, logements mesurés). La conception fille (`agent_conceptions`, `assurerConceptionFille`) est créée mais **sans
version**.

**Ce qu'attend l'Atelier / le worker du film** (contrat `CONTRAT_CONCEPTION.md`, `fileStudioServeur.ts`) : une ligne
`agent_conception_versions` = `{ conception_id (fille), user_id, n = version_courante + 1, origine, resume, metriques
(MetriquesModele : emprise_m2, sdp_m2, shab_m2, nb_logements, typologies, niveaux, hauteur_m, pleine_terre_m2,
places_stationnement, precision), conformite (ControleRegle[]), bilan?, modele_ref }` et le fichier
`<user>/<conception>/modele-v<n>-<8 hex>.mstudio.json` dans le seau `agent-conception` (projet Studio sérialisé, celui que
l'Atelier écrit à « Enregistrer cette version »).

**À convertir**
1. ProjectGraph v2 (version du moteur) → projet Studio sérialisé `.mstudio.json`. C'est le point dur : le format
   `.mstudio.json` est défini par le Studio (dépôt MimmozIA Studio, `conception.enregistrer`) ; il faut soit un
   convertisseur pur côté serveur (ProjectGraph → modèle Studio), soit faire produire le `.mstudio.json` par le moteur
   lui-même (livrable supplémentaire `studio: {}` du travail `dossier-projet`, même machine) — **recommandé**, une seule
   règle de géométrie.
2. Métriques : `MetriquesModele` depuis `donnees.maquette` (sdpM2, logements) + programme M06 (typologies, SHAB) ;
   `precision = 'auto'`, `places_stationnement` / `pleine_terre_m2` seulement si mesurés (sinon `null`, jamais inventés).
3. Conformité : `ControleRegle[]` depuis le contrôle du gabarit du moteur (`controleGabaritMoteur`, M03).
4. `origine` : la contrainte SQL n'admet que `generation | modification_clic | modification_texte | plan_relu` →
   `generation` (aucune migration) ou nouvelle valeur `moteur_m07` (migration, décision d'Albé).

**Où**
- NOUVEAU `_shared/mission-file/pontAtelier.ts` : `enregistrerVersionMoteur({ db, identite, conceptionId, modele, metriques,
  conformite })` — dépôt du fichier (seau `agent-conception`, chemin du propriétaire), insertion de la version (n relu,
  23505 → relire et réessayer, comme `conceptionApi.enregistrerVersion`), au nom de l'IdentiteMission.
- Appel : à la **finalisation de M07** (`dossierMoteur.ts`, propriété de l'agent SECOND-BILAN-RECALC-1 / M07 — à faire
  par eux ou après eux), après `assurerConceptionFille`, et noter `etat.mission_pont.versionAtelier = { conceptionId, n }`.
- Devis : `listerVersionsAtelier` proposerait en plus une entrée « Maquette produite par M07 (à venir) » quand M07 est
  coché ; la saisie porterait `version_source: 'm07'` et `filmMission.enfiler` lirait `etat.mission_pont.versionAtelier`
  (M15 dépend déjà de M07, donc la version existe quand M15 démarre).
- Tests : version écrite une seule fois par mission, chemin dans le dossier du propriétaire, film de cette version.

## 7. Réutilisation par M14 (agent IMAGES-MISSION-1)

Si M14 doit partir de la même maquette : au devis, appeler `listerVersionsAtelier(db, userId, conversationId)` puis
`versionsAtelierDevis(...)` (bloc) ; à la validation, `choisirVersionAtelier(versions, cle)` (refus si null) ; poser
`{ conception_id, version_n }` dans la saisie de M14 ; dans l'exécutant, relire par
`portStudioServeur(db, identite).versionEnregistree(conceptionId, n)` (null → panne motivée, jamais une autre version).
Le bloc porte aujourd'hui UN choix de version (`versionsAtelier`, requis quand M15 est coché) ; pour un choix commun à
M14 et M15, étendre `versionAtelierRequise` à `['M14','M15']` (une ligne) — **décision D-FPA-3**.

## 8. Décisions pour Albé

- **D-FPA-1 — version figée au devis** (recommandé, fait) ou « dernière version au moment du tournage ».
- **D-FPA-2 — lien vers l'Atelier** : consigne texte (fait) ou bouton « Ouvrir l'Atelier 3D » dans le configurateur
  (import de `agentUi.store` dans le rendu des blocs).
- **D-FPA-3 — même version pour M14 et M15** (un seul choix) ou un choix par module.
- **D-FPA-4 — pont M07 → Atelier** (§ 6) : `.mstudio.json` produit par le moteur (recommandé) ou convertisseur serveur ;
  `origine = 'generation'` (sans migration, recommandé) ou nouvelle valeur `moteur_m07`.
- **D-L5-1** (en attente, FILM-L5-1 § 0) : inchangée.

## 9. Vérification et essai visuel (PowerShell, sur le PC)

Dossier de travail séparé (le dossier principal reste sur `main`), jonction `node_modules`, copie de `.env.local`, puis retrait :

```powershell
$env:GIT_PAGER = "cat"
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -4 film-pont-atelier-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat film-l5-1 film-pont-atelier-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\_wt-film-pont film-pont-atelier-1
cmd /c mklink /J C:\Users\maigr\Dev\_wt-film-pont\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Copy-Item C:\Users\maigr\Dev\mimmoza-front-v2\.env.local C:\Users\maigr\Dev\_wt-film-pont\.env.local
cd C:\Users\maigr\Dev\_wt-film-pont

# 1) Tests serveur
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @(
  "supabase/functions/copilot-chat/agent/film-pont-atelier-1.test.ts",
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/rendu/tests/fileStudioServeur.test.ts",
  "supabase/functions/_shared/mission-carte/configurateur.test.ts",
  "supabase/functions/_shared/conversation/blocs.test.ts",
  "supabase/functions/copilot-chat/agent/mission-carte.test.ts",
  "supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $T) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 2) Tests du site + tsc
$F = @(
  "src/spaces/copilot/rendu/filmPontAtelierFront.test.ts",
  "src/spaces/copilot/rendu/filmL51Front.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json

# 3) Essai visuel — pages HTML d'aperçu (données d'ESSAI) : configurateur avec versions de l'Atelier ; sans aucune version
$env:FILM_PONT_APERCU = "C:\Users\maigr\Dev\_wt-film-pont\_apercu-film-pont"
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/filmPontAtelierFront.test.ts
Remove-Item Env:FILM_PONT_APERCU
Start-Process C:\Users\maigr\Dev\_wt-film-pont\_apercu-film-pont\1-configurateur-versions-atelier.html
Start-Process C:\Users\maigr\Dev\_wt-film-pont\_apercu-film-pont\2-configurateur-sans-version.html

# Retrait : la jonction d'abord (rmdir ne supprime QUE le lien, pas le node_modules d'origine), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-film-pont\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-film-pont
```
(`--force` : le dossier contient `.env.local` et les pages d'aperçu, non suivis.)

Attendu : `film-pont-atelier-1` 8/8, `filmPontAtelierFront` 4/4 avec l'aperçu (3/3 + 1 sauté sans), `film-l5-1` 10/10,
`mission-film` **4/6** (l. 65 et 88, D-L5-1), tous les autres verts, tsc sans erreur.

À regarder dans l'aperçu : page 1 — sous les modules, « Version de l’Atelier 3D à filmer (obligatoire) », « Version 3 ·
parcelle 00000000ZZ0001 (Essai) (la plus récente, proposée par défaut) » cochée, « enregistrée le 10/12/2026 », bouton
« Valider la mission » actif ; page 2 — M15 grisé « Impossible ici », raison « aucune version enregistrée dans l’Atelier 3D
pour ce projet : enregistrez d’abord une version dans l’Atelier 3D » et la consigne « Ouvrez l’Atelier 3D (panneau Missions,
onglet Conception), cliquez « Enregistrer cette version »… ».

Mise en production (AUTRE conversation) : rien de plus que FILM-L5-1 (`COPILOT_MISSION_FILM=actif` avec ceux de M07) ;
la source de versions est branchée d'office derrière cet interrupteur. Retour arrière : `supabase secrets unset
COPILOT_MISSION_FILM`.

## 10. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier ; site React/Vite + Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2,
branche proposée « film-pont-atelier-1 » depuis « film-l5-1 » (b43edaec). Pas de push, pas de déploiement, aucune
migration, aucun prix changé. Le module M15 « Film 60 s » (14 900 jetons) est rendu par le worker Unreal du PC
(studio_jobs) en tâche de fond de la mission à la carte, derrière COPILOT_MISSION_FILM=actif (éteint par défaut). Il ne
sait filmer qu'une VERSION ENREGISTRÉE de l'Atelier 3D (agent_conception_versions : conception_id, n, modele_ref
<user>/<conception>/modele-v<n>[-hex].mstudio.json). La maquette du moteur (M07) n'en est pas une. Décision D-FM-2 : au
devis, le client choisit une version de l'Atelier du projet.

FAIT :
1. supabase/functions/_shared/mission-file/versionsAtelier.ts (nouveau, réutilisable par M14) : listerVersionsAtelier(db,
   userId, conversationId) = agent_missions(conversation) → agent_conceptions(mission_id ou mission_origine_id, statut ≠
   archive) → agent_conception_versions(modele_ref dans le dossier du propriétaire), plus récentes d'abord, ≤ 8 ;
   versionsAtelierDevis (libellé « Version n · parcelle IDU (commune) · résumé ») ; cleVersionAtelier « va1-<uuid>-v<n> » ;
   choisirVersionAtelier (relue parmi la liste courante).
2. Bloc configurateur_mission : versionsAtelier[] {cle, n, libelle, creeLe} + versionAtelierDefaut (blocs.ts, validés).
   configurateur.ts : ValidationMission.versionAtelier (action version_atelier), versionAtelierRequise (M15 coché +
   versions), versionAtelierParDefaut, RAISON_SANS_VERSION_ATELIER, CONSIGNE_ATELIER_FILM, consigneModuleImpossible.
3. copilot-chat : mission-film.ts avecMissionFilm(..., { scenarios, versions }) ; saisieDuScenario(candidat, version) →
   film_scenario {empreinte, scenario, conception_id, version_n}. mission-carte.ts : versions lues une fois ; aucune →
   M15 « impossible ici » (raison ci-dessus) ; lecture en panne → impossible ici aussi ; versions dans le bloc (la plus
   récente par défaut) ; à la validation : version OBLIGATOIRE et relue, sinon refus AVANT réservation + nouveau
   configurateur. index.ts : versions: () => listerVersionsAtelier(getAdmin(), userId, conversation_id).
4. filmMission.ts : version_n lu (entier ≥ 1, exige conception_id) ; enfiler filme port.versionEnregistree(conceptionId, n)
   (nouvelle méthode facultative de PortStudioServeur, fileStudioServeur.ts) ; introuvable → panne motivée (remboursé),
   jamais une autre version ; sans version_n : derniereVersion comme avant.
5. ConfigurateurMission.tsx : fieldset radio « Version de l'Atelier 3D à filmer (obligatoire) », plus récente pré-choisie,
   validation bloquée sans choix, rappel dans la confirmation ; consigne vers l'Atelier sous M15 « Impossible ici ».
6. Tests : film-pont-atelier-1.test.ts 8/8, filmPontAtelierFront.test.ts 3/3 (+ aperçu FILM_PONT_APERCU=<dossier>) ;
   existants verts ; éteint = eteint-avant.json à l'octet près ; goldens 17/11/11 ; taille copilot-chat 3 607 125 octets
   (< 4 000 000) ; tsc 0 erreur ; ESLint : aucun problème nouveau.

ATTENTION : mission-film.test.ts l. 65 et 88 échouent toujours (décision D-L5-1 en attente, FILM-L5-1 § 0) ; non modifiées.

RESTE À FAIRE : pont M07 → Atelier (journal § 6 : .mstudio.json produit par le moteur, version écrite à la finalisation
de M07 dans dossierMoteur.ts, origine 'generation') ; décisions D-FPA-1 à 4 ; essai réel L0.
```
