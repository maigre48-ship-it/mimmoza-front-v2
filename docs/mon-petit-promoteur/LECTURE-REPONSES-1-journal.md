# LECTURE-REPONSES-1 — relecture DANS LE NAVIGATEUR avec les réponses aux questions d'un plan (journal, 03/12/2026)

Branche site `lecture-reponses-1`, partie de `mpp-integration-7` (73300112, en production : `main` = a80acb32, même contenu).
Comble le manque d'INTEGRATION-7 § 3.3. Rien n'est poussé, déployé ni appliqué ; aucun secret ; aucun appel réel.
Non touchés : `mpp-integration-7`, `main`, la commande d'images (`CarteCommandeImage.tsx`, `src/lib/studio/commandeImage*`,
`supabase/functions/commande-image*`), le Studio, `import-plans-v1`.

## 0. CONSTAT IMPORTANT (vaut aussi pour CALCULS-NAVIGATEUR-1 déjà en production)
La règle de dépôt du bucket `copilot-pieces-jointes` (`copilot_pj_depot_proprietaire`, migration 20261201120500) n'accepte
que `.png/.jpg/.gif/.webp/.dxf/.dwg/.pdf/.pdf.texte.json`. Le dépôt `<horodatage>-<nom>.pdf.lecture-plan.json` est donc
**REFUSÉ** par la RLS (vérifié sur le motif exact) : en production, la lecture d'une planche lourde faite dans le navigateur
n'arrive jamais au serveur (pastille « Plan lu sur cet appareil mais résultat non envoyé », plan confié au service moteur).
Les tests de CALCULS-NAVIGATEUR-1 utilisaient un stockage factice. Correction proposée (fichier écrit, NON appliqué) :
`supabase/migrations/20261203141500_lecture_plan_navigateur_depot.sql` (ajoute SEULEMENT `.pdf.lecture-plan.json` et
`.dxf.lecture-plan.json` ; reste de la règle identique) + retour arrière dans `supabase/migrations_rollback/`.
De plus, il n'existe PAS de règle UPDATE : un résultat ne peut pas être « écrasé ». La relecture fait donc suppression
(règle existante `copilot_pj_suppression_proprietaire`, propriétaire seulement) puis dépôt.

## 1. Fonctionnement
```
Carte « plan reconnu » (clic sur une réponse)            copilot-chat                          import-plans-v1 (INCHANGÉ)
──────────────────────────────────────────              ────────────                          ─────────────────────────
reponseStructuree(question, choix) → { clé, valeur }    message reçu → lireBlocPlanReponses
  (null = réponse libre : message d'avant, seul)          (bloc validé sans confiance)
réponses = précédentes + nouvelle                        analyser_plan(entrée du modèle)
fichier encore dans la page ?                              → entreeAvecReponsesDuBloc :
  oui : Worker relit AVEC les réponses,                       reponses = celles du bloc,       lit <chemin>.lecture-plan.json
        supprime puis redépose .lecture-plan.json            telles quelles (plan du dossier   options.reponses == reponses
  non : « absente »                                          de l'utilisateur du JWT)          → lecture du navigateur retenue
message = phrase lisible + ```mimmoza-plan-reponses     → sortie ; si lecture du navigateur     (sinon voie d'avant)
  {"v":1,"chemin":…,"reponses":{…},"lecture":"relue|echec|absente"}   non retenue alors que le plan avait été lu sur
bloc masqué dans la bulle (texteBulleUtilisateur)            l'appareil : `data.lecture_reponses` + phrase honnête
```
- Correspondance des choix (ids de `questionsDuPlan` du paquet) : `q-nombre-niveaux` (« 2 (R+1) » → 2 ; « Oui » → proposition),
  `q-hsp` (« 2,60 m » → 2.6), `q-dalle`, `q-toit` (Toit-terrasse/Deux pans/Quatre pans → terrasse/deux_pans/quatre_pans),
  `q-niveau-*` (Rez-de-chaussée 0, Sous-sol −1, R+n). Tout le reste (« Autre », rue, échelle, pièces…) : message d'avant seul.
- Fichier gardé dans la page (`memoriserPlanDeLOnglet`, 6 au plus) seulement après une lecture réussie dans le navigateur et
  seulement interrupteur du site allumé. Bouton « Annuler la lecture » pendant la relecture (la réponse part quand même).
- Serveur : aucune lecture de plan, aucun appel d'outil en plus (compteur de `securite-p0-bilan` inchangé : 3 appels de
  `executeTool`), aucun jeton ; identité = `auth.userId` (JWT) ; présence du dépôt lue sous la RLS de l'utilisateur
  (`storage.list`, client utilisateur) et seulement si des réponses n'ont pas pu servir.
- Phrases honnêtes (au modèle, sans nom interne), 4 cas : `relue` (relu mais non retenu), `echec` (relecture annulée/ratée),
  `absente` (fichier plus dans la page : rejoindre le plan puis répondre avec les boutons), `texte` (réponses écrites :
  répondre avec les boutons de la carte). Dans tous les cas : lecture par le service de calcul (état dit).

## 2. Interrupteurs (ÉTEINTS par défaut)
| Où | Nom | Éteint |
|---|---|---|
| Site (Vercel) | `VITE_MPP_LECTURE_REPONSES=actif` | carte identique (message lisible seul, aucune relecture, rien gardé en mémoire) |
| copilot-chat (secret) | `COPILOT_LECTURE_REPONSES=actif` | aucune clé ajoutée au contexte, entrée et sortie d'analyser_plan identiques |
Toujours actif (invisible) : le bloc est masqué dans la bulle s'il est présent.
Ordre : migration → copilot-chat + secret → site avec la variable. Les deux s'allument ensemble (les conseils au
modèle renvoient aux boutons de la carte).

## 3. Fichiers
Nouveaux : `src/spaces/copilot/plans-navigateur/blocReponsesPlan.ts` (pur : interrupteur, correspondance, bloc, masquage),
`src/spaces/copilot/plans-navigateur/reponsesPlan.ts` (mémoire de la page, relecture, message),
`src/spaces/copilot/plans-navigateur/reponsesPlan.test.ts` (7 tests), `supabase/functions/copilot-chat/agent/lecture-reponses.ts`,
`supabase/functions/copilot-chat/agent/lecture-reponses.test.ts` (7 tests), la migration et son retour arrière, ce journal.

### Blocs AVANT → APRÈS
`supabase/functions/copilot-chat/index.ts` — import (après celui d'outil-analyser-plan) :
APRÈS (ajout)
```ts
// LECTURE-REPONSES-1 : réponses d'un plan lu dans le navigateur (bloc ```mimmoza-plan-reponses```), derrière COPILOT_LECTURE_REPONSES=actif.
import { type BlocPlanReponses, completerSortieLectureReponses, depotLectureExisteSupabase, entreeAvecReponsesDuBloc, lectureReponsesActive, lireBlocPlanReponses } from './agent/lecture-reponses.ts';
```
`case OUTIL_ANALYSER_PLAN` — AVANT
```ts
      const brut = ctx as unknown as Record<string, unknown>;
      return (await executerAnalyserPlanDistant(input, {
        url: getSupabaseUrl(), apikey: getSupabasePublishableKey(), authHeader: auth.authHeader,
        conversationId: typeof brut.conversation_id === 'string' ? brut.conversation_id : null,
      })) as unknown as ToolResult;
```
APRÈS
```ts
      const brut = ctx as unknown as Record<string, unknown>;
      const reponsesActives = lectureReponsesActive((k) => Deno.env.get(k));
      const blocReponses = reponsesActives ? (brut.plan_reponses_carte ?? null) as BlocPlanReponses | null : null;
      if (blocReponses) input = entreeAvecReponsesDuBloc(input, blocReponses, auth.userId);
      const sortiePlan = await executerAnalyserPlanDistant(input, {
        url: getSupabaseUrl(), apikey: getSupabasePublishableKey(), authHeader: auth.authHeader,
        conversationId: typeof brut.conversation_id === 'string' ? brut.conversation_id : null,
      });
      // LECTURE-REPONSES-1 (interrupteur éteint : entrée et sortie inchangées) : …
      if (!reponsesActives) return sortiePlan as unknown as ToolResult;
      return (await completerSortieLectureReponses(sortiePlan, {
        entree: input, bloc: blocReponses,
        depotExiste: depotLectureExisteSupabase(getUserClient(auth.authHeader) as never, BUCKET_PIECES_JOINTES),
      })) as unknown as ToolResult;
```
Après `scenario_carte = lireBlocScenario(payload.message);` (donc après l'instantané du contexte) — APRÈS (ajout)
```ts
    // LECTURE-REPONSES-1 : même principe pour les réponses de la carte d'un plan (bloc ```mimmoza-plan-reponses```, jamais persisté).
    // Interrupteur éteint : aucune clé ajoutée au contexte.
    if (lectureReponsesActive((k) => Deno.env.get(k))) (effectiveContext as unknown as Record<string,unknown>).plan_reponses_carte = lireBlocPlanReponses(payload.message);
```

`src/spaces/copilot/rendu/composants/CartePlanReconnu.tsx` — AVANT
```tsx
                  <button key={c} type="button" className="mzr-bouton" aria-pressed={repondues[q.id] === c} disabled={!envoyer || Boolean(repondues[q.id])}
                    onClick={() => { setRepondues((r) => ({ ...r, [q.id]: c })); envoyer?.(messageReponsePlan(q, c, carte.fichier)); }}>{c}</button>
```
APRÈS
```tsx
                  <button key={c} type="button" className="mzr-bouton" aria-pressed={repondues[q.id] === c} disabled={!envoyer || Boolean(repondues[q.id]) || relecture !== null}
                    onClick={() => { setRepondues((r) => ({ ...r, [q.id]: c })); void repondre(q, c); }}>{c}</button>
```
plus : `useRef` importé, 2 imports (`lectureReponsesActiveSite`, `messageReponseAvecLecture`), état `relecture` + `annulationRef`,
fonction `repondre` (interrupteur éteint → `envoyer(messageReponsePlan(q, c, carte.fichier))`, exactement comme avant ;
allumé → `envoyer(await messageReponseAvecLecture({ question: q, choix: c, fichier: carte.fichier, source, signal, surEtape: setRelecture }))`),
et, avant « autre(s) question(s) », la ligne d'état `role="status"` avec le bouton « Annuler la lecture ».

`src/spaces/copilot/rendu/extraction.ts` — AVANT
```ts
export function texteBulleUtilisateur(text: string): { visible: string; action: boolean } {
  if (!text.includes('```mimmoza-action')) return { visible: text, action: false };
  const l = lireAction(text);
```
APRÈS
```ts
export function texteBulleUtilisateur(text: string): { visible: string; action: boolean } {
  // LECTURE-REPONSES-1 : le bloc ```mimmoza-plan-reponses``` (réponses exactes d'une carte de plan) est masqué aussi.
  const t = sansBlocPlanReponses(text).visible;
  if (!t.includes('```mimmoza-action')) return { visible: t, action: false };
  const l = lireAction(t);
```
(+ import `sansBlocPlanReponses` de `../plans-navigateur/blocReponsesPlan.ts`).

`src/spaces/copilot/plans-navigateur/lecturePlanPiece.ts` — AVANT
```ts
    return { lecturePath: null, detail: `Plan lu sur cet appareil mais résultat non envoyé : ${REPLI}.` };
  }
  return { lecturePath: cible, detail: …
```
APRÈS
```ts
    return { lecturePath: null, detail: `Plan lu sur cet appareil mais résultat non envoyé : ${REPLI}.` };
  }
  // LECTURE-REPONSES-1 : fichier gardé dans la page pour le relire avec les réponses de la carte (interrupteur du site).
  if (e.memoriser ?? lectureReponsesActiveSite()) memoriserPlanDeLOnglet(e.chemin, { fichier: e.fichier, deposer: e.deposer });
  return { lecturePath: cible, detail: …
```
(+ 2 imports et le champ facultatif `readonly memoriser?: boolean` dans `EntreePiecePlan`.)

## 4. Tests (VM Linux, Node 22 ; résultats réels)
Commandes (racine du clone) :
```
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/lecture-reponses.test.ts   → 7/7
ESBUILD_MODULE=$HOME/work/vc/node_modules/esbuild/lib/main.js node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/plans-navigateur/reponsesPlan.test.ts   → 7/7
```
| Suite | Résultat |
|---|---|
| Nouveaux tests sur l'ANCIEN code (worktree 73300112) | sans les modules : échec au chargement (2 fichiers) ; avec les nouveaux modules mais ancien câblage : serveur 1 échec (câblage index.ts), site 3 échecs (bulle, mémoire de la page, règle de dépôt) |
| Serveur : 212 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 552 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×9 dont studio, conception-c9 n° 18, extractionPdf, interior-architect-v1 ×4, agent-action-envoyer-v1). Après la dernière retouche d'index.ts : les 24 fichiers qui lisent index.ts relancés, 23 verts + copilot-resume (connu) |
| Goldens SANS régénération (`MAJ_GOLDEN` retiré) | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11 ; aucun fichier golden modifié |
| Ciblés | outil-analyser-plan 6/6 (inchangé), securite-p0-bilan 7/7 (inchangé), lecture-navigateur 7/7, import-plans 3/3, import-plans-moteur 4/4, import-plans-corrections 3/3, integration7-corrections-navigateur 2/2, relire-plan 7/7, relire-plan-memoire 3/3, vis46-films-chat 9/9 |
| Front : 209 fichiers (lots, `ESBUILD_MODULE`) | **1 511 réussis, 0 échec**, 7 `skip` préexistants ; 4 fichiers d'un lot coupé relancés seuls : orbResponseOutcome 3/3, vis16Plaquette 5/5, chiffrageBilanChat 3/3 (58 s), rapportExport 10/10 (61 s) |
| tsc copilot-chat (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** ; même configuration + `lecture-reponses.test.ts` : 0 |
| tsc front ciblé (config temporaire étendant tsconfig.app.json : CartePlanReconnu, extraction, reponsesPlan, blocReponsesPlan, lecturePlanPiece, televersement, CopilotMessage, reponsesPlan.test) | **0 erreur** |
| Copie compacte copilot-chat (`preparer-deploiement.mjs` puis `taille-fonction.mjs --max 4000000`) | 212 fichiers, **3 801 093 o (3,801 Mo)**, code 0 ; aucun module du site ajouté à la copie |
| Non exécutés | ESLint, tsc front complet, SQL de la migration (pas de psql/PGlite fonctionnel), essai dans un vrai navigateur |
Aucun test existant modifié.

## 5. Déploiement (APRÈS le plan n° 7, déjà appliqué) — PowerShell, accord d'Albé
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git switch lecture-reponses-1
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/plans-navigateur/reponsesPlan.test.ts src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts src/spaces/copilot/rendu/rendu.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/lecture-reponses.test.ts supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts
npx tsc -p tsconfig.app.json --noEmit
npx eslint src/spaces/copilot/plans-navigateur src/spaces/copilot/rendu supabase/functions/copilot-chat/agent/lecture-reponses.ts

# 1. Migration (éditeur SQL Supabase, JAMAIS db push) : coller puis exécuter
Get-Content supabase\migrations\20261203141500_lecture_plan_navigateur_depot.sql -Raw | Set-Clipboard
# Vérification (éditeur SQL) — attendu : true
#   select with_check like '%lecture-plan%' from pg_policies where policyname = 'copilot_pj_depot_proprietaire';

# 2. copilot-chat (interrupteur encore éteint : comportement inchangé)
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }

# 3. Essai local du site, interrupteur allumé (Chrome/Edge, planche lourde A0 jointe, puis clic « 2,60 m » sur la carte)
$env:VITE_MPP_LECTURE_REPONSES = 'actif'; npm run dev

# 4. Allumage (ensemble) : secret du chat, puis variable Vercel VITE_MPP_LECTURE_REPONSES=actif (Production) et redéploiement du site
npx supabase secrets set COPILOT_LECTURE_REPONSES=actif --project-ref fwvrqngbafqdaekbdfnm
```
Essai attendu : la ligne « Relecture du plan « … » sur cet appareil avec votre réponse… » puis la progression ; F12 → Réseau :
DELETE puis POST de `….pdf.lecture-plan.json` ; la bulle montre seulement la phrase ; Mimmo répond sans « service moteur »
(sortie d'analyser_plan avec `data.lecture_navigateur`). Avant la migration : le dépôt est refusé (403) et Mimmo l'explique.

## 6. Retour arrière
- Interrupteurs : `npx supabase secrets unset COPILOT_LECTURE_REPONSES --project-ref fwvrqngbafqdaekbdfnm` ; retirer
  `VITE_MPP_LECTURE_REPONSES` dans Vercel et redéployer. Tout redevient comme au plan n° 7.
- Migration : `Get-Content supabase\migrations_rollback\20261203141500_lecture_plan_navigateur_depot_rollback.sql -Raw | Set-Clipboard`, coller, exécuter.
- copilot-chat : redéployer depuis `main` (mêmes commandes, étape 2).
- Branche : `git branch -D lecture-reponses-1` (rien n'est poussé).

## 7. Reste
- Essai dans un vrai navigateur (relecture d'une planche A0, mesure du temps) ; ESLint et tsc front complet sous Windows.
- Réponses écrites en texte libre : non relues sur l'appareil (le chat dit d'utiliser les boutons de la carte).
- Questions sans valeur sûre (échelle, pièces, ouvertures, « Autre ») : non relues (message d'avant).
- Un changement copilot-chat d'un autre agent sur le même `case OUTIL_ANALYSER_PLAN` serait à fusionner à la main.

## Récapitulatif pour Codex
```text
CONTEXTE — Mimmoza (site React/Vite + Edge Supabase Deno, dépôt mimmoza-front-v2). Branche lecture-reponses-1 depuis
mpp-integration-7 (73300112, en production). Rien de poussé, déployé ni appliqué.
BUT — quand l'utilisateur répond aux questions de la carte d'un plan LOURD lu dans son navigateur (CALCULS-NAVIGATEUR-1),
relire le plan dans le navigateur AVEC les réponses, remplacer <chemin>.lecture-plan.json, et passer les réponses
EXACTES au chat par un bloc ```mimmoza-plan-reponses``` {"v":1,"chemin","reponses","lecture":"relue|echec|absente"}.
SITE — plans-navigateur/blocReponsesPlan.ts (interrupteur VITE_MPP_LECTURE_REPONSES=actif, choix→réponse pour q-nombre-
niveaux, q-hsp, q-dalle, q-toit, q-niveau-*, bloc, masquage) ; plans-navigateur/reponsesPlan.ts (fichier gardé dans la
page après lecture réussie, relecture Worker avec réponses cumulées, suppression puis dépôt, message) ; CartePlanReconnu.tsx
(clic → relecture + bouton « Annuler la lecture » ; éteint = message d'avant) ; extraction.ts (bloc masqué dans la bulle) ;
lecturePlanPiece.ts (mémorise le fichier, option `memoriser`).
CHAT — copilot-chat/agent/lecture-reponses.ts, interrupteur COPILOT_LECTURE_REPONSES=actif (éteint : rien ne change) :
bloc relu dans le message REÇU (schéma exact d'analyser_plan, chemin du bucket), réponses passées telles quelles à
analyser_plan si le plan est dans le dossier de l'utilisateur du JWT ; si la lecture du navigateur n'a pas servi alors que
le plan avait été lu sur l'appareil (dépôt présent, storage.list sous RLS) : data.lecture_reponses + phrase honnête.
Aucun appel d'outil en plus (securite-p0-bilan 7/7 inchangé), import-plans-v1 inchangé.
CONSTAT — la RLS de dépôt du bucket REFUSE *.pdf.lecture-plan.json (CALCULS-NAVIGATEUR-1 ne marche donc pas en production) :
migration NON appliquée supabase/migrations/20261203141500_lecture_plan_navigateur_depot.sql (+ retour arrière).
TESTS — serveur 212 fichiers : 1 552 OK, 16 échecs d'environnement connus ; goldens 17/17, 11/11, 11/11 sans
régénération ; front 209 fichiers : 1 511 OK, 0 échec ; nouveaux 7 + 7 (échouent sur l'ancien code) ; tsc copilot-chat 0,
front ciblé 0 ; copilot-chat compact 3,801 Mo.
À FAIRE — journal § 5 : migration (éditeur SQL), deploy copilot-chat --yes, essai local, puis secret + variable Vercel.
```
