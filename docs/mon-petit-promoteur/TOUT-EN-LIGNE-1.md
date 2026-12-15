# TOUT-EN-LIGNE-1 — tout mettre en ligne pour les essais (15/12/2026)

Branche `tout-en-ligne-1`, partie de `carte-foncier-1` (c2cea8d2 = PRODUCTION, MEP 39). Aucun push, aucun déploiement,
aucune migration appliquée, aucune écriture Supabase (lectures SELECT seulement, outil SQL de Supabase, 15/12 vers 17 h).
Demande d'Albé (15/12, 16 h 16) : « j'ai lancé une mission mais la maquette 3D n'est pas encore dispo, j'aimerais qu'on
déploie tout et qu'ensuite on fasse les essais ».

## 0. Ce que la base dit (lecture seule, 15/12 vers 17 h)

| Constat | Valeur |
|---|---|
| Grille active | `2026-12-c`, empreinte `a52c885a` ; `2026-12-a`, `2026-12-b` inactives ; **`2026-12-h` absente** ; `2026-12-d` absente |
| Publications depuis Administration › Tarifs | **0** (`billing_grille_journal` vide) |
| Mission à la carte de 15 h 15 (`e089d883…`, Ascain) | M01, M03, M04, M05 livrés ; **M06 remboursé** (« enveloppe constructible non calculée par la synthèse d'urbanisme (règle de hauteur relative à la voie (alignement opposé) : non calculée…) : aucun programme sans règle chiffrée ») ; M13 retiré (dépend de M06). Même issue à 9 h 19 (`330b348d…`). **M07 n'était pas proposable** (« bientôt ») et, même ouvert, il dépend de M06. |
| Tâches cron | `agent-missions-tick` (chaque minute), réservations / rendus orphelins… ; **pas de `mission-carte-avancer`** (migration PA-1 non appliquée) ; secret Vault `mission_fond_secret` absent |
| Migrations « à décider » | non appliquées (vérifié par objet) : PA-1 cron, index d'idempotence du film (`studio_jobs_cle_mission_uidx`), `mission_module_terminer_vues` (images), `admin_missions_carte_tableau_bord`, Stripe (`billing_stripe_synchro`, `billing_stripe_mouvements`), `promoteur_bilan_etudes`, DVF-SUITE M2/M4/M5/M6 ; `dvf_2025_s1_ancienne` toujours là (M4 DVF-A2 non appliquée) |
| Tables utiles déjà là | `maquettes_3d` (2 lignes), `studio_preparations`, `studio_jobs`, `rendu_commandes`, `studio_machine_etat` (RPC) |

## A. Inventaire — développé mais pas en ligne

Légende des recommandations : **MAINTENANT** (aucune dépense, risque faible) · **APRÈS ESSAI** (prérequis lourds ou
essai réel à faire d'abord) · **JAMAIS AVANT LANCEMENT** (dépense nouvelle ou irréversible).

### A.1 Constantes du site (`*_SITE_ACTIF`, `*_ACTIVE`) — toutes à `false` en production

| Constante | Ce qu'elle fait | Prérequis | Risque | Reco | Sur la branche |
|---|---|---|---|---|---|
| `CONVERGENCE_3D_SITE_ACTIF` (convergence.ts) | maquette 3D seul espace 3D visible : boutons Conception / 3D préparée / parcours → `/maquette-3d/<id>` ; carte « Ouvrir la maquette 3D » | serveur `COPILOT_MAQUETTE_3D` en même temps | moyen (parcours 3D changé) | MAINTENANT | **true** (a8f2c45a) |
| `MISSION_IMAGES_SITE_ACTIF` | section « Images du projet » du rapport de mission | rien (affichage) ; contenu seulement si M14 vendu | faible | MAINTENANT | **true** (6b0b2a56) |
| `IMAGES_BILAN_SITE_ACTIF` | rapprochement vues commandées / livrées / remboursées | idem | faible | MAINTENANT | **true** (c67660a7) |
| `REPRISE_COMMANDE_IMAGE_SITE_ACTIF` | commande d'images en cours retrouvée sur le compte (`rendu_commandes`) | table présente | faible | MAINTENANT | **true** (dffac73c) |
| `SUIVI_RENDU_LONG_SITE_ACTIF` | suivi d'un rendu long (file, machine via `studio_machine_etat`, relance par message) | RPC présente | faible | MAINTENANT | **true** (2dbc3403) |
| `MISSION_FILM_SITE_ACTIF` | film de la mission (M15) dans le rapport | rien (affichage) ; contenu seulement si M15 vendu | faible | MAINTENANT | **true** (a33f490e) |
| `FILM_4K_SITE_ACTIF` | lien « Télécharger en 4K » si le worker l'a livré | rien (clé absente → rien) | faible | MAINTENANT | **true** (b20e75db) |
| `FILM_LIVRAISON_REELLE_SITE_ACTIF` | définition réelle du fichier, aperçu signalé | rien | faible | MAINTENANT | **true** (bfaee711) |
| `FILM_DECLINAISONS_SITE_ACTIF` | liens 9:16 / teaser si livrés | rien | faible | MAINTENANT | **true** (0f99a21a) |
| `RELECTURE_PAR_TUILES_ACTIVE`, `RELECTURE_DXF_ACTIVE` (relecturePlan.ts) | relecture de plans par tuiles / des DXF | secret `RELECTURE_TUILES_ACTIVE=1` | **appels IA en plus, débités** (décision du 09/12 « ce qui coûte le moins ») | JAMAIS AVANT LANCEMENT | false |
| `GRILLE_2026_12_H_ACTIVE` (catalogue.ts, serveur + site) | grille unique h | migration 20261211160000 + 58 tests à adapter (§ B.4) | élevé (prix) | APRÈS ESSAI (lot dédié) | false |
| `GRILLE_2026_12_D_ACTIVE` | grille d remplacée | — | — | JAMAIS | false |

Variables Vercel (`VITE_…`, état en production **non lisible d'ici**) : `VITE_MISSION_MULTI_PARCELLES=actif` (récap
multi-parcelles à l'accueil ; reco MAINTENANT, avec le serveur), `VITE_MISSION_SUIVI_MODULES=actif` (suivi par module ;
MAINTENANT), `VITE_ADMIN_MISSIONS_CARTE=actif` (tableau de bord admin ; exige la migration `20261212120000_…`, lecture
seule ; MAINTENANT si utile aux essais), `VITE_CHAT_REPRISE_SESSION=actif` (MAINTENANT), `VITE_BILAN_ETUDES_EN_BASE`
(exige `20261209210000_bilanbase1…` ; APRÈS ESSAI), `VITE_DEALS_EN_BASE` (décision d'Albé MEP 17 : éteint),
`VITE_PAIEMENT_EN_LIGNE=1` (Stripe : JAMAIS AVANT LANCEMENT), `VITE_BILAN_MOTEUR_UNIQUE`, `VITE_ETUDE_MARCHE_SEGMENTS`,
`VITE_MPP_LECTURE_REPONSES` (à vérifier dans Vercel).

### A.2 Interrupteurs serveur absents de la liste `COPILOT_INTERRUPTEURS` (43 noms en production)

| Interrupteur | Ce qu'il fait | Prérequis | Risque | Reco |
|---|---|---|---|---|
| `COPILOT_MAQUETTE_3D` | libellés 3D du chat, carte `maquette_3d` de `studio_preparer_3d` | site `CONVERGENCE_3D_SITE_ACTIF` | faible | **MAINTENANT** |
| `COPILOT_M07_MAQUETTE` (**nouveau**, § B.2) | M07 = maquette 3D proposée (« Mimmoza dessine ») | `COPILOT_MAQUETTE_3D` ; M07 « disponible » dans la grille active | faible (inerte tant que M07 est « bientôt ») | **MAINTENANT** |
| `COPILOT_MISSION_MULTI_PARCELLES` | assiette de plusieurs parcelles (AI0001 + AI0002) | aucun | faible | **MAINTENANT** |
| `COPILOT_MISSION_M06_QUESTION` | M06 pose la question (hauteur / emprise) au lieu de tomber en panne quand la synthèse n'a pas d'enveloppe chiffrée | migration `bd1_mission_module_attendre` (appliquée MEP 18) | faible | **MAINTENANT** (cause probable des M06 remboursés du 15/12) |
| `COPILOT_MISSION_PLAFOND_SAISI` | M06 « au plus N logements » sur hauteur saisie | M06_QUESTION | faible | **MAINTENANT** |
| `COPILOT_MISSION_ARRET_DEPENDANTS` | un module dont l'amont n'est pas livré est arrêté et remboursé proprement | aucun | faible | **MAINTENANT** |
| `COPILOT_MISSION_ASYNC` (+ secret `COPILOT_MISSION_FOND_SECRET` ≥ 32 car. + Vault `mission_fond_secret` + migration PA-1) | missions de fond (cron chaque minute) | migration `20261209150000_pa1…` | moyen | APRÈS ESSAI (requis pour film / images / moteur) |
| `COPILOT_MISSION_M07` | M07 par le service moteur du Studio (PC) | ASYNC, MOTEUR_DOSSIER, `PROJET_CORE_ACCEPTER_V2=1` | — | **remplacé** par `COPILOT_M07_MAQUETTE` (ne pas allumer les deux) |
| `COPILOT_MISSION_MOTEUR_DOSSIER`, `COPILOT_M07_LIVRABLES_ACHETES`, `COPILOT_M07_VERSION_ATELIER` | travail `dossier-projet` du service moteur (PC d'Albé) | ASYNC, service moteur lancé sur le PC, branche Studio `pont-m07-atelier-studio-1` | moyen | APRÈS ESSAI du moteur |
| `COPILOT_MISSION_M08`, `_M09`, `_M12`, `COPILOT_MISSION_M13_CHIFFRAGE` | plans, IFC, DPGF, chiffrage tirés du moteur | moteur ; incompatibles avec `COPILOT_M07_MAQUETTE` (« impossibles ici », § B.2) | moyen | APRÈS ESSAI réel du moteur (décision du 15/12) |
| `COPILOT_MISSION_FILM`, `COPILOT_FILM_QUALITE_EXIGEE` | M15 film 149 € (worker sur le PC) | **grille h active**, ASYNC, migration `20261210160000_film…`, worker PC | moyen | APRÈS ESSAI (après h) |
| `COPILOT_MISSION_IMAGES`, `COPILOT_COMMANDE_IMAGES`, `COPILOT_CHAINE_RENDUS` | M14 par vue / commande d'images du chat / chaîne des rendus | **grille h**, ASYNC, migrations `20261210160000` et `20261211120100`, exécuteur `RENDU_EXECUTEUR` = PC d'Albé (jamais RunPod) | moyen | APRÈS ESSAI (après h) |
| `COPILOT_MISSION_PONT_PROJET` (+ `PROJET_CORE_ACCEPTER_V2=1`, secret individuel) | mission → projet (versions) | — | moyen | APRÈS ESSAI |
| `COPILOT_REGISTRE_VALIDATION=bloquante` | validation stricte des sorties | — | peut bloquer des réponses | APRÈS ESSAI |
| `COPILOT_ROUTAGE=par-tache`, `COPILOT_AGENT_THINKING=adaptive` | routage de modèles / réflexion étendue | — | **coût IA modifié** | JAMAIS AVANT LANCEMENT (décision de coût) |
| `COPILOT_PROMPT_CACHE=desactive` | coupe le cache (allumé par défaut) | — | coût en plus | JAMAIS |

### A.3 Modules « bientôt » du configurateur (grille 2026-12-c)

| Module | Exécutant dans le code | Ce qu'il faut pour le vendre | Reco |
|---|---|---|---|
| **M07 Maquette 3D et volumétrie** (49 €) | **maquette proposée** (`COPILOT_M07_MAQUETTE`, ce lot) ; ou service moteur | statut « disponible » (Administration › Tarifs, § C étape 3) | **MAINTENANT** |
| M08 Plans (149 €), M09 BIM IFC (149 €), M12a Chiffrage (79 €), M12b DPGF (149 €) | livrables du service moteur | moteur sur le PC + ASYNC + interrupteurs + statut | APRÈS ESSAI du moteur |
| M10 PMR, M11 Structure, M13b Trésorerie/TRI, M19 Pièces permis | **aucun exécutant** | développement | JAMAIS AVANT développement |
| M14 Perspective (149 €/vue), M15 Film (149 €) | worker / exécuteur PC | grille h (les grilles figées f / g sont refusées par la base) | APRÈS ESSAI (lot grille h) |
| M16 Visite 360° (1 490 €) | aucun exécutant de mission | développement | JAMAIS AVANT développement |
| M02 Lecture du plan déposé (0 €) | lecture navigateur (hors mission) | — | — |

### A.4 Migrations de `supabase/migrations_a_decider` non appliquées

| Fichier | Effet | Prérequis de | Reco |
|---|---|---|---|
| `20261211160000_grille_unique_2026_12_h.sql` (+ rollback, **+ `.verification.sql` ajoutée ici**) | grille h (M07, M14, M15 disponibles, packs P1–P3) | code `GRILLE_2026_12_H_ACTIVE` (lot dédié) | APRÈS ESSAI M07 (préalables remplis en base au 15/12) |
| `20261210120000_offre_grille_2026_12_d.sql` | grille d remplacée | — | **JAMAIS** |
| `20261209150000_pa1_mission_carte_avancer_cron.sql` | cron des missions de fond | ASYNC | APRÈS ESSAI |
| `20261210160000_film_mission_studio_jobs_idempotence.sql` | index d'idempotence film + images | film / images | APRÈS ESSAI |
| `20261211120100_images_mission_reglement_par_vue.sql` | débit par vue livrée | images | APRÈS ESSAI |
| `20261212120000_admin_missions_carte_tableau_bord.sql` | RPC lecture seule du tableau de bord admin | `VITE_ADMIN_MISSIONS_CARTE` | MAINTENANT (facultatif) |
| `20261209210000_bilanbase1_promoteur_bilan_etudes.sql` | études du Bilan promoteur en base | `VITE_BILAN_ETUDES_EN_BASE` | APRÈS ESSAI |
| `20261211190000_stripe_synchro_prix.sql`, `20261211200000_stripe_service_dedup_familles.sql` | Stripe | Stripe branché | JAMAIS AVANT LANCEMENT (paiement) |
| `20261208230000_insee_pop1…`, `20261212210000_insee_pop2…` | évolution de population | import des données | APRÈS ESSAI |
| DVF-SUITE `…090100_m2`, `…090300_m4`, `…090400_m5`, `…090500_m6` | stats DVF | aucun code ne les suppose | APRÈS ESSAI |
| `20261211100300_dvf_a2_m4_suppression_s1_ancienne.sql` | supprime 403 Mo | — | JAMAIS AVANT LANCEMENT (irréversible) |

## B. Ce qui est codé (branche `tout-en-ligne-1`)

### B.1 Site — carte « Ouvrir la maquette 3D » (d52cb664)

Nouveaux : `src/spaces/copilot/studio3d/carteMaquette3D.ts` (lecture sans confiance de `data.maquette_3d`, une carte par
appel, envoi de l'événement), `CarteMaquette3D.tsx` (bouton, mention « Proposition indicative Mimmoza », message si aucune
page n'écoute). Deux formes lues : `studio_preparer_3d` (`preparation_id` / `conception_id` → 3D préparée courante) et
`mission_carte` (`module: "M07"`, `proposition`).

AVANT (`CopilotMessage.tsx`) :
```tsx
      {/* VIS-45 : comptes rendus automatiques du Studio (« Bâtiment posé… », « Relief mesuré… »), sans jetons. */}
      <LignesStudio messageId={message.id} />
```
APRÈS :
```tsx
      {cartesMaquette.length > 0 && <CopilotRenderBoundary label="Maquette 3D">
        {cartesMaquette.map((c) => <CarteMaquette3D key={c.cle} carte={c} />)}
      </CopilotRenderBoundary>}
      {/* VIS-45 : comptes rendus automatiques du Studio (« Bâtiment posé… », « Relief mesuré… »), sans jetons. */}
      <LignesStudio messageId={message.id} />
```
(avec `const cartesMaquette = CONVERGENCE_3D_SITE_ACTIF && message.status === 'complete' ? cartesMaquette3D(message.toolCalls) : [];`)

AVANT (`MimmozIAPage.tsx`, écouteur `mimmoza:ouvrir-maquette-3d`) :
```tsx
      d.prise = true;
      void (async () => {
        const state = useCopilotStore.getState();
```
APRÈS :
```tsx
      d.prise = true;
      // TOUT-EN-LIGNE-1 : maquette proposée par M07 de la mission à la carte → dessinée depuis SA proposition.
      const proposition = d.proposition;
      if (proposition) {
        void (async () => {
          const { preparerMaquetteProposee } = await import('@/spaces/visite/maquetteProposee');
          const m = preparerMaquetteProposee(entreeDepuisPropositionMission(proposition), d.panneau);
          if (!m.ok) return m.erreur;
          naviguerMaquette(m.url);
          return null;
        })().then((m) => d.repondre(m), (err: unknown) => d.repondre(err instanceof Error ? err.message : 'Ouverture de la maquette impossible.'));
        return;
      }
      void (async () => {
        const state = useCopilotStore.getState();
```
`convergence.ts` : `DemandeOuvertureMaquette.proposition?`, `PropositionMission`, `lirePropositionMission`,
`entreeDepuisPropositionMission` (plusieurs parcelles → MultiPolygon, réuni par `unionParcelles`).

### B.2 Serveur — M07 = maquette 3D proposée (0f84ed8b), interrupteur `COPILOT_M07_MAQUETTE`

**Faisable proprement, fait.** Nouveau module pur `copilot-chat/agent/mission-m07-maquette.ts` :
- entrée de « Mimmoza dessine » tirée des modules LIVRÉS : parcelles de M01 (unité foncière si plusieurs), règles LUES
  par M03 (hauteur et point de mesure, niveaux, emprise %, recul voie, recul limites = max(minimum, H/diviseur), pleine
  terre, mixité), programme de M06 (variante retenue sinon logements ; niveaux lus / saisis / déclarés) ; refus motivé si
  parcelle, hauteur ET niveaux, ou programme manquent (jamais de gabarit supposé) ;
- contours des parcelles relus au cadastre (API Carto, gratuit) — échec → `PanneModule` → **remboursé, rien de montré** ;
- livrable : bloc texte (sources de chaque valeur, mention « proposition indicative », bouton à cliquer) + donnée
  `maquette_3d` = `{ type, libelle: "Ouvrir la maquette 3D", evenement: "mimmoza:ouvrir-maquette-3d", module: "M07",
  proposition }` ; la sortie de `mission_carte` porte `data.maquette_3d` (après les blocs) ;
- le site dessine (planPropose : hauteur d'étage 2,70 m, LLS au minimum du PLU arrondi au-dessus…), meuble et ouvre
  `/maquette-3d/<id>` ; Images & film pro depuis la maquette.

Branchements (éteint = même objet / même sortie) :

AVANT (`mission-carte-reels.ts`, `executeursReels`) :
```ts
  const tous: Executeurs = { ...executeursDocuments(), ...executeursLivrablesMoteur(o.lire), ...ext, ...base };
```
APRÈS :
```ts
  const tous0: Executeurs = { ...executeursDocuments(), ...executeursLivrablesMoteur(o.lire), ...ext, ...base };
  // TOUT-EN-LIGNE-1 (COPILOT_M07_MAQUETTE avec COPILOT_MAQUETTE_3D ; éteints : même objet) : M07 = maquette 3D proposée.
  const tous: Executeurs = m07MaquetteActive(o.lire) ? { ...tous0, M07: executeurM07Maquette(o.chercherCadastre) } : tous0;
```
AVANT (`mission-m07.ts`, `avecMissionM07`) :
```ts
  const reel = deps.reel;
  if (!reel || !missionM07Active(lire)) return deps;
```
APRÈS :
```ts
  const reel = deps.reel;
  // TOUT-EN-LIGNE-1 (COPILOT_M07_MAQUETTE + COPILOT_MAQUETTE_3D ; éteints : ligne sans effet) : M07 = maquette proposée.
  if (reel && m07MaquetteActive(lire)) return avecM07Maquette(deps);
  if (!reel || !missionM07Active(lire)) return deps;
```
`avecM07Maquette` : grille h active → `m07: { raisonImpossible: null }` ; sinon `m07` retiré → M07 est chiffré dans la
**grille active** (jamais dans la candidate `2026-12-c-m07`, que la base refuse). `prealablesM07` : aucun préalable moteur
en mode maquette. `mission-fond.ts` : pas de travail long `dossier-projet` pour M07 en mode maquette (2 lignes).
`livrablesMoteur.ts` (`raisonLivrableImpossible`) : M08 / M09 / M12 « impossibles ici — plans, IFC et DPGF demandent la
maquette du service moteur : M07 livre ici la maquette 3D proposée par Mimmoza » (jamais vendus pour rien).
`mission-carte.ts` : `...(maquetteM07 ? { maquette_3d: maquetteM07 } : {})` après `projet_mission` (validation et reprise).

**Limites** : missions de fond (`COPILOT_MISSION_ASYNC`, éteint en production) : M07 s'exécute aussi (exécutant de
`executeursReels`), mais la publication de fin de mission ne porte pas la carte (seul le rapport le dit) ; la maquette est
gardée sur l'appareil (planLocal), pas dans le compte ; la carte n'apparaît pas dans le panneau Missions (seulement sous
la réponse du chat).

### B.3 Constantes du site (un commit par constante, `git revert <sha>` pour revenir)

D'abord **32b4b7b4** : commit « À VALIDER PAR ALBÉ » qui rend les 5 tests d'interrupteurs du site indépendants de
la valeur des constantes (« la constante décide en production »), verts éteints ET allumés ; puis 9 commits d'allumage
(tableau A.1). Effet serveur : aucun (copilot-chat n'en lit aucune à l'exécution).

### B.4 Grille h : PAS requise pour M07 — l'administration suffit

- **M07** : Administration › Tarifs peut passer un module de « bientôt » à « disponible » (testé : `grilleDynamique.test.ts`
  « tout se modifie… statuts », et ce lot de bout en bout). Avec `COPILOT_M07_MAQUETTE`, M07 est alors chiffré dans la
  grille publiée (2026-12-d, 49 € = 490 jetons) et livré. **Aucune migration, aucun code de grille.**
- **M14 / M15** (film, images) : **h requise** (les grilles figées f / g de `COPILOT_MISSION_FILM` / `_IMAGES` sont
  refusées par la base). Préparé : migration revue (préalables constatés en base : c active a52c885a, h absente, journal
  vide), **`20261211160000_grille_unique_2026_12_h.verification.sql`** ajoutée (avant / après, lecture seule, exécutée en
  lecture le 15/12 : 7/7 « avant_ok »), rollback existant (réactive c). **Non fait** : passer `GRILLE_2026_12_H_ACTIVE` à
  `true` fait échouer **58 tests de production** (75 rouges au lieu de 17, mesuré) dans 26 fichiers : billing
  (`catalogue-table` 4, `grille-2026-12-h` 4, `-d` 2, `mission` 3, `grille-m07/-film/-images`, `pi7-grilles-figees`,
  `integration14-packs`, `grilleDynamique`), `admin-tarifs-v1/logique` 6, `commande-image-v1/images4-verrou-vente` 6,
  `mission-m07` 3, `mission-film` 3, `mission-images` 3, `pi6/pi5b/pi5…`, `film-l5-1` 2, `filmMissionEteint` /
  `imagesMissionEteint` (instantanés), `configurateur`, `missionM07`, `mission-carte-reel`. Leur adaptation est un lot
  « À VALIDER PAR ALBÉ » à part (GRILLE-H-ACTIVATION), à faire avant d'ouvrir film / images.
- Si M07 est ouvert par l'administration, la migration h refusera de s'appliquer tant que 2026-12-c n'est pas réactivée
  (`/admin/tarifs` › Historique des grilles › Réactiver 2026-12-c, puis migration h dans le même créneau que le code h).
- M08 / M09 / M12 : statut ouvrable depuis l'administration (M08 exige M07 ouvert), mais exécutables seulement avec le
  moteur — APRÈS ESSAI.

## C. Plan de mise en ligne ordonné (PowerShell, Albé)

Une seule fenêtre PowerShell. Rien de ce qui suit n'engage de dépense nouvelle.

### Étape 0 — paramètres et branche

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$ProjectRef = 'fwvrqngbafqdaekbdfnm'
$Bundle = "$HOME\Downloads\tout-en-ligne-1.bundle"      # chemin du bundle téléchargé
git status                                                # doit être propre
git fetch origin
git log --oneline -1 origin/main                          # attendu : c2cea8d2 (MEP 39)
git fetch $Bundle tout-en-ligne-1:tout-en-ligne-1
git log --oneline -1 tout-en-ligne-1                      # attendu : le SHA donné dans le compte rendu
git checkout main
git merge --ff-only tout-en-ligne-1
```
Retour arrière : `git checkout main; git reset --hard origin/main` (rien n'est encore poussé).

### Étape 1 — fonction copilot-chat (code inerte : nouveaux interrupteurs absents)

`supabase/config.toml` : `copilot-chat` → `verify_jwt = false` (seule fonction touchée ; `entrypoint` = copie compacte).
```powershell
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref $ProjectRef --no-verify-jwt --yes }
```
Attendu : copie ≈ 3 769 819 octets (< 4 000 000). Essai : un message simple dans le chat répond comme avant ; une
mission à la carte propose le même configurateur (M07 « bientôt »).
Retour : `git checkout c2cea8d2 -- supabase/functions` puis les trois mêmes commandes, puis `git checkout main -- supabase/functions`.

### Étape 2 — site (Vercel) : 9 constantes allumées + carte « Ouvrir la maquette 3D »

```powershell
git push origin main
git log --oneline -1                                      # noter le SHA
```
Attendre « Ready » sur le tableau de bord Vercel pour CE SHA (Deployments). Enchaîner l'étape 3 tout de suite (sinon, quelques minutes, le site dit « Ouvrir la maquette 3D » et le chat « Ouvrir la 3D préparée »). Essai : ouvrir MimmozIA, une conversation
avec une 3D préparée → bouton « Ouvrir la maquette 3D » (Dossier 3D) ouvre `/maquette-3d/<id>`.
Retour d'UNE constante : `git revert --no-edit <sha du commit de la constante>` puis `git push origin main`. Retour complet
du site : Vercel › Deployments › déploiement précédent › « Promote to Production » (« Instant Rollback »).

### Étape 3 — interrupteurs serveur (même liste, 6 noms ajoutés, aucun nouveau secret)

```powershell
$Actuels = @(
  'COPILOT_CADASTRE_CACHE','COPILOT_CADASTRE_RELANCE','COPILOT_ETUDE_MARCHE_NEUF_CARREZ','COPILOT_ETUDE_MARCHE_NEUF_ECLN',
  'COPILOT_ETUDE_MARCHE_PERIODE','COPILOT_ETUDE_MARCHE_SEGMENTS','COPILOT_FAISA_ASSIETTE','COPILOT_FAISA_GARDE_EMPRISE',
  'COPILOT_FICHE_RELECTURE_DOCUMENT','COPILOT_GARDE_CHIFFRES','COPILOT_GARDE_CHIFFRES_LIBELLE','COPILOT_INSEE_ARRONDISSEMENT',
  'COPILOT_LOGEMENTS_UNIQUE','COPILOT_MIMMO_BIM17','COPILOT_MISSION_CARTE','COPILOT_MISSION_REPLI_ECLN','COPILOT_REPONSE_BLOCS',
  'COPILOT_SYNTHESE_URBANISME','COPILOT_URBA_CHIFFRES','COPILOT_URBA_FICHE_RELECTURE','COPILOT_URBA_LECTURE_ELARGIE',
  'COPILOT_URBA_MIXITE','COPILOT_URBA_RNU','COPILOT_URBA_RUPTURES','COPILOT_USAGE_COUTS','COPILOT_VARIANTES_PRIX_NEUF_STRICT',
  'COPILOT_VARIANTES_PROGRAMME','DVF_ARRONDISSEMENT_FOURNI',
  'COPILOT_CHAT_FAISA_2','COPILOT_M01_COMMUNE_GARDEE','COPILOT_MISSION_FACE_UNIQUE',
  'COPILOT_BILAN_DUREES','COPILOT_BILAN_HYPOTHESES_COUT','COPILOT_BILAN_MARCHAND','COPILOT_VARIANTES_PROGRAMME_OFFRE=chat',
  'COPILOT_VARIANTES_CHOIX_SANS_BILAN','COPILOT_VARIANTES_MIXITE_ECARTEE_DITE','COPILOT_VARIANTE_MISSION',
  'COPILOT_VARIANTE_RETENUE','COPILOT_SECOND_BILAN_PRIX_M13','COPILOT_LECTURE_REPONSES','COPILOT_FAISA_VARIANTES_2',
  'COPILOT_CARTE_PRIX_FONCIER'
)
$Actuels.Count                                            # 43 (liste de la MEP 39 ; si elle a changé depuis, partir de la vraie)
$Nouveaux = @('COPILOT_MAQUETTE_3D','COPILOT_M07_MAQUETTE','COPILOT_MISSION_MULTI_PARCELLES',
              'COPILOT_MISSION_M06_QUESTION','COPILOT_MISSION_PLAFOND_SAISI','COPILOT_MISSION_ARRET_DEPENDANTS')
$Liste = ($Actuels + $Nouveaux) -join ','
$Liste.Length
npx supabase secrets set "COPILOT_INTERRUPTEURS=$Liste" --project-ref $ProjectRef
npx supabase secrets list --project-ref $ProjectRef | Select-String 'COPILOT_INTERRUPTEURS'
```
Valeur complète posée (49 noms) :
`COPILOT_CADASTRE_CACHE,COPILOT_CADASTRE_RELANCE,COPILOT_ETUDE_MARCHE_NEUF_CARREZ,COPILOT_ETUDE_MARCHE_NEUF_ECLN,COPILOT_ETUDE_MARCHE_PERIODE,COPILOT_ETUDE_MARCHE_SEGMENTS,COPILOT_FAISA_ASSIETTE,COPILOT_FAISA_GARDE_EMPRISE,COPILOT_FICHE_RELECTURE_DOCUMENT,COPILOT_GARDE_CHIFFRES,COPILOT_GARDE_CHIFFRES_LIBELLE,COPILOT_INSEE_ARRONDISSEMENT,COPILOT_LOGEMENTS_UNIQUE,COPILOT_MIMMO_BIM17,COPILOT_MISSION_CARTE,COPILOT_MISSION_REPLI_ECLN,COPILOT_REPONSE_BLOCS,COPILOT_SYNTHESE_URBANISME,COPILOT_URBA_CHIFFRES,COPILOT_URBA_FICHE_RELECTURE,COPILOT_URBA_LECTURE_ELARGIE,COPILOT_URBA_MIXITE,COPILOT_URBA_RNU,COPILOT_URBA_RUPTURES,COPILOT_USAGE_COUTS,COPILOT_VARIANTES_PRIX_NEUF_STRICT,COPILOT_VARIANTES_PROGRAMME,DVF_ARRONDISSEMENT_FOURNI,COPILOT_CHAT_FAISA_2,COPILOT_M01_COMMUNE_GARDEE,COPILOT_MISSION_FACE_UNIQUE,COPILOT_BILAN_DUREES,COPILOT_BILAN_HYPOTHESES_COUT,COPILOT_BILAN_MARCHAND,COPILOT_VARIANTES_PROGRAMME_OFFRE=chat,COPILOT_VARIANTES_CHOIX_SANS_BILAN,COPILOT_VARIANTES_MIXITE_ECARTEE_DITE,COPILOT_VARIANTE_MISSION,COPILOT_VARIANTE_RETENUE,COPILOT_SECOND_BILAN_PRIX_M13,COPILOT_LECTURE_REPONSES,COPILOT_FAISA_VARIANTES_2,COPILOT_CARTE_PRIX_FONCIER,COPILOT_MAQUETTE_3D,COPILOT_M07_MAQUETTE,COPILOT_MISSION_MULTI_PARCELLES,COPILOT_MISSION_M06_QUESTION,COPILOT_MISSION_PLAFOND_SAISI,COPILOT_MISSION_ARRET_DEPENDANTS`

Essais (effet au démarrage suivant de la fonction, ≈ 1 min) : « Prépare la 3D du projet » sur une conception →
« Ouvrir la maquette 3D » (jamais « Studio ») ; « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain » →
configurateur avec récapitulatif des 2 parcelles ; si la synthèse n'a pas d'enveloppe chiffrée, M06 POSE la question
(hauteur / emprise) au lieu d'être remboursé.
Retour : relancer `secrets set` avec `$Liste = $Actuels -join ','` (ou retirer un seul nom de `$Nouveaux`).

### Étape 4 — ouvrir M07 à la vente (Administration › Tarifs, aucune migration)

1. Site → `/admin/tarifs` (Administration › Tarifs) → groupe **« Mission à la carte — modules »** → ligne **M07 « Maquette
   3D et volumétrie »** → liste **Statut** : « Bientôt » → **« Ouvert »** (valeur `disponible`). Ne rien changer d'autre
   (prix 49 € HT).
2. Bouton **« Publier 1 changement »** → « Publier ces changements (nouvelle grille, active immédiatement) ? » →
   **« Confirmer la publication »**. Nouvelle version **2026-12-d** active (nommée par l'administration ; sans rapport avec
   le fichier `20261210120000_offre_grille_2026_12_d.sql`, à ne jamais appliquer).
3. Contrôle dans l'éditeur SQL :
```powershell
"select version_grille, empreinte, active from public.billing_catalogue_versions order by cree_le; select code, statut_offre, prix_ht_eur from public.billing_catalogue c join public.billing_catalogue_versions v using (version_grille) where v.active and c.genre = 'module_mission' and code = 'M07';" | Set-Clipboard
```
Attendu : 2026-12-d active ; M07 `disponible`, 49. Les fonctions relisent la grille en ≤ 60 s (aucun redéploiement).
Retour : `/admin/tarifs` → « Historique des grilles » → ligne 2026-12-c → **« Réactiver »** (version précédente compatible).

### Étape 5 — essais de la maquette (M07)

1. Nouvelle conversation : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements » → configurateur.
2. Cocher **M07 Maquette 3D et volumétrie** (490 jetons ; M03 et M06 déjà cochés) → Confirmer et lancer.
3. Attendu : M01, M03, M06 livrés (M06 peut poser sa question : répondre la hauteur / l'emprise du règlement) ; M07
   « livré », 490 jetons ; sous la réponse : bouton **« Ouvrir la maquette 3D »** → `/maquette-3d/<id>` : bâtiments,
   logements, cage d'escalier, pièces meublées, surtitre « Proposition indicative Mimmoza ».
4. Si M06 est remboursé : M07 est retiré et remboursé (dépendance), rien n'est débité pour lui — le dire.
5. Contrôle en base :
```powershell
"select module_code, statut, jetons_debites, jetons_rembourses, left(raison, 200) from public.agent_mission_modules where mission_id = (select id from public.agent_missions where type = 'mission_carte' order by cree_le desc limit 1) order by ordre;" | Set-Clipboard
```
Retour : étape 4 (réactiver 2026-12-c) et/ou retirer `COPILOT_M07_MAQUETTE` de la liste (étape 3).

### Étape 6 (facultative) — tableau de bord des missions (admin, lecture seule)

```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261212120000_admin_missions_carte_tableau_bord.sql | Set-Clipboard
```
Coller dans l'éditeur SQL, exécuter. Puis Vercel › Settings › Environment Variables : `VITE_ADMIN_MISSIONS_CARTE=actif`
(Production) → Redeploy. Retour : `Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261212120000_admin_missions_carte_tableau_bord_rollback.sql | Set-Clipboard`, coller, exécuter ; retirer la variable.
Même geste, facultatif, pour `VITE_MISSION_MULTI_PARCELLES=actif` et `VITE_MISSION_SUIVI_MODULES=actif` (aucune migration).

### Après les essais (NON inclus, chacun = un lot à part)

- **Grille h + film / images sur le PC d'Albé** : lot GRILLE-H-ACTIVATION (58 tests à adapter, § B.4), puis, dans l'ordre :
  Réactiver 2026-12-c si M07 a été publié (étape 4) ; constante `GRILLE_2026_12_H_ACTIVE=true` ; migration
  `20261211160000_grille_unique_2026_12_h.sql` (`.verification.sql` avant / après) ; redéployer copilot-chat,
  admin-tarifs-v1, commande-image-v1, facade-ai-render, studio-ai, export-report-v1, rendu-travaux-v1,
  stream-estate-ingest-v1 et le site **juste après** ; puis secret `COPILOT_MISSION_FOND_SECRET` + Vault + migration
  PA-1 + `COPILOT_MISSION_ASYNC` ; migrations `20261210160000` et `20261211120100` ; `COPILOT_MISSION_FILM` /
  `COPILOT_MISSION_IMAGES` ; worker et exécuteur `RENDU_EXECUTEUR` sur le PC (RTX 5070 Ti), jamais RunPod.
- **Moteur (M08 / M09 / M12)** : service moteur sur le PC, `COPILOT_MISSION_MOTEUR_DOSSIER`, `PROJET_CORE_ACCEPTER_V2=1` ;
  incompatible avec `COPILOT_M07_MAQUETTE` (retirer celui-ci pour l'essai du moteur) — décision 3.

## D. Dépenses nouvelles — listées à part, NON incluses

| Élément | Pourquoi c'est une dépense |
|---|---|
| RunPod (exécuteur de rendus distant) | machine GPU payante — le PC d'Albé suffit (autorisé) |
| Stripe (`VITE_PAIEMENT_EN_LIGNE`, `stripe-webhook`, migrations Stripe) | frais par transaction, nouveau service |
| Relecture de plans par tuiles / DXF (`RELECTURE_*`) | appels IA supplémentaires |
| `COPILOT_AGENT_THINKING=adaptive`, `COPILOT_ROUTAGE=par-tache`, `COPILOT_PROMPT_CACHE=desactive` | coût des modèles modifié (à la hausse possible) |
| Visite 360° 6 mois (M16) | hébergement / service de visite |

## E. Décisions pour Albé (choix simples)

1. **Ouvrir M07 maintenant par Administration › Tarifs** (étape 4, réversible en un clic) — **oui** (recommandé) / non,
   attendre la grille h.
2. **M07 = maquette proposée** (`COPILOT_M07_MAQUETTE`) plutôt que le service moteur du Studio — **oui** (recommandé :
   aucune machine, livré en quelques secondes) / non, garder le moteur.
3. **M08 / M09 / M12** restent fermés tant que M07 livre la maquette proposée — **oui** (recommandé) / essai du moteur
   d'abord (on retire alors `COPILOT_M07_MAQUETTE`).
4. **Les 9 constantes du site** allumées d'un coup (tests rendus indépendants de leur valeur : commit « À VALIDER ») —
   **oui** / seulement `CONVERGENCE_3D_SITE_ACTIF` (revert des 8 autres).
5. **Lot GRILLE-H-ACTIVATION** (58 tests à adapter, puis film / images sur le PC) — **après les essais de M07**
   (recommandé) / maintenant.

## F. Commits

| SHA | Objet |
|---|---|
| 0f84ed8b | serveur : M07 = maquette proposée (`COPILOT_M07_MAQUETTE`) + 11 tests |
| d52cb664 | site : carte « Ouvrir la maquette 3D », écouteur avec proposition + 6 tests |
| 32b4b7b4 | **À VALIDER PAR ALBÉ** : tests d'interrupteurs du site indépendants de la constante |
| a8f2c45a, 6b0b2a56, c67660a7, dffac73c, 2dbc3403, a33f490e, b20e75db, bfaee711, 0f99a21a | 9 allumages du site |
| cbaccf5a | test de bout en bout (publication admin + interrupteurs → M07 livré, 490 jetons) + `.verification.sql` de h |
| 9989b845 | test des dépendances indépendant de la grille h |

## G. Vérifications (machine 2 cœurs, vs carte-foncier-1)

| Contrôle | carte-foncier-1 | tout-en-ligne-1 |
|---|---|---|
| `npx tsc -b` | 0 | **0** |
| tsc index (`tsconfig.index.json`) | 0 | **0** |
| `vite build` (`--max-old-space-size=6144`) | OK | **OK** (1 min 25 s ; chunk `maquetteProposee` 17,66 kB) |
| `npm test` | 2 512 / 2 496 / 0 | **2 518 / 2 502 / 0** (+6), 16 ignorés |
| tests fonctions | 3 044 verts / 17 rouges connus | **3 059 verts** (+15) / **17 rouges, les mêmes** (16 Deno-only + `mep-28-interactions` daté), 10 todo, 9 ignorés |
| taille copilot-chat | 3 760 407 o | **3 769 819 o** (312 fichiers ; plafond 4 000 000) |
| fonctions touchées (fermeture) | — | **copilot-chat** seule (`verify_jwt = false`) |
| grille h simulée (constante à true, non commitée) | — | 75 rouges (58 de plus) : § B.4 |
