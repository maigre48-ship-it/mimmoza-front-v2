# PARCOURS-BANC-2 — le banc mesure la mission avec les options de la production (et interrupteurs allumés)

Agent PARCOURS-BANC-2, 09/12/2026. Branche `parcours-banc-2`, créée depuis `parcours-banc-1` (5a8f5eb9). Fichiers touchés :
`scripts/parcours/`, `tests/parcours/` et ce journal seulement. Aucune autre branche modifiée, aucun fichier du site modifié,
aucun modèle appelé, aucune dépense, aucun déploiement, pas de push. Source : journaux PARCOURS-BANC-1 et PARCOURS-MISSION-1
(§ 7 « À raccorder », points 5 et 6).

## 1. Résultat

| Branche (commit) | Production actuelle | Interrupteurs allumés | Ce que le banc détecte |
|---|---|---|---|
| `mpp-integration-18` (4c572b59) | **36** | **36** | rien de nouveau (lecture des réponses seulement) |
| `parcours-mission-1` (4985e06a) | **44,67** | **50** | accès cadastre, repli ECLN |
| `parcours-async-1` (e60ce119) | **36** | **36** | mission de fond (sans effet : modules moteur « bientôt ») |
| `parcours-pont-1` (6d918eab) | **36** | **36** | pontMission.ts présent mais NON raccordé à la mission |
| `parcours-integration-1` (d5b89432, état au 09/12 vers 19 h 30, fusions seules) | **44,67** | **50** | accès cadastre, repli ECLN, mission de fond, pont non raccordé |

- « Production actuelle » = les options que `dependancesReelles` passe en production : accès cadastre **branché par défaut**
  quand la branche le porte (réponses API Carto enregistrées), `COPILOT_MISSION_REPLI_ECLN` et `COPILOT_MISSION_ASYNC`
  **éteints** (valeur par défaut).
- « Interrupteurs allumés » = les mêmes options, plus `repliEcln: true` et l'option `fond` d'`executerMission` quand la branche
  les porte.
- Les deux modes rejouent la réponse **SIMULÉE pour le banc** « R+3 » de Lyon 3e (seulement si la mission pose la question
  de la hauteur ; jamais de prix).
- Planchers : mesure de `mpp-integration-18` avec le nouveau banc = **36 / 100 dans les deux modes, chaque bloc égal au
  plancher de PARCOURS-BANC-1** : rien à relever, rien d'abaissé. Planchers « interrupteurs allumés » créés à la même mesure.
- Test `tests/parcours/banc.test.ts` : **11 / 11** sur `mpp-integration-18` ; **10 / 11** sur `parcours-mission-1` et
  `parcours-integration-1` (bloc B12 en mode allumé, voir § 6, décision D-B2-1).

## 2. Changements

| Fichier | Changement |
|---|---|
| `scripts/parcours/banc.ts` | détection des capacités de la branche mesurée (fichiers et exports : `chercherCadastre` dans `mission-carte-reels.ts` + `parcelle-cadastrale.ts`, export `repliEclnActif`, `mission-file/fond.ts` + export `TravailEnFile`, export `valeurDuChamp`, `pontMission.ts` et son raccordement) ; deux modes (`--mode production|allumes`, les deux par défaut) ; accès cadastre par réponses **enregistrées** servies par URL (paramètres triés ; URL absente = NON REJOUABLE, jamais inventée) ; reprise d'une mission en attente par `reprendreMission` avec la réponse simulée lue par le code de la branche (`valeurDuChamp`) ; dossier banque lu sur les deux messages (avant / après la réponse) ; sortie JSON `{ capacites, scores, resultats }` |
| `scripts/parcours/preparer-collecte-web.mjs` | nouveau : monte le dossier de rejeu de la collecte web (et, pour AI0002, les réponses d'AP0350 à URL identique), puis fige synthèse / Géorisques / cadastre (`--figer`) |
| `tests/parcours/banc.test.ts` | planchers par mode, réseau interdit dans les deux modes, « jamais de prix simulé », capacités et options suivant les interrupteurs, sources des réponses API Carto |
| `tests/parcours/planchers.json` | version `parcours-banc-2` : `total`/`blocs` (production) inchangés (36), `allumes` ajouté (36), historique |
| `tests/parcours/fixtures/parcelles.json` | AI0002 et BC0009 : `urbanisme` / `georisques` à `true`, sources ajoutées ; **alerte** sur le point d'AI0002 (hors parcelle, § 5) |
| `tests/parcours/fixtures/collecte-web/<idu>/` | nouveau : collecte web d'AI0002 et BC0009 (manifeste + réponses, URL et date) |
| `tests/parcours/fixtures/cadastre-api/reponses.json` | nouveau : 6 réponses API Carto (AP0350, EM0156 × 3, AI0002, BC0009) |
| `tests/parcours/fixtures/urbanisme|georisques|cadastre/<AI0002, BC0009>.json` | nouveaux : synthèse rejouée avec le code de `mpp-integration-18`, réponses Géorisques, propriétés cadastrales |
| `tests/parcours/fixtures/modele/reponses-utilisateur.json` | nouveau : réponses **SIMULÉES pour le banc** (Lyon 3e : « R+3 ») |
| `tests/parcours/fixtures/modele/decisions.json` | renvoi vers les réponses simulées |

Fixtures : ≈ 1 Mo au total (test : < 5 Mo).

AVANT → APRÈS (cœur du raccordement, `rejouer()` de `banc.ts`) :

AVANT
```ts
const prealables = typeof (reels as Obj).prealablesReels === 'function' ? reels.prealablesReels(appeler) : undefined;
const r = await executerMission({
  devis, validation, executeurs: reels.executeursReels({ appeler, adresse }), port, maintenant: INSTANT_BANC, …
  ...(prealables ? { prealables } : {}),
});
```
APRÈS
```ts
const o = optionsDuMode(mode, k); // cadastre si la branche le porte ; repliEcln / fond seulement « allumés »
const prealables = … reels.prealablesReels(appeler, o.repliEcln ? { repliEcln: true } : {}) …;
const bruts = reels.executeursReels({ appeler, adresse, ...(o.chercherCadastre ? { chercherCadastre: chercherCadastreEnregistre(appels) } : {}) });
const r1 = await executerMission({ ...commun, validation });       // commun : …, ...(o.fond ? { fond: { avantLivraison: async () => {} } } : {})
// réponse SIMULÉE pour le banc, seulement si la mission attend exactement ce champ
if (sim) r = await execution.reprendreMission({ ...commun, saisies: { [sim.champ]: valeurDuChamp(sim.champ, sim.texte) }, livres });
```

## 3. Collecte (WebFetch, 09/12/2026, 18 h 32 – 18 h 47 UTC)

Mêmes sources et paramètres que `scripts/urbanisme/collecter-reel.mjs` (code de `mpp-integration-18`) et que
`resoudreReferenceCadastrale` (PARCOURS-MISSION-1). Le proxy du conteneur et la VM refusent API Carto, Géorisques et le GPU :
seul l'outil de lecture web y accède. **Il rend des champs transcrits, pas les octets** : aucune empreinte SHA-256 ; chaque
réponse porte son URL, sa date (horodatage de l'API quand elle en donne un) et la mention « transcrit ». Contrôle de fidélité :
le contour de Lyon EM0156 relevé le 09/12 (63 sommets) est **identique** à la réponse brute du 02/12 (PARCOURS-MISSION-1).

| Réponse | Ascain AI0002 | Bayonne BC0009 |
|---|---|---|
| API Carto cadastre par IDU | ✅ 2 283 m², contour 26 sommets | ✅ 795 m², contour 19 sommets (aire recalculée 788 m²) |
| GPU municipality / document / zone-urba (au point) | ✅ PLU 64065_PLU_20230204, zone **UC** | ✅ PLU 64102_PLU_20250927, zone **UBe** |
| GPU prescriptions, informations, SUP surfaciques | ✅ **au point** (PPRI indicatif ; Natura 2000 ; AC1 ×3, PM1 PPRI, AC2) | ✅ **au point** (secteur diversité sociale ; DPUR, L424-1, TA, RLPI ; AC1 ×3) |
| GPU sur le **contour** (zone-urba-parcelle, couches lin / pct, secteur-cc) | ❌ URL trop longue pour l'outil (refus « url exceeds the maximum fetchable length ») | ❌ idem |
| API GPU : historique de la partition, détails du document | repris d'AP0350 (même URL) | ✅ 6 documents ; pièces écrites (111) |
| Règlement écrit (PDF) | repris d'AP0350 (même PDF, collecte réelle du 02/12) | ❌ **non collectable** : un PDF n'est pas enregistrable par l'outil (rendu résumé) |
| Géorisques argiles, sismicité | ✅ | ✅ |
| Géorisques radon, risques GASPAR (commune) | repris d'AP0350 (même URL) | ✅ |
| Géorisques cavités, SIS (500 m) | ✅ 0 | ✅ 0 |
| Géorisques PPR GASPAR v1 (`pprn` commune et point) | ❌ **refusé par le site** (erreur client) | ❌ idem |
| BD TOPO, parcelles voisines, Mérimée, rapport Géorisques, ICPE, CASIAS, pprt / pprm | non collectés (réponses volumineuses que l'outil ne transcrit pas fidèlement) | idem |
| API Carto Lyon EM0156 (`code_insee=69123&code_arr=383`) pour l'accès cadastre | — | — (✅ relevé pour Lyon) |

Rejeu hors ligne (`essai-reel-urba.ts`, code de `mpp-integration-18`) :
- **AI0002** : zone UC, règlement lu (hauteur 7 m, emprise 40 %, reculs 20/5/10 « ambigu », retrait 3 m, pleine terre 35 %,
  2 places / logement), enveloppe **partielle** : emprise 208 m², 2 niveaux, **SDP brute 416 m²** ; statut « à vérifier par un
  professionnel ».
- **BC0009** : zone UBe, règlement **non lu** (« zonage seul »), enveloppe non calculée → M03 livré **sans SDP**, M06 en panne
  (aucune emprise lue : PC-C ne pose pas la question de la hauteur sans emprise).
- Le rejeu écrit « Collecte antérieure à URBA-3 : PPR non collectés » : c'est la phrase du code quand les réponses `pprn`
  manquent ; ici elles ont été **refusées**, pas oubliées.

## 4. Scores par branche et par bloc

| Bloc (poids) | m18 prod / allumés | mission-1 prod / allumés | async-1 prod / allumés | pont-1 prod / allumés | integration-1 prod / allumés |
|---|---|---|---|---|---|
| B1 Entrée adresse et identifiant (6) | 3 / 3 | **6 / 6** | 3 / 3 | 3 / 3 | **6 / 6** |
| B2 Urbanisme chiffré (10) | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 | 5 / 5 |
| B3 Risques (4) | 4 / 4 | 4 / 4 | 4 / 4 | 4 / 4 | 4 / 4 |
| B4 Marché + prix du neuf (8) | 6 / 6 | 6 / **8** | 6 / 6 | 6 / 6 | 6 / **8** |
| B5 Programme (6) | 3 / 3 | **4,5 / 4,5** | 3 / 3 | 3 / 3 | **4,5 / 4,5** |
| B6 Bilan sans saisie (8) | 0 / 0 | **2 / 6** | 0 / 0 | 0 / 0 | **2 / 6** |
| B7 Pont mission → maquette (10) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| B8 Maquette, plans, IFC, DPGF (12) | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 | 6 / 6 |
| B9 DPGF → bilan (4) | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| B10 Visuels (12) | 3 / 3 | 3 / 3 | 3 / 3 | 3 / 3 | 3 / 3 |
| B11 Documents (8) | 1 / 1 | **2,5 / 4,5** | 1 / 1 | 1 / 1 | **2,5 / 4,5** |
| B12 Orchestration (8) | 4 / 4 | 4,67 / **2** | 4 / 4 | 4 / 4 | 4,67 / **2** |
| B13 Indépendance du PC (4) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| **Total** | **36 / 36** | **44,67 / 50** | **36 / 36** | **36 / 36** | **44,67 / 50** |

Étapes de `parcours-integration-1` (identiques à `parcours-mission-1`), « interrupteurs allumés » :

| Module | AI0002 adr | AI0002 idu | AP0350 adr | AP0350 idu | BC0009 adr | BC0009 idu | EM0156 adr | EM0156 idu |
|---|---|---|---|---|---|---|---|---|
| M01, M03, M04, M05 | OK | OK | OK | OK | OK | OK | OK | OK |
| M06 | OK | OK | OK | OK | X | X | OK (R+3 simulé) | OK (R+3 simulé) |
| M13 | OK (ECLN) | OK (ECLN) | OK (ECLN) | OK (ECLN) | X | X | OK | OK |
| M17 | OK | OK | OK | OK | X | X | OK | OK |
| M18 | OK | OK | OK | OK | X | X | OK | OK |
| M07–M12b, M14–M16 | hors mission | | | | | | | |
| mission | terminée | terminée | terminée | terminée | terminée | terminée | terminée (après réponse) | terminée (après réponse) |

En « production actuelle », M13 et M17 d'Ascain (AI0002, AP0350) restent **en attente** de la question du prix (repli ECLN
éteint) ; tout le reste est identique.

(« ECLN » : déduit de la différence entre les deux modes — le seul changement est `repliEcln` ; sans lui, la même mission pose
la question du prix.)

## 5. Constats

1. **Le point d'Ascain AI0002 de `parcelles.json` est HORS de la parcelle** (43,3434 / −1,6203, ≈ 500 m au sud du contour API
   Carto, qui s'étend de 43,3475 à 43,3485). Le banc l'utilise encore pour l'entrée « adresse de rejeu »… sauf quand la branche
   a l'accès cadastre : l'adresse de rejeu porte l'IDU, M01 passe alors par API Carto et transmet le **centre de la parcelle**
   (c'est ce qui est mesuré sur mission-1 et integration-1). La collecte web utilise le centre géométrique. À corriger dans
   `parcelles.json` quand la source du point (« point DVF fourni par Albé ») sera vérifiée — non fait ici (donnée d'Albé).
2. **Page de garde du dossier banque** : quand M13 est livré, le dossier banque reconstruit depuis la conversation affiche
   « bilan non renseigné » (0 / 3 en mode allumé, 0 / 1 en production). Le banc lit la sortie `mission_carte` comme le bouton
   « Dossier banque » ; le bilan de la mission n'y est donc pas repris. À examiner côté site (`dossierBanque.ts`,
   `donneesProjet.ts`) — hors de mon périmètre.
3. **Bayonne BC0009** : sans le règlement écrit de Bayonne, M03 est livré sans SDP et M06 tombe en panne ; c'est la seule
   parcelle encore bloquée en mode allumé. Collecte du PDF à faire sur le PC (commande § 7).
4. **PPR GASPAR v1** (`/api/v1/gaspar/pprn`) refusé par Géorisques via l'outil de lecture web : la synthèse d'AI0002 et BC0009
   ne voit pas les PPR par cette voie (le PPRI d'Ascain est vu par la SUP PM1 et la prescription du PLU).
5. **Mission de fond** (`parcours-async-1`) et **pont** (`parcours-pont-1`) : aucun effet mesurable tant que M07–M12b restent
   « bientôt » dans la grille `2026-12-b` et que `pontMission.ts` n'est appelé par aucun fichier `mission-carte*.ts`.
6. Contrôle : les réponses simulées ne sont rejouées que là où la mission les demande (Lyon, branches portant PC-C) ; sur
   `mpp-integration-18`, Lyon tombe en panne à M06 (pas de question) : rien n'est rejoué, le score reste 36.

## 6. Décisions à prendre (Albé)

- **D-B2-1 — bloc B12 « Orchestration »** : sa 2e moitié vaut « part des missions interrompues laissées en attente de
  reprise ». En réglant les questions (repli ECLN, hauteur saisie), mission-1 / integration-1 n'ont plus qu'une interruption
  (Bayonne, panne M06 close) → 0 / 1 → B12 passe de 4 à **2** en mode allumé, sous le plancher (4) mesuré sur
  `mpp-integration-18` : le test échoue sur ce seul bloc (10 / 11). Ce n'est pas une régression du produit (Bayonne était déjà
  close sur m18). Options : (a) garder la grille et accepter l'échec signalé ; (b) grille `parcours-banc-3` : B12 ne compte
  que les missions interrompues **par une question** (une panne sans question n'a rien à attendre) — mesure attendue sur
  m18 : 8 au lieu de 4 (total 40), planchers relevés en conséquence. Je n'ai pas changé la grille (comparabilité avec
  PARCOURS-BANC-1, planchers jamais abaissés).
- **D-B2-2** — corriger le point d'AI0002 dans `parcelles.json` (constat 1).
- **D-B2-3** — lancer la collecte réelle de Bayonne sur le PC (règlement PDF, PPR, contour) pour remplacer la collecte web.

## 7. Commandes PowerShell

Mesurer une branche avec le banc de `parcours-banc-2` (worktree jetable ; le dossier principal n'est pas touché) :

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
$B = "parcours-integration-1"   # ou mpp-integration-18, parcours-mission-1, parcours-async-1, parcours-pont-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-banc2-$B $B
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-banc2-$B\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-banc2-$B
git restore --source parcours-banc-2 --worktree -- scripts/parcours tests/parcours
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
New-Item -ItemType Directory -Force C:\Temp | Out-Null
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs scripts/parcours/banc.ts --sortie C:\Temp\banc2-$B.json
node --experimental-transform-types --no-warnings --import $S --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-front-v2-banc2-$B
```

Un seul mode : ajouter `--mode production` ou `--mode allumes` à la commande du banc.

Refaire le rejeu de la collecte web (dans le worktree, après le `git restore`) :

```powershell
New-Item -ItemType Directory -Force C:\Temp\banc2-web | Out-Null
node scripts/parcours/preparer-collecte-web.mjs --dossier C:\Temp\banc2-web --urba C:\Users\maigr\Dev\_urba-reel
node --experimental-transform-types --no-warnings --import $S scripts/urbanisme/essai-reel-urba.ts --dossier C:\Temp\banc2-web --seulement 64065000AI0002,64102000BC0009
node scripts/parcours/preparer-collecte-web.mjs --figer C:\Temp\banc2-web --code "mpp-integration-18 4c572b59"
Remove-Item -Recurse -Force C:\Temp\banc2-web
```

Collecte RÉELLE de Bayonne sur le PC (règlement PDF compris ; D-B2-3), dans le worktree de `mpp-integration-18` :

```powershell
node scripts/urbanisme/collecter-reel.mjs --idu 64102000BC0009 --lon -1.468234 --lat 43.502452 --cle bayonne-bc0009 --sortie C:\Users\maigr\Dev\_urba-reel
```

## 8. Vérifié dans la VM

- Node 22.23, `deno-node.mjs`, `crochets-tests.mjs`, `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` ;
  code de chaque branche extrait par `git archive` dans `/tmp` (aucun checkout du dossier monté).
- `banc.ts` (deux modes) sur les cinq branches : résultats du § 4.
- `banc.test.ts` : 11 / 11 sur `mpp-integration-18` ; 10 / 11 sur `parcours-mission-1` et `parcours-integration-1` (d5b89432) :
  « B12 Orchestration : 2 < plancher 4 » en mode allumé (D-B2-1).

## 9. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (SaaS PropTech, dépôt C:\Users\maigr\Dev\mimmoza-front-v2). Le « banc Parcours complet »
(scripts/parcours/banc.ts, test tests/parcours/banc.test.ts) rejoue hors ligne la mission à la carte du chat
(executerMission + vrais exécutants) sur 4 parcelles réelles (Ascain AI0002, Ascain AP0350, Bayonne BC0009,
Lyon 3e EM0156), entrée par adresse et par identifiant cadastral, et note le résultat sur 100 (13 blocs,
scripts/parcours/banc-grille.ts). Aucun réseau, aucun modèle, aucune base : tout vient de tests/parcours/fixtures/.

CE QUI A ÉTÉ FAIT (branche parcours-banc-2, depuis parcours-banc-1 5a8f5eb9 ; non poussée) :
1. Le banc détecte ce que la branche mesurée sait faire (option chercherCadastre, export repliEclnActif,
   mission-file/fond.ts + TravailEnFile, export valeurDuChamp, pontMission.ts et son raccordement) et
   calcule DEUX scores : « production actuelle » (cadastre branché si présent, COPILOT_MISSION_REPLI_ECLN et
   COPILOT_MISSION_ASYNC éteints) et « interrupteurs allumés » (repliEcln + option fond si présents).
2. Accès cadastre par réponses API Carto ENREGISTRÉES (fixtures/cadastre-api/reponses.json, servies par URL ;
   URL absente = non rejouable).
3. Collecte web (WebFetch, 09/12/2026, URL + date, champs transcrits, sans empreinte) d'Ascain AI0002 et de
   Bayonne BC0009 (fixtures/collecte-web/) : cadastre, GPU au point, Géorisques ; rejouée avec le code de
   mpp-integration-18 (scripts/parcours/preparer-collecte-web.mjs) → M03/M04 rejouables partout.
   Refusés / impossibles : GPU sur le contour (URL trop longue), règlement PDF de Bayonne (PDF non enregistrable),
   PPR GASPAR v1 (erreur client du site), BD TOPO / voisines / Mérimée / rapport (volume).
4. Réponses de l'utilisateur SIMULÉES pour le banc (fixtures/modele/reponses-utilisateur.json) : Lyon 3e
   « R+3 » (hauteur), rejouée par reprendreMission seulement si la mission pose cette question. Jamais de prix.
5. Planchers (tests/parcours/planchers.json) : mpp-integration-18 mesuré à 36 dans les deux modes, chaque bloc
   égal à l'ancien plancher → rien relevé, rien abaissé ; planchers « allumes » ajoutés (36).

SCORES (production / allumés) : mpp-integration-18 36 / 36 ; parcours-mission-1 44,67 / 50 ;
parcours-async-1 36 / 36 ; parcours-pont-1 36 / 36 ; parcours-integration-1 (d5b89432) 44,67 / 50.
Test : 11/11 sur mpp-integration-18 ; 10/11 sur parcours-mission-1 et parcours-integration-1 (B12 = 2 < 4 en
mode allumé : la 2e moitié de B12 est une PART de missions interrompues laissées en attente ; une fois les
questions réglées, il ne reste que la panne de Bayonne, close → 0/1. Décision D-B2-1 d'Albé : garder, ou
grille parcours-banc-3 où B12 ne compte que les interruptions par une question).

CONSTATS : (1) le point d'AI0002 dans parcelles.json est hors de la parcelle (≈ 500 m au sud) ; (2) le dossier
banque reconstruit depuis la conversation affiche « bilan non renseigné » même quand M13 est livré ; (3) Bayonne
reste bloquée à M06 sans le règlement écrit (collecte réelle à faire sur le PC) ; (4) mission de fond et pont :
aucun effet mesurable tant que M07–M12b sont « bientôt » et que pontMission n'est pas appelé par la mission.

RÈGLES : ne jamais inventer de donnée (réponses enregistrées avec URL et date), aucune dépense (pas d'API
Anthropic, pas de chat en production), pas de push, pas de déploiement, planchers jamais abaissés, textes en
français. Lancer : voir docs/mon-petit-promoteur/PARCOURS-BANC-2-journal.md § 7.
```
