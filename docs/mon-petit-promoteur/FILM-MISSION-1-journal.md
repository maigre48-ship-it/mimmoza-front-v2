# FILM-MISSION-1 — journal (10/12/2026)

Branche `film-mission-1`, créée depuis `parcours-integration-3` (d1affe6c). C'est une PROPOSITION : pas de push, aucun
déploiement, aucune migration appliquée, aucune dépense, aucun appel à l'API Anthropic, au chat de production ni à la
base, aucun prix changé, aucune donnée inventée. Dossier principal du site laissé sur `main`. Fichiers interdits non
touchés : `_shared/urbanisme/**`, `gpu-parcelle-v1` (URBA-SUITE-1) ; catalogue des packs non touché (OFFRE-GRILLE-1).

Plan suivi : `C:\Users\maigr\Dev\_mimmoza-agents\film-chat-1\FILM-CHAT-1.md`, lots **L2, L3, L4**. Décisions d'Albé
appliquées : « livré » = le MP4 final, l'aperçu ne compte jamais (D-F4) ; remboursement automatique si le film n'est pas
livré sous 7 jours (D-F3) ; scénario choisi au devis (D-F8).

Tout le nouveau comportement est derrière **`COPILOT_MISSION_FILM=actif`** (ÉTEINT par défaut ; seule la valeur exacte
« actif » l'allume). Éteint : mission identique **à l'octet près** (instantané `eteint-avant.json`, § 4).

| Commit | Contenu |
|---|---|
| `e07c9b04` | **GOLDEN À VALIDER PAR ALBÉ** — instantané « éteint » `eteint-avant.json` écrit sur d1affe6c AVANT tout changement (+ l'outil qui le produit) |
| `ead7dc0e` | code : L2 (dépôt serveur + validation des options), L3 (exécutant M15, ouverture dans le chat, grille candidate 2026-12-f), L4 (délais par module) ; migration À DÉCIDER (non appliquée) |
| `2c6d0c18` | tests (28 nouveaux) |
| (ce commit) | ce journal |

Aucun golden existant modifié ni régénéré (registre 17/17, mission-carte 11/11, urbanisme 11/11). Aucune assertion
existante modifiée.

## 1. Prix (aucun prix changé)

- Catalogue actif (`catalogue.ts`, 2026-12-b) : **M15 « Film 60 s » = 1 490 € HT = 14 900 jetons**, statut « bientot »,
  exécutant « worker », dépendances M07 (obligatoire) et M14 (conseillé). Rien n'est modifié dans `catalogue.ts`.
- M15 ne s'ouvre pas sans grille : comme MISSION-M07-1, une **grille candidate `2026-12-f`** (`_shared/billing/grille-film.ts`)
  = grille 2026-12-c de MISSION-M07-1 (M07 ouvert, dont M15 dépend) où **seul le statut de M15 change** (« disponible »).
  Un test vérifie que TOUTES les lignes (euros et jetons) sont identiques à la grille active ; seules M07 et M15 diffèrent,
  hors prix. Packs : ceux de la grille active, même objet.
- Lettre « f » : format imposé par la base (`^[0-9]{4}-[0-9]{2}-[a-z]$`) ; « d » est pris par OFFRE-GRILLE-1, « e » laissé
  libre. Bloc SQL de 2026-12-f écrit dans AUCUNE migration (devis calculé côté serveur, comme 2026-12-c).
- **Raccord OFFRE-GRILLE-1 (documenté seulement, rien touché)** : `modulesGrilleFilm(base)` prend la liste de modules en
  paramètre. Le jour où la grille d'OFFRE-GRILLE-1 (2026-12-d) devient active, la grille du film se reconstruit sur elle :
  `modulesGrilleFilm(modulesGrilleM07(<modules de 2026-12-d>))`, packs de 2026-12-d, nouvelle lettre ; le test
  `grille-film.test.ts` (« seules M07 et M15 diffèrent, hors prix ») est alors à pointer sur cette grille. Si 2026-12-d
  ouvre déjà M15 (pack « Dossier complet »), la grille 2026-12-f devient inutile : seul l'interrupteur et l'exécutant restent.

## 2. AVANT → APRÈS

### 2.1 L4 — délais PROPRES à chaque module long (`_shared/mission-file/tranche.ts`)

AVANT (24 h codées pour tous les modules longs ; « en cours » sans aucun plafond)
```ts
export interface EtatTravail { readonly statut: …; readonly progression?; readonly etape?; readonly erreur?; readonly resultat?; }
export interface ExecuteurLong {
  enfiler(c: ContexteExecution, cle: string): Promise<{ travailId: string }>;
  lire(travailId: string): Promise<EtatTravail | null>;
  finaliser(resultat: Readonly<Record<string, unknown>>, c: ContexteExecution): Promise<ResultatModule>;
}
function executeurDeFile(code, long, p, sauver): Executeur {
  const attenteMax = p.attenteMoteurMaxMs ?? ATTENTE_MOTEUR_MAX_MS;   // 24 h, « en file » seulement
  … if (t.statut === 'en_cours') { … throw new TravailEnFile(…) }      // jamais arrêté
```
APRÈS (sans `delais` : code d'avant, inchangé — vérifié par eteint-avant.json, M07 « en cours » 30 jours)
```ts
export interface EtatTravail { …; readonly majLe?: string | null; }                 // dernière nouvelle (maj_le)
export interface DelaisModuleLong { livraisonMaxMs; silenceMaxMs; service; phraseAttente }
export interface ExecuteurLong { enfiler; lire; finaliser;
  readonly delais?: DelaisModuleLong;                                                // absent : règle d'avant
  abandonner?(travailId: string, raison: string): Promise<boolean>;                  // retrait de la file
}
function executeurDeFile(code, long, p, sauver): Executeur {
  if (long.delais) return executeurDeFileAvecDelais(code, long, long.delais, p, sauver);
  const attenteMax = … (inchangé)
```
`executeurDeFileAvecDelais` : mêmes étapes (dépôt, relecture, `termine` → finaliser, `echec`/`annule` → panne avec la
raison) plus (a) **délai TOTAL depuis le dépôt**, en file OU en cours (film : 7 jours) ; (b) **« en cours » sans nouvelles**
(`majLe`) au-delà de `silenceMaxMs` (film : 24 h ; le worker coupe lui-même un travail à 1 080 min) ; (c) arrêt =
`abandonner` (travail annulé : le worker ne reprend jamais un travail annulé) puis **PanneModule motivée** → remboursé
par R3 (un module long ne montre rien avant `finaliser`). Un travail `termine` est toujours livré.

### 2.2 L2 — dépôt serveur d'un film (NOUVEAU `_shared/rendu/fileStudioServeur.ts`, `_shared/rendu/optionsFilmServeur.ts`)

AVANT : seul le chat dépose dans `studio_jobs`, avec le JWT de l'utilisateur ; une mission de fond n'a pas de JWT ; le
déclencheur `_studio_jobs_proteger` laisse passer `service_role` SANS valider les options ni remettre à zéro le suivi.

APRÈS : `portStudioServeur(db, identite)` (modèle `fileMoteurServeur.ts`), au nom de l'identité de mission :
- `validerOptionsFilmMission` AVANT insertion : mêmes règles que la branche `film` de `_studio_job_options_valides` et que
  `validerOptionsRendu('film')` du chat (**concordance testée sur 21 cas**), plus strict : `qualite` absente ou
  « finale » seulement (jamais d'aperçu), clés de chaîne (`sequence_film`, `version_plans`, `version_maquette`) refusées,
  **scénario obligatoire**, validé par `validerScenario` SANS correction, + bornes SQL (≤ 32 Ko, intention ≤ 600, 15–120 s) ;
- maquette = **version enregistrée d'une conception DU propriétaire** (`agent_conceptions` + `agent_conception_versions`,
  relue : n et `modele_ref` identiques, chemin dans le dossier du propriétaire, `.json`) → `fiche.conception` lu par le
  worker (`worker/src/conception.ts`) ;
- idempotence par `fiche.cle_mission` (aucune colonne dédiée, aucune migration) ; 23505 relu (index proposé, § 2.6) ;
- plafond 2 actifs, même message que `_studio_jobs_plafond` ; `statut: en_attente`, `progression: 0` posés ; scénario
  dans `options.scenario` ET `fiche.scenario_film` (comme le chat) ;
- `lire` et `annuler` filtrés par id ET propriétaire ; `derniereVersion(conceptionId)`.

### 2.3 L3 — exécutant M15 (NOUVEAU `_shared/mission-file/filmMission.ts`)

- `prealableFilm` (pur) : saisie de mission `film_scenario = { empreinte: 'sf1-…', scenario, conception_id? }` (posée au
  devis, lot L5) lisible, empreinte identique ; sinon panne « préalable de M15 : … » → remboursé, rien déposé.
- `enfiler` : conception du devis, sinon conception fille de la mission (pont) ; sa dernière version ; options =
  `optionsFilmDepuisScenario` (paliers 30/60/90 s, VIS-46) + scénario ; dépôt serveur. Sans maquette : panne motivée.
- `lire` : statut, progression, étape, erreur, résultat, `maj_le`.
- `finaliser` : **MP4 FINAL** seulement — `resultat.qualite === 'apercu'` → panne (« APERÇU, pas le film final : rien
  n'est livré ») ; `video_path` doit être `<user>/<job>/….mp4` (ni autre travail, ni autre client, ni `..`) → bloc
  `video` (`studio-rendus`, affiche si présente, durée, origine `studio_job`) + bloc texte (avertissements du worker).
  `montrerPartiel` n'est JAMAIS appelé. Débit unique : résultat sauvé avant le débit par `tranche.ts`, jamais recalculé.
- `DELAIS_FILM` : 7 jours au total, 24 h sans nouvelles, phrase d'attente « aucun délai garanti, remboursement
  automatique s'il n'est pas livré sous 7 jours ».
- `cheminDuClientFilm` : copie de `cheminDuClient` (concordance testée), pour ne pas embarquer les exécutants de rendu
  dans la copie déployée (−20 Ko).

### 2.4 Ouverture dans le chat (NOUVEAU `copilot-chat/agent/mission-film.ts`) — modèle `mission-m07.ts`

- `avecMissionFilm(deps, lire)` : éteint (ou sans mode réel) → **même objet**. Allumé → `reel.film = { raisonImpossible }`
  et préalable M15 ajouté.
- `raisonFilmImpossible` — M15 « impossible ici », dans cet ordre :
  | Manque | Raison affichée |
  |---|---|
  | `COPILOT_MISSION_ASYNC=actif` (ou mode de fond absent) | exécution en tâche de fond non ouverte sur ce serveur |
  | `COPILOT_MISSION_FOND_SECRET` ≥ 32 caractères | reprise planifiée des missions non configurée sur ce serveur |
  | `COPILOT_MISSION_M07=actif` | maquette 3D (M07), que le film filme, pas encore ouverte sur ce serveur |
  | réglages de M07 (moteur, cœur de projet v2) | maquette 3D (M07) impossible ici : <raison de M07> |
  | lot L5 (choix du scénario au devis) | choix du scénario du film au devis pas encore ouvert |
- `SCENARIO_AU_DEVIS_OUVERT = false` : **M15 n'est PAS vendable dans le chat tant que le lot L5 n'existe pas** (le
  configurateur ne sait pas encore poser `film_scenario`). L'exécutant, les délais et le remboursement sont prêts et testés.

### 2.5 Branchements (`copilot-chat/agent/mission-carte.ts`, `copilot-chat/agent/mission-fond.ts`)

`mission-carte.ts` AVANT
```ts
const grilleDe = (sel) => (reel.m07 && sel.includes(CODE_M07) ? grilleM07() : undefined);
const options = (g) => (g ? { grille: g, impossibles: impossiblesM07 } : { impossibles: impossiblesBase });
…
const gv = reel.m07 && validation.versionGrille === VERSION_GRILLE_M07 ? grilleM07() : undefined;
```
APRÈS (`reel.film` absent : mêmes résultats qu'avant)
```ts
const impossiblesFilm = [...impossiblesBase, <M07 si non ouvert / impossible>, <M15 si raisonImpossible>];
const grilleDe = (sel) => (reel.film && sel.includes(CODE_M15) ? grilleFilm() : reel.m07 && sel.includes(CODE_M07) ? grilleM07() : undefined);
const options = (g) => (g && g.version === VERSION_GRILLE_FILM ? { grille: g, impossibles: impossiblesFilm } : g ? { grille: g, impossibles: impossiblesM07 } : { impossibles: impossiblesBase });
…
const gv = reel.film && validation.versionGrille === VERSION_GRILLE_FILM ? grilleFilm()
  : reel.m07 && validation.versionGrille === VERSION_GRILLE_M07 ? grilleM07() : undefined;
```
+ `ModeReelMissionCarte.film?: { raisonImpossible: string | null }`.

`mission-fond.ts` AVANT (route planifiée)
```ts
prealables: { ...prealablesReels(…), ...prealablesM07(d.lire) },
...(moteurDossierActif(d.lire) ? { longs: { [MODULE_DOSSIER_PROJET]: executeurDossierProjet(…) } } : {}),
```
APRÈS
```ts
prealables: { ...prealablesReels(…), ...prealablesM07(d.lire), ...prealablesFilm(d.lire) },
...(moteurDossierActif(d.lire) || missionFilmActive(d.lire) ? { longs: {
  ...(moteurDossierActif(d.lire) ? { [MODULE_DOSSIER_PROJET]: executeurDossierProjet(…) } : {}),
  ...(missionFilmActive(d.lire) ? { [MODULE_FILM]: executeurFilm({ db: d.db, identite: id }) } : {}),
} } : {}),
```
Chat (`avecMissionDeFond`) AVANT : `if (!moteurDossierActif(o.lire)) return undefined; … return { M07: … }` ;
APRÈS : `const film = missionFilmActive(o.lire) ? longFilm(port, cle) : undefined; if (!moteurDossierActif(o.lire)) return film; … return { M07: …, ...(film ?? {}) }`
(`longFilm` : exécutant M15 au nom de la mission réservée, identité construite à la première utilisation, `delais` exposés).

### 2.6 SQL À DÉCIDER (NON appliqué) — `supabase/migrations_a_decider/20261210160000_film_mission_studio_jobs_idempotence.sql`

Index unique partiel `studio_jobs (user_id, (fiche->>'cle_mission'))` hors échec/annulé : rend impossible un double dépôt
en cas de course entre deux tranches de la même mission (le code relit déjà sur 23505, testé). Aucune ligne modifiée ;
retour arrière : `drop index if exists public.studio_jobs_cle_mission_uidx;`. **Aucune autre migration** : la validation
des options est faite dans le code (§ 2.2), le déclencheur n'est pas modifié.

## 3. Interrupteur

| Variable | Défaut | Lue par | Effet allumé |
|---|---|---|---|
| `COPILOT_MISSION_FILM=actif` | éteint | copilot-chat (outil `mission_carte`, route planifiée, chat de fond) | § 2.3 à 2.5 |

M15 ne s'exécute réellement qu'avec, en plus : tout ce que demande M07 (`COPILOT_MISSION_M07`, `COPILOT_MISSION_ASYNC`,
`COPILOT_MISSION_FOND_SECRET`, `COPILOT_MISSION_MOTEUR_DOSSIER`, `PROJET_CORE_ACCEPTER_V2=1`), le **lot L5** (scénario au
devis), une **version enregistrée** de la conception à filmer, et le worker du PC allumé avec Unreal fermé.

## 4. Tests

Lancés dans une copie (`git clone --shared` + sparse-checkout), un fichier par appel :
`node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>`.

Nouveaux (28) :
- `_shared/rendu/tests/fileStudioServeur.test.ts` — 7/7 : concordance des options avec le chat (21 cas) ; mission plus
  stricte (aperçu, scénario, clés de chaîne) ; ligne insérée (propriétaire, suivi, fiche `conception`, scénario) ;
  idempotence ; refus avant insertion (options, maquette d'autrui, version modifiée, `..`, identité, plafond 2) ;
  dernière version / retrait ; course 23505.
- `_shared/mission-file/filmMission.test.ts` — 11/11 : devis 2026-12-f (14 900 jetons) ; **chaîne complète avec worker
  simulé** (dépôt → « en attente de la machine de rendu » → en cours 55 % → MP4 final → blocs `video` + texte valides,
  M15 débité une fois, total = devis) ; **débit unique** (coupure après le MP4, avant le débit → relivré sans recalcul) ;
  **aperçu non compté** (résultat « apercu » → remboursé, rien de montré ; autre travail / autre client refusés) ;
  **7 jours → remboursé** (jamais pris : 6 j 23 h on attend, 7 j + 1 min remboursé, travail annulé) ; 7 jours en cours →
  remboursé ; **PC coupé** (23 h on attend, 25 h sans nouvelles → remboursé, travail retiré) ; **échec du worker →
  remboursé avec sa raison** ; préalables (pas de scénario, pas de version, pas de conception → remboursé, rien déposé) ;
  copie de `cheminDuClient` ; délais.
- `_shared/mission-file/filmMissionEteint.test.ts` — 2/2 : **éteint (absent, « Actif », « 1 », « oui », « true », vide)
  → instantané identique à l'octet près à `eteint-avant.json`** (479 930 octets : chaîne M07, M07 en cours 30 jours, M07
  jamais pris 25 h, outil `mission_carte` avec M15 demandé, construction d'une mission de fond).
- `_shared/billing/grille-film.test.ts` — 2/2 ; `copilot-chat/agent/mission-film.test.ts` — 6/6 (même objet éteint ;
  sortie identique sans M15 ; M15 « impossible ici » faute de L5 ; ordre des raisons ; M07 éteint ; validation 2026-12-f
  refusée éteint ; route planifiée : M15 branché seulement allumé, M07 garde sa règle de 24 h).

Existants, SANS modification (tous passés) : mission-file `fond` 3, `identite` 3, `missionM07` 6, `parcoursIntegration` 5,
`parcoursIntegration2` 4, `tranche` 6 ; mission-carte `configurateur` 7, `execution` 8, `parcelleCadastrale` 10,
`port-supabase` 10 ; billing `catalogue-table` 10, `grille-2026-12-b` 7 (+4 sautés), `grille-m07` 3, `integration14-packs` 3,
`mission` 21, `tarifsFonctionnalites` 4 ; moteur `fileMoteur` 4, `fileMoteurServeur` 3 ; rendu `commande` 12,
`depotSupabase` 1, `renouvellementDepot` 7, `runpodCommande` 3 ; agent `mission` 48, `mission-carte` 5, `-documents` 9 (+4
sautés), `-interrupteur` 3, `-reel` 8, `-tick` 2, `mission-fond` 6, `mission-m06-1` 11, `mission-m07` 5,
`parcours-integration-1` 4, `-2` 6, `-3` 4, `parcours-mission-1` 14, `vis17-parcours` 5, `banque-declenchement-1` 14,
`-phase2` 13, `-phase3` 10, `branchements-chat-1-chaine` 12, `branchements-chat-2` 6, `studio-mission` 2,
`vis46-films-chat` 9 ; `blocs` 12 ; projet `graphe` 7, `pontMission` 8 ; front `rendu/configurateur` 6,
`rendu/configurateurPrix` 3 ; **goldens** `registre-golden` 17, `mission-carte-golden` 11, `urbanisme-golden` 11.
(Premier lancement de `catalogue-table` / `grille-2026-12-b` en échec = copie partielle : `supabase/scripts/mc0_devis` et
`mc3_devis` ajoutés au sparse-checkout, puis verts.)

Non lançables dans la VM, sans lien avec ce lot (aucun de ces fichiers ni de leurs imports n'est modifié) :
`agent/studio-sql.test.ts` (PGlite : « does not provide an export named 'PGlite' ») et `rendu/configM07Front1.test.ts`
(chargeur `.tsx`). À relancer sur le PC (commande § 7).

`taille-deploiement` 5/5 : copie déployée de copilot-chat **3 567 424 → 3 588 451 octets** (+21 027 ; 248 → 253
fichiers), sous 4 000 000.

tsc `--strict --noEmit` (config de `copilot-chat/__outils__/tsc`, déclaration minimale de `Deno`) : les 8 fichiers
créés / modifiés et les 7 fichiers de test et outils, avec tout ce qu'ils importent : **0 erreur** ; `tsconfig.index.json`
(copilot-chat/index.ts entier) : **0 erreur**.

## 5. Limites

1. **Aucun film réel** : le worker est SIMULÉ (transitions et forme du résultat recopiées de `worker/src/film.ts` l. 319 de
   `mpp-integration-16`, lu sans rien modifier). Le premier essai réel reste le lot L0 du plan.
2. **M15 non vendable dans le chat** tant que le lot L5 (scénario choisi au configurateur, posé dans `film_scenario`) n'est
   pas fait : il s'affiche « impossible ici » avec la raison. Rien n'est vendu pour rien.
3. **Maquette filmée = version enregistrée dans l'Atelier 3D** (seule source que le worker sait filmer depuis une fiche
   serveur, `fiche.conception`). La maquette du moteur (M07, `dossier-projet`) n'est PAS une version Atelier : sans
   version enregistrée de la conception, M15 s'arrête au dépôt (panne motivée → remboursé). Décision D-FM-2.
4. Le plafond « sans nouvelles » lit `studio_jobs.maj_le` (mis à jour à chaque avancement du worker par le déclencheur) :
   un rendu Unreal de plus de 24 h SANS aucun avancement serait arrêté (le worker coupe de lui-même à 18 h : cas non
   atteignable avec ses réglages actuels).
5. Le retrait d'un travail **en cours** l'annule en base ; que le worker interrompe un rendu Unreal déjà lancé n'est pas
   vérifié (il ne « ressuscite » jamais un travail annulé : pas de film livré après remboursement).
6. Idempotence sans index tant que la migration § 2.6 n'est pas appliquée (risque faible : le point de reprise garde
   l'id du travail).
7. Affichage : le bloc `video` est émis dans le résultat de la mission ; le rapport de mission (`RapportMission.tsx`) et
   le configurateur du navigateur (`grilleDuBloc` ne connaît pas 2026-12-f) ne sont PAS adaptés (lot L6 / interface,
   comme MISSION-M07-1 § 4.1). La ligne « ÉTAT RÉEL DES MISSIONS » (`ligneAvancementPoint`) dit « en attente du moteur »
   pour le film aussi (non modifiée : sortie d'avant gardée).
8. Résolution : le worker livre aujourd'hui du **1080p** (FILM-CHAT-1 § 2) ; « livré » = MP4 final quelle que soit la
   définition. Le libellé « 4K » du catalogue dépend de L1 / D-F2 (non traités ici).
9. Aucun e-mail « votre film est prêt » (L6).

## 6. Décisions pour Albé

- **D-FM-1 — grille 2026-12-f** (M07 + M15 ouverts, prix inchangés) : la garder derrière l'interrupteur, ou intégrer
  l'ouverture de M15 dans la grille d'OFFRE-GRILLE-1 (2026-12-d) — raccord § 1. Recommandation : intégrer à 2026-12-d si
  elle sort la première ; sinon 2026-12-f.
- **D-FM-2 — quelle maquette filmer** : (a) une version enregistrée dans l'Atelier 3D, choisie au devis (code prêt) ;
  (b) écrire un pont « maquette du moteur (M07) → version Atelier » (à concevoir, côté Studio) ; (c) filmer la 3D préparée
  par Mimmo (fiche du chat, code de `studio.ts` à extraire). Recommandation : (a) pour ouvrir, (b) ensuite.
- **D-FM-3 — 24 h sans nouvelles** du worker avant arrêt (en plus des 7 jours) : à confirmer (le worker coupe à 18 h).
- **D-FM-4 — index d'idempotence** (`migrations_a_decider/20261210160000`) : à appliquer avec l'ouverture.
- **D-FM-5 — lot L5** (scénario au devis) : seul verrou restant pour vendre M15 ; passer `SCENARIO_AU_DEVIS_OUVERT` à
  `true` AVEC lui.
- **D-FM-6 — `eteint-avant.json`** (commit GOLDEN) : à valider comme référence « éteint ».

## 7. Vérification (PowerShell, sur le PC)

Dans un dossier séparé (le dossier principal reste sur `main`), avec une jonction vers `node_modules`, puis retrait :

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline -5 film-mission-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 diff --stat parcours-integration-3 film-mission-1
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\_wt-film-mission-1 film-mission-1
cmd /c mklink /J C:\Users\maigr\Dev\_wt-film-mission-1\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\_wt-film-mission-1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
$T = @(
  "supabase/functions/_shared/rendu/tests/fileStudioServeur.test.ts",
  "supabase/functions/_shared/mission-file/filmMission.test.ts",
  "supabase/functions/_shared/mission-file/filmMissionEteint.test.ts",
  "supabase/functions/_shared/billing/grille-film.test.ts",
  "supabase/functions/copilot-chat/agent/mission-film.test.ts",
  "supabase/functions/_shared/mission-file/tranche.test.ts",
  "supabase/functions/_shared/mission-file/missionM07.test.ts",
  "supabase/functions/_shared/mission-file/parcoursIntegration2.test.ts",
  "supabase/functions/copilot-chat/agent/mission-m07.test.ts",
  "supabase/functions/copilot-chat/agent/mission-fond.test.ts",
  "supabase/functions/copilot-chat/agent/mission.test.ts",
  "supabase/functions/copilot-chat/agent/studio-sql.test.ts",
  "src/spaces/copilot/rendu/configM07Front1.test.ts",
  "supabase/functions/copilot-chat/registre-golden.test.ts",
  "supabase/functions/copilot-chat/mission-carte-golden.test.ts",
  "supabase/functions/copilot-chat/urbanisme-golden.test.ts",
  "supabase/functions/copilot-chat/taille-deploiement.test.ts"
)
foreach ($t in $T) { Write-Host "== $t"; node --experimental-transform-types --no-warnings --import $S --test $t 2>&1 | Select-String -Pattern "^# (pass|fail)" }
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
# Retrait : la jonction d'abord (rmdir ne supprime QUE le lien, pas le node_modules d'origine), puis le dossier de travail
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir C:\Users\maigr\Dev\_wt-film-mission-1\node_modules
git worktree remove C:\Users\maigr\Dev\_wt-film-mission-1
```
Mise en production (AUTRE conversation, après L5 et l'interface) : `supabase secrets set COPILOT_MISSION_FILM=actif` (avec
les interrupteurs de M07). Retour arrière : `supabase secrets unset COPILOT_MISSION_FILM` (M15 redevient « bientôt » ; une
mission déjà lancée garde son devis ; un film déjà déposé reste dans la file du Studio).

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza (SaaS immobilier, Supabase Edge Functions Deno/TypeScript). Dépôt mimmoza-front-v2, branche proposée
« film-mission-1 » depuis « parcours-integration-3 » (d1affe6c). Pas de push, pas de déploiement, aucune migration
appliquée, aucun prix changé. Plan : C:\Users\maigr\Dev\_mimmoza-agents\film-chat-1\FILM-CHAT-1.md (lots L2, L3, L4).

BUT : vendre le module M15 « Film 60 s » (1 490 € HT = 14 900 jetons, prix inchangé) dans la mission à la carte en tâche
de fond : film rendu par le worker Unreal du PC (table studio_jobs → MP4 dans le seau studio-rendus), derrière
l'interrupteur COPILOT_MISSION_FILM=actif (éteint par défaut ; éteint = mission identique à l'octet près).
Décisions d'Albé : livré = MP4 FINAL (l'aperçu ne compte jamais) ; remboursement auto si non livré sous 7 jours ;
scénario choisi au devis.

FAIT :
1. L2 _shared/rendu/optionsFilmServeur.ts + fileStudioServeur.ts : dépôt d'un film dans studio_jobs avec la clé
   service_role au nom de la mission (IdentiteMission). Le déclencheur _studio_jobs_proteger laisse passer service_role
   sans contrôle : les options sont validées dans le code (règles SQL + chat, concordance testée ; film final seulement ;
   scénario ScenarioFilm v1 obligatoire, sans correction). Maquette = version enregistrée (agent_conception_versions) d'une
   conception du propriétaire → fiche.conception lue par le worker. Idempotence par fiche.cle_mission, plafond 2.
2. L3 _shared/mission-file/filmMission.ts : ExecuteurLong M15 (prealableFilm lit la saisie film_scenario ; enfiler ;
   lire avec maj_le ; finaliser n'accepte que <user>/<job>/*.mp4 non « apercu » → bloc video ; abandonner = annule le
   travail). copilot-chat/agent/mission-film.ts : avecMissionFilm (même objet éteint), raisonFilmImpossible,
   prealablesFilm ; SCENARIO_AU_DEVIS_OUVERT=false (lot L5 absent → M15 « impossible ici »). Grille candidate 2026-12-f
   (_shared/billing/grille-film.ts) = 2026-12-c + M15 disponible, prix identiques. Branché dans mission-carte.ts
   (reel.film) et mission-fond.ts (route planifiée + chat de fond).
3. L4 _shared/mission-file/tranche.ts : ExecuteurLong.delais (DelaisModuleLong) et abandonner ; sans delais = règle
   d'avant (24 h en file, aucun plafond en cours). Film : 7 jours au total, 24 h « en cours » sans nouvelles ; arrêt =
   travail annulé + PanneModule motivée → remboursé (rien n'est montré avant le MP4).
4. supabase/migrations_a_decider/20261210160000_film_mission_studio_jobs_idempotence.sql (index unique, NON appliqué).
5. Tests : 28 nouveaux (chaîne complète worker simulé, débit unique, aperçu non compté, 7 j, PC coupé, échec worker,
   préalables, éteint = __fixtures__/film-mission-1/eteint-avant.json à l'octet près) ; tous les tests mission, goldens
   17/11/11, taille-deploiement 3 588 451 octets (< 4 000 000), tsc --strict 0 erreur.

RESTE À FAIRE :
- Lot L5 : scénario (et conception) choisis au configurateur → saisie « film_scenario » { empreinte, scenario,
  conception_id } passée à lancerMissionDeFond ; puis SCENARIO_AU_DEVIS_OUVERT=true.
- Interface : grilleDuBloc doit connaître 2026-12-f ; RapportMission.tsx doit afficher le bloc video (L6).
- Décisions Albé : D-FM-1 grille (2026-12-f ou intégrée à 2026-12-d d'OFFRE-GRILLE-1), D-FM-2 maquette filmée (version
  Atelier / pont M07 → Atelier), D-FM-3 24 h sans nouvelles, D-FM-4 index, D-FM-6 valider eteint-avant.json.
- Essai réel (lot L0) avant toute vente.
```
