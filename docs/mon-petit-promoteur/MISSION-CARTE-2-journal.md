# MISSION-CARTE-2 « Mission à la carte prête à allumer » — journal

Date : 03/12/2026. Branche `mission-carte-2` (base `mpp-integration-5` c1f5803f), clone VM `$HOME/work/front-mission`.
Rien poussé, rien déployé, aucune migration appliquée ni écrite, aucune écriture en base, aucun appel au modèle ni à
Supabase, aucun paquet installé. Interrupteur `COPILOT_MISSION_CARTE` : **toujours éteint en production**.

Lectures : `CONFIG-1-journal.md`, `MC-0-jetons-journal.md` (MC-0 et MC-0b), `INTEGRATION-4/5-journal.md`,
`PLAN-MISE-EN-PRODUCTION-5.md`, migrations `20261201120000_mc0_catalogue_facturation.sql`, `20261201140000_mc0b_solde_unique.sql`,
`20261030_agent_autonome.sql` (agent_missions, `agent_mission_prendre/reserver/valider_devis`), code et tests de
`_shared/mission-carte/`, `copilot-chat/agent/mission-carte.ts`, `agent/mission.ts`, journaux et code des branches
`dossier-banque-1` et `brochure-2` (lecture seule).
NON lus (absents du dépôt, et aucun outil Projects dans cet agent) : `MISSION-A-LA-CARTE.md`,
`MON-PETIT-PROMOTEUR-cahier-des-charges.md`, `MON-PETIT-PROMOTEUR-decisions-a-prendre.md`. L'audit s'appuie donc sur
les journaux du dépôt (qui citent ces documents) et sur le code.

## 1. Audit (avant ce lot)

Constat général : le parcours CONFIG-1 fonctionnait de bout en bout **en simulation seulement** — exécutants fictifs,
port de facturation en mémoire, solde fictif de 2 000 jetons. Allumer l'interrupteur en production aurait montré des
résultats « DONNÉES FICTIVES » et n'aurait rien débité.

### 1.1 Facturation et parcours

| Point | Avant | Après |
|---|---|---|
| Devis exact (catalogue 2026-12-a, empreinte 0a393c07) | OK (calcul du code, revérifié en SQL par `mission_carte_enregistrer_devis`) | inchangé |
| Validation explicite lue dans le message (jamais dans les paramètres du modèle) | OK | inchangé ; porte aussi l'adresse du configurateur (facultative, sans effet sur le devis) |
| Solde affiché | **fictif (2 000)** | lu dans `credit_accounts` (seul solde qui fait foi) |
| Réservation / débit / remboursement | **port en mémoire** ; RPC MC-0 non branchées | `PortFacturationSupabase` : une étape = une RPC MC-0 (§ 2.1) |
| Règle d'Albé (pas de remboursement après résultat vu) | testée en mémoire | `mission_module_marquer_visible` appelé AVANT l'émission ; testé sur le port réel |
| Rejeu d'une validation (double clic, nouvelle tentative réseau) | **aurait relancé et re-débité** (rien n'était mémorisé) | idempotence par l'identifiant du configurateur (`criteres.cle_mission`) : refus, aucun second débit |
| Seconde mission active | — | refus lisible (index unique `agent_missions_carte_active_uidx`), mission close sans débit |
| **Tick des missions longues** (`agent_mission_prendre`, chaque minute) | **prenait TOUTE mission en_attente / en_cours, quel que soit son type** : il aurait fait tourner le moteur LLM sur une mission à la carte en cours d'exécution dans le chat (débits refusés par D-MC8, clôture en échec) | une mission à la carte n'est JAMAIS exécutée par le tick ; bail de 15 min posé à la confirmation ; prise après expiration = abandonnée → `mission_carte_cloturer` (non démarrés remboursés, déjà montrés dus, reste rendu) |
| Durée (fonction Edge ≈ 150 s) | aucune garde | délai par module 40 s (panne = remboursé si rien montré) et échéance de 95 s (aucun module ne démarre après ; remboursé à la clôture) |
| Modules dont le service n'est pas branché | proposés quand même | pré-vol : « impossible ici » au configurateur ET dans le devis validé (même calcul des deux côtés) |
| Erreurs serveur | — | traduites en français, sans nom de table ni de fonction |

### 1.2 Module par module

| Module | Avant (CONFIG-1) | Après (MISSION-CARTE-2) | Moteur réel branché |
|---|---|---|---|
| M01 Identification foncière (9 €) | fictif | **réel** : IDU vérifié (forme de `pointVerifie`), contenance, avertissement de la source ; sans parcelle → remboursé | `get_parcelle_depuis_adresse` (BAN + API Carto cadastre) |
| M02 Lecture du plan | bientôt | bientôt (inchangé) | — |
| M03 Urbanisme et PLU (19 €) | fictif | **réel** : bloc « contraintes réglementaires » (URBA-1/2/3) revalidé par le contrat, mention professionnel, jamais « conforme » ; exige `COPILOT_SYNTHESE_URBANISME=actif` (sinon impossible) | `synthese_urbanisme` |
| M04 Risques (5 €) | fictif | **réel** : catégories et faits Géorisques au point cadastral vérifié ; réponse vide → remboursé ; exige `COPILOT_FN_RISKS` | `get_risks_georisques` |
| M05 Étude de marché (29 €) | fictif | **réel** : bloc « étude de marché » DVF (MARCHE-1/2) ; aucune étude → remboursé ; exige `COPILOT_FN_DVF` | `get_dvf_comparables` |
| M06 Programme et faisabilité (49 €) | fictif (arithmétique sur hypothèses inventées) | **réel** : SDP brute de l'enveloppe constructible de M03 (seulement si emprise ET hauteur lues ; points non calculés listés) → SHAB → logements par le moteur unique (ratios documentés [H]) ; sans enveloppe → remboursé | enveloppe URBA + `entreesDepuisProgramme` (BILAN-2) |
| M07–M12b, M13b, M14–M16, M19 | bientôt | bientôt (inchangé) | — |
| M13 Bilan promoteur (39 €) | fictif (foncier inventé) | **réel, bilan À REBOURS** : charge foncière admissible à la marge cible (défaut 18 % [H]) par le moteur unique (`chargeFonciereMaximale`), prix = médiane DVF des appartements **neufs** de M05 ; jamais l'ancien à la place du neuf (sinon remboursé) ; hypothèses et défauts du moteur affichés avec leur source | `_shared/finance/bilan` (moteur, inversion, programme) |
| M17 Dossier banque | bientôt ; aucun point d'entrée | bientôt ; point d'extension `extensions` + type de livrable `dossier_banque` (§ 6) | branche `dossier-banque-1` (non fusionnée) |
| M18 Brochure | bientôt ; aucun point d'entrée | bientôt ; point d'extension + type de livrable `brochure` (§ 6) | branche `brochure-2` (non fusionnée) |
| Images (M14), BIM/chiffrage (M09, M12a/b), variantes | bientôt | bientôt (inchangé : aucun exécutant réel ce jour) | — |

Packs : Express (M01 + M03 + M04, 290 jetons) et Faisabilité (6 modules, 1 190 jetons) sont désormais **entièrement
réels** ; Dossier banque et Commercialisation restent « bientôt » (grille).

## 2. Corrections et ajouts (par ordre d'impact)

### 2.1 Port de facturation réel — NOUVEAU `supabase/functions/_shared/mission-carte/port-supabase.ts`
`reserver` : lecture d'idempotence (`agent_missions` par `criteres->>cle_mission`) → INSERT `agent_missions`
(`type mission_carte`, statut `devis`) → `mission_carte_enregistrer_devis` (prix revérifiés par la base) → UPDATE
`devis → en_attente` + bail 15 min (l'INSERT efface le bail : `_agent_missions_proteger`) → `agent_mission_reserver`
(`copilot_reserve_credits` sur `credit_accounts`) → relecture des lignes. `demarrer` / `marquerVisible` / `terminer` /
`cloturer` : `mission_module_demarrer` / `mission_module_marquer_visible` / `mission_module_terminer` (artefacts en
UUID stables, SHA-256 de « mission:module:référence ») / `mission_carte_cloturer`, puis relecture (la cascade est faite
par la base). Aucun montant calculé dans le port ; les totaux de clôture sont relus en base. `lireSoldeJetons` lit
`credit_accounts.current_credits`.

### 2.2 Exécutants réels — NOUVEAU `supabase/functions/copilot-chat/agent/mission-carte-reels.ts`
Voir § 1.2. Chaque outil est appelé par `executeTool` d'index.ts (registre, coûts) avec QUATRE arguments (outil, entrée,
contexte du tour, identité JWT) ; le type interdit un 5e argument (identité de mission, SÉCURITÉ P0). Les outils
suivants reçoivent l'IDU vérifié de M01, jamais des coordonnées écrites par le modèle. `modulesImpossiblesServeur`
(pré-vol) ; `dependancesReelles` (assemblage, pour garder index.ts minimal) ; `EXTENSIONS_ATTENDUES`.

### 2.3 Outil en mode réel — `copilot-chat/agent/mission-carte.ts`
`deps.reel` (fourni par index.ts quand l'interrupteur est allumé) : identité exigée ; « proposer » exige l'adresse, lit
le solde réel, applique le pré-vol, plus aucune marque « fictif » ; « valider » exige l'adresse portée par la
validation, recalcule le devis avec le même pré-vol, exécute avec délai et échéance, rend les blocs sans « SIMULATION ».
Sans `deps.reel` : simulation de CONFIG-1 inchangée (tests et démonstration).

### 2.4 Tick des missions longues — `agent/mission.ts`, `agent/depot.ts`, `agent/types.ts`
AVANT
```ts
  await Promise.all(missions.map(async (m) => {
    try {
      if (STATUTS_FINAUX.includes(m.statut)) {
```
APRÈS
```ts
  await Promise.all(missions.map(async (m) => {
    try {
      // MISSION-CARTE-2 : une mission à la carte n'est JAMAIS exécutée par ce moteur (…). Prise ici = bail expiré = abandonnée
      if ((m.type as string) === 'mission_carte') {
        if (depot.cloturerMissionCarte) {
          await depot.cloturerMissionCarte(m.id);
          bilan.reglees.push(m.id);
        } else {
          await depot.libererBail(m.id, worker);
        }
        return;
      }
      if (STATUTS_FINAUX.includes(m.statut)) {
```
`types.ts` : AJOUT de la méthode facultative `cloturerMissionCarte?(id)` à `DepotMission`.
`depot.ts` AVANT `    async prolongerBail(id, worker, bailS) {` APRÈS
```ts
    async cloturerMissionCarte(id) {
      // MISSION-CARTE-2 : idempotente ; règle aussi la réservation (agent_mission_regler).
      const { error } = await db.rpc('mission_carte_cloturer', { p_mission_id: id, p_rapport: null });
      if (error) throw erreur('mission_carte_cloturer', error);
    },

    async prolongerBail(id, worker, bailS) {
```

### 2.5 `copilot-chat/index.ts` (2 lignes de code changées, toujours derrière l'interrupteur)
AVANT
```ts
import { missionCarteActive } from '../_shared/mission-carte/configurateur.ts';
```
APRÈS
```ts
import { missionCarteActive } from '../_shared/mission-carte/configurateur.ts';
// MISSION-CARTE-2 : mode réel de la mission à la carte (solde credit_accounts, RPC MC-0, moteurs existants), même interrupteur.
import { dependancesReelles } from './agent/mission-carte-reels.ts';
```
AVANT
```ts
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(input, ctx as unknown as Record<string, unknown>) as ToolResult;
```
APRÈS
```ts
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(input, ctx as unknown as Record<string, unknown>, dependancesReelles({
    // MISSION-CARTE-2 : identité = JWT vérifié ; facturation = client service_role (RPC MC-0) ; modules = outils EXISTANTS
    // appelés par executeTool (registre, coûts, même identité) ; pré-vol = services branchés sur ce serveur.
    userId: auth?.userId ?? null, admin: getAdmin, executer: executeTool, auth, ctx,
    services: { urbanisme: urbanismeActif((k) => Deno.env.get(k)), risques: Boolean(INTERNAL_FUNCTIONS.risks), dvf: Boolean(INTERNAL_FUNCTIONS.dvf) },
  })) as ToolResult;
```
Transparence : une première version appelait `executeTool(n, i, ctx, auth)` dans index.ts ; le test EXISTANT
`securite-p0-bilan.test.ts` (« 3 appels de executeTool dans index.ts ») a échoué. Le test n'a PAS été modifié : la
référence `executeTool` est passée à `dependancesReelles`, dont le type n'accepte que 4 arguments (jamais l'identité de
mission) ; un test nouveau vérifie qu'aucun 5e argument n'est passé et que l'identité est celle du JWT.

### 2.6 `_shared/mission-carte/execution.ts` — délai et échéance (facultatifs, sans effet sur CONFIG-1)
AVANT
```ts
  readonly port: PortFacturationMission;
  readonly maintenant: number;
}
```
APRÈS
```ts
  readonly port: PortFacturationMission;
  readonly maintenant: number;
  readonly delaiModuleMs?: number;
  readonly echeance?: number;
  readonly horloge?: () => number;
}
/** Délai dépassé d'un module : une panne comme une autre (aucun débit si rien n'a été montré). */
function avecDelai<T>(promesse: Promise<T>, ms: number | undefined, code: CodeModule): Promise<T> { … }
```
Boucle : avant chaque module, `if (p.echeance !== undefined && horloge() >= p.echeance)` → « non démarré (temps de la
mission écoulé) » ; l'appel de l'exécutant est enveloppé par `avecDelai(…, p.delaiModuleMs, code)`.

### 2.7 Adresse portée par la validation — `configurateur.ts` et `ConfigurateurMission.tsx`
`ValidationMission` + `adresse?` ; `actionValidation` ajoute `contexte.adresse` seulement si présente ; `lireValidation`
la relit (nettoyée, ≤ 200 caractères). Front, AVANT
```tsx
      versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue,
    }, ctx.projetId));
```
APRÈS
```tsx
      versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue,
      // MISSION-CARTE-2 : l'adresse du configurateur accompagne la validation (elle ne change jamais le devis).
      ...(bloc.adresse ? { adresse: bloc.adresse } : {}),
    }, ctx.projetId));
```
Sans le site mis à jour, une validation arrive sans adresse : refus propre, rien n'est débité.

### 2.8 `recapitulatif.ts`
AVANT `const TYPE_LIVRABLE … = { M05: 'etude_marche', M06: 'faisabilite', M13: 'bilan' };`
APRÈS `… = { M05: 'etude_marche', M06: 'faisabilite', M13: 'bilan', M17: 'dossier_banque', M18: 'brochure' };`

## 3. Tests exacts (VM, Node 22, adaptateur `deno-node.mjs` ; aucune commande coupée comptée)

`$S=./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; `node --experimental-transform-types --no-warnings --import $S --test <f>`

| Suite | Résultat |
|---|---|
| NOUVEAU `_shared/mission-carte/port-supabase.test.ts` (faux client Supabase `__outils__/baseFictive.ts`) | **10/10** |
| NOUVEAU `copilot-chat/agent/mission-carte-reel.test.ts` (moteurs réels sur jeux FICTIFS URBA et DVF, outil en mode réel de bout en bout) | **8/8** |
| NOUVEAU `copilot-chat/agent/mission-carte-tick.test.ts` | **2/2** |
| `mission-carte/configurateur` / `execution` / `agent/mission-carte` / `mission-carte-interrupteur` (inchangés) | 7/7 / 8/8 / 5/5 / 3/3 |
| Golden `registre-golden` / `urbanisme-golden` SANS régénération (`MAJ_GOLDEN` jamais posé) | **17/17 / 11/11** |
| Golden `mission-carte-golden` (non régénéré : la définition de l'outil n'a pas changé) | **11/11** |
| `agent/mission.test` / `securite-p0-bilan` / `billing/mission` / `catalogue-table` / `blocs` / `reponse-blocs` / `urbanisme` / `bilan/programme` | 48/48 / 7/7 / 21/21 / 10/10 / 12/12 / 7/7 / 5/5 / 14/14 |
| Front (`ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test`) `rendu/configurateur` + `rendu` + `integration2` | **31/31** |
| Suite serveur complète (200 fichiers, un par un, 25 s max chacun) | **1 486 réussis, 16 échecs**, tous dans des fichiers déjà en échec à l'intégration 5 (PGlite ×11, `extractionPdf`, `agent-action-envoyer-v1/logique`, `interior-architect-v1` ×4 hors délai) ; **aucun fichier nouvellement en échec** |
| tsc `__outils__/tsc/tsconfig.index.json` (index.ts et tout son graphe) | **0 erreur** |
| tsc même configuration + les 3 tests nouveaux et `baseFictive.ts` | **0 erreur** |

Non lancés : ESLint (l'appel a dépassé 180 s dans la VM, résultat non compté), tsc du front `tsconfig.app.json`
(≈ 170 s, au-delà du budget d'un appel), `deno test` réel (Deno absent), essai réel (interdit ici).
Aucun test existant modifié.

## 4. Taille de copilot-chat
`node scripts/preparer-deploiement.mjs copilot-chat` puis `node scripts/taille-fonction.mjs copilot-chat --max 4000000` :
**210 fichiers, 3 781 196 octets = 3,781 Mo** (avant : 3,745 Mo annoncés ; plafond Mimmoza 4 000 000), rc 0.

## 5. Allumer `COPILOT_MISSION_CARTE` en production — prérequis et commandes (PowerShell)

Prérequis, dans l'ordre (aucun n'est fait par ce lot) :
1. **Migrations MC-0 et MC-0b appliquées** (`20261201120000_mc0_catalogue_facturation.sql`,
   `20261201140000_mc0b_solde_unique.sql`) : sans elles, la mission répond « pas encore ouverte, rien n'est débité ».
2. **copilot-chat déployé** depuis cette branche (fusionnée dans l'intégration).
3. **Site** déployé avec `ConfigurateurMission.tsx` de cette branche (l'adresse voyage avec la validation).
4. Secrets : `COPILOT_SYNTHESE_URBANISME=actif` (sinon PLU, programme et bilan sont « impossibles ici »),
   `COPILOT_FN_RISKS` et `COPILOT_FN_DVF` posés (sinon M04 / M05 impossibles), fonctions `risques-v1` et
   `dvf-comparables-v1` redéployées (plan de mise en production 5, étape 1.1).

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch . mission-carte-2
git log --oneline -3 mission-carte-2
# 0. Vérifier les migrations en attente AVANT de pousser (db push applique TOUTES les migrations en attente)
# (si une commande refuse --project-ref : npx supabase link --project-ref fwvrqngbafqdaekbdfnm, puis --linked)
npx supabase migration list --linked
npx supabase db push --linked
# 1. copilot-chat (copie compacte)
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm
# 2. Secrets requis
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets set COPILOT_SYNTHESE_URBANISME=actif --project-ref fwvrqngbafqdaekbdfnm
# 3. Allumer (en dernier)
npx supabase secrets set COPILOT_MISSION_CARTE=actif --project-ref fwvrqngbafqdaekbdfnm
# Retour arrière immédiat
npx supabase secrets unset COPILOT_MISSION_CARTE --project-ref fwvrqngbafqdaekbdfnm
```

Essai réel à faire (compte de test, solde ≥ 290 jetons, attribué par l'écran admin avec motif) :
1. Dans le chat : « Je voudrais le pack express pour <adresse réelle, numéro + voie + commune> ».
2. Le configurateur s'affiche avec le VRAI solde ; choisir « Pack express » (290 jetons), Valider, Confirmer.
3. Attendu : avancement, parcelle, contraintes réglementaires, risques, récapitulatif « Débité : 290 jetons ».
4. Contrôles SQL (lecture seule, éditeur SQL) :
```sql
select id, statut, jetons_reserves, jetons_consommes, jetons_perte_absorbee, regle_le, criteres
  from public.agent_missions where type = 'mission_carte' order by cree_le desc limit 3;
select module_code, statut, prix_jetons, jetons_debites, jetons_rembourses, resultat_visible_le, raison
  from public.agent_mission_modules where mission_id = '<id ci-dessus>' order by ordre;
select type, amount, created_at from public.credit_transactions where user_id = '<compte de test>' order by created_at desc limit 5;
```
5. Rejouer le même message de validation (recharger la page, renvoyer) : refus « déjà été lancée », aucun débit.
6. Puis le pack Faisabilité (1 190 jetons) sur une adresse en zone urbaine dense (ventes de neuf attendues) ; mesurer la
   durée totale du tour (échéance 95 s) et vérifier que le registre (`COPILOT_REGISTRE_VALIDATION`) n'empêche aucun des
   outils appelés par la mission.

## 6. Dossier banque (M17) et brochure (M18) : branchement prévu
Les branches `dossier-banque-1` (b2e14248) et `brochure-2` (718a37b9) génèrent les documents DANS LE NAVIGATEUR à partir
des blocs déjà présents dans la conversation (`donneesProjet.ts` : bloc `contraintes_reglementaires`, bloc
`etude_marche`, bilan, images). La mission réelle émet précisément ces blocs (M03, M05, M13) dans la sortie de l'outil :
une fois ces branches fusionnées, le dossier banque et la brochure se génèrent depuis une mission livrée, sans rien
changer ici. Pour en faire des MODULES facturés :
1. exécutant serveur (même signature `Executeur`) passé par `dependancesReelles({ …, extensions: { M17, M18 } })` :
   il vérifie que les données exigées sont livrées dans la mission, émet un bloc `grille_livrables` (type
   `dossier_banque` / `brochure`, déjà au contrat et dans `recapitulatif.ts`) dont le bouton lance
   `exporterDossierProjet` côté site ; artefact = identifiant du document ; un module branché n'est jamais remplacé ;
2. **décision d'Albé** : nouvelle version de grille (ex. `2026-12-b`, nouvelle migration + empreinte) qui passe M17 /
   M18 en « disponible » ET revoit leurs dépendances obligatoires (M17 exige M13b « bientôt » ; M18 exige M14
   « bientôt ») — sans quoi ils restent non cochables. Aucun prix n'a été modifié par ce lot.

## 7. Ce qui reste
- Appliquer MC-0 / MC-0b et faire l'essai réel (§ 5) ; rien n'a été exécuté contre la base réelle.
- Durée : la mission s'exécute dans le tour du chat ; au-delà de 95 s, les modules restants sont remboursés. Pour des
  modules longs (images, BIM, plans), il faudra une exécution en tâche de fond (file, reprise) : non fait.
- M13 sans vente de neuf dans l'étude DVF : remboursé. Option à décider : prix de vente saisi par l'utilisateur dans le
  configurateur (substitut « saisie » prévu au catalogue).
- Statut `validee` du bloc configurateur non persisté (un rejeu est refusé par le serveur, mais le bloc relu reste
  cochable).
- `MISSION-A-LA-CARTE.md` et les documents du Projet claude.ai n'étaient pas lisibles ici : à confronter.
- ESLint et tsc du front à relancer sous Windows (§ 3).

## 8. Récapitulatif pour Codex
```
MISSION-CARTE-2 — mission à la carte prête à allumer (Mimmoza, dépôt mimmoza-front-v2, branche mission-carte-2,
base mpp-integration-5 c1f5803f). Rien poussé, rien déployé, aucune migration appliquée. Interrupteur
COPILOT_MISSION_CARTE (seule valeur « actif ») toujours éteint en production.
Avant : parcours CONFIG-1 complet mais SIMULÉ (exécutants fictifs, port en mémoire, solde fictif 2000).
Ajouts :
- supabase/functions/_shared/mission-carte/port-supabase.ts : PortFacturationSupabase = RPC MC-0 (idempotence par
  criteres.cle_mission ; INSERT agent_missions type mission_carte ; mission_carte_enregistrer_devis ; devis→en_attente
  + bail 15 min ; agent_mission_reserver ; mission_module_demarrer / marquer_visible / terminer ; mission_carte_cloturer),
  lireSoldeJetons (credit_accounts), uuidArtefact, raisonLisible (erreurs en français).
- supabase/functions/copilot-chat/agent/mission-carte-reels.ts : exécutants réels M01 get_parcelle_depuis_adresse,
  M03 synthese_urbanisme, M04 get_risks_georisques, M05 get_dvf_comparables, M06 enveloppe URBA + entreesDepuisProgramme,
  M13 bilan à rebours (chargeFonciereMaximale, prix médian DVF du NEUF seulement) ; pré-vol modulesImpossiblesServeur ;
  dependancesReelles (executeTool passé en référence, 4 arguments, identité JWT) ; extensions pour M17/M18.
- agent/mission-carte.ts : deps.reel (identité, adresse exigées, solde réel, délai module 40 s, échéance 95 s) ;
  sans deps.reel = simulation CONFIG-1 inchangée.
- agent/mission.ts : le tick ne fait jamais tourner le moteur LLM sur une mission_carte ; prise après bail expiré =>
  depot.cloturerMissionCarte (RPC mission_carte_cloturer). types.ts / depot.ts : méthode facultative.
- execution.ts : delaiModuleMs, echeance, horloge (facultatifs). configurateur.ts + ConfigurateurMission.tsx :
  l'adresse voyage avec la validation. recapitulatif.ts : types de livrable M17/M18. index.ts : 2 lignes de code.
Tests : nouveaux port-supabase 10/10, mission-carte-reel 8/8, mission-carte-tick 2/2 ; existants inchangés et verts ;
golden registre 17/17 et urbanisme 11/11 sans régénération, mission-carte 11/11 non régénéré ; suite serveur
1486 ok / 16 échecs anciens, aucun nouveau ; tsc index 0 ; front 31/31. Taille copilot-chat 3,781 Mo (< 4 Mo).
Pour allumer : appliquer migrations MC-0 et MC-0b, déployer copilot-chat et le site, COPILOT_SYNTHESE_URBANISME=actif,
COPILOT_FN_RISKS et COPILOT_FN_DVF posés, puis COPILOT_MISSION_CARTE=actif ; essai réel pack express puis faisabilité.
Reste : essai réel, exécution longue en tâche de fond, M13 avec prix saisi, statut validee persistant, M17/M18
(nouvelle grille + exécutants des branches dossier-banque-1 / brochure-2), ESLint et tsc front sous Windows.
```
