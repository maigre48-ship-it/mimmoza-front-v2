# FACE-UNIQUE-1 — une seule porte pour étudier un terrain : le configurateur (15/12/2026)

Branche `face-unique-1`, base `m01-commune-1` (50258c25 = MEP 36 + correctif M01). Côté **serveur** seulement
(`supabase/functions/copilot-chat/**`) : aucun fichier du site, aucune migration, aucune écriture Supabase, aucun golden
modifié ni régénéré, aucun test existant modifié, rien poussé ni déployé.

Décisions d'Albé (15/12), d'après FUSION-MISSIONS-1 (option C) et CONVERGENCE-3D-1 :
1. `mission_carte` (configurateur, prix fixes de la grille 2026-12-c, 1 190 jetons le pack Faisabilité) est la **seule porte
   visible** pour étudier un terrain ou une assiette. `proposer_mission` devient un **moteur caché** : prospection /
   comparaison de plusieurs terrains, veille, conception lancée par le parcours ou la maquette 3D. Plus de faisabilité à bas
   prix ; la mission de **conception** n'est plus proposée dans le chat.
2. La **maquette 3D** (`/maquette-3d/<id>`) remplace le Studio comme espace 3D visible ; le site est prêt (branche
   `convergence-3d-1`) ; restait le serveur.

## 1. Causes (rappel chiffré de l'étude, conversation Ascain du 15/12)

| heure | message | avant (production) | cause dans le code |
|---|---|---|---|
| 07:09 | « Fais-moi une faisabilité sur un terrain à Ascain » | `proposer_mission` faisabilite, 24 jetons | `mission_carte` absent du mode **quick** (`available_in_modes: ['advanced','report']`) ; `proposer_mission` expose `faisabilite` |
| 09:09 | « Je veux une mission complète sur l'assiette AI0001+AI0002 à Ascain : PLU, marché, programme, chiffrage et dossier » | `proposer_mission` **conception**, 18 jetons | les deux outils offerts, aucune règle ne départage ; le modèle a pris la mission de l'agent |
| 09:18 | « Je veux composer une mission à la carte … montre-moi le prix de chaque module » | `mission_carte` proposer — correct | — |
| 09:19 | validation du configurateur (8 modules, 1 190 jetons) | `mission_carte` valider **puis** `proposer_mission` faisabilite | **le FILET** `proposeMissionEnTexte` (index.ts) lit « Souhaitez-vous que je relance le configurateur mission à la carte… ? » comme une proposition de mission de l'agent et IMPOSE `proposer_mission` |

## 2. Ce qui change (interrupteur `COPILOT_MISSION_FACE_UNIQUE=actif`, lot 2 de l'étude)

Nouveau module pur `agent/face-unique.ts` ; branchements dans `index.ts` et `agent/mission-carte.ts`.
**Inerte si `COPILOT_MISSION_CARTE` n'est pas « actif »** (sans configurateur, la face unique n'aurait aucune porte).

### (a) `proposer_mission` exposé au chat : prospection seulement

AVANT (`agent/outils.ts`, exposé tel quel au chat) :
```ts
type: { type: 'string', enum: [...TYPES_MISSION] },   // prospection_fonciere, faisabilite, etude_marche, veille, libre, conception
// description : « … prospection foncière …, comparaison …, dossier complet ou faisabilité sur plusieurs parcelles, étude de marché approfondie … »
```
APRÈS (interrupteur allumé, `index.ts` TOOLS → `outilsAgentChat(OUTILS_AGENT_CHAT, …)`) :
```ts
type: { type: 'string', enum: ['prospection_fonciere'] },   // `refaire` retiré (conception seulement)
// description : « … PLUSIEURS terrains à TROUVER, comparer ou classer … JAMAIS pour étudier UN terrain ou UNE assiette
//  (faisabilité, mission complète, dossier, étude, mission à la carte) : c'est `mission_carte` … »
```
- `OUTIL_PROPOSER_MISSION` et `TYPES_MISSION` sont **inchangés** (tick des missions, anciennes missions, rapports, proactif).
- **Appels internes** : quand le message vient d'un bouton du parcours (textes exacts du site : « Propose-moi une mission de
  conception (type « conception »… » de `conceptionLogique.ts`, « Étape 2 — Programme & conception : … mission de
  conception » de `parcoursTerrain.ts`, « Relance la mission de conception… » de `BoutonProjet3D.tsx`) ou du parcours
  ORCH-3 « génère 3 variantes » (moteur 3D), le tour reçoit `OUTIL_PROPOSER_MISSION_PARCOURS` : enum
  `['prospection_fonciere','conception']`. La faisabilité n'est plus jamais exposée.
- **Garde d'exécution** (le modèle ne décide pas) : `index.ts` pose `face_unique_types_mission` dans le contexte du tour ;
  `proposer_mission` avec un type non admis → erreur, **aucun devis créé**, message qui renvoie vers `mission_carte`.

### (b) `mission_carte` aussi en mode quick

AVANT : `available_in_modes: ['advanced', 'report']` (absent du mode par défaut du site).
APRÈS (allumé) : `['quick', 'advanced', 'report']`, description préfixée « SEULE PORTE pour étudier UN terrain ou UNE
assiette… » (`DESCRIPTION_MISSION_CARTE_FACE_UNIQUE`), schéma inchangé (`idu` / `parcel_ids` restent derrière
`COPILOT_M01_COMMUNE_GARDEE`).

### (c) une étude d'UN terrain ou d'UNE assiette force `mission_carte`

`aiguillerFaceUnique(message)` remplace `detecterIntentionMission` quand l'interrupteur est allumé :
- « faisabilité », « mission complète », « dossier complet », « étude complète », « mission à la carte », « composer une
  mission », « étude … du terrain / de la parcelle / de l'assiette », « mission sur l'assiette… » → **intention carte** ;
- terrain **désigné** (IDU, « AI0001 », « parcelle(s) AI 1 et AI 2 », « section AI n° 12 », adresse « 12 rue … ») →
  `mission_carte` **seul** au tour et **imposé au premier tour** (même voie que BANQUE-DECLENCHEMENT-1) ;
- terrain non désigné (« sur un terrain à Ascain ») → `mission_carte` offert, `proposer_mission` retiré, consigne « pose UNE
  question pour obtenir le terrain » (jamais de configurateur sur le centre d'une commune) ;
- prospection, « les N meilleurs », comparaison, « chacun des 4 terrains » → `proposer_mission` imposé **comme avant**, type
  ramené à `prospection_fonciere` ; « faisabilité sur les 3 parcelles AI0001, AI0002 et AI0003 » (ancienne intention
  « dossier complet multi-parcelles ») = une assiette → `mission_carte` ;
- priorité aux voies plus précises : validation du configurateur, dossier banque / brochure, « Ajouter ce module », reprise
  d'une mission en attente ;
- validation du configurateur : `proposer_mission` retiré du tour (« jamais les deux dans un même tour »).

AVANT (index.ts) :
```ts
const intentionMission = missionPossible ? detecterIntentionMission(userText) : { mission: false };
…
const forcerDocument = Boolean(documentMission || repriseMission) && !documentForce && iter === 0 && …;
```
APRÈS :
```ts
const aiguillage = faceUniqueActive((k) => Deno.env.get(k)) && agentDisponible(ctx.vertical)
  ? aiguillerFaceUnique(userText, { variantesConstruire: construireAuTour && variantesDemandees }) : null;
const intentionMission = missionPossible ? (aiguillage ? aiguillage.mission : detecterIntentionMission(userText)) : { mission: false };
…
// forcerDocument inchangé à l'octet (test de câblage BANQUE-DECLENCHEMENT-1) ; nouvel appel imposé distinct :
const forcerCarte = carteForcable && !forcerDocument && !forcerCommande && !documentForce && iter === 0 && toolsDuTour.some(…);
if (forcerCarte) documentForce = true;
…
toolChoice: … : forcerCommande ? { type: 'tool', name: OUTIL_DOCUMENT_MISSION }
  : forcerCarte ? { type: 'tool', name: OUTIL_DOCUMENT_MISSION } : …
```

### (d) le filet ne détourne plus une mission à la carte

AVANT (index.ts, filet « mission proposée en texte ») :
```ts
if (outilMission && !missionProposee && !missionForcee && !suiviMission && proposeMissionEnTexte(dernierTexte)
```
APRÈS :
```ts
const filetPermis = !aiguillageTour || filetMissionPermis({ outilsDuTour: [...tools, ...toolsDuTour], appels: toolCallsLog, aiguillage: aiguillageTour, message: userText });
if (outilMission && filetPermis && !missionProposee && !missionForcee && !suiviMission && proposeMissionEnTexte(dernierTexte)
```
`filetMissionPermis` = faux si `mission_carte` est offert **ou appelé** au tour, si l'intention carte ou une conception du
parcours est détectée, ou si un seul terrain est désigné sans intention multi-terrains.

### (e) consigne unique (ajoutée au TOUR, pas au prompt de base : goldens de prompt inchangés)

```
# MISSIONS — UNE SEULE PORTE PAR CAS (règle du serveur)
- UN terrain ou UNE assiette de parcelles (faisabilité, mission complète, dossier, étude, mission à la carte) = `mission_carte` …
- PLUSIEURS terrains à trouver, comparer ou classer = `proposer_mission` de type « prospection_fonciere ».
- Jamais les deux dans un même tour ; jamais de faisabilité ni de conception par `proposer_mission` …
```
Ajoutée à `system` (avant les consignes Studio, `consigneFaceUniqueDuTour`) seulement quand `proposer_mission` ou
`mission_carte` est offert au tour — les lignes vérifiées par les tests de câblage existants (`const systemTour = chatFaisa2 …`,
`if (construireAuTour) system = …`, `const forcerDocument = …`, ≤ 8 lignes de code d'index.ts citant mission_carte) restent à
l'octet ; plus la consigne de l'intention carte
(`consigneIntentionCarte`) quand elle est détectée. Web coupé sur ce tour (comme les autres tours de mission).

## 3. Libellés 3D (interrupteur DISTINCT `COPILOT_MAQUETTE_3D=actif`)

**Choix** : un interrupteur à part, pas `COPILOT_MISSION_FACE_UNIQUE`. Les libellés doivent basculer **en même temps que le
site** (`CONVERGENCE_3D_SITE_ACTIF`) : sinon le chat dirait « Ouvrir la maquette 3D » à un site qui affiche « Ouvrir la 3D
préparée ». La face unique des missions, elle, est indépendante du site. Module pur `agent/maquette-3d.ts`.

Contrat du site (lu en lecture seule dans `/home/claude/m3d`, branche `convergence-3d-2`) :
- événement fenêtre **`mimmoza:ouvrir-maquette-3d`** (`EVENEMENT_OUVRIR_MAQUETTE_3D`, `src/lib/maquette3d/convergence.ts`),
  écouté par `MimmozIAPage` ;
- détail **`{ panneau?: "pro", repondre(message | null), prise? }`** (`DemandeOuvertureMaquette`) : **aucun identifiant** —
  le site ouvre la 3D préparée **courante de la conversation** (`preparationCourante` → `studio_preparations`) ;
- bouton du site : **« Ouvrir la maquette 3D »** (`PreparationStudioSection.tsx`) ; « Ouvrir mon projet en 3D »
  (`BoutonProjet3D.tsx`) garde son libellé et ouvre la maquette.

| Endroit | AVANT | APRÈS (`COPILOT_MAQUETTE_3D=actif`) |
|---|---|---|
| `outils.ts` description de `studio_preparer_3d` (chat) | « Prépare la MAQUETTE 3D du Studio … par le moteur du Dossier 3D … (« Ouvrir la 3D préparée », Dossier 3D) … n'envoie rien au Studio. » | « Prépare la MAQUETTE 3D du projet … par le moteur 3D de Mimmoza … (« Ouvrir la maquette 3D ») … Ne lance AUCUN rendu. » (la définition des missions de conception est inchangée) |
| `studio.ts` sortie de `studio_preparer_3d` — `data.ouverture` | « Bouton « Ouvrir la 3D préparée » dans le Dossier 3D, à droite du chat (un clic). » | « Bouton « Ouvrir la maquette 3D » (un clic) : la maquette 3D du projet s'ouvre (plan, pièces, extérieur ; images et film depuis « Images & film pro »). » |
| `studio.ts` — `message` | « Rien n'a été envoyé au Studio : l'utilisateur ouvre la 3D d'un clic. » ; « Le parcours, le Studio et les images partent de ce dessin. » ; « le Studio et les images partent déjà du dessin » ; « … partent au Studio aile par aile. » | « Rien n'a été lancé : l'utilisateur ouvre la maquette 3D d'un clic (« Ouvrir la maquette 3D »). » ; « Le parcours, la maquette 3D et les images… » ; « la maquette 3D et les images partent déjà du dessin » ; « … sont calculées aile par aile. » |
| `studio.ts` — `data` | — | **`maquette_3d: { type: "maquette_3d", libelle: "Ouvrir la maquette 3D", evenement: "mimmoza:ouvrir-maquette-3d", preparation_id, conception_id }`** |
| `capacite.ts` consigne ORCH-3 (variantes) | « (la commande attend l'ouverture du Studio : « Ouvrir la 3D préparée ») » | « (la commande attend le moteur 3D : ne renvoie pas l'utilisateur vers le Studio ; la maquette 3D s'ouvre par « Ouvrir la maquette 3D ») » |
| `mission.ts` conception déjà faite | « Sa carte est affichée avec « Ouvrir mon projet en 3D » : propose… » | « … « Ouvrir mon projet en 3D » (la maquette 3D du projet s'ouvre) : propose… » |
| consigne du tour (outils 3D offerts) | — | « ESPACE 3D — la MAQUETTE 3D est le seul espace 3D visible : bouton « Ouvrir la maquette 3D ». Ne renvoie jamais l'utilisateur vers le Studio, l'Atelier 3D ni l'« Espace 3D » pour VOIR son projet… » |

Les remplacements sont faits par **phrases exactes** appliquées aux sorties (`studio.ts`, `capacite.ts`, `mission.ts` ne sont
pas modifiés) ; le test `maquette-3d-1.test.ts` vérifie que chaque phrase existe telle quelle dans le code source — si l'une
change, le test casse au lieu que le remplacement devienne muet.

**Carte `maquette_3d` — ce qu'il reste au site** : la carte est livrée dans la sortie d'outil (`tool_use_end`, et
`copilot_tool_calls`), où le site relit déjà `data.preparation_id`. Le site n'a **pas encore de composant** qui l'affiche :
il suffit d'un bouton « Ouvrir la maquette 3D » qui fait
`window.dispatchEvent(new CustomEvent('mimmoza:ouvrir-maquette-3d', { detail: { repondre, ...(carte.panneau ? { panneau: 'pro' } : {}) } }))`
(même geste que `CopilotChat.tsx` pour les étapes du parcours). À faire par l'agent du site (CONVERGENCE-3D-2), non touché ici.
Non traités (CONVERGENCE-3D-1 § 5.3) : commandes Studio (variantes, plans), `studio_lancer_rendu` (« Espace 3D » = panneau
d'habillage, toujours présent côté site).

## 4. Tests (nouveaux fichiers ; aucun test existant modifié)

| Fichier | Tests | Ce qui est prouvé |
|---|---|---|
| `agent/face-unique-1.test.ts` | 16 | interrupteur (inerte sans COPILOT_MISSION_CARTE) ; (a) enum prospection, définition d'avant intacte, définition « parcours » sans faisabilité ; (b) quick ; **rejeu des messages du 15/12** : 09:09, 09:18 et « faisabilité sur l'assiette AI0001+AI0002 » → `mission_carte` seul et imposé, filet muet, `proposer_mission` faisabilite / conception / etude_marche refusé à l'exécution ; 07:09 → `mission_carte` offert, `proposer_mission` retiré, filet muet ; **09:19** (vrai message de validation, 8 modules) → `proposer_mission` retiré, et le texte du 09:19 qui déclenchait le filet (`proposeMissionEnTexte` = vrai) ne le déclenche plus ; configurateur réel (simulation) pour l'assiette d'Ascain : `64065000AI0001, 64065000AI0002 à Ascain`, pack 1 190 jetons ; non-régression prospection / comparaison / « chacun des 4 terrains » (proposer_mission imposé, type prospection, filet permis) ; refus de mission, questions ; conception des boutons du parcours ; garde muette interrupteur éteint ; terrain désigné ; consigne |
| `face-unique-1-golden.test.ts` | 10 | index importé interrupteurs allumés : outils de chaque mode = golden éteint avec `proposer_mission` restreint + `mission_carte` en fin de liste (quick compris) ; prompts système inchangés ; registre = registre « mission_carte allumé » + mode quick pour mission_carte, rien d'autre |
| `agent/maquette-3d-1.test.ts` | 6 | contrat du site (nom d'événement, libellé, carte) ; phrases présentes dans le code ; description, sortie, consignes relibellées ; erreur / extension / sans identifiant inchangées |
| `maquette-3d-allume.test.ts` | 6 | index importé `COPILOT_MAQUETTE_3D` allumé : outils = golden éteint sauf la description de `studio_preparer_3d` ; prompts inchangés |

Interrupteurs éteints : les goldens existants (`registre-golden`, `mission-carte-golden`, `corps-requete-*`, prompts) passent
sans changement — c'est la preuve « éteint = octet identique ». Aucun golden allumé créé (les différences sont des
assertions) : pas de commit « À VALIDER PAR ALBÉ ». **Les textes à relire par Albé** sont la description de
`proposer_mission` (prospection), le préfixe de `mission_carte`, `CONSIGNE_FACE_UNIQUE`, `consigneIntentionCarte`, le message
de refus, et les libellés 3D ci-dessus.

## 5. Interrupteurs

| Secret | Défaut | Effet allumé | Prérequis |
|---|---|---|---|
| `COPILOT_MISSION_FACE_UNIQUE=actif` | éteint | § 2 (a)–(e) | `COPILOT_MISSION_CARTE=actif` (sinon inerte) ; conseillé : `COPILOT_M01_COMMUNE_GARDEE=actif` (terrain structuré idu / parcel_ids, garde de commune) et `COPILOT_MISSION_MULTI_PARCELLES=actif` (assiette de plusieurs parcelles) |
| `COPILOT_MAQUETTE_3D=actif` | éteint | § 3 | à allumer **avec** `CONVERGENCE_3D_SITE_ACTIF = true` (site, déploiement Vercel) |

Retour arrière : retirer le secret (effet au démarrage suivant de la fonction).

## 6. Décisions et limites

- **D-FU-1** — conception admise seulement pour les **textes exacts des boutons du site** et ORCH-3 « variantes » (moteur
  3D). Une demande de conception **tapée** (« propose-moi une mission de conception ») est refusée : le modèle est renvoyé vers
  `mission_carte`. À confirmer par Albé (alternative : l'admettre quand l'utilisateur la demande explicitement).
- **D-FU-2** — `etude_marche`, `veille`, `libre` ne sont plus proposables dans le chat (seule la prospection l'est). La veille
  reste au proactif ; l'étude de marché d'un terrain = module M05 du configurateur.
- **D-FU-3** — terrain non désigné (« sur un terrain à Ascain ») : pas d'appel imposé, le modèle demande le terrain ; on
  n'ouvre jamais un configurateur sur le centre d'une commune.
- **D-FU-4** — le filet est muet dès que `mission_carte` est au tour, y compris si un jour une demande mêle « mission » et
  prospection sans être détectée multi-terrains (alors : pas de devis de rattrapage ; le modèle a l'outil et la consigne).
- **D-FU-5** — interrupteur distinct `COPILOT_MAQUETTE_3D` pour les libellés 3D (alignement sur le site), voir § 3.
- **D-FU-6** — « Ouvrir mon projet en 3D » est conservé côté serveur : c'est le libellé RÉEL du bouton du site, qui ouvre la
  maquette quand `CONVERGENCE_3D_SITE_ACTIF` est allumé.
- Lot 3 de l'étude (présentation unique côté site : `CarteDevisMission`, panneau Missions) et lot 4 (qualité sur PLU non
  structuré) : non traités ici.
- Anciennes missions `faisabilite` / `conception` : relues et réglées par le tick, inchangé.

## 7. Vérifications (comparées à m01-commune-1 : npm test 2 411 / 2 395 / 0 ; fonctions 2 983 verts / 17 rouges connus)

| Vérification | Résultat |
|---|---|
| `npx tsc -b` | 0 erreur |
| `npx vite build` | construit (1 min 15 s), avertissements habituels seulement (site non modifié) |
| `npm test` | **2 411 tests, 2 395 verts, 0 rouge**, 16 ignorés — identique à m01-commune-1 |
| `npx tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json --noEmit` | 0 erreur |
| tests des fonctions (node + deno-node, `git ls-files`) | 3 057 tests, **3 021 verts** (= 2 983 + 38 nouveaux : 16 + 10 + 6 + 6), **17 rouges = les 17 connus** (16 Deno-only : extractionPdf, agent-action-envoyer-v1, contrat-sql, extension-sql, C9 PGlite, studio-sql, studio, vis04/10/14/18b/19-sql, interior-architect-v1 ×4 ; + mep-28-interactions daté), 10 todo, 9 ignorés |
| taille `node scripts/preparer-deploiement.mjs copilot-chat` | sources 334 fichiers / 7 401 486 octets → copie **308 fichiers, 3 741 762 octets** (< 4 000 000) ; m01-commune-1 : 306 fichiers, 3 724 367 octets (+2 fichiers `face-unique.ts` et `maquette-3d.ts`, +17 395 octets) |
| fonctions touchées (fermeture `/tmp/fermeture2.mjs`) | **copilot-chat** seule (index.ts, agent/mission-carte.ts, agent/face-unique.ts, agent/maquette-3d.ts) ; `supabase/config.toml` inchangé |
| goldens | aucun modifié ni régénéré ; aucun test existant modifié |

Premier passage de la suite des fonctions : 4 rouges nouveaux, tous des **tests de câblage** qui lisent le texte d'index.ts
(BANQUE-DECLENCHEMENT-1 `forcerDocument`, CF2-6 `systemTour`, CONFIG-1 « ≤ 8 lignes », ORCH-3 `consigneConstruire`) : le
câblage a été réécrit pour laisser ces lignes à l'octet (commit 4b16f81c), sans toucher aux tests.

## 8. Mise en service
1. Déployer `copilot-chat` (seule fonction touchée ; `verify_jwt = false`, config.toml inchangé) avec la copie compacte
   régénérée juste avant : `node scripts/preparer-deploiement.mjs copilot-chat`.
2. Secrets (tableau de bord Supabase → Edge Functions → Secrets) : `COPILOT_MISSION_FACE_UNIQUE=actif` (vérifier
   `COPILOT_MISSION_CARTE=actif`). Plus tard, en même temps que le site : `COPILOT_MAQUETTE_3D=actif`.
3. Contrôle : « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain » en mode rapide → configurateur (pack
   Faisabilité, 1 190 jetons), aucune carte de devis « Mission ». « Trouve-moi les 4 meilleurs terrains à Nanterre » → carte
   de devis de prospection. Valider un configurateur → aucun second devis.
