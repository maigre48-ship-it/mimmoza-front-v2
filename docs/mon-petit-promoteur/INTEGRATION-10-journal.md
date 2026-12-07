# INTEGRATION-10 — journal (04/12 → 07/12/2026)

Intègre le travail de la seconde conversation (« c2 ») dans une branche **`mpp-integration-10`** de chaque dépôt :
- **Studio** `mpp-integration-10` = **3df9e9c** = fusion de `mpp-integration-8` (8cf2e7e, = Studio `main` depuis la mise
  en production n° 9) et `c2-chaine-4` (7c7bcd3).
- **Site** `mpp-integration-10` = `mpp-integration-9` (fc7cbe5b) + `c2-site-chaine-2` (8e49ceb2) : commits e7bbc8e1
  (fusion), 3ffbae5d (test de résolution), puis ce journal et le plan n° 10. `main` du site (3011492e, mise en production
  n° 9) a **le même arbre** que fc7cbe5b (`git diff fc7cbe5b 3011492e` vide) : la branche se fusionnera dans `main` sans
  autre différence.

Rien n'a été poussé, déployé, migré ; aucun secret posé ; aucun appel réel ; aucune dépense. `main`, `mpp-integration-9`,
`mpp-integration-8` et toutes les branches existantes sont inchangés. La migration c2 reste **non appliquée** ; les
options c2 restent **éteintes** (`CHAINE_RENDUS_OPTIONS_ACTIVES = false`). Aucun test existant modifié.
Journaux lus : INTEGRATION-8, INTEGRATION-9, CHAINE-4 (Studio, sur `c2-chaine-4`), extraits ciblés de GEOMETRIE-1,
CHAINE-3, PLANS-ARCHI-3, VISITE-3 (Studio) et SITE-CHAINE-1/2, BIM-CHIFFRAGE-3 (site). Le document du Projet
`claude/C2-BRANCHES-2026-12-03.md` n'est pas lisible depuis cette session : sa synthèse est celle recopiée dans la mission.

## 1. Studio — fusion par plomberie (aucun checkout sur le montage)

Base commune 498db3d (Intégration 5). Fichiers changés depuis la base : `mpp-integration-8` **30**, `c2-chaine-4` **163** ;
**intersection vide**. Fusion faite dans le dépôt monté avec un index temporaire hors du montage :
`GIT_INDEX_FILE=<VM>/index-studio git read-tree -m 498db3d 8cf2e7e 7c7bcd3` (aucune entrée non fusionnée), `write-tree`
(arbre 13571414…), contrôle `git diff --name-only 8cf2e7e <arbre>` = exactement les 163 fichiers de c2 et
`git diff --name-only 7c7bcd3 <arbre>` = exactement les 30 d'integ8, `commit-tree -p 8cf2e7e -p 7c7bcd3`,
`update-ref refs/heads/mpp-integration-10 <commit> 0000…` (création seulement). Aucun conflit : pas de clone de
résolution nécessaire (les tests ont tourné sur une extraction `git archive` dans la VM, § 5).

**Paquet `importPlans`** : `src/core/importPlans` et `src/core/lecturePlan` ne sont pas touchés par c2 → paquet inchangé ;
sha256 du `paquets/importPlans/importPlans.mjs` de 3df9e9c = **ea079d42a156270b049a19b43dda7e002fc39c243ef10b9e905468216d34fe95**
(mesuré). Aucune régénération.

## 2. Site — fusion de `c2-site-chaine-2`

Base commune c1f5803f. Seul fichier modifié des deux côtés : `src/spaces/copilot/studio3d/FilmVisitePanel.tsx`
(2 zones en conflit). c2 n'y ajoute que la ligne de version des plans (SITE-CHAINE-1) ; integ9 y a la commande 4K
(IMAGES-2/4), la « Consigne pour l'IA » (VIS-94) et le retrait du bouton « Lancer » (INTEGRATION-9). Les deux intentions
sont gardées.

`FilmVisitePanel.tsx` — zone 1 (imports), conflit
```tsx
<<<<<<< HEAD
// IMAGES-2 — « Commander en 4K » depuis un aperçu d'image terminé : devis en jetons, réservation, suivi, livraison légendée.
import { CarteCommandeImage } from './CarteCommandeImage';
import { commandeImage, lireSoldeJetons } from '@/lib/studio/commandeImage';
import { peutCommanderImage } from '@/lib/studio/commandeImageParcours';
=======
// SITE-CHAINE-1 : version des plans montrée avant le lancement (et mémorisée pour la création du travail).
import { LigneVersionPlans } from './LigneVersionPlans';
>>>>>>> 8e49ceb2
```
APRÈS : les quatre imports, ceux d'IMAGES-2 d'abord, puis `LigneVersionPlans`.

Zone 2 (feuille de réglage), conflit
```tsx
<<<<<<< HEAD
          {feuille === 'image' && <label className="mzia-rendu__consigne-ia"> … </label>}
=======
          <LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />
>>>>>>> 8e49ceb2
```
APRÈS
```tsx
          {feuille === 'image' && <label className="mzia-rendu__consigne-ia"> … </label>}
          <LigneVersionPlans conversationId={conversationId} type={feuille} className="mzia-rendu__estimation" />
          {message && <p className="mzia-rendu__erreur" role="alert">{message}</p>}
```
(même place que chez c2 : après l'habillage, avant le message d'erreur ; le bouton « Lancer » supprimé par INTEGRATION-9
ne revient pas). Tous les autres fichiers de c2 (DPGF, film simulé, chaîne des rendus, `programme.ts`, migration
préparée et son retour arrière) sont entrés sans conflit.

Nouveau test `src/spaces/copilot/studio3d/integration10FusionPanneau.test.ts` (4) : aucun marqueur ; les 4 imports une
seule fois ; ordre habillage → consigne → version → erreur ; INTEGRATION-9 tient (pas de `void lancer()`, 4K derrière
`venteOuverte`). Après fusion **4/4** ; sur le fichier d'integ9 (fc7cbe5b) **2 échecs** ; sur celui de c2 (8e49ceb2)
**3 échecs** (vérifié).

## 3. Copies Studio → site : ARRÊT sur un point (décision d'Albé)

`synchroniser-copies-site.mjs <site> --verifier` lancé depuis une extraction du Studio 3df9e9c (fichiers suivis par le
script + `git init` dont HEAD = 3df9e9c, objets empruntés au dépôt, pour que le manifeste porte le bon commit) :
**1 écart** — `src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json` (et donc son empreinte dans
`docs/copies-studio/EMPREINTES.json`). Les 40 autres fichiers suivis sont identiques ; le paquet importPlans aussi
(ea079d42…).

Cause : VISITE-3 (c2) ajoute au catalogue du Studio la commande **`montrer-plan-visite`** (« Montrer le plan de la
visite », nature « lecture », `chat: false`) : 175 → 176 commandes, empreinte `fnv1a32:656714b7` → `fnv1a32:2bde0238`.
Copie faite à l'essai dans le clone puis **annulée** : le texte vu par le modèle change (« CATALOGUE COMPLET des 175
commandes » → « … des 176 commandes ») et casse des tests EXISTANTS qu'il faudrait réécrire ou régénérer :
`_shared/registre/registre.test.ts` n° 7 (« 175 commandes importées telles quelles »), `registre-integration.test.ts`
n° 2 et 4, `registre-golden.test.ts` (6), `urbanisme-golden.test.ts` (4), `mission-carte-golden.test.ts` (4) — tous verts
sans la copie (vérifié). Les goldens ne sont pas régénérés (règle de mission) et c'est précisément la décision « commande
montrer-plan-visite » laissée à Albé par VISITE-3 § 6. **La copie du site reste celle du Studio 8cf2e7e (175 commandes)** ;
le site se vérifie seul (`copiesStudio.test.ts` 3/3). À DÉCIDER (plan n° 10, D2) : accepter la 176ᵉ commande → resynchroniser,
mettre à jour l'assertion 175 → 176 de `registre.test.ts` et régénérer les trois goldens (`MAJ_GOLDEN=1`), avec son accord.

## 4. Tests du site (VM Linux, Node 22 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Serveur : **222 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier (`deno-node.mjs`, 2 en parallèle) | **1 604 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; pdf-lib : agent-action-envoyer-v1 ; interior-architect-v1/tests ×4). Aucun nouvel échec, aucun fichier coupé |
| Goldens SANS régénération (`git status` propre après) | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11 |
| Ciblés | securite-p0-bilan 7/7, `_shared/urbanisme/rejeu` 4/4, `_shared/finance/bilan/programme` 14/14 (modifié par c2), programme-bande 7/7 |
| Front : **231 fichiers** (`src/**/*.test.ts` hors vitest, `ESBUILD_MODULE`) | **1 635 réussis, 0 échec**, 7 `skip` préexistants. Relancés SEULS car coupés en parallèle : conceptionLogique 12/12 (74 s), responseExport 9/9 (77 s), chiffrageBilanChat 3/3 (61 s), rapportExport 10/10 (80 s), implantationLimite 15/15 (25 s). Dont c2 : dpgf 13, dpgfBilan 5, quantitatifChiffrage 5, saisiesDpgf 6, siteChaine1 8, siteChaine2 7, film1 15, tableauDpgf 7, tableauDpgfQuantitatif 3 ; integration10FusionPanneau 4 ; copiesStudio 3 |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json`, types `vite/client` + `node`, non commitée) : les 38 fichiers `src/` changés depuis integ9 + leurs imports (206 fichiers `src/` vérifiés) | **0 erreur** |
| Non exécutés | ESLint, tsc front complet, SQL de la migration c2 (pas de base ; son texte est contrôlé par `siteChaine2` n° 6), essais dans un navigateur |

**Tailles** : `copilot-chat` (importe `_shared/finance/bilan/programme.ts`, modifié par c2 : « travaux par lot ») —
copie compacte `preparer-deploiement.mjs` : 212 fichiers, **3 807 892 o (3,808 Mo)**, `taille-fonction --max 4000000`
code 0 (n° 9 : 3 807 129 o). Aucune autre fonction Edge ne contient un fichier changé par c2 (contrôlé : seul
`programme.ts` figure dans la copie de déploiement de `copilot-chat` ; aucune autre fonction ne l'importe).

## 5. Tests du Studio 3df9e9c (extraction `git archive` dans la VM, vitest 2.1.9 / vite 5.4.21 / jsdom 30.0.1 posés hors dépôt, autres paquets = ceux du dépôt Windows ; `build:server` sans copie de `public/`)

| Groupe | Résultat |
|---|---|
| Lots c2 (32 fichiers) : chaine1 (2), chaine2, chaine3 (2), chaine4Branchements, dalles1, film2 (2), ifc1IfcComplet, imagesEcran1 (2), imagesPlans1, plansArchi1/2/3, rendus1Transport, vis41, vis42Coque, vis63ImmeubleVendable, visite1 (2), visite2 (4), visite3 (3), bimChiffrage3, worker/geometrie1 | **tous verts** (ifc1 14 + 1 ignoré, plansArchi1 12 + 1 ignoré : ifcopenshell/ezdxf absents, comme chez c2) |
| integ8 : importPlans (lecturePlans2/3/4/5, relecturePlans2, importPlansLecteur, Reconnaissance, AllerRetour), lecturePlanD7a | **97/97** (lecturePlanOcr : 1 ignoré, comme avant) |
| integ8 : cloudRenderCompilateur 15, cloudRenderWorker 75, cloudRenderPresets 11 | **101/101** |
| Non-régression CHAINE-4 : rendusStudio 23, rendusUnrealPanel.dom 7, productionBlocProduire.dom 10, productionCommandes 9, commandesRegistre 10, commandesRendusActions 2, commandesFilm 3, commandesExecution 16, vis44 12 + 1 ignoré, bim09 9, bimIfc4Conception 13, bim03 10, bimIfcExport 1, ifcSansNomsInternes 9, vis81 10, vis26c 4, vis27 18, vis35StudioDessin 16, vis52 9 | **tous verts** |
| `tests/worker/` (47 fichiers) | **396 / 402** — les 6 échecs connus, mêmes intitulés que CHAINE-4 |
| pytest `cloud-render-worker/tests` (`-k "not Reel and not reel"`, pytest posé hors dépôt) | **210 réussis, 2 échecs** = ceux d'INTEGRATION-8 (`'--spec' is not in list`) ; fichiers non touchés par c2 |
| Python `unreal/tests` (visite360, visite360_passages, visite360_plan_valide, chaine3_interieurs_dessin, chaine2_plafonds, film_auto, film2_vent) | **111 OK, 1 sauté** (= somme CHAINE-4) |

**Échecs, classés** (« antérieur » = même test rouge sur 04c7de1, mesuré ; 04c7de1 n'a aucun fichier c2) :

| Fichier | 3df9e9c | 04c7de1 | Classement |
|---|---|---|---|
| filmAutoInterface | 3/5 | 3/5, mêmes 2 | connu, antérieur |
| vis63FilmToutesLesPieces | 4/5 (« 60 s demandées ») | même test rouge (62,4 > 62 ; lancé seul avec `-t`) | connu, antérieur |
| vis54AmenagementExterieur | 21/22 | 21/22, même | connu, antérieur |
| interiorNaturalLanguage | 16/17 | 16/17, même | connu, antérieur |
| interieurArchitecte/etapeInterieur | 11/13 | 11/13, mêmes 2 | connu, antérieur |
| worker/briefFormes, interieursImage, privatifs, vis35PoseDessin, vis39TemoinFormeLibre, vis42PaquetPassages | 1 échec chacun | mêmes échecs | connus, antérieurs |
| cloudRenderSecrets | 15/17 | 15/17, mêmes 2 | connu (INTEGRATION-8), **antérieur vérifié** cette fois |
| viewport/vueEtageLisible (V1) | 9/10 | **non mesuré** (le processus de test s'arrête dans la VM chargée, 3 essais) | connu, non vérifié sur 04c7de1 |
| vis52BancNonRegression | **9/9** | — | listé connu, vert ici |

**Aucun échec nouveau.** Non lancés : `tsc -b` et `npx vitest run` complets du Studio (au-delà du budget de la VM) : plan
n° 10, étape 0.

## 6. Restes, points à décider (repris dans le plan n° 10, section « Décisions c2 en attente »)

Migration c2 (à appliquer seulement avec l'accord d'Albé), `CHAINE_RENDUS_OPTIONS_ACTIVES`, commande
`montrer-plan-visite` (§ 3), fenêtres ajoutées au rendu, vis42PaquetPassages, style de façade, quantités estimées dans
la DPGF, valeurs PMR manquantes, pièces nues dans les vues intérieures.

Incident d'environnement : le premier `npm install` (paquets de test du Studio, hors dépôt) a utilisé le cache npm
par défaut du `$HOME` de la VM (fichier caché) ; les installations suivantes ont pris un cache dans le dossier de travail.
Le disque de la VM était plein par moments (agents en parallèle) : extraction déplacée dans `/tmp/integ10`, effacé par le
redémarrage de la VM du 04/12 au 07/12 (les résultats déjà écrits étaient hors de `/tmp`).

Ménage : clones `$HOME/work/front-integ10`, `$HOME/work/integ10`, `/tmp/integ10` supprimés à la fin, après contrôle des
branches dans les deux dépôts Windows.

## Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza. INTÉGRATION 10 (07/12/2026) : travail « c2 » intégré ; rien de poussé, déployé, migré ni posé.
Production après MEP 9 : site main = 3011492e (même arbre que mpp-integration-9 fc7cbe5b), Studio main = 8cf2e7e.
STUDIO mpp-integration-10 = 3df9e9c = fusion (plomberie git, index temporaire) de mpp-integration-8 8cf2e7e
  + c2-chaine-4 7c7bcd3 ; aucun conflit (30 et 163 fichiers, disjoints) ; paquet importPlans inchangé sha256 ea079d42….
SITE mpp-integration-10 = mpp-integration-9 fc7cbe5b + c2-site-chaine-2 8e49ceb2 [e7bbc8e1] ; 1 conflit
  FilmVisitePanel.tsx (imports 4K + LigneVersionPlans ; « Consigne pour l'IA » puis LigneVersionPlans) ;
  test integration10FusionPanneau.test.ts [3ffbae5d] 4/4.
ARRÊT — copie catalogueCommandesStudio.json NON resynchronisée : la 176e commande « montrer-plan-visite » change le
  texte vu par le modèle (175 → 176) et casse registre.test.ts n° 7 + 3 goldens : décision d'Albé (plan 10, D2).
TESTS site — serveur 222 fichiers : 1 604 OK, 16 échecs d'environnement connus ; goldens 17/11/11 sans régénération ;
  securite-p0-bilan 7/7 ; rejeu 4/4 ; front 231 fichiers : 1 635 OK, 0 échec ; tsc copilot-chat 0 ; tsc front ciblé 0 ;
  copilot-chat compact 3,808 Mo.
TESTS Studio — suites c2 + integ8 vertes ; worker 396/402 (6 connus) ; pytest worker 210 + 2 connus ; Python unreal 111 ;
  échecs connus tous mesurés antérieurs sur 04c7de1 sauf vueEtageLisible (non mesuré) ; aucun nouveau.
À FAIRE — docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-10.md (après le n° 9) : constat, action, vérification,
  retour arrière ; jamais db push ; migration c2 seulement avec l'accord d'Albé.
```
