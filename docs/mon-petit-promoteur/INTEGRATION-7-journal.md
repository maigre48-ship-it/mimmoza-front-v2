# INTEGRATION-7 — journal (03/12/2026)

Branche site `mpp-integration-7` partie de `mpp-integration-6` (c53a7c15). Studio : AUCUN changement, la branche
d'intégration reste `mpp-integration-6` = **04c7de1**. Fusions et branchements faits dans la VM (clone
`$HOME/work/front-integ7`), puis branche renvoyée dans `C:\Users\maigr\Dev\mimmoza-front-v2` par `git fetch`.
Rien n'a été poussé, déployé, migré ; aucun secret posé ; aucun paquet installé ; aucun appel réel ; aucune dépense.
Journaux lus : MISSION-CARTE-2, IMAGES-1, CALCULS-NAVIGATEUR-1, INTEGRATION-6, PLAN-MISE-EN-PRODUCTION-6,
DOSSIER-BANQUE-1 (§ 7).

## 1. Commits
| Commit | Contenu |
|---|---|
| d0820e41 | fusion `mission-carte-2` (70b1def6) — aucun conflit |
| 33fead14 | fusion `images-1` (9173a3de) — `supabase/config.toml` fusionné AUTOMATIQUEMENT (relire-plan-v1 et commande-image-v1 présents, `verify_jwt = true` tous deux) |
| 8c0cfa6c | fusion `calculs-navigateur-1` (5c76e706) — CONFLIT `import-plans-v1/handler.ts` résolu (§ 2) |
| deaa8021 | test de la résolution : `import-plans-v1/tests/integration7-corrections-navigateur.test.ts` (2 tests) |
| 5d35cf07 | branchements du chat (§ 3) : dossier banque / brochure dans la grille, commande d'images derrière `COPILOT_COMMANDE_IMAGES` (éteint) |
| 7c8ca96c | correction : retour arrière IMAGES-1 sorti de `supabase/migrations` (§ 4) |
| (ce commit) | ce journal + `PLAN-MISE-EN-PRODUCTION-7.md` |

## 2. Conflit `supabase/functions/import-plans-v1/handler.ts` (relecture-plans-2 via integ6 ↔ calculs-navigateur-1)
Les deux branches ajoutaient des lignes au même endroit. Règle retenue : **les deux comportements, et avec des
corrections validées (RELECTURE-PLANS-2) la lecture navigateur est ignorée** : seul `executerAnalyserPlan` du paquet
sait appliquer les corrections ; `suitePlanReconnu.ts` (CALCULS-NAVIGATEUR-1) ne les connaît pas. Sans cette règle,
une correction validée envoyée sur un plan déjà lu dans le navigateur aurait été PERDUE sans le dire (le nouveau test
échoue quand on l'enlève : vérifié, 0/2).

AVANT (côté integ6)
```ts
  if (e.correctionsIgnorees) console.warn('[import-plans-v1] corrections reçues sans validation de l’utilisateur : ignorées');
  const corrige = Boolean(entree.corrections?.length);
```
AVANT (côté calculs-navigateur-1)
```ts
  const lu: LectureNavigateur | null = await lectureNavigateurRecevable(corps, entree, d);
```
APRÈS
```ts
  if (e.correctionsIgnorees) console.warn('[import-plans-v1] corrections reçues sans validation de l’utilisateur : ignorées');
  const corrige = Boolean(entree.corrections?.length);
  // CALCULS-NAVIGATEUR-1 : … ; INTEGRATION-7 : avec des corrections de la relecture, la lecture navigateur est IGNORÉE
  const lu: LectureNavigateur | null = corrige ? null : await lectureNavigateurRecevable(corps, entree, d);
```
Second bloc : le refus 422 `corrections_planche_lourde` (integ6) est gardé AVANT la branche `if (lu) { … } else if
(versMoteur && d.moteur) {` (calculs-navigateur-1). Une planche lourde avec corrections reste donc refusée (422), même
si elle a été lue dans le navigateur, et le service moteur n'est pas sollicité.
Égalité serveur / navigateur avec le NOUVEAU paquet importPlans d'integ6 (04c7de1) : `lecture-navigateur` 7/7
(`suitePlanReconnu.ts` reste équivalent à la fin d'`executerAnalyserPlan` du paquet fusionné).

## 3. Branchements du chat (`supabase/functions/copilot-chat/`)

### 3.1 Dossier banque et brochure dans la grille de livrables — FAIT (non payants)
Effet seulement en mode composants (`COPILOT_REPONSE_BLOCS=actif`, éteint en production à ce jour) : un bilan COMPLET
du moteur unique (`calculer_bilan_financier`, statut ok, `kind chat_bilan_vente_v1`, mode programme, recettes / coût /
résultat chiffrés) propose une grille « Documents du projet » (Dossier banque, Brochure ; PDF / Word ; statut prêt ;
aucun prix, aucun jeton). Les documents restent produits par les boutons EXISTANTS sous la réponse (`DocumentsProjet`,
visibles quel que soit l'interrupteur). La grille de prix M17 / M18 n'est pas touchée (décision d'Albé attendue).

`agent/reponse-blocs.ts` — AVANT
```ts
export function composantsDeSortie(nomOutil: string, sortie: unknown): Bloc[] {
  const brut: (Bloc | null)[] = nomOutil === 'projet_bilan' ? [syntheseDepuisBilan(sortie)]
    : nomOutil === 'projet_etat' ? …
```
APRÈS
```ts
export const PREFIXE_DOCUMENT_NAVIGATEUR = 'document-navigateur:';
export function documentsDepuisBilan(sortie: unknown): BlocGrilleLivrables | null { … }   // 2 livrables, statut 'pret', format 'PDF / Word'
export function composantsDeSortie(nomOutil: string, sortie: unknown): Bloc[] {
  const brut: (Bloc | null)[] = nomOutil === 'projet_bilan' ? [syntheseDepuisBilan(sortie)]
    : nomOutil === 'calculer_bilan_financier' ? [documentsDepuisBilan(sortie)]
    : nomOutil === 'projet_etat' ? …
```
Consigne (`CONSIGNE_BLOCS`) — AVANT : 5 lignes, la dernière sur l'étude de marché. APRÈS : une ligne ajoutée avant elle :
```ts
  '- Dossier banque et brochure : ne rédige pas le document ; indique les boutons « Dossier banque » et « Brochure » (PDF ou Word) sous la réponse, qui l’établissent depuis les données de la conversation (aucun jeton débité).',
```
`consigneAction` — AVANT : `if (a.action === 'valider_mission') return …` en tête. APRÈS : avant elle,
```ts
  if (a.action === 'ouvrir_livrable' && a.objet.id.startsWith(PREFIXE_DOCUMENT_NAVIGATEUR)) return 'ACTION D’UN COMPOSANT : ouverture d’un dossier banque ou d’une brochure. … n’appelle aucun outil ; indique en une phrase les boutons « Dossier banque » et « Brochure » (PDF ou Word) sous la réponse (aucun jeton débité).';
```
(un clic sur la carte, quand l'espace de travail ne la prend pas, envoie `ouvrir_livrable` : Mimmo renvoie alors aux
boutons au lieu de chercher un fichier qui n'existe pas). Pourquoi pas dans le prompt système commun : le golden
`registre-golden` fige ce prompt en mode éteint ; la phrase n'existe donc qu'en mode composants.

### 3.2 Commande d'image de commercialisation depuis le chat — FAIT, interrupteur `COPILOT_COMMANDE_IMAGES` ÉTEINT
Nouveau module `agent/commande-image.ts` (outil `commander_image`, opérations devis / confirmer / suivre / annuler) :
- devis : `commande-image-v1` action `devis` (aperçu TERMINÉ du compte, vues, ambiance) ; rien n'est réservé ;
  statut `confirmation_requise`, jeton du devis en tête des données ;
- confirmer : refusé si le devis a été établi dans la MÊME requête (un message = une requête), refusé si le message
  REÇU de l'utilisateur ne commence pas par un accord explicite (« oui », « je confirme », « je commande »…) ou contient
  une question ou une réserve (« ? », « non », « pas », « attends », « combien »…) ; sinon action `confirmer` ;
- suivre : état réel, règlement et livraison légendée (tout est fait par `commande-image-v1`) ; annuler : seulement si
  le message reçu le demande.
- IDENTITÉ : l'appel part avec l'en-tête `Authorization` du chat (JWT de l'utilisateur), clé PUBLIQUE en `apikey` ;
  `commande-image-v1` revérifie le JWT (`auth.getUser()`) et en tire SEUL l'utilisateur ; aucun identifiant dans le
  corps (testé) ; ni clé de service, ni `getAdmin`, ni identité de mission dans ce chemin (testé statiquement).
  `executeTool` n'est pas appelé une fois de plus : `securite-p0-bilan.test.ts` inchangé et vert (7/7).
- Budget des appels imbriqués (`acquerirBudget`) compté avant l'appel ; délai 30 s.

`index.ts` (5 points, tous derrière l'interrupteur) — AVANT → APRÈS :
1. import : ajout de `import { commandeImagePertinente, commandeImagesActive, executerOutilCommandeImage, FONCTION_COMMANDE_IMAGE, OUTIL_COMMANDE_IMAGE, outilsCommandeImage } from './agent/commande-image.ts';`
2. `TOOLS` — AVANT `  ...outilsMissionCarte((k) => Deno.env.get(k)),\n];` APRÈS
   `  ...outilsCommandeImage((k) => Deno.env.get(k)),\n  ...outilsMissionCarte((k) => Deno.env.get(k)),\n];`
   (placé AVANT la mission : `mission-carte-interrupteur.test.ts` exige que la mission ferme la liste).
3. `executeToolBrut` — AVANT `  // CONFIG-1 (interrupteur COPILOT_MISSION_CARTE) …` en tête. APRÈS, juste avant :
```ts
  if (name === OUTIL_COMMANDE_IMAGE && commandeImagesActive((k) => Deno.env.get(k))) {
    const authHeader = auth?.userId && auth.authHeader && /^Bearer\s+\S+/.test(auth.authHeader) ? auth.authHeader : null;
    return (await executerOutilCommandeImage(input, {
      appeler: authHeader ? async (corps) => { /* budget ; fetch …/functions/v1/commande-image-v1, headers { Authorization: authHeader, apikey: clé publique } */ } : null,
      texteRecu: …message_utilisateur, tour: ctx, conversationId: …conversation_id,
    })) as unknown as ToolResult;
  }
```
   (pas de `case` : `registre-integration.test.ts` compte les `case` contre `META_COPILOT`).
4. choix des outils du tour — APRÈS la ligne `missionCartePertinente(…)` :
   `...(commandeImagePertinente([userText, texteAssistantPrecedent], (k) => Deno.env.get(k)) ? [OUTIL_COMMANDE_IMAGE] : []),`
5. `envStudio` — AVANT `    depotFilms: depotFilmsSupabase(getAdmin()),\n  };` APRÈS
   `    depotFilms: …,\n    ...(commandeImagesActive((k) => Deno.env.get(k)) ? { commandeImages: true } : {}),\n  };`

`agent/studio.ts` — `EnvStudio` reçoit `commandeImages?: boolean`. Devis de rendu, AVANT
```ts
    cout_jetons: 'Aucun jeton débité pour ce rendu : les rendus ne sont pas facturés aujourd’hui (seul ce message du chat est compté, comme d’habitude).',
```
APRÈS
```ts
    cout_jetons: env.commandeImages && type === 'image' ? COUT_APERCU_AVEC_COMMANDE
      : 'Aucun jeton débité pour ce rendu : les rendus ne sont pas facturés aujourd’hui (seul ce message du chat est compté, comme d’habitude).',
```
`COUT_APERCU_AVEC_COMMANDE` = « Aucun jeton débité pour cet aperçu (seul ce message du chat est compté, comme
d’habitude). Les images de commercialisation (qualité finale, légende « Rendu du projet — non contractuel ») se
commandent ensuite en jetons, sur devis et avec votre accord explicite. » Films (`studio-films.ts`) et maison neuve
(`studio-maison.ts`) gardent leur phrase : la commande payante ne couvre que les images.

`_shared/registre/meta-copilot.ts` — `META_INTERRUPTEURS` reçoit `commander_image` (famille studio, effet production,
risque élevé, confirmation `outil-deux-temps`, coût « devis », service `commande-image-v1`). Éteint : registre (87 outils)
et `registre.json` inchangés ; allumé : version suffixée `+commander_image` (testé).

ATTENTION (pour le plan) : `commande-image-v1` ne regarde PAS le statut « bientôt » de M14 au catalogue. Allumer
`COPILOT_COMMANDE_IMAGES` ouvre donc la vente à TOUS les comptes (1 490 jetons la vue). À allumer pour un essai puis à
éteindre tant qu'Albé n'a pas décidé d'ouvrir l'offre (IMAGES-1 § 7f).

### 3.3 Lecture navigateur quand `analyser_plan` est rappelé avec des réponses — DOCUMENTÉ, non fait (trop invasif)
Constat : la lecture navigateur est faite au DÉPÔT de la pièce jointe, sans réponses ; `import-plans-v1` ne la reprend
que si `options.reponses` est identique aux réponses de l'appel (contrat CALCULS-NAVIGATEUR-1, sécurité) ; les réponses
(échelle, hauteur sous plafond, niveaux…) changent l'analyse elle-même (`analyserPlan`) : il faut RELIRE le plan avec
elles. Le serveur du chat ne peut pas relancer une lecture dans le navigateur, et les réponses qu'il reçoit sont
écrites par le modèle (forme libre) : elles ne coïncideraient pas à coup sûr avec une relecture faite par le site.
Aujourd'hui (sans rien changer) : réponses → voie d'avant (Edge, ou service moteur pour une planche lourde), sûr.
À faire, en un lot site + chat (aucun changement serveur d'import) :
1. `CartePlanReconnu.tsx` : à un choix de réponse, si le fichier est encore dans l'onglet, relire dans le Worker
   (`lirePlanPourPiece` avec `reponses`) et redéposer `<chemin>.lecture-plan.json`, PUIS envoyer le message ; y joindre
   un bloc ```mimmoza-plan-reponses``` (réponses exactes, forme du schéma d'`analyser_plan`) ;
2. `copilot-chat` : lire ce bloc dans le message REÇU (comme les autres cartes) et le passer TEL QUEL en `reponses` à
   `analyser_plan` (le modèle ne les réécrit pas) ; `import-plans-v1` trouve alors un dépôt aux mêmes réponses.
3. tests : égalité serveur / navigateur avec réponses (déjà couverte côté Edge par `lecture-navigateur` n° 3).

## 4. Correction de fusion : retour arrière IMAGES-1 hors de `supabase/migrations`
La suite front a trouvé `src/lib/securite/securiteP0.test.ts` en échec : `20261203120000_images1_rendu_commandes_rollback.sql`
était rangé dans `supabase/migrations/`, où `supabase db push` l'aurait APPLIQUÉ après la migration (table
`rendu_commandes` supprimée). Déplacé (`git mv`) dans `supabase/migrations_rollback/` ; chemin suivi dans
`supabase/tests/rendu_commandes_lancer.sh` (3 lignes). Test non modifié ; vert après correction. Le script SQL
(PostgreSQL jetable) n'a pas pu être relancé ici : pas de `psql` dans la VM.

## 5. Tests (VM Linux, Node 22 ; une commande coupée n'est JAMAIS comptée)
| Suite | Résultat |
|---|---|
| Serveur : 211 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier (`deno-node.mjs`) | **1 545 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; interior-architect-v1/tests ×4 ; agent-action-envoyer-v1). **Aucun nouvel échec.** |
| goldens SANS régénération (`MAJ_GOLDEN` retiré de l'environnement) | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11 — aucun golden régénéré |
| import-plans / relecture (les deux côtés du conflit) | import-plans-corrections 3/3, lecture-navigateur 7/7, import-plans 3/3, import-plans-moteur 4/4, relire-plan 7/7, relire-plan-memoire 3/3, integration7-corrections-navigateur 2/2 (0/2 sans la règle de fusion) |
| sécurité / registre | securite-p0-bilan 7/7 (non modifié), registre-integration 4/4, registre 9/9, mission-carte-interrupteur 3/3 |
| branches fusionnées | port-supabase 10/10, mission-carte-reel 8/8, mission-carte-tick 2/2, rendu/commande 12/12, commande-image-v1/handler 2/2 |
| nouveaux (chat) | commande-image 7/7, commande-image-allume 1/1, integration7-documents 3/3 ; reponse-blocs 7/7 et marche1-chat 6/6 inchangés |
| Front : 208 fichiers (esbuild Linux par `ESBUILD_MODULE`) | **1 504 réussis, 0 échec**, 7 `skip` préexistants (non comptés). 0–30 et 30–55 en lots, 55–65 un par un, 66–208 par lots de 8 ; conceptionLogique (12), chiffrageBilanChat (3), rapportExport (10) relancés seuls (172 s) : verts |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** ; même configuration + les 4 tests nouveaux + `import-plans-v1/handler.ts` : 0 erreur |
| tsc front ciblé (`tsconfig.app.json` : MimmozIAPage, televersement, plans-navigateur ×3, commandeImage, ConfigurateurMission, CopilotMessage, GrilleLivrables + imports) | **0 erreur** |
| ESLint, tsc front complet | NON exécutés (au-delà du budget de la VM) : plan n° 7, étape 0.3 |
| SQL IMAGES-1 (`rendu_commandes_lancer.sh`) | NON relancé (pas de `psql` dans la VM) |

## 6. Tailles de déploiement (`taille-fonction.mjs`)
| Fonction | Mesure |
|---|---|
| copilot-chat (copie compacte : `preparer-deploiement.mjs copilot-chat` puis `taille-fonction.mjs copilot-chat --max 4000000`, code 0) | 211 fichiers, **3 793 555 o (3,794 Mo)** ; sources 5 216 034 o. Avertissement « hors racine (ignoré) » connu (texte de `cloture-tour.ts`) |
| import-plans-v1 | 14 fichiers, **3 186 213 o (3,186 Mo)** |
| relire-plan-v1 | 8 fichiers, **129 025 o (0,129 Mo)** |
| commande-image-v1 | 9 fichiers, **173 937 o (0,174 Mo)** |

## 7. Reste
- Lecture navigateur avec réponses (§ 3.3) ; voie « résultat seul » dans le chat (CALCULS-NAVIGATEUR-1 § 9).
- Grille de prix M17 / M18 (dossier banque, brochure) et ouverture de M14 (images) : décisions d'Albé.
- Carte de devis / suivi des images dans le site (aujourd'hui : texte de Mimmo seulement) ; cron des commandes orphelines.
- Grille « Documents du projet » visible seulement avec `COPILOT_REPONSE_BLOCS=actif`.
- Couvertures par défaut du dossier banque (choix d'Albé) ; essais réels (plan n° 7).
- VM : clone `$HOME/work/front-integ7` et `$HOME/work/integ7` (scripts, résultats) supprimés à la fin de la mission.

## Récapitulatif pour Codex
```text
CONTEXTE — Mimmoza (site React/Vite + Edge Supabase Deno, dépôt mimmoza-front-v2). INTÉGRATION 7 (03/12/2026), rien de
poussé ni déployé. Studio inchangé : mpp-integration-6 = 04c7de1.
SITE mpp-integration-7 = mpp-integration-6 (c53a7c15) + mission-carte-2 (70b1def6) [d0820e41] + images-1 (9173a3de)
[33fead14] + calculs-navigateur-1 (5c76e706) [8c0cfa6c] + test de fusion [deaa8021] + branchements du chat [5d35cf07]
+ correction retour arrière [7c8ca96c] + journal / plan n° 7.
CONFLIT import-plans-v1/handler.ts : les deux comportements ; avec des corrections validées (relecture), la lecture
navigateur est ignorée (`const lu = corrige ? null : await lectureNavigateurRecevable(...)`) ; planche lourde +
corrections = 422 inchangé. config.toml fusionné automatiquement (relire-plan-v1, commande-image-v1).
CHAT : (1) reponse-blocs.ts — bilan complet (calculer_bilan_financier, mode programme) → grille « Documents du projet »
(dossier_banque, brochure ; non payants) + consigne « indique les boutons » (mode composants seulement) ; (2) outil
commander_image (agent/commande-image.ts) derrière COPILOT_COMMANDE_IMAGES=actif (ÉTEINT) : devis → confirmation
dans une requête suivante avec accord explicite lu dans le message → commande-image-v1 appelée avec le JWT de
l'utilisateur ; studio.ts : phrase du devis d'aperçu remplacée seulement interrupteur allumé ; META_INTERRUPTEURS ;
(3) lecture navigateur avec réponses : documentée (journal § 3.3), non faite.
CORRECTION : supabase/migrations/20261203120000_images1_rendu_commandes_rollback.sql déplacé dans
supabase/migrations_rollback/ (db push l'aurait appliqué).
TESTS — serveur 211 fichiers : 1 545 OK, 16 échecs d'environnement connus ; goldens 17/17, 11/11, 11/11 sans
régénération ; securite-p0-bilan 7/7 non modifié ; front 208 fichiers : 1 504 OK, 0 échec ; tsc copilot-chat 0, front
ciblé 0. TAILLES — copilot-chat 3,794 Mo ; import-plans-v1 3,186 Mo ; relire-plan-v1 0,129 Mo ; commande-image-v1 0,174 Mo.
À FAIRE : PLAN-MISE-EN-PRODUCTION-7.md (tests Windows + ESLint, push, migrations plan_relectures puis images1, secret
RENDU_DEVIS_SECRET, déploiements, interrupteurs dans l'ordre avec retour arrière, essais réels).
```
