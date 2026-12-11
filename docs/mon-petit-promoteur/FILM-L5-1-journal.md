# FILM-L5-1 — journal (10-11/12/2026)

Branche **`film-l5-1`**, créée depuis **`film-mission-1`** (`b87ad62a`). C'est une PROPOSITION : pas de push, aucun
déploiement, aucune migration appliquée, aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la
base, aucun outil MCP Supabase, aucun prix changé, aucune donnée inventée (scénarios et chemins des tests = données
d'ESSAI nommées comme telles). Dossier principal du site laissé sur `main`. Travail fait dans un clone `--shared` sparse
de la VM (`/tmp/film-l5-1`, supprimé à la fin), branche renvoyée par `git fetch` dans le dépôt monté.

Fichiers interdits **non touchés** : `_shared/urbanisme/**`, `gpu-parcelle-v1`, logique M06 de `_shared/mission-carte`
(seul `configurateur.ts` y est modifié : choix du scénario et grille du bloc), fichiers des variantes,
`dossierMoteur.ts` (seulement importé, comme avant), second bilan, `_shared/billing/catalogue.ts`. Grilles candidates :
**non modifiées** (2026-12-f est seulement LUE par `grilleDuBloc`).

Plan : `C:\Users\maigr\Dev\_mimmoza-agents\film-chat-1\FILM-CHAT-1.md`, lot **L5** et partie interface du lot **L6**.
Raccord 4K : journal `FILM-WORKER-4K-1` (dépôt Studio, branche `film-worker-4k-1`, § 5).

| Commit | Contenu |
|---|---|
| `e3a5f25b` | code : L5 (scénario au devis), rapport de mission (film), avis au client, raccord 4K |
| `69da2521` | tests (17 nouveaux) |
| `b9a0b47d` | tests : aperçu visuel facultatif (`FILM_L5_APERCU`) |
| (ce commit) | ce journal |

Aucun golden créé ni régénéré (registre 17/17, mission-carte 11/11, urbanisme 11/11, `eteint-avant.json` identique à
l'octet près). **Aucune assertion existante modifiée** — voir le § 0 : deux assertions de `mission-film.test.ts`
encodaient « lot L5 non fait » et échouent désormais.

## 0. À LIRE D'ABORD — deux assertions existantes en échec (verrou L5 levé)

La consigne demandait à la fois « passe `SCENARIO_AU_DEVIS_OUVERT` à `true` » et « aucune assertion existante
modifiée ». Or `supabase/functions/copilot-chat/agent/mission-film.test.ts` (FILM-MISSION-1) affirme précisément que
le lot L5 n'est pas fait. J'ai suivi la consigne (constante à `true`) et **je n'ai pas touché au test** (une tentative de
modification a d'ailleurs été refusée par le garde-fou de la session). Résultat : `mission-film.test.ts` = **4/6**, les
deux échecs sont ces deux assertions, et seulement elles (le reste de ces deux tests passe).

Correction proposée, **À VALIDER PAR ALBÉ** (à appliquer par lui ou sur son accord explicite) :

l. 65 — AVANT
```ts
  assert.equal(SCENARIO_AU_DEVIS_OUVERT, false, 'lot L5 non fait : M15 ne se vend pas encore dans le chat');
```
APRÈS
```ts
  // FILM-L5-1 : lot L5 fait ; sans source de scénarios branchée (cas de ce test), M15 reste « impossible ici », même raison.
  assert.equal(SCENARIO_AU_DEVIS_OUVERT, true, 'lot L5 fait (FILM-L5-1)');
```
l. 88 — AVANT
```ts
  assert.equal(raisonFilmImpossible(env()), 'choix du scénario du film au devis pas encore ouvert');
```
APRÈS
```ts
  assert.equal(raisonFilmImpossible(env()), null);
  assert.equal(raisonFilmImpossible(env(), { scenarioAuDevis: false }), 'choix du scénario du film au devis pas encore ouvert');
```
Les autres assertions de ce fichier (dont « M15 impossible ici … pas encore ouvert » l. 70-72 quand aucune source n'est
branchée) restent vraies : `avecMissionFilm` sans source de scénarios garde la raison d'avant.
Si Albé préfère garder le verrou fermé : remettre `SCENARIO_AU_DEVIS_OUVERT = false` (une ligne) ; tout le reste du lot
reste inactif et le test d'origine repasse (mais `film-l5-1.test.ts` vérifie la constante à `true`, 2 tests à adapter).

## 1. Constat de départ (vérifié)

- `index.ts` n'appelait **pas** `avecMissionFilm` : même avec `COPILOT_MISSION_FILM=actif`, l'outil `mission_carte` du chat
  ne voyait jamais `reel.film` (M15 restait « bientôt »). Branché ici (§ 2.5), même objet rendu interrupteur éteint.
- Une mission à la carte n'a **pas de rapport rédigé** (`mission_carte_cloturer` avec `p_rapport: null`) :
  `RapportMission.tsx` rendait `null` et `PanneauMissions.tsx` ne l'affichait même pas. Les résultats sont dans le chat
  (blocs) ; le film livré est dans `agent_missions.etat.mission_file.modules.M15` (données) et l'état facturable dans
  `agent_mission_modules` (statut, raison, jetons remboursés), tous deux lisibles par le propriétaire (RLS).
- Mécanisme d'avis existant : `publierDansConversation` (mission-fond.ts) publie, à la clôture, un message dans la
  conversation de la mission. Aucun système de notification (cloche, toast, push) ni de courriel n'existe pour les missions.

## 2. AVANT → APRÈS

### 2.1 Contrat des blocs — `_shared/conversation/blocs.ts`

AVANT
```ts
export interface BlocConfigurateurMission extends BlocBase { …; readonly statut?: 'proposition' | 'validee'; }
case 'configurateur_mission': { const b = base(o, chemin, [..., 'fictif', 'statut']); … }
```
APRÈS (champs facultatifs ; absents : bloc et validation identiques)
```ts
export interface BlocConfigurateurMission extends BlocBase { …; readonly statut?: …;
  readonly scenariosFilm?: readonly ScenarioFilmDevis[];   // 1 à 8
  readonly scenarioFilmDefaut?: string; }                  // « sf1-xxxxxxxx »
export interface ScenarioFilmDevis { empreinte; titre (≤120); resume (≤1600); dureeS; origine: 'carte'|'message'|'standard' }
export const RE_EMPREINTE_SCENARIO = /^sf1-[0-9a-f]{8}$/;
case 'configurateur_mission': { const b = base(o, chemin, [..., 'statut', 'scenariosFilm', 'scenarioFilmDefaut']); … validés }
```

### 2.2 Configurateur pur — `_shared/mission-carte/configurateur.ts`

AVANT
```ts
export function grilleDuBloc(b) { return grilleDeVersion(b.versionGrille, b.empreinteCatalogue, true); }
export interface ValidationMission { …; readonly prixVenteHtM2?: number; }
contexte: { …, ...(prix ? { prix_vente_ht_m2 } : {}) }            // actionValidation
return { …, ...(prix !== undefined ? { prixVenteHtM2: prix } : {}) } // lireValidation
```
APRÈS
```ts
export function grilleDuBloc(b) {
  return grilleFilmDeVersion(b.versionGrille, b.empreinteCatalogue, true) ?? grilleDeVersion(b.versionGrille, b.empreinteCatalogue, true);
}
export function scenarioFilmRequis(selection, b) { return selection.includes('M15') && !!b.scenariosFilm?.length; }
export function scenarioFilmParDefaut(b) { … défaut s'il est dans la liste, sinon le premier, sinon null }
export function empreinteScenarioNette(v) { … « sf1-xxxxxxxx » ou undefined }
export interface ValidationMission { …; readonly prixVenteHtM2?: number; readonly scenarioFilm?: string; }
contexte: { …, ...(empreinteScenarioNette(v.scenarioFilm) ? { scenario_film: v.scenarioFilm } : {}) }
return { …, ...(scenario ? { scenarioFilm: scenario } : {}) }       // empreinte mal formée : ignorée
```
`grilleDuBloc` ne reconnaît 2026-12-f que si la version ET l'empreinte la désignent ; tout autre bloc garde sa grille.

### 2.3 Ouverture de M15 et scénarios — `copilot-chat/agent/mission-film.ts` (+ NOUVEAU `mission-film-scenarios.ts`)

AVANT
```ts
export const SCENARIO_AU_DEVIS_OUVERT = false;
export function avecMissionFilm(deps, lire) { … film: { raisonImpossible: raisonFilmImpossible(lire, { fond: !!reel.fond }) } … }
```
APRÈS
```ts
export const SCENARIO_AU_DEVIS_OUVERT = true;   // lu SEULEMENT derrière COPILOT_MISSION_FILM=actif
export function candidatsScenarioFilm(src: SourceScenariosFilm | null): CandidatScenarioFilm[]   // pur
export function saisieDuScenario(c) { return { film_scenario: { empreinte, scenario } }; }
export function avecMissionFilm(deps, lire, o: { scenarios?: () => Promise<SourceScenariosFilm | null> } = {}) {
  if (!reel || !missionFilmActive(lire)) return deps;                 // éteint : MÊME objet (inchangé)
  const source = SCENARIO_AU_DEVIS_OUVERT ? o.scenarios : undefined;
  … film: { raisonImpossible: raisonFilmImpossible(lire, { fond: !!reel.fond, scenarioAuDevis: !!source }),
            ...(source ? { scenarios: async () => candidatsScenarioFilm(await source().catch(() => null)) } : {}) }
}
```
Scénarios proposés (au plus 6, valides **sans correction**, sans doublon), dans cet ordre : scénario **choisi** sur la
dernière carte « Scénario du film » de la conversation, les autres propositions de cette carte, les scénarios envoyés par
l'utilisateur (blocs ```` ```mimmoza-scenario``` ````) ; si la conversation n'en a aucun : les **scénarios standard du chat**
(`proposerScenarios(capacitesDepuisBrief({}))`, le code du film automatique de VIS-46, déterministe). Le premier est le
défaut. `mission-film-scenarios.ts` lit la conversation (lecture seule, `DepotFilms` de VIS-46 : `derniereCarte`,
`lireBlocScenario`) ; erreur de lecture → aucun scénario de la conversation (repli standard).

### 2.4 Outil `mission_carte` — `copilot-chat/agent/mission-carte.ts`

AVANT
```ts
readonly film?: { readonly raisonImpossible: string | null };
const bloc = blocConfigurateur({ …, ...options(g) });
const nouveau = async (titre) => blocConfigurateur({ … });
const fond = reel.fond ? await reel.fond.lancer(validation, devis, validation.prixVenteHtM2 !== undefined ? { [CHAMP_PRIX_SAISI]: … } : {}) : null;
… ...(validation.prixVenteHtM2 !== undefined ? { saisies: { [CHAMP_PRIX_SAISI]: … } } : {}),
```
APRÈS (`reel.film` absent = interrupteur éteint : chemins identiques)
```ts
readonly film?: { readonly raisonImpossible: string | null; readonly scenarios?: () => Promise<readonly CandidatScenarioFilm[]> };
const bloc = await avecScenariosFilm(reel, blocConfigurateur({ …, ...options(g) }));   // + noteScenarioFilm(bloc) au modèle
const nouveau = async (titre) => await avecScenariosFilm(reel, blocConfigurateur({ … }));
let saisieFilm = {};
if (reel.film && devis.lignes.some((l) => l.code === 'M15')) {
  const choix = await choixScenarioFilm(reel.film, validation);   // obligatoire, relu par empreinte parmi ceux proposés
  if (!choix.ok) return { status: 'error', message: `${raison} Rien n’est lancé ni débité. …`, data: { refus, nouveau configurateur } };
  saisieFilm = saisieDuScenario(choix.candidat);
}
const fond = reel.fond ? await reel.fond.lancer(validation, devis, { ...(prix ? { [CHAMP_PRIX_SAISI]: … } : {}), ...saisieFilm }) : null;
… ...(prix || saisieFilm non vide ? { saisies: { …prix, ...saisieFilm } } : {}),
```
`avecScenariosFilm` n'ajoute les scénarios que si le bloc est dans la grille 2026-12-f et que M15 y est vendable. Le refus
a lieu AVANT toute réservation. Consigne au modèle : « le CHOIX DU SCÉNARIO est OBLIGATOIRE … « <titre> » par défaut …
N'invente aucun autre scénario ».

### 2.5 Branchement — `copilot-chat/index.ts`

AVANT
```ts
… executerOutilMissionCarte(input, ctx, avecMissionM07(avecMissionDeFond(dependancesReelles({…}), {…}), lire))
```
APRÈS
```ts
… executerOutilMissionCarte(input, ctx, avecMissionFilm(avecMissionM07(avecMissionDeFond(dependancesReelles({…}), {…}), lire), lire, {
    scenarios: () => sourceScenariosFilm(depotFilmsSupabase(getAdmin()), auth?.userId ?? null, <conversation_id du contexte>),
  }))
```

### 2.6 Configurateur du chat — `rendu/composants/ConfigurateurMission.tsx`

AVANT : modules, total, confirmation ; `peutValider = aJour && envoyer && lignes && !erreurs`.
APRÈS : si `scenarioFilmRequis(selection, bloc)` — fieldset « **Scénario du film (obligatoire)** » (boutons radio, titre,
« (proposé par défaut) », durée, origine, « Voir les plans » = résumé), défaut pré-choisi ; sans choix : alerte et bouton
« Valider » inactif ; la confirmation rappelle le scénario et la règle (1080p, 4K seulement si produite, remboursé sous
7 jours) ; `messageValidation(…, scenarioFilm)`. Bloc sans `scenariosFilm` : HTML identique (vérifié par
`configM07Front1`, fixtures d'avant au caractère près).

### 2.7 Rapport de mission — `agent/RapportMission.tsx`, `agent/PanneauMissions.tsx`, NOUVEAU `agent/film/*`

AVANT
```tsx
if (!modele) return null;                                           // RapportMission
{(mission.rapport || mission.rapport_brut != null) && <RapportMission … />}   // PanneauMissions
```
APRÈS (interrupteur du site `MISSION_FILM_SITE_ACTIF = false` : identique)
```tsx
const film = filmMissionAffichable(mission, missionFilmSiteActif());   // mission_carte + interrupteur
if (!modele) return film ? <section …><CarteFilmMission missionId={mission.id} version={mission.maj_le} /></section> : null;
… <CarteConceptionPrete … />{film && <CarteFilmMission … />}
{(mission.rapport || mission.rapport_brut != null || filmMissionAffichable(mission, missionFilmSiteActif())) && <RapportMission … />}
```
- `filmMissionApi.ts` : ligne M15 de `agent_mission_modules` (statut, raison, jetons_rembourses) + **seulement**
  `etat->mission_file->modules->M15` (sélection JSON de PostgREST, jamais le point entier).
- `filmMissionLogique.ts` (pur) : `vueFilmMission` → `livre` (MP4 final 1080p, affiche, durée, 4K facultative) /
  `livre_sans_lien` (aperçu ou chemin illisible : aucun lecteur) / `attente` (« Rendu en cours sur le poste de
  production, jusqu'à 7 jours … remboursé automatiquement », en file ou %) / `rembourse` (raison + jetons) / `echec` / `absent`.
- `VueFilmMission.tsx` (présentation) ; `CarteFilmMission.tsx` : URL signées 1 h (`urlSigneeRendu`, comme
  `CarteSuiviRendu`), re-signature sur erreur de lecture, relecture à chaque `maj_le` et toutes les 60 s en attente ;
  `useOuvrir4k.ts` : lien 4K **signé au clic** (nom de téléchargement `film-4k.mp4`).

### 2.8 Avis au client — `copilot-chat/agent/mission-fond.ts`

AVANT
```ts
const titre = issue.rapport.statut === 'en_attente_saisie' ? 'Votre mission à la carte attend …' : 'Votre mission à la carte est terminée : voici le récapitulatif.';
publier: (m, issue) => publierDansConversation(d.db, m, issue),
```
APRÈS (éteint, ou mission sans M15 : titres d'avant)
```ts
export function titrePublication(issue, o: { film?: boolean } = {}) { …
  M15 « fait »  → 'Votre film est prêt : le film final (MP4) est affiché ci-dessous et dans le rapport de la mission. <fin>'
  M15 « echec » → 'Votre film n’a pas pu être livré (<raison>) : il vous est remboursé (14 900 jetons). <fin>' }
publier: (m, issue) => publierDansConversation(d.db, m, issue, { film: missionFilmActive(d.lire) }),
```
Le message est publié UNE fois, à la clôture de la mission (M15 dépend de M07 et clôt la mission en pratique). **Rien à
ajouter** pour l'avis dans le chat. Ce qui manque (documenté, non fait) : une pastille « nouveau » sur la conversation ou
une notification hors chat (aucun mécanisme existant ; courriel exclu par la consigne).

### 2.9 Raccord du lien 4K (FILM-WORKER-4K-1) — interrupteur du site `FILM_4K_SITE_ACTIF = false`

NOUVEAU `src/lib/studio/filmSite.ts` : `FILM_4K_SITE_ACTIF`, `MISSION_FILM_SITE_ACTIF` (false), essai local en
développement seulement (`VITE_FILM_SITE_ESSAI_LOCAL=1`, `DEV` vrai, jamais dans `vite build`), `libelleLien4k`.

`travauxLogique.ts` l. 91 et 529-531 — AVANT
```ts
export interface ResultatFilm { video_path; poster_path?; duree_s?; avertissements }
return { video_path: video, poster_path: …, duree_s: …, avertissements };
```
APRÈS
```ts
export interface ResultatFilm { …; video_4k_path?: string | null; video_4k_taille_mo?: number | null; }
export function lireFilm4k(brut, actif = film4kSiteActif()) { … {} éteint, absent ou égal au 1080p }
return { video_path: video, poster_path: …, duree_s: …, avertissements, ...lireFilm4k(brut) };
```
`CarteSuiviRendu.tsx` l. 82-84 et 155-156 — AVANT : lecteur + « Ouvrir le film ». APRÈS : lecteur **toujours sur le
1080p**, + bouton « Télécharger en 4K (xxx Mo) » signé au clic, seulement interrupteur allumé et clé présente.

`dossierClientLogique.ts` l. 190-198 — AVANT : `film = { fichier, affiche, dureeS, apercu }`. APRÈS :
`collecterLivrables(travaux, o: { film4k?: boolean } = {})` ; allumé : `film.fichier4k` (`01-Film/film-du-projet-4k.mp4`,
`tailleMo`). Le fichier reste **hors ZIP** (`preparerDossierClient` ne prend que `fichier` et `affiche`) : **décision
d'Albé**. Paramètre plutôt qu'import : ce fichier reste sans import (copilot-chat, Deno). `preparerDossierClient.ts`
passe `{ film4k: film4kSiteActif() }`.

`_shared/mission-file/filmMission.ts` (finaliser de M15) — AVANT : `donnees.film = { travail_id, video_path, poster_path,
duree_s, empreinte_scenario, qualite }`. APRÈS : `+ video_4k_path, video_4k_taille_mo` seulement si le worker les a
envoyés, dans le dossier de CE travail, en `.mp4`, distincts du 1080p. Bloc `video` et artefact facturé : **inchangés**
(« livré » = le MP4 final 1080p ; la 4K n'est jamais requise).

## 3. Interrupteurs

| Interrupteur | Défaut | Effet allumé |
|---|---|---|
| `COPILOT_MISSION_FILM=actif` (serveur, existant) | éteint | + § 2.3-2.5 et 2.8 (avec ceux de M07, voir FILM-MISSION-1 § 3) |
| `SCENARIO_AU_DEVIS_OUVERT` (constante) | **true** | lue seulement derrière `COPILOT_MISSION_FILM` |
| `MISSION_FILM_SITE_ACTIF` (site, constante) | false | section « Film du projet » du rapport (§ 2.7) |
| `FILM_4K_SITE_ACTIF` (site, constante) | false | 4K lue et proposée (§ 2.9) |
| `VITE_FILM_SITE_ESSAI_LOCAL=1` (`.env.development.local`) | absent | allume les deux du site en `npm run dev` SEULEMENT |

## 4. Tests

Lancés dans la VM (clone sparse), un fichier par appel. Serveur :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <f>`.
Site : `ESBUILD_MODULE=<esbuild Linux>/lib/main.js node --import ./scripts/crochets-tests.mjs --test <f>`.

Nouveaux (17 + 1 facultatif) :
- `copilot-chat/agent/film-l5-1.test.ts` — **10/10** : scénarios proposés (ordre, doublons, standard déterministe, accepté
  par le préalable, scénario corrigé exclu) ; éteint = même objet, sans source = raison d'avant ; **devis avec scénario**
  (M15 14 900 jetons dans 2026-12-f, scénarios du chat, défaut = choisi sur la carte, consigne au modèle, bloc valide au
  contrat, `grilleDuBloc`, choix requis seulement avec M15) ; **validation avec scénario** (saisie `film_scenario`,
  `prealableFilm` OK) ; **refus sans scénario** et scénario inconnu (rien lancé, nouveau configurateur) ; action
  `scenario_film` (aller-retour ; sans scénario : action d'avant) ; `grilleDuBloc` ; source des scénarios (erreur → aucun) ;
  **avis au client** (prêt / remboursé motivé / éteint = titre d'avant) ; raccord 4K du finaliser.
- `src/spaces/copilot/rendu/filmL51Front.test.ts` — **7/7** (+1 sauté sans `FILM_L5_APERCU`) : configurateur réel avec
  scénarios (défaut coché, bouton actif) et sans scénarios ; rapport **1080p seule**, **1080p + 4K** (aucun chemin 4K dans la
  page), **en attente**, **remboursé** (raison, jetons), échec, aperçu / chemin illisible → aucun lecteur, absent → rien ;
  interrupteurs éteints ; raccord 4K éteint = résultat d'avant, allumé = clés 4K (carte de suivi, Dossier 3D).

Existants, SANS modification :
- serveur — billing `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés), `grille-film` 2, `grille-m07` 3,
  `integration14-packs` 3, `mission` 21, `tarifsFonctionnalites` 4 ; conversation `blocs` 12, `formulations-bancaires-formes` 5 ;
  mission-carte `configurateur` 7, `execution` 8, `parcelleCadastrale` 10, `port-supabase` 10 ; mission-file
  `filmMission` 11, **`filmMissionEteint` 2 (éteint = `eteint-avant.json` à l'octet près)**, `fond` 3, `identite` 3,
  `missionM07` 6, `parcoursIntegration` 5, `parcoursIntegration2` 4, `tranche` 6 ; moteur `fileMoteur` 4,
  `fileMoteurServeur` 3 ; rendu `commande` 12, `depotSupabase` 1, `fileStudioServeur` 7, `renouvellementDepot` 7,
  `runpodCommande` 3 ; agent `banque-declenchement-1` 14, `-phase2` 13, `-phase3` 10, `branchements-chat-1-chaine` 12,
  `branchements-chat-2` 6, `film-titre-1` 9, `mission-carte-documents` 9 (+4 sautés), `-interrupteur` 3, `-reel` 8,
  `-tick` 2, `mission-carte` 5, `mission-fond` 6, `mission-m06-1` 11, `mission-m07` 5, `mission` 48,
  `parcours-integration-1` 4, `-2` 6, `-3` 4, `parcours-mission-1` 14, `studio-mission` 2, `vis17-parcours` 5,
  `vis46-films-chat` 9, `vis60-dossier-client` 8, `vis60-machine-rendu` 3 ; **goldens** `registre-golden` 17,
  `mission-carte-golden` 11, `urbanisme-golden` 11 ; **`mission-film` 4/6 (§ 0)**.
- site — **`configM07Front1` 6 (+1 sauté)**, **`parcoursAffichage1` 7**, **`rendu` 19**, `configurateur` 6,
  `configurateurPrix` 3, `cartePlanMasse` 3, `RelecturePlan` 2, `RelecturePlan2` 3, `integration2` 6,
  `livrablesMission` 2, `relecturePlan` 6, `relecturePlan2` 7, `reponseMission` 3, `suiviRenduChat` 11,
  `travauxLogique` 26, `dossierClient` 21, chaîne `filmVisite2EssaiLocal` 5, `pontVisite1` 6, `siteChaine1` 8,
  `siteChaine2` 7 ; agent `agentLogique` 18, `conceptionLogique` 12, `liaisonEtude` 8, `reglesAffichage` 4,
  `journalMission` 2, `projet3DMission` 4, `chiffrageBilanChat` 3.
- Non lancés (trop lents dans la VM, aucun n'importe un fichier modifié) : `rapportExport`, `vis16Plaquette`,
  `rendu/export/*`. À relancer sur le PC (§ 7).

`taille-deploiement` **5/5** : copie déployée de copilot-chat **3 588 451 → 3 596 155 octets** (+7 704 ; 253 → 254
fichiers), sous 4 000 000.

tsc `--strict --noEmit` : `copilot-chat/index.ts` entier (`tsconfig.index.json`) **0 erreur** ; `film-l5-1.test.ts` +
`mission-film-scenarios.ts` (même config) **0 erreur** ; fichiers du site modifiés / créés + `filmL51Front.test.ts`
(options de `tsconfig.app.json`, alias `@/` et `@shared/`) **0 erreur**.

ESLint (configuration du dépôt, paquets copiés hors du montage pour la vitesse) sur les 22 fichiers touchés : **aucun
problème nouveau**. Problèmes déjà présents sur `film-mission-1`, inchangés : `CarteSuiviRendu.tsx` 4 et
`PanneauMissions.tsx` 2 (`react-hooks/set-state-in-effect`), `travauxLogique.ts` 2 (`no-unused-vars`),
`dossierClientLogique.ts` 2 et `configurateur.ts` 1 (`no-irregular-whitespace`, espaces insécables existants).

## 5. Limites

1. **§ 0** : deux assertions existantes en échec tant qu'Albé n'a pas validé leur mise à jour.
2. **Aucun essai réel** : ni chat de production, ni base, ni worker. Le premier film réel reste le lot L0.
3. **Scénarios au devis** : ceux de la conversation (carte VIS-46, blocs envoyés) ; sans carte, les scénarios standard du
   chat sont construits sur un **projet type** (`capacitesDepuisBrief({})` : ni balcon, ni terrasse, ni jardin ; intérieurs
   possibles). Ils peuvent viser une pièce que la maquette n'aura pas : le worker filme ce qu'il peut (comportement de
   FILM-1, plans retirés dits). Recommandation : faire proposer la carte de scénarios dans la conversation avant le devis.
4. **Maquette filmée** : `conception_id` n'est pas choisi au devis (D-FM-2) : l'exécutant prend la conception fille de la
   mission (pont) dans sa dernière version enregistrée, comme FILM-MISSION-1.
5. Le scénario est relu à la validation parmi ceux proposés **à ce moment** : si la carte du chat a changé entre le devis
   et la validation, la validation est refusée (« n'est plus proposé ») et un nouveau configurateur est affiché.
6. **Avis** : seulement le message de fin dans la conversation (mécanisme existant). Pas de pastille ni de notification
   hors chat (rien d'existant), pas de courriel (exclu).
7. **4K** : rien n'est montré tant que le worker n'envoie pas `video_4k_path` (`WORKER_VIDEO_4K` éteint ; limite de taille
   du projet Supabase non vérifiée, journal FILM-WORKER-4K-1 § 4). La 4K n'entre pas dans le ZIP du Dossier 3D (décision).
8. Rapport de mission : liens signés 1 h, recréés à chaque ouverture ; lecture du film relancée toutes les 60 s en attente
   (2 petites requêtes).
9. Test de rendu du rapport : composant de présentation (`SectionFilmMission`) ; le chargeur (`CarteFilmMission`) et
   `RapportMission` ne sont pas rendus en test (client Supabase du navigateur) — vérifiés par tsc et à l'essai visuel.

## 6. Décisions pour Albé

- **D-L5-1 — assertions du § 0** : valider leur mise à jour (recommandé) ou refermer le verrou (`false`).
- **D-L5-2 — scénarios standard au devis** quand la conversation n'a pas de carte : les garder (recommandé, M15
  vendable tout de suite) ou exiger une carte de scénarios avant le devis (M15 « impossible ici » sinon).
- **D-L5-3 — 4K dans le ZIP du Dossier 3D** : non (recommandé : lien 4K dans la carte et le rapport ; ZIP 1080p) ou oui.
- **D-L5-4 — allumer les interrupteurs du site** (`MISSION_FILM_SITE_ACTIF`, `FILM_4K_SITE_ACTIF`) avec la mise en
  service de M15 (le premier) et de `WORKER_VIDEO_4K` (le second).
- **D-L5-5 — notification hors chat** (pastille « nouveau » sur la conversation) : à concevoir si souhaitée.

## 7. Vérification et essai visuel (PowerShell, sur le PC)

Dossier de travail séparé (le dossier principal reste sur `main`), jonction `node_modules`, copie de `.env.local`, puis retrait :

```powershell
$env:GIT_PAGER = "cat"
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -5 film-l5-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat film-mission-1 film-l5-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\_wt-film-l5-1 film-l5-1
cmd /c mklink /J C:\Users\maigr\Dev\_wt-film-l5-1\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Copy-Item C:\Users\maigr\Dev\mimmoza-front-v2\.env.local C:\Users\maigr\Dev\_wt-film-l5-1\.env.local
cd C:\Users\maigr\Dev\_wt-film-l5-1

# 1) Tests serveur
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @(
  "supabase/functions/copilot-chat/agent/film-l5-1.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/copilot-chat/agent/mission-carte.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $T) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }

# 2) Tests du site (dont ceux non lancés dans la VM)
$F = @(
  "src/spaces/copilot/rendu/filmL51Front.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "src/spaces/copilot/rendu/parcoursAffichage1.test.ts",
  "src/spaces/copilot/rendu/rendu.test.ts",
  "src/lib/studio/travauxLogique.test.ts",
  "src/lib/studio/dossierClient/dossierClient.test.ts",
  "src/spaces/copilot/agent/rapport/rapportExport.test.ts",
  "src/spaces/copilot/agent/vis16Plaquette.test.ts"
)
foreach ($t in $F) { Write-Host "== $t"; node --import ./scripts/crochets-tests.mjs --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json

# 3) Essai visuel A — pages HTML d'aperçu (données d'ESSAI) : configurateur avec scénarios, film 1080p, 1080p + 4K, attente, remboursé
$env:FILM_L5_APERCU = "C:\Users\maigr\Dev\_wt-film-l5-1\_apercu-film-l5-1"
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/filmL51Front.test.ts
Remove-Item Env:FILM_L5_APERCU
Start-Process C:\Users\maigr\Dev\_wt-film-l5-1\_apercu-film-l5-1\1-configurateur-scenarios.html
Start-Process C:\Users\maigr\Dev\_wt-film-l5-1\_apercu-film-l5-1\3-film-1080p-4k.html

# 4) Essai visuel B (facultatif) — site local, interrupteurs du site allumés en développement SEULEMENT
Set-Content -Path C:\Users\maigr\Dev\_wt-film-l5-1\.env.development.local -Value "VITE_FILM_SITE_ESSAI_LOCAL=1"
npm run dev
# Ouvrir http://localhost:5173, panneau « Missions » : une mission à la carte sans M15 ne montre rien de nouveau ;
# le film n'apparaît que pour une mission ayant une ligne M15 (aucune n'existe tant que COPILOT_MISSION_FILM est éteint
# en production). Le configurateur avec scénarios demande le serveur allumé : l'aperçu A le montre. Ctrl+C pour arrêter.

# Retrait : la jonction d'abord (rmdir ne supprime QUE le lien, pas le node_modules d'origine), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-film-l5-1\node_modules
git worktree remove --force C:\Users\maigr\Dev\_wt-film-l5-1
```
(`--force` : le dossier contient `.env.local`, `.env.development.local` et les pages d'aperçu, non suivis.)

Attendu : `film-l5-1` 10/10, `mission-film` **4/6** (§ 0), tous les autres verts, tsc sans erreur.

Mise en production (AUTRE conversation, après D-L5-1) : avec les interrupteurs de M07 et `COPILOT_MISSION_FILM=actif`
(`supabase secrets set …`), passer `MISSION_FILM_SITE_ACTIF` à `true` dans `filmSite.ts` (déploiement Vercel) ; plus tard
`FILM_4K_SITE_ACTIF` avec `WORKER_VIDEO_4K=1`. Retour arrière : `supabase secrets unset COPILOT_MISSION_FILM` (M15
redevient « bientôt » ; les missions lancées gardent leur devis et leur scénario).

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier ; site React/Vite + Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2,
branche proposée « film-l5-1 » depuis « film-mission-1 » (b87ad62a). Pas de push, pas de déploiement, aucune migration,
aucun prix changé. Plan : C:\Users\maigr\Dev\_mimmoza-agents\film-chat-1\FILM-CHAT-1.md (lot L5 + interface de L6).
Le module M15 « Film 60 s » (1 490 € HT = 14 900 jetons, inchangé) est rendu par le worker Unreal du PC (table
studio_jobs) en tâche de fond de la mission à la carte, derrière COPILOT_MISSION_FILM=actif (éteint par défaut).
Décisions d'Albé : scénario choisi au devis parmi ceux du chat ; livrer 1080p ET 4K ; « livré » = MP4 final.

FAIT :
1. Scénario au devis (L5) : bloc configurateur_mission.scenariosFilm[] {empreinte sf1-…, titre, resume, dureeS, origine}
   + scenarioFilmDefaut (_shared/conversation/blocs.ts, validés). copilot-chat/agent/mission-film.ts :
   candidatsScenarioFilm (carte « Scénario du film » de la conversation : choisi puis autres ; blocs mimmoza-scenario
   envoyés ; sinon proposerScenarios(capacitesDepuisBrief({})) ; ≤ 6, valides sans correction), avecMissionFilm(deps,
   lire, { scenarios }) ; mission-film-scenarios.ts lit la conversation (DepotFilms). mission-carte.ts : scénarios ajoutés
   au bloc en grille 2026-12-f si M15 vendable ; à la validation, M15 au devis → scenario_film OBLIGATOIRE, relu par
   empreinte, sinon refus motivé AVANT réservation + nouveau configurateur ; saisie film_scenario {empreinte, scenario}
   passée à la mission (lue par prealableFilm). index.ts : avecMissionFilm branché (il ne l'était pas).
   SCENARIO_AU_DEVIS_OUVERT = true (lu seulement derrière l'interrupteur ; sans source de scénarios, M15 reste
   « impossible ici »). _shared/mission-carte/configurateur.ts : ValidationMission.scenarioFilm (action scenario_film),
   scenarioFilmRequis, scenarioFilmParDefaut ; grilleDuBloc reconnaît 2026-12-f (version ET empreinte).
   ConfigurateurMission.tsx : fieldset radio « Scénario du film (obligatoire) », défaut pré-choisi, validation bloquée
   sans choix, rappel dans la confirmation.
2. Rapport de mission : src/spaces/copilot/agent/film/ (filmMissionApi : agent_mission_modules M15 +
   etat->mission_file->modules->M15 ; filmMissionLogique.vueFilmMission : livre / attente « jusqu'à 7 jours » /
   rembourse + raison / echec ; VueFilmMission ; CarteFilmMission : URL signées 1 h ; useOuvrir4k : 4K signée au clic).
   RapportMission.tsx / PanneauMissions.tsx : section affichée pour une mission_carte si MISSION_FILM_SITE_ACTIF
   (src/lib/studio/filmSite.ts, false ; essai local VITE_FILM_SITE_ESSAI_LOCAL=1 en dev seulement).
3. Avis au client : mission-fond.ts titrePublication (« Votre film est prêt … » / « … n'a pas pu être livré (raison) :
   remboursé (N jetons) ») dans la publication de fin EXISTANTE, seulement COPILOT_MISSION_FILM allumé. Pas de courriel.
4. Raccord 4K (Studio film-worker-4k-1 : video_4k_path, video_4k_taille_mo ; video_path = 1080p) derrière
   FILM_4K_SITE_ACTIF (false) : travauxLogique.lireFilm4k, CarteSuiviRendu (bouton « Télécharger en 4K (x Mo) »),
   dossierClientLogique.collecterLivrables(travaux, { film4k }) → film.fichier4k (hors ZIP), filmMission.ts finaliser
   (video_4k_path dans donnees.film si présent ; artefact facturé = 1080p inchangé).
5. Tests : film-l5-1.test.ts 10/10, filmL51Front.test.ts 7/7 (+ aperçu HTML facultatif FILM_L5_APERCU=<dossier>) ;
   éteint = eteint-avant.json à l'octet près ; goldens 17/11/11 ; taille copilot-chat 3 596 155 octets (< 4 000 000) ;
   tsc 0 erreur ; ESLint : aucun problème nouveau.

ATTENTION : mission-film.test.ts (FILM-MISSION-1) l. 65 et l. 88 affirment « L5 non fait » et échouent (4/6). Non
modifiées (règle : aucune assertion existante modifiée). Mise à jour proposée dans le journal § 0, à valider par Albé.

RESTE À FAIRE : décisions D-L5-1 à D-L5-5 (journal § 6) ; essai réel L0 ; allumer les interrupteurs avec la mise en service.
```
