# FILM-1 — Film promotionnel : plans alternés calculés sur la maquette, « photoréaliste ou rien », séquence, rendu simulé

Date : 03/12/2026. Dépôt : `mimmoza-front-v2`, branche `c2-film-1` partie de `mpp-integration-5` (`c1f5803f`).
Studio (`mimmozia-studio`) : **lu seulement, aucun fichier modifié** (pas de branche Studio).
Aucun push, aucun déploiement, aucune migration, aucun paquet installé, aucun service payant appelé.

## 1. État des lieux (avant ce lot)

### Déjà en place
| Où | Quoi |
|---|---|
| Site `src/lib/studio/scenarioFilm.ts` (copie identique Studio `src/core/echange/scenarioFilm.ts`) | Contrat « ScenarioFilm v1 » : 3–12 plans, 2–15 s par plan, film 15–120 s, 14 sujets, 9 mouvements, `validerScenario` sans confiance, empreinte `sf1-…`. |
| Site `src/lib/studio/filmsChat.ts` (VIS-46) | Capacités du projet (ce qu'on peut filmer, avec raisons), 3 scénarios proposés, modification par phrase, différences entre versions, bloc ```mimmoza-scenario```, options « film » de la file `studio_jobs`. |
| Edge `copilot-chat/agent/studio-films.ts` (VIS-46/50) | Outil du chat qui propose / modifie les scénarios sur le projet en vigueur (bâtiment dessiné ou brief). |
| Site `src/lib/studio/travaux*.ts`, `docs/studio/CONTRAT_FILM_VISITE.md` | File `studio_jobs` (film, visite 360°), `elements_omis`, résultat `video_path` / `poster_path`. |
| Studio `src/core/film/auto/**` (film automatique F1) | Storyboard sur le paquet publié (pièces réelles, obstacles) : alternance extérieur/intérieur, focales, vitesses, contrôle image, réparation. |
| Studio `src/core/film/scenario/**` (VIS-47/50) | Interprétation d'un ScenarioFilm en caméras (`planifierScenario`), remplaçants, distinction des plans, exposition. |
| Studio `unreal/mimmozia/film_auto.py`, `film/sequence.py`, `scripts/film-auto/film-auto.mts`, worker | Rendu réel sous Unreal sur le PC du fondateur (essai court puis rendu complet). |
| Studio `unreal/mimmozia/photorealisme.py` + `assets/photorealisme.json` | Garde « photoréaliste ou rien » au moment du rendu ; registre de 617 éléments certifiés ou non par catégorie. |
| Studio `src/core/delivery/**` | Pipeline des images de commercialisation (non utilisé par ce lot, lecture seule). |

### Ce qui manquait (chemin « chat → film »)
1. **Alternance extérieur / intérieur** : seule le film automatique du Studio l'impose ; les scénarios du chat (VIS-46) ne la vérifient pas.
2. **Durée 30 s – 2 min** : le contrat accepte 15 s, et la proposition « réseaux » fait 20 s.
3. **Photoréaliste ou rien AVANT le lancement** : aujourd'hui l'utilisateur ne l'apprend qu'au rendu.
4. **Végétation immobile** : aucune consigne « pas de vent » nulle part (recherche `Wind|wind|vent` sans résultat dans `unreal/`, `src/core/film`, `src/adapters/unreal`).
5. **Angles de caméra visibles et modifiables depuis le chat** (cadrage, focale, hauteur, recul) : calculés uniquement côté Studio, invisibles du site.
6. **Fichier de séquence** décrivant plan par plan les images et les poses de caméra pour le moteur de rendu.
7. **Bouchon de rendu** documenté (aucun appel payant ni ferme de rendu).
8. **Édition structurée des plans** (sujet, mouvement, durée, texte, ordre, ajout, retrait) avec contrôle des règles.

## 2. Lot choisi et pourquoi

**Le noyau calculé du film côté site** : générateur déterministe de plans alternés (30 s – 2 min) + règles produit + filtre
« photoréaliste ou rien » sur le registre du Studio + angles de caméra calculés sur la maquette + fichier de séquence
(végétation immobile) + rendu simulé + édition des plans + orchestration prête pour le chat.
Pourquoi : c'est tout ce qui manquait entre le chat et le rendu, tout est pur donc testable dans la session, ça
s'appuie sur les contrats existants (ScenarioFilm v1, capacités VIS-46, registre de certification) sans les modifier,
et le Studio (déjà riche) n'a pas besoin d'être touché. Le branchement dans le chat est décrit (§ 6) car
`supabase/functions/copilot-chat/**` est réservé à un autre agent.

## 3. Fichiers

### Fichiers existants modifiés
**Aucun.** (Aucun bloc AVANT → APRÈS à présenter.)

### Fichiers nouveaux (`src/lib/studio/film/`)
| Fichier | Rôle |
|---|---|
| `reglesFilm.ts` | Règles produit (`verifierReglesFilm`) ; `genererScenarioAlterne` (plans ≈ durée / 6 s, k intérieurs, k+1 à 2(k+1) extérieurs, rue en ouverture, approche de la porte juste avant la première pièce, final aérien) ; `alternerScenario` (remise en règle stable d'un scénario édité ou filtré, tout changement dit). |
| `photorealismeFilm.ts` | `certificationsDepuisRegistre` (registre `mimmozia.photorealisme` v1 : « oui »/« partiel » = certifié, usage « film ») ; table sujet → catégories (sujet / indispensables / décor) ; `filtrerPhotorealisme` : décor non certifié **omis et listé**, sujet ou indispensable non certifié → **plan retiré avec sa raison** ; sans registre : rien décidé (`verifie: false`, dit). |
| `camerasMaquette.ts` | `geometrieProjet` (emprise, hauteur, façade côté rue, porte du dessin ou supposée — dit) ; `calculerAngles` : 5 poses position + point visé par plan extérieur porté par la maquette (rue de biais 12–19 m, façade cadrée selon la focale, approche de la porte 8 → 3 m, détail 2,5 m, quartier et aérien en drone), focales par famille, œil 1,60 m, roulis nul, vitesse ≤ 1,8 m/s au sol / 8 m/s en drone et 12°/s (ampleur réduite, dit), caméra reculée si elle tombe dans un volume ; réglages utilisateur (focale, hauteur, recul) bornés et dits. Pièces, vue depuis la baie, jardin, terrasse, balcon : `calcul: 'studio'` (placés au rendu sur le projet publié — rien d'inventé). |
| `sequenceUnreal.ts` | `exporterSequence` → `mimmoza.sequence-film` v1 : 30 images/s, plans contigus, clés en centimètres (X = 100·x, Y = −100·y, Z = 100·z), lacet / tangage, roulis 0, transitions, textes, **`vegetation.vent = false` + consignes**, éléments omis, plans retirés, mention « Images de synthèse non contractuelles », empreinte `sq1-…` ; `verifierSequence` (refuse le vent, les trous d'images, un roulis, une durée hors 30–120 s). |
| `renduFilmSimule.ts` | **Bouchon** : `lancerRenduFilm(sequence, executeur = executeurSimule)` contrôle la séquence et rend `{ statut: 'simule', simule: true, video_path: null, poster_path: null, images_a_calculer, … }`. Aucun réseau, aucune vidéo, aucune durée de calcul inventée. Interface `ExecuteurRenduFilm` = point de branchement futur. |
| `filmDepuisChat.ts` | `preparerFilm` (maquette → capacités → scénario généré ou scénario utilisateur revalidé → photoréalisme → alternance + durée → angles → séquence → rendu simulé → message du chat en français) ; `messageFilm` ; édition : `modifierPlanFilm`, `deplacerPlanFilm`, `ajouterPlanFilm`, `retirerPlanFilm` (sujet impossible refusé avec sa raison, durée bornée, règles rendues en `alertes`). |
| `film1.test.ts` | 15 tests `node:test` (voir § 4). |
| `docs/mon-petit-promoteur/FILM-1-journal.md` | Ce journal. |

Exemple réel (maison hexagonale de la fixture VIS-34, registre réel du Studio lu en lecture seule, essai hors test) :
60 s, 10 plans — rue, entrée, séjour, façade, cuisine, jardin, chambre, détail de matière, salle de bain, vue aérienne ;
omis : voitures, personnes, voisinage, eau ; à 120 s le plan « quartier » est retiré (voisinage non certifié).

## 4. Tests

Commande (VM Linux, Node 22.23) : `node --import ./scripts/crochets-tests.mjs --test src/lib/studio/film/film1.test.ts` → **15/15**.
Non-régression : avec `src/lib/studio/vis46ScenarioFilm.test.ts` et `src/lib/studio/parcours.test.ts` → **48/48**.
Tous les tests de `src/lib/studio/` + ce lot (`node --import ./scripts/crochets-tests.mjs --test src/lib/studio/*.test.ts src/lib/studio/film/*.test.ts`) : **204/205** ; l'unique échec, `vis71StyleFacade.test.ts`, est dû à l'environnement de la VM (copie sans `node_modules` : paquet `zustand` introuvable), il ne touche aucun fichier de ce lot. La suite complète `npm test` (200 fichiers) dépasse la durée d'une commande dans la VM : à lancer sous Windows (§ 5).
Typage : `tsc` (TypeScript du dépôt, options de `tsconfig.app.json`, strict, `erasableSyntaxOnly`) sur `filmDepuisChat.ts` et `film1.test.ts` (donc tous les modules du lot) → **0 erreur**.

Tests (`film1.test.ts`) :
1. générateur 30 / 60 / 90 / 120 s : alterné, début et fin dehors, durée exacte, aucun sujet impossible, déterministe ;
2. durée hors bornes ramenée et dite ; à 30 s pas d'approche de porte isolée entre deux pièces ; à 60 s rue → entrée → séjour ;
3. sans logement : film extérieur seul, dit ;
4. règles : début / fin intérieurs, deux intérieurs de suite, trois extérieurs de suite, pièce répétée, film trop court ;
5. alternance : ordre remis, stable, doublons et intérieurs en trop retirés ;
6. registre : oui / partiel certifiés, a-valider / non refusés, usage film, registre illisible refusé ;
7. photoréalisme : décor omis et listé ; sujet ou indispensable non certifié → plan retiré ; sans registre → non vérifié ;
8. angles : hors du bâtiment, œil 1,60 m, focales et vitesses bornées, porte du dessin, rue à 12–21 m, déterministe ;
9. réglages bornés et dits, 9:16 → focale courte, mouvement trop rapide réduit ;
10. conversion de repère (cm, lacet −90°, tangage −45°, roulis 0) ;
11. séquence : 30 i/s contiguës, vent coupé, mention, empreinte stable ; refus du vent et d'un trou d'images ;
12. rendu simulé : `fetch` piégé jamais appelé, pas de vidéo, 900 images pour 30 s, séquence fautive refusée ;
13. édition : balcon impossible refusé, durée bornée, déplacement signalé, ajout / retrait ;
14. bout en bout chat → film : 60 s, règles, séquence, rendu simulé, éléments omis, message sans « conforme » ni nom d'outil interne, déterministe ;
15. scénario de l'utilisateur : plan impossible retiré, ordre remis en alternance ; sans registre : dit ; tout dehors non certifié → refus.

Les registres des tests sont SYNTHÉTIQUES (construits dans le test) ; aucune copie du registre du Studio dans le site ; aucun plan de tiers.

## 5. Vérifier sous Windows (PowerShell)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 c2-film-1
git diff --stat mpp-integration-5 c2-film-1
# Tester sans toucher à la copie de travail courante : dossier temporaire à part
git worktree add ..\mimmoza-front-v2-film1-verif c2-film-1
cd ..\mimmoza-front-v2-film1-verif
node --test src/lib/studio/film/film1.test.ts
node --test src/lib/studio/vis46ScenarioFilm.test.ts
npm test   # suite complète (node_modules du dépôt principal : lancer plutôt dans C:\Users\maigr\Dev\mimmoza-front-v2 après fusion)
cd ..\mimmoza-front-v2
git worktree remove ..\mimmoza-front-v2-film1-verif
```
(Node 22.18 ou plus : les types TypeScript sont retirés nativement, aucun paquet à installer.)

## 6. Branchement à faire dans le chat (fichiers réservés — NON écrits ici)

Dans `supabase/functions/copilot-chat/agent/studio-films.ts` :
1. `projetFilme` dispose déjà du modèle dessiné (`pv.modele` ou `fil.modele`, source `dessin`) : le renvoyer aussi dans `ProjetFilme` (`modele?: unknown`).
2. Dans `executerOutilProposerFilm`, quand `projet.source === 'dessin'` et que l'utilisateur demande un film « automatique » ou une durée :
   `import { preparerFilm } from '../../../../src/lib/studio/film/filmDepuisChat.ts'` puis
   `const f = preparerFilm({ modele: projet.modele, demande: { duree_s, ambiance, format } });` — ajouter `f.scenario` en tête des propositions
   (ou en 4ᵉ proposition « Film alterné ») et relayer `f.message` ; en cas d'échec relayer `f.message` (il dit pourquoi).
3. Après une modification de carte (bloc `mimmoza-scenario`, action `modifier` ou `lancer`) : `preparerFilm({ modele, scenario: bloc.scenario, reglages })`
   pour revalider (alternance, durée, photoréalisme) AVANT `studio_lancer_rendu`.
4. Registre de certification : l'Edge n'y a pas accès. Deux options à trancher par Albé : (a) le worker publie, à chaque démarrage,
   `{ categorie: certifiée }` dans une table ou un fichier de stockage lu par l'Edge ; (b) laisser `registre` absent — le message dit alors
   que le photoréalisme est vérifié au moment du rendu (comportement actuel de la garde du Studio).
5. Aucun ajout à `supabase/config.toml` n'est nécessaire (pas de nouvelle fonction).

Côté Studio (à faire dans un lot dédié, rien n'est modifié ici) : lire `vegetation.vent = false` du fichier de séquence (ou du scénario)
et couper le vent dans `unreal/mimmozia/film_auto.py` (source de vent du niveau à 0, feuillages sans animation) ; accepter les poses
`calcul: 'maquette'` comme trajectoires de départ de `planifierScenario` (elles restent re-contrôlées contre les obstacles réels).

## 7. Ce qui reste à faire
- Branchement chat (§ 6) par l'agent propriétaire de `copilot-chat`.
- Coupure effective du vent dans le niveau Unreal (Studio) et test de rendu réel sur le PC d'Albé.
- Interface de la carte film : affichage des cadrages (poses), curseurs focale / hauteur / recul (`reglages`).
- Publication des certifications vers l'Edge (option a du § 6.4).
- Exécuteur réel du rendu (`ExecuteurRenduFilm`) quand Albé le décide — jamais de ferme de rendu payante.
- Proposition « réseaux » de VIS-46 (20 s) : en dessous des 30 s produit — à aligner (ne pas modifier sans accord : test VIS-46 existant).

## 8. Récapitulatif pour Codex

> **Contexte** : Mimmoza (SaaS PropTech français, React + Vite + Supabase Edge en Deno). Dépôt `mimmoza-front-v2`, branche
> `c2-film-1` (base `mpp-integration-5`). Lot FILM-1 : film promotionnel automatique de 30 s à 2 min, plans proposés par le
> système et modifiables par l'utilisateur, extérieur et intérieur en alternance, végétation immobile, « photoréaliste ou rien »,
> rendu SIMULÉ (aucun service payant).
>
> **Ajouté (aucun fichier existant modifié)** dans `src/lib/studio/film/` : `reglesFilm.ts` (règles + générateur déterministe
> alterné), `photorealismeFilm.ts` (filtre par catégories du registre `mimmozia.photorealisme` v1 du Studio), `camerasMaquette.ts`
> (poses de caméra calculées sur le `ModeleBatiment` : rue, façade, entrée, détail, quartier, aérien ; pièces et abords laissés au
> rendu, `calcul: 'studio'`), `sequenceUnreal.ts` (fichier `mimmoza.sequence-film` v1, 30 i/s, cm, `vegetation.vent=false`),
> `renduFilmSimule.ts` (bouchon : `lancerRenduFilm` → `{statut:'simule', video_path:null}` ; interface `ExecuteurRenduFilm`),
> `filmDepuisChat.ts` (`preparerFilm`, `messageFilm`, `modifierPlanFilm`, `deplacerPlanFilm`, `ajouterPlanFilm`, `retirerPlanFilm`),
> `film1.test.ts` (15 tests node:test), journal `docs/mon-petit-promoteur/FILM-1-journal.md`.
> Contrats réutilisés sans modification : `src/lib/studio/scenarioFilm.ts` (ScenarioFilm v1), `src/lib/studio/filmsChat.ts`
> (capacités, `viserDuree`, `promptParDefaut`), `src/lib/studio/modeleBatiment.ts`.
>
> **Tests** : `node --test src/lib/studio/film/film1.test.ts` → 15/15 ; avec `vis46ScenarioFilm.test.ts` et `parcours.test.ts` 48/48 ;
> `tsc` strict sans erreur sur les nouveaux fichiers.
>
> **À faire ensuite** : (1) dans `supabase/functions/copilot-chat/agent/studio-films.ts`, exposer le modèle dessiné dans
> `projetFilme` et appeler `preparerFilm({ modele, demande | scenario, reglages })` pour proposer / revalider le film et relayer
> `message` ; (2) côté Studio, couper le vent dans `unreal/mimmozia/film_auto.py` selon `vegetation.vent` et utiliser les poses
> `calcul:'maquette'` comme trajectoires de départ ; (3) publier les certifications du registre vers l'Edge (sinon le message dit
> « vérifié au moment du rendu ») ; (4) cadrages éditables dans la carte film. Règles : jamais de donnée inventée, jamais le mot
> « conforme », textes utilisateur en français sans nom d'outil interne, aucun appel payant, ne pas modifier les tests existants.
