# PARCOURS-INTEGRATION-1 — journal (09/12/2026)

Branche **`parcours-integration-1`**, créée depuis **`mpp-integration-18` (4c572b59)**. C'est une PROPOSITION : la
conversation des mises en production l'intégrera. Travail dans une copie partielle `/tmp` de la VM (`git clone --shared`),
commits dans la copie puis `git fetch` vers le dépôt monté. Aucune branche existante modifiée, aucun fichier du dossier
principal touché, aucun push, aucun déploiement, aucune dépense (ni API d'Anthropic, ni chat en production, ni réseau dans
les tests).

## 1. Commits

| Commit | Contenu |
|---|---|
| 8f4bd716 | fusion sans avance rapide de `parcours-mission-1` (4985e06a) |
| 4adfb02a | fusion de `parcours-async-1` (e60ce119) |
| d5b89432 | fusion de `parcours-pont-1` (6d918eab) |
| de349a32 | raccordements (2 a – 2 e), sécurité, tests, migration à décider du cron complétée |
| 7ff2c6fc | test du second bilan typé (tsc ciblé sans erreur) |
| (ce commit) | ce journal |

Les trois fusions : **aucun conflit**.

## 2. Raccordements AVANT → APRÈS (tous derrière un interrupteur ÉTEINT par défaut)

### 2 a — mission à la carte en tâche de fond (`COPILOT_MISSION_ASYNC`)

| | AVANT | APRÈS (interrupteur allumé) |
|---|---|---|
| `index.ts`, bloc clé de service | seule route interne `mission_tick` | + route `{"interne":"mission_carte_avancer"}` → `routeMissionDeFond` (secret interne exigé) |
| `index.ts`, outil `mission_carte` | `dependancesReelles({...})` | `avecMissionDeFond(dependancesReelles({...}), {admin, lire, conversationId, projetId})` — éteint : MÊME objet rendu (testé) |
| `mission-carte.ts`, « valider » | `executerMission(…)` synchrone (95 s) | si `reel.fond` : `lancerMissionDeFond` (réservation + tranche de 45 s) ; « à suivre » → `sortieMissionDeFond` ; sinon sorties existantes avec les blocs de l'issue |
| `mission-carte.ts`, reprise après question | `reprendreMission(…)` | si `reel.fond` : `reprendreMissionDeFond` (null → reprise synchrone d'avant) ; projet bâti confirmé transmis en `remplacements.M06` |
| bloc ÉTAT RÉEL DES MISSIONS | statuts des missions | + « AVANCEMENT RÉEL DES MISSIONS À LA CARTE EN TÂCHE DE FOND » lu dans le point de reprise (`etatReelMissionsDeFond`, propriétaire + conversation filtrés) |
| `fond.ts` | `lancerMissionDeFond` sans saisies | + `saisies` (prix HT saisi au configurateur) ; + crochet `apresTranche` (pont) |

Fichiers nouveaux : `copilot-chat/agent/mission-fond.ts`, `_shared/mission-file/identite.ts`.

### 2 b — pont mission → projet (`COPILOT_MISSION_PONT_PROJET` + secret `PROJET_CORE_ACCEPTER_V2=1`)

`_shared/mission-file/pontProjet.ts` :
- `assurerEtatProjet` : `etatProjetDepuisMission` (ProjectGraph v2) écrit **une fois par mission**, dans un **projet NOUVEAU**
  créé pour la mission (« Mission à la carte — … »), par la logique même de `projet-core-v1` (`traiterRequete` : mêmes
  validations ; trigger M3 en base). Un projet existant de l'utilisateur n'est jamais réécrit (son contenu Studio serait
  remplacé). Sans `PROJET_CORE_ACCEPTER_V2=1` : rien d'écrit, raison notée dans `agent_missions.etat.mission_pont.refus`.
  Déclenché quand les modules « edge » (M01, M03, M04, M05, M06, M13 du devis) sont réglés, ou par le module moteur.
- `assurerConceptionFille` : mission **« conception » fille** au statut « devis » (inerte : le tick ne prend jamais un devis,
  aucune réservation, ne compte pas dans le plafond de 3), `criteres.mission_origine_id` = mission à la carte ; ligne
  `agent_conceptions` (programme M06, gabarit, `regles_plu` vide) avec `mission_origine_id`. **Aucune migration.**
- **Secret `PROJET_CORE_ACCEPTER_V2`** : secret de PROJET Supabase (le même pour `projet-core-v1`, `import-plans-v1` et
  `copilot-chat`) ; le poser rend acceptées les versions ProjectGraph v2 partout. Valeur exacte : `1`.

### 2 c — exécutant moteur « dossier projet » (`COPILOT_MISSION_MOTEUR_DOSSIER`)

Contrat de PARCOURS-MOTEUR-1 (Studio `parcours-moteur-1` 081dee1, journal lu) appliqué : le site **n'envoie plus de
gabarit** ; il envoie le programme.
- `pontMission.ts` + `demandeDossierProjetDepuisMission` : `operation: 'dossier-projet'`, `params = { contrat:
  'mimmoza.moteur.dossier-projet', version: 1, entree }` avec `entree = { contrat: 'mimmoza.programme-mission', version: 1,
  programme (M06 : sdp_m2, shab_m2, logements), urbanisme (M03 : zone, statut, niveaux, emprise_max_m2, hauteur_max_m,
  sdp_brute_m2, surface_terrain_m2 ; niveaux SAISIS si M06 vient d'une hauteur saisie), parcelle (idu, commune, insee,
  surface_m2) }`, livrables `{chiffrage dpgf + département, ifc, plans}`. Clés vérifiées contre `validerEntreeProgramme` du
  Studio (test). L'ancienne `entreeMoteurDossierProjet` (`creer-batiment` 37 × 16 m) est conservée pour ses tests.
- `fileMoteur.ts` : `OPERATION_DOSSIER_PROJET` ; `intituleTravail` → « dossier projet (maquette, plans, IFC, DPGF) ».
- `_shared/moteur/fileMoteurServeur.ts` (D-PA-5) : variante SERVEUR de `moteur_job_demander`, sans jeton, au nom de
  l'identité de mission : mêmes contrôles que la RPC (projet du propriétaire, version du projet, idempotence par clé avec
  reprise du 23505, plafond 5) ; `user_id` = propriétaire ; lecture filtrée par id ET propriétaire. Pas de nouvelle
  fonction SQL.
- `_shared/mission-file/dossierMoteur.ts` : `ExecuteurLong` du module **M07** : `enfiler` (pont → version sans bâtiment →
  `cleIdempotenceMoteur(versionId, 'dossier-projet', params, livrables)` → dépôt), `lire` (état « en attente du moteur »,
  24 h max, 2 coupures — tranche.ts), `finaliser` : `retourMoteurDossierProjet` (lit `donnees.chiffrage`, sinon
  `donnees.dossierProjet.cout` ; SDP/logements de `maquette` sinon `dossierProjet.maquette`) → `bilanAvecDpgfMoteur` (DPGF
  `parLot` + aléas réels) → **SECOND bilan** : bloc `synthese_financiere` + tableau avant / foncier constant / à rebours +
  bloc `action` « **Retenir ce bilan** ». Le bilan de M13 n'est jamais remplacé automatiquement.
- VRD / extérieurs (`noteVrdExterieursDpgf`) : lots 01 et 18 présents dans la DPGF → « les pourcentages par défaut du bilan
  (6 % et 3 %) ne sont plus comptés — plus de double compte » ; sinon on dit lequel reste compté.
- Clic « Retenir ce bilan » : action `afficher_bilan` avec `contexte {retenir_bilan: 'dpgf_moteur', mission}` (aucune
  nouvelle action au contrat) ; `index.ts` → `retenirBilanMoteur` enregistre `mission_pont.bilanRetenu` dans la mission DE
  CET utilisateur et ajoute une consigne au tour ; éteint : non lu.
- **M07 reste « bientôt » au catalogue** : l'exécutant n'est atteint qu'après ouverture de la grille (décision D-PI-1).

### 2 d — code INSEE d'arrondissement (Paris / Lyon / Marseille)

- `index.ts`, `get_parcelle_depuis_adresse` : AVANT `code_insee: pp.code_insee ?? …` (69123) → APRÈS
  `code_insee: codeInseeParcelle(pp.code_insee ?? …, pp.idu ?? null)` ; interrupteur `COPILOT_INSEE_ARRONDISSEMENT`
  (`_shared/geo/inseeArrondissement.ts`, même règle que `inseeDeLaParcelle` de la mission). `a_utiliser_ensuite.code_insee` suit.
- `dvf-comparables-v1/handler.ts` : `arrondissementFourni(commune, parcel_id)` — interrupteur `DVF_ARRONDISSEMENT_FOURNI` :
  ville à arrondissements + IDU d'un arrondissement de CETTE ville → code d'arrondissement pris tel quel (plus besoin de la
  BAN inverse). Un code d'arrondissement reçu directement était déjà accepté (inchangé). Appliqué après le géocodage du
  centre (pas de régression quand le point manque).

### 2 e — Lyon : hauteur saisie (`COPILOT_MISSION_PLAFOND_SAISI`)

`mission-carte-reels.ts` (M06, cas `programme_saisi`) : titre « Plafond théorique d'emprise × niveaux — hauteur saisie, ce
n'est pas un programme », ligne « Logements | au plus N », paragraphe « À lire comme un plafond … au plus N logements »,
résumé « … pas un programme », `donnees.logements_au_plus`. `mission-carte.ts` (`noteTerrainBati`) : consigne au modèle
« dis « au plus N logements », jamais « N logements » ». Éteint : texte d'avant (testé égal).

## 3. Interrupteurs (tous éteints par défaut)

| Secret | Fonction | Effet allumé |
|---|---|---|
| `COPILOT_MISSION_ASYNC=actif` | copilot-chat | mission de fond, route, ÉTAT RÉEL, clic « Retenir ce bilan » |
| `COPILOT_MISSION_FOND_SECRET=<≥ 32 caractères>` | copilot-chat (+ Vault `mission_fond_secret`, même valeur) | secret interne de la route ; absent → 403 |
| `COPILOT_MISSION_PONT_PROJET=actif` | copilot-chat | état du projet + conception fille |
| `PROJET_CORE_ACCEPTER_V2=1` | projet (toutes fonctions) | versions ProjectGraph v2 acceptées |
| `COPILOT_MISSION_MOTEUR_DOSSIER=actif` | copilot-chat | exécutant long M07 « dossier projet » |
| `COPILOT_INSEE_ARRONDISSEMENT=actif` | copilot-chat | code d'arrondissement dans `get_parcelle_depuis_adresse` |
| `DVF_ARRONDISSEMENT_FOURNI=actif` | dvf-comparables-v1 | arrondissement lu dans `parcel_id` |
| `COPILOT_MISSION_PLAFOND_SAISI=actif` | copilot-chat | M06 « plafond … au plus N logements » |
| `COPILOT_MISSION_REPLI_ECLN=actif` | copilot-chat | (PARCOURS-MISSION-1) repli ECLN du prix de sortie |

## 4. Sécurité (D-PA-4 / D-PA-5)

- Route `mission_carte_avancer` : clé de service (existant) **ET** secret interne `x-mimmoza-mission-fond` comparé en temps
  constant ; secret non configuré ou < 32 caractères → refus de tout (403) **avant toute lecture de la base** (testé).
- Identité : `IdentiteMission` construite **uniquement** depuis la ligne `agent_missions` lue en base (`identiteDeMission`) ;
  revérifiée avant chaque tranche et avant le pont (`verifierRattachement` : id + propriétaire + type `mission_carte` + clé
  de mission). Mission d'un autre utilisateur / identité forgée → aucun exécutant construit, aucun outil appelé (testé).
- Portée : point de reprise, pont, conversation (publication vérifiée sur `copilot_conversations.user_id`), projets, file
  du moteur : toujours filtrés par mission ET propriétaire.
- Outils, un par un : liste blanche `OUTILS_MISSION_CARTE_FOND` = `get_parcelle_depuis_adresse`, `synthese_urbanisme`,
  `get_risks_georisques`, `get_dvf_comparables` ; le test lit les sources des exécutants (M01–M06, M13 et son préalable) et
  vérifie que la liste = les outils réellement appelés, et que chacun passe `outilChatAutoriseEnMission`. Tout autre outil
  (studio_*, creer_*, action_*, mission_carte, get_bilan_promoteur…) est refusé SANS exécution. `executeTool` reçoit
  `auth = null` et l'identité de mission en 5e argument (même chemin que les missions longues).
- Dépôt moteur serveur : projet / version d'un autre utilisateur, opération invalide, identité non « base » → refus, rien
  inséré ; travail d'un autre utilisateur invisible (testé).

## 5. Migration à décider

`supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql` (de parcours-async-1) **gardée à
décider**, complétée : l'appel envoie aussi l'en-tête `x-mimmoza-mission-fond` lu dans le secret Vault
`mission_fond_secret` (sans lui : aucune ligne, aucun appel). `.verification.sql` : contrôle de l'en-tête et de la présence
du secret Vault. `.rollback.sql` inchangé. Aucune autre migration.

## 6. Tests exacts (VM Linux, Node 22.23.5, `deno-node.mjs` ; site : `crochets-tests.mjs` + ESBUILD_MODULE)

Nouveaux : `_shared/mission-file/identite.test.ts` 3/3 ; `_shared/moteur/fileMoteurServeur.test.ts` 3/3 ;
`_shared/mission-file/parcoursIntegration.test.ts` 5/5 ; `copilot-chat/agent/mission-fond.test.ts` 6/6 ;
`copilot-chat/agent/parcours-integration-1.test.ts` 4/4.

Des trois branches : `tranche.test.ts` 6/6, `fond.test.ts` 3/3, `pontMission.test.ts` 8/8, `parcours-mission-1.test.ts`
14/14, `parcelleCadastrale.test.ts` 10/10, `ecln.test.ts` 8/8, `prixNeuf.test.ts` 11/11, `configurateurPrix.test.ts` 3/3.

Existants, AUCUNE assertion modifiée : `mission-carte/configurateur` 7/7, `execution` 8/8, `port-supabase` 10/10,
`billing/mission` 21/21, `banque-declenchement-1` 14/14, `-phase2` 13/13, `-phase3` 10/10, `mission-carte-documents` 9/9,
`mission-carte-interrupteur` 3/3, `mission-carte-reel` 8/8, `mission-carte-tick` 2/2, `mission-carte` 5/5, `mission` 48/48,
`intention-mission` 5/5, `studio-mission` 2/2, `vis19-etat-missions` 7/7, `projet/graphe` 7/7, `projet-core` 13/13,
`moteur/fileMoteur` 4/4, `finance/chatBilan` 14/14, `dvf-comparables-v1/handler` 4/4, `branchements-chat-1-chaine` 12/12,
`branchements-chat-2` 6/6, `branchements-chat-1-allume` 5/5, `branchements-chat-1-eteint` 2/2, `registre-golden` 17/17,
`mission-carte-golden` 11/11, `taille-deploiement` 5/5 ; site : `dpgfBilan` 5/5, `chaineRendus/siteChaine1` 8/8,
`siteChaine2` 7/7, `pontVisite1` 6/6, `filmVisite2EssaiLocal` 5/5, `rendu/configurateur` 6/6, `export/missionCarte3` 4/4.

Goldens : inchangés (aucune description d'outil modifiée) → aucun commit « GOLDEN À VALIDER PAR ALBÉ ».
`tsc` : `copilot-chat/__outils__/tsc/tsconfig.index.json` (index.ts complet) **0 erreur** ; tsc ciblé (nouveaux fichiers,
`dvf-comparables-v1/handler.ts`, tests nouveaux) 0 erreur.
Taille de copilot-chat (taille-deploiement) : copie déployée **3 421 701 → 3 505 821 octets** (+84 120 ; 232 → 244
fichiers), sous 4 000 000.

## 7. Banc PARCOURS-BANC-1 (fichiers de 5a8f5eb9 posés dans /tmp, non versionnés ; `--urba-rejeu` avec la collecte copiée)

| Mesure | Interrupteurs ÉTEINTS | Interrupteurs ALLUMÉS |
|---|---|---|
| procédure officielle (`banc.ts --urba-rejeu`) | **38 / 100** | **38 / 100** |
| options de production (variante locale : cadastre = réponses réelles API Carto enregistrées, repli ECLN) | **47,25 / 100** | **47,25 / 100** |

`tests/parcours/banc.test.ts` 6/6. Pourquoi aucun écart : le banc rejoue la mission SYNCHRONE avec les exécutants (pas la
route de fond, pas index.ts) ; M07–M12 sont « bientôt » dans la grille 2026-12-a (B7, B8, B9 notés « hors mission ») ; la
réponse « hauteur » de Lyon n'est pas rejouée (Lyon reste en attente). Le gain de ce lot (B7–B9 : jusqu'à 26 points)
n'apparaîtra qu'après ouverture de M07 au catalogue ET un banc qui rejoue la file du moteur.

## 8. Décisions

Appliquées (Albé, 09/12) : prix saisi > DVF neuf > ECLN ; hauteur demandée ; tâche de fond (24 h, 2 coupures) ; second
bilan accepté d'un clic ; conception fille sans migration ; dossier projet exécuté par le moteur (une seule règle côté
Studio, aucun gabarit côté site).

Prises ici (à valider) :
- **D-PI-1** porteur de la tâche `dossier-projet` = **M07** (un seul travail produit maquette, plans, IFC, DPGF) ; M08, M09,
  M12a, M12b restent à faire correspondre au même travail. **À décider par Albé : ouvrir M07 dans la grille** (sans quoi
  rien n'atteint le moteur depuis la mission).
- **D-PI-2** projet NOUVEAU par mission (jamais de réécriture d'un projet existant) ; état écrit une fois.
- **D-PI-3** variante serveur de la file en TypeScript (contrôles de la RPC rejoués) plutôt qu'une fonction SQL : pas de
  migration ; le plafond de 5 n'est pas atomique (course théorique entre deux tranches simultanées : au pire 6 travaux).
- **D-PI-4** mission conception fille au statut « devis » : le bloc ÉTAT RÉEL l'affichera « DEVIS PROPOSÉ » avec le
  `conception_id` (libellé imparfait, à revoir avec le site).
- **D-PI-5** clic « Retenir ce bilan » = action existante `afficher_bilan` + contexte (aucun changement du contrat des blocs).

## 9. Limites

- Rien n'est mesuré « en vrai » : tout est testé avec des faux clients (base en mémoire). La DPGF par lot du test de bout en
  bout est SYNTHÉTIQUE (marquée) ; ses totaux sont ceux du journal PARCOURS-MOTEUR-1.
- Le bilan retenu est enregistré dans la mission (`mission_pont.bilanRetenu`) ; le dossier banque / la brochure ne le
  relisent pas encore.
- Contour de la parcelle et règles du PLU toujours non transmis par la mission (À raccorder 4 et 5 de PARCOURS-PONT-1).
- `copilot_messages` publiés par la route : `mode 'report'`, `model 'mission-file'`, `credits_cost 0` (contraintes de la
  table non visibles dans les migrations du dépôt ; même `mode` que le chat).

## 10. Commandes À LANCER PAR ALBÉ (rien n'est déployé)

Vérifier la branche (lecture seule) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -8 parcours-integration-1
git diff --stat mpp-integration-18 parcours-integration-1
```
Tests (dans un worktree jetable, jamais le dossier principal) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-pi1 parcours-integration-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-pi1\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-pi1
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/mission-fond.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/parcours-integration-1.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/mission-file/identite.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/mission-file/parcoursIntegration.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/moteur/fileMoteurServeur.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/taille-deploiement.test.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-pi1
```
Mise en production (après intégration par la conversation des MEP, préproduction d'abord), dans l'ordre :
```powershell
supabase functions deploy dvf-comparables-v1
supabase functions deploy copilot-chat
# secret interne : 32 caractères au moins, MÊME valeur dans Vault (nom mission_fond_secret)
supabase secrets set COPILOT_MISSION_FOND_SECRET=<valeur-longue-aleatoire>
supabase secrets set COPILOT_MISSION_ASYNC=actif
# puis, un par un, en vérifiant à chaque fois :
supabase secrets set COPILOT_INSEE_ARRONDISSEMENT=actif DVF_ARRONDISSEMENT_FOURNI=actif
supabase secrets set COPILOT_MISSION_PLAFOND_SAISI=actif
supabase secrets set PROJET_CORE_ACCEPTER_V2=1 COPILOT_MISSION_PONT_PROJET=actif
supabase secrets set COPILOT_MISSION_MOTEUR_DOSSIER=actif   # utile seulement après ouverture de M07 (D-PI-1)
# migration à décider : éditeur SQL — créer le secret Vault mission_fond_secret, coller
# supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql, puis le .verification.sql
```
Retour arrière : `supabase secrets unset COPILOT_MISSION_ASYNC` (mission synchrone ; une mission de fond en cours est close
par le tick 15 min après son dernier bail), puis le `.rollback.sql` ; chaque autre interrupteur se retire seul par
`supabase secrets unset <NOM>`.

## 11. Récapitulatif pour Codex

```
PARCOURS-INTEGRATION-1 (09/12/2026) — branche parcours-integration-1 (depuis mpp-integration-18 4c572b59), dépôt
mimmoza-front-v2. Fusions sans conflit : parcours-mission-1 (4985e06a), parcours-async-1 (e60ce119), parcours-pont-1
(6d918eab). Raccordements, tous derrière des interrupteurs ÉTEINTS (éteints = comportement identique, testé) :
- COPILOT_MISSION_ASYNC : route interne copilot-chat {"interne":"mission_carte_avancer"} (clé de service + en-tête
  x-mimmoza-mission-fond = secret COPILOT_MISSION_FOND_SECRET ≥ 32 car., sinon 403 sans lire la base) ; « valider » →
  lancerMissionDeFond ; reprise → reprendreMissionDeFond ; avancement ajouté au bloc ÉTAT RÉEL DES MISSIONS.
  Code : copilot-chat/agent/mission-fond.ts, _shared/mission-file/identite.ts ; index.ts et mission-carte.ts modifiés
  localement. Identité de mission lue en base et revérifiée avant chaque tranche ; liste blanche des 4 outils des modules
  ouverts (get_parcelle_depuis_adresse, synthese_urbanisme, get_risks_georisques, get_dvf_comparables), chacun admis par
  outilChatAutoriseEnMission ; executeTool appelé avec auth=null + identité de mission.
- COPILOT_MISSION_PONT_PROJET (+ PROJET_CORE_ACCEPTER_V2=1) : _shared/mission-file/pontProjet.ts — état du projet
  (etatProjetDepuisMission, ProjectGraph v2) écrit une fois dans un projet NOUVEAU par traiterRequete de projet-core-v1 ;
  agent_conceptions via une mission « conception » fille au statut devis (aucune migration).
- COPILOT_MISSION_MOTEUR_DOSSIER : _shared/mission-file/dossierMoteur.ts — exécutant long M07 ; demande
  'dossier-projet' {contrat mimmoza.moteur.dossier-projet v1, entree mimmoza.programme-mission v1} construite par
  pontMission.demandeDossierProjetDepuisMission (aucun gabarit côté site) ; dépôt par _shared/moteur/fileMoteurServeur.ts
  (variante serveur de moteur_job_demander, contrôles rejoués) ; retour lu par retourMoteurDossierProjet (chiffrage ou
  dossierProjet.cout, parLot + aléas réels) ; SECOND bilan (synthese_financiere + texte + action afficher_bilan
  contexte {retenir_bilan:'dpgf_moteur', mission}) ; clic lu par retenirBilanMoteur (index.ts) ; jamais de remplacement
  automatique du bilan M13 ; VRD (lot 01) / extérieurs (lot 18) : plus de double compte, dit. M07 reste « bientôt ».
- COPILOT_INSEE_ARRONDISSEMENT (copilot-chat) / DVF_ARRONDISSEMENT_FOURNI (dvf-comparables-v1) : code d'arrondissement
  Paris/Lyon/Marseille tiré de l'IDU (_shared/geo/inseeArrondissement.ts, arrondissementFourni).
- COPILOT_MISSION_PLAFOND_SAISI : M06 avec hauteur saisie = « plafond théorique d'emprise × niveaux », « au plus N logements ».
Migration à décider : migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql (+ en-tête secret lu dans
Vault « mission_fond_secret »). Tests : 5 nouveaux fichiers (21 tests) + tous les tests mission / projet / moteur / rendus /
golden / taille verts, aucune assertion modifiée ; tsc index.ts 0 erreur ; copilot-chat 3 505 821 octets. Banc :
38/100 (officiel) et 47,25/100 (options de production), identiques interrupteurs éteints ou allumés (le banc rejoue la
mission synchrone ; M07 hors grille). À décider : ouvrir M07 au catalogue, appliquer la migration du cron, poser les secrets.
Rien n'est déployé ni poussé.
```
