# CONFIG-1 « Configurateur de mission à la carte dans le chat » — journal

Date : nuit du 01 au 02/12/2026. Lot validé par Albé, prévu avant le gel du périmètre. **Éteint par défaut**, derrière
l'interrupteur `COPILOT_MISSION_CARTE` (seule valeur qui l'allume : `actif`).
Rien poussé, rien déployé, aucune migration appliquée, aucune écriture en base, aucun appel au modèle, aucun paquet
installé, pas de computer-use.

| Dépôt | Worktree | Branche | Base |
|---|---|---|---|
| Site `mimmoza-front-v2` | `C:\Users\maigr\Dev\mimmoza-front-v2-config` | `configurateur-mission` | `mpp-integration-3` 98000b4b |

## 0. Fil de l'eau (UTC)

- 22:52 Lectures : `MISSION-A-LA-CARTE.md` (§ 1.5-1.9, 2.2, 3, 4.2-4.3, 5, 8), `INTEGRATION-3-journal.md`, code de
  `_shared/billing/{catalogue,mission}.ts`, `_shared/conversation/blocs.ts`, rendu `RegistreBlocs` / `RenduRiche`,
  migration MC-0 (`agent_mission_modules`, RPC `mission_module_*`), interrupteurs et golden de `copilot-chat`.
  Le projet claude.ai « Mimmoza » (doc `MON-PETIT-PROMOTEUR-refonte-interface-chat.md`) n'est pas joignable depuis cet
  agent (aucun outil Projects) : repli sur `COORDINATION-UI.md` et § 5.6 de `MISSION-A-LA-CARTE.md`.
- 23:10 Branche `configurateur-mission` créée sur 98000b4b ; `git worktree add --no-checkout` ; `.git` réécrit en
  chemin relatif ; index construit hors montage (`/tmp/cfgw`), `checkout-index` par lots de 300. Un premier appel a été
  coupé par l'outil (143 s) mais a continué en arrière-plan : les lots suivants ont refusé d'écraser (« unable to
  unlink », suppression interdite). Contrôle du CONTENU de tout le worktree (SHA-1 de chaque fichier contre l'index) :
  **3 409 / 3 409, 0 écart**. Index recopié dans `.git\worktrees\mimmoza-front-v2-config\index`.
- 23:27 `node_modules` : lien de la VM créé puis renommé `node_modules.lien-vm` (la VM ne sait pas créer une jonction
  Windows : commande PowerShell au § 7) ; `.env.local` copié depuis `-integ3` (ignoré par git).
- 23:30 INCIDENT disque de la VM : un `git clone --no-checkout` suivi d'un `checkout` de branche (sans sparse) a rempli
  `/` (0 octet libre). La suppression ayant été refusée, le dossier `public` du clone a été DÉPLACÉ (pas supprimé) vers
  `$HOME/_a_supprimer_config1/public` (disque `/sessions`) : `/` revenu à 243 Mo libres. Rien d'autre touché.
  Note : `/tmp/site` est utilisé cette nuit par QUALITE-1 (HEAD `qualite-1`) : NON touché. Mon clone de travail :
  `/tmp/cfg` (objets partagés), fichiers de 98000b4b extraits par chemins (functions, migrations, src, evals, scripts).
- 23:35-00:20 Code (clone `/tmp/cfg`) : contrat du bloc `configurateur_mission` (+ action `valider_mission`, objet
  `mission`) ; modules purs `_shared/mission-carte/{configurateur,execution,simulation,recapitulatif}.ts` ; outil
  `copilot-chat/agent/mission-carte.ts` ; registre (`META_INTERRUPTEURS`) ; 7 lignes de code dans `index.ts` ; composant
  `ConfigurateurMission.tsx` + `configurateur.css` ; registre fermé du rendu ; démonstration (données fictives).
- 00:20-00:35 Tests nouveaux, verts : configurateur 7/7, exécution 8/8, outil + bout en bout 5/5, interrupteur 3/3,
  golden ALLUMÉ 11/11 (références `__golden__/mission-carte/` créées avec MAJ_GOLDEN=1 sur CE fichier seulement ; le
  golden éteint n'a pas été régénéré). 1er passage : 2 échecs de MES tests (motif trop large sur le texte du résumé ;
  séparateur de milliers dépendant de l'ICU de Node) corrigés, puis 1 échec de mon test golden (comparaison d'objets
  avec `undefined`) corrigé par un aller-retour JSON.
- `_shared/conversation/blocs.test.ts` : test existant MODIFIÉ (règle changée : 14 types au lieu de 13), voir § 6.
- 23:35-00:20 Code écrit dans le clone `/tmp/cfg`, tests nouveaux verts.
- ≈ 00:13 INCIDENT : la VM a redémarré (« workspace still downloading »), `/tmp` VIDÉ (perte de `/tmp/cfg`, et des
  `/tmp/site`, `/tmp/run` des autres lots). Tout le code a été RÉÉCRIT, cette fois directement dans le worktree Windows
  (persistant) ; `/tmp/cfg` n'est plus qu'une COPIE de lancement des tests (tar depuis le worktree).
- Reprise : patchs appliqués au worktree (`blocs.ts`, `index.ts`, `meta-copilot.ts`, `mod.ts`, `reponse-blocs.ts`,
  rendu), modules et tests recréés. Tests nouveaux : configurateur 7/7, exécution 8/8, outil + bout en bout 5/5,
  interrupteur 3/3, golden ALLUMÉ 11/11 (références `__golden__/mission-carte/` créées par MAJ_GOLDEN=1 sur CE seul
  fichier), front `configurateur.test.ts` 6/6 (1er passage : 2 motifs de MON test trop étroits, corrigés).
- Non-régression (copie `/tmp/cfg`, interrupteur absent de l'environnement) : golden ÉTEINT 17/17 SANS régénération,
  registre-integration 4/4, registre 9/9, sécurité P0 7/7, appelant 7/7, coûts 5/5 + 1/1, BIM-17 12/12, interrupteur
  BIM-17 2/2, orch-bim17 7/7, projet-contexte 8/8, reponse-blocs 7/7, blocs 12/12 (test modifié), orch2-correctifs 7/7,
  fournisseurIA-orch2 4/4, agent/mission 48/48, MC-0 billing/mission 21/21, catalogue-table 10/10,
  integration3-facturation 3/3, front rendu 19/19, integration2 6/6. (couts-m7 et catalogue-table ont d'abord échoué
  par fichiers absents de la COPIE — migrations, `scripts/mc0_devis` — puis 1/1 et 10/10 une fois copiés.)
- Suite Deno complète (adaptateur `deno-node.mjs`, 136 fichiers, script `$HOME/c1/lancer.sh`, AUCUN fichier coupé) :
  **1 152 réussis, 13 échecs = les 13 anciens** (PGlite ×11 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19
  -sql, vis32, conception-c9 n° 18 ; `extractionPdf` ; `snapshot` n° 5). 14e échec au 1er passage : `import-plans.test`
  (fichier `docs/copies-studio/EMPREINTES.json` absent de la COPIE) → 3/3 une fois copié.
- tsc (copie VM, config `/tmp/cfg/_tsc`) : serveur (nouveaux fichiers + modifiés, hors tests qui importent index.ts) → 4 erreurs,
  les 4 ANCIENNES de `blocs.test.ts` (TS2352, identiques sur 98000b4b) ; tests qui importent index.ts → 0 erreur dans mes
  fichiers ; `copilot-chat/index.ts` AVANT (98000b4b) / APRÈS : 54 / 54, **liste identique** ; front
  `tsc -p tsconfig.app.json --noEmit` : **rc 0** (168 s, non coupé).
- ESLint (config du dépôt) : 12 fichiers nouveaux → 0 problème ; 9 fichiers modifiés → 0, sauf `index.ts` 168 = 168
  (AVANT sur 98000b4b : 168, mêmes messages).
- Base `fwvrqngbafqdaekbdfnm`, LECTURE SEULE (`list_tables`) : `agent_mission_modules`, `billing_catalogue(_versions)`
  ABSENTES (migration MC-0 toujours non appliquée), `agent_missions`, `credit_accounts`, `copilot_reservations`,
  `job_evenements` présentes. Aucune migration nouvelle : ce lot n'écrit rien en base (port en mémoire). Avis Supabase
  remonté : `public.spatial_ref_sys` sans RLS (connu, décision d'Albé, non traité).

## 1. Ce qui est livré

| Fichier | Rôle |
|---|---|
| `supabase/functions/_shared/conversation/blocs.ts` | contrat : bloc `configurateur_mission` (14e type, SANS prix), action `valider_mission`, objet `mission` |
| `supabase/functions/_shared/mission-carte/configurateur.ts` | interrupteur, cases et dépendances, devis par le code, bloc, validation explicite (message ↔ serveur) |
| `supabase/functions/_shared/mission-carte/execution.ts` | moteur module par module + port de facturation (miroir des RPC MC-0) + port en mémoire |
| `supabase/functions/_shared/mission-carte/simulation.ts` | exécutants FICTIFS du pack Faisabilité (bilan calculé par `calculateChatBilan`) |
| `supabase/functions/_shared/mission-carte/recapitulatif.ts` | blocs du chat : avancement, résultats, livrables, récapitulatif débits / remboursements |
| `supabase/functions/copilot-chat/agent/mission-carte.ts` | outil `mission_carte` (`proposer` / `devis` / `valider`), pertinence du tour, consigne |
| `supabase/functions/_shared/registre/{meta-copilot,mod}.ts` | `META_INTERRUPTEURS` (hors META_COPILOT), version suffixée seulement si l'outil est présent |
| `supabase/functions/copilot-chat/agent/reponse-blocs.ts` | consigne d'action `valider_mission` (ne dépend d'aucun projet) |
| `supabase/functions/copilot-chat/index.ts` | 7 lignes de code, toutes derrière l'interrupteur |
| `src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx` + `configurateur.css` | composant du chat (clavier, `--mpp-*`, mobile) |
| `src/spaces/copilot/rendu/{RegistreBlocs.tsx,registreTypes.ts,demo/donneesSynthetiques.ts}` | registre fermé + démonstration fictive |

Interdits respectés : aucun écran, aucune route ; aucun prix inventé (tous lus dans `_shared/billing/catalogue.ts`,
grille `2026-12-a`, empreinte `0a393c07`) ; `TIER_RATES` et `featureBilling` NON touchés.

## 2. Blocs AVANT → APRÈS

### 2.1 `supabase/functions/copilot-chat/index.ts`
AVANT
```ts
import { lireAction } from '../_shared/conversation/blocs.ts';
```
APRÈS
```ts
import { lireAction } from '../_shared/conversation/blocs.ts';
// CONFIG-1 : mission à la carte dans le chat, derrière COPILOT_MISSION_CARTE=actif (éteint : TOOLS, golden et registre inchangés).
import { actionMissionDuMessage, consigneMissionCarte, executerOutilMissionCarte, missionCartePertinente, OUTIL_MISSION_CARTE, outilsMissionCarte } from './agent/mission-carte.ts';
import { missionCarteActive } from '../_shared/mission-carte/configurateur.ts';
```
AVANT
```ts
  ...OUTILS_BIM17,
];
```
APRÈS
```ts
  ...OUTILS_BIM17,
  // CONFIG-1 : mission à la carte — AUCUN outil ajouté quand COPILOT_MISSION_CARTE n'est pas « actif ».
  ...outilsMissionCarte((k) => Deno.env.get(k)),
];
```
AVANT (`executeToolBrut`)
```ts
): Promise<ToolResult> {
  switch (name) {
```
APRÈS
```ts
): Promise<ToolResult> {
  // CONFIG-1 (interrupteur COPILOT_MISSION_CARTE) : configurateur, devis recalculé, validation explicite lue dans le message.
  if (name === OUTIL_MISSION_CARTE && missionCarteActive((k) => Deno.env.get(k))) return await executerOutilMissionCarte(input, ctx as unknown as Record<string, unknown>) as ToolResult;
  switch (name) {
```
AVANT (`runOrchestrator`)
```ts
  if (consigneStyle) system = `${system}\n\n${consigneStyle}`;
  const selectedNames = new Set([
```
APRÈS
```ts
  if (consigneStyle) system = `${system}\n\n${consigneStyle}`;
  // CONFIG-1 : validation explicite du configurateur dans ce message → consigne d'appel de mission_carte (interrupteur).
  const consigneMission = consigneMissionCarte(((ctx as unknown as Record<string, unknown>).mission_carte_action ?? null) as Parameters<typeof consigneMissionCarte>[0]);
  if (consigneMission) system = `${system}\n\n${consigneMission}`;
  const selectedNames = new Set([
```
AVANT
```ts
    ...(bimAuTour ? [OUTIL_BIM_TRAVAUX] : []),
```
APRÈS
```ts
    ...(bimAuTour ? [OUTIL_BIM_TRAVAUX] : []),
    // CONFIG-1 : mission à la carte (interrupteur COPILOT_MISSION_CARTE ; éteint, jamais proposée).
    ...(missionCartePertinente([userText, texteAssistantPrecedent], (k) => Deno.env.get(k)) ? [OUTIL_MISSION_CARTE] : []),
```
AVANT (`traiterRequete`)
```ts
    (effectiveContext as unknown as Record<string,unknown>).brief_carte = briefDuMessage(payload.message);
```
APRÈS
```ts
    (effectiveContext as unknown as Record<string,unknown>).brief_carte = briefDuMessage(payload.message);
    // CONFIG-1 : validation EXPLICITE du configurateur de mission, lue dans le message reçu (jamais persistée ; interrupteur).
    (effectiveContext as unknown as Record<string,unknown>).mission_carte_action = missionCarteActive((k) => Deno.env.get(k)) ? actionMissionDuMessage(payload.message) : null;
```

### 2.2 `supabase/functions/_shared/registre/mod.ts`
AVANT `import { META_COPILOT } from './meta-copilot.ts';` / `const meta = META_COPILOT[t.name];` / `version: VERSION_REGISTRE,` /
`return new Registre(defs, VERSION_REGISTRE, p.options);`
APRÈS
```ts
import { META_COPILOT, META_INTERRUPTEURS } from './meta-copilot.ts';
    const meta = META_COPILOT[t.name] ?? META_INTERRUPTEURS[t.name];
      version: META_INTERRUPTEURS[t.name] ? `${VERSION_REGISTRE}+${t.name}` : VERSION_REGISTRE,
  const allumes = p.outils.map((t) => t.name).filter((n) => META_INTERRUPTEURS[n]).sort();
  return new Registre(defs, allumes.length ? `${VERSION_REGISTRE}+${allumes.join('+')}` : VERSION_REGISTRE, p.options);
```
`meta-copilot.ts` : AJOUT en fin de fichier de `export const META_INTERRUPTEURS = { mission_carte: construire({ famille: 'mission',
gabarit: 'proposition', effet: 'production', risque: 'eleve', confirmation: 'carte', session: true, cout: devis, … }) }` ;
`META_COPILOT` inchangé (87 entrées).

### 2.3 `supabase/functions/copilot-chat/agent/reponse-blocs.ts` (`consigneAction`)
AVANT
```ts
export function consigneAction(a: ActionUtilisateur, projet: { nom: string | null; verifie: boolean }): string {
  const quoi = LIBELLES_ACTION[a.action];
```
APRÈS
```ts
export function consigneAction(a: ActionUtilisateur, projet: { nom: string | null; verifie: boolean }): string {
  // CONFIG-1 : la validation d'une mission à la carte ne dépend d'aucun projet ; la consigne vient de agent/mission-carte.ts.
  if (a.action === 'valider_mission') return 'ACTION D’UN COMPOSANT : validation explicite du configurateur de mission. Si l’outil mission_carte est disponible, appelle-le avec operation « valider » ; sinon, dis en une phrase que la mission à la carte n’est pas encore ouverte (rien n’est débité).';
  const quoi = LIBELLES_ACTION[a.action];
```

### 2.4 `supabase/functions/_shared/conversation/blocs.ts`
AVANT `| 'telecharger' | 'annuler_tache' | 'reprendre_tache' | 'commencer_visite' | 'detailler_marche';` (15 actions),
`TypeObjet` sans `mission`, `Bloc = … | BlocAction;`, `TYPES_BLOCS` de 13 types.
APRÈS : `| 'valider_mission'` (+ libellé « Valider la mission »), `TypeObjet` + `'mission'`, interface
`BlocConfigurateurMission { type: 'configurateur_mission'; missionId; titre; adresse?; selection: string[]; impossibles?;
versionGrille; empreinteCatalogue; soldeJetons?; fictif?; statut? }` (AUCUNE clé de prix : une clé inconnue rend le bloc
invalide), `Bloc = … | BlocAction | BlocConfigurateurMission;`, `TYPES_BLOCS` + `'configurateur_mission'`, libellé
« configurateur de mission », `case 'configurateur_mission'` du validateur (codes `^M[0-9]{2}[ab]?$` comme la contrainte
SQL, pas de doublon, version `AAAA-MM-x`, empreinte 8 hexadécimaux).

### 2.5 Rendu (front)
`registreTypes.ts` : AJOUT `configurateur_mission: { composant: 'ConfigurateurMission', fichier: 'composants/ConfigurateurMission.tsx' },`
`RegistreBlocs.tsx` : AJOUT `import { ConfigurateurMission } …` et `configurateur_mission: ConfigurateurMission,`
`demo/donneesSynthetiques.ts` : AJOUT d'un message « Configurateur de mission » (adresse FICTIVE).

## 3. Parcours dans le chat (interrupteur allumé)

1. Le promoteur écrit (plan joint et/ou adresse) : « Je voudrais le dossier complet pour 12 rue … ». Le tour parle de
   mission / dossier / pack / faisabilité / devis → l'outil `mission_carte` est proposé au modèle (jamais si éteint).
2. Mimmo appelle `mission_carte { operation: "proposer", adresse }` → un bloc `configurateur_mission` s'affiche DANS la
   conversation : modules groupés (Terrain, Conception, Économie, Visuels, Documents), cases à cocher, prix de chaque
   module en jetons (catalogue), « Exige / Remplaçable / Conseillé », modules « Bientôt » visibles mais non cochables,
   boutons de packs (Faisabilité 1 190 jetons au lieu de 1 500, Express 290 au lieu de 330), pack Faisabilité coché.
3. Le promoteur coche / décoche : cocher le bilan ajoute ses prérequis obligatoires (phrase avec leur prix) ; décocher le
   PLU retire ce qui l'exige. Le total (jetons et € HT), l'économie du pack et le solde sont recalculés PAR LE CODE à chaque clic.
4. « Valider la mission » → panneau de confirmation explicite (focus déplacé, Échap = revenir) : liste des lignes, total
   réservé, règle de remboursement d'Albé, mention « à valider par un professionnel ». Seul « Confirmer et lancer »
   envoie un message au chat : « Je valide la mission : 6 module(s), 1190 jetons (119 € HT). » + bloc
   ```mimmoza-action``` (masqué dans la bulle) portant la sélection, le total vu, la version et l'empreinte de la grille.
5. Le serveur lit CETTE validation dans le message reçu (le modèle ne peut pas la fabriquer), ajoute la consigne
   « VALIDATION DE MISSION » ; Mimmo appelle `mission_carte { operation: "valider" }`. Le serveur recalcule le devis : total
   ou grille différents → refus, nouveau configurateur, aucun débit.
6. Exécution module par module (ce lot : SIMULATION, données FICTIVES, port en mémoire) : réservation → pour chaque module
   (ordre topologique) démarrage → résultat → « visible » posé AVANT l'envoi au chat → débit du forfait au livrable.
7. Rendu dans le chat : avancement (6 étapes), résultats (parcelle, PLU, risques, étude de marché, programme, bilan —
   chacun marqué « DONNÉES FICTIVES »), grille des livrables, récapitulatif des débits, remboursements et reste rendu.

## 4. Règles de débit (tests `execution.test.ts`)

| Règle | Comportement | Test |
|---|---|---|
| R1 aucun débit avant validation | sans validation explicite, total trafiqué, devis expiré ou solde insuffisant : AUCUN appel au port | 2 tests |
| R2 débit module par module | `demarrer → marquerVisible → debiter` de chaque module AVANT le suivant ; forfait figé du devis | 1 test |
| R3 panne (ORCH-2) | module sans rien de montré : 0 débit, remboursé ; dépendants non démarrés retirés et remboursés ; indépendants continuent | 2 tests |
| R4 règle d'Albé (MC-0) | `resultat_visible_le` posé → plus de remboursement, forfait dû (et rien de plus) ; un module remboursé ne peut plus être « montré » | 1 test |
| R5 plafond | 14 scénarios de panne : débité ≤ devis ; débité + remboursé = devis ; jamais débité ET remboursé | 1 test |

Préséance ORCH-2 × MC-0 : celle fixée à l'intégration 3 (§ 3) — une panne ne débite rien de NOUVEAU et ne rembourse pas
ce qui a déjà été montré.

## 5. Tests exacts

`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; `node --experimental-transform-types --no-warnings --import $S --test <fichier>`
(copie VM `/tmp/cfg` du worktree ; Node 22 ; Deno absent → adaptateur ; aucune commande coupée n'est comptée).

| Suite | Résultat |
|---|---|
| NOUVEAU `_shared/mission-carte/configurateur.test.ts` | **7/7** |
| NOUVEAU `_shared/mission-carte/execution.test.ts` | **8/8** |
| NOUVEAU `copilot-chat/agent/mission-carte.test.ts` (dont pack Faisabilité de bout en bout, données FICTIVES) | **5/5** |
| NOUVEAU `copilot-chat/agent/mission-carte-interrupteur.test.ts` | **3/3** |
| NOUVEAU `copilot-chat/mission-carte-golden.test.ts` (golden et registre ALLUMÉS) | **11/11** |
| NOUVEAU front `src/spaces/copilot/rendu/configurateur.test.ts` (`node --experimental-transform-types --no-warnings --test`) | **6/6** |
| Golden `registre-golden.test.ts` interrupteur ÉTEINT, SANS régénération | **17/17** |
| Registre `registre-integration` / `_shared/registre/registre` / `couts` / `couts-m7` | 4/4 / 9/9 / 5/5 / 1/1 |
| Sécurité `agent/securite-p0-bilan` / `_shared/auth/appelant` | 7/7 / 7/7 |
| BIM-17 `bim17-agent` / interrupteur `bim17-interrupteur` / `orch-bim17-correctifs` | 12/12 / 2/2 / 7/7 |
| `projet-contexte` / `reponse-blocs` / contrat `blocs` (modifié) | 8/8 / 7/7 / 12/12 |
| `orch2-correctifs` / `fournisseurIA-orch2` | 7/7 / 4/4 |
| `copilot-chat/agent/mission.test` / MC-0 `_shared/billing/mission.test` / `catalogue-table` | 48/48 / 21/21 / 10/10 |
| `integration3-facturation` | 3/3 |
| Front `rendu.test` / `integration2.test` | 19/19 / 6/6 |
| Suite Deno complète (136 fichiers) | 1 152 réussis, 13 échecs = les 13 anciens |
| tsc serveur / tests / `index.ts` avant-après / front `tsconfig.app.json` | 4 anciennes / 0 / 54 = 54 identiques / rc 0 |
| ESLint nouveaux / modifiés | 0 / 0 (index.ts 168 = 168) |

Non lancés : `deno test` / `deno check` réels (Deno absent), tests navigateur du composant (aucun environnement DOM
installé ; tests statiques à la place), `npm test` complet sous Windows.

## 6. Tests existants modifiés (la règle a changé)
1. `supabase/functions/_shared/conversation/blocs.test.ts`, test « un message complet couvre les 13 types » → « 14 types » :
   un bloc `configurateur_mission` ajouté à l'exemple, `blocs.length` 13 → 14. Raison : nouveau type de bloc du contrat.
Golden éteint (`__golden__/*.json|txt`) et `_shared/registre/registre.json` : NON régénérés, inchangés.
Références ALLUMÉES créées (nouveaux fichiers) : `copilot-chat/__golden__/mission-carte/{outils-quick,outils-advanced,outils-report,registre}.json`.
Justification vérifiée par le test : quick = éteint ; advanced et report = éteint + `mission_carte` en fin de liste ;
prompt système identique ; registre = éteint + 1 entrée, version `…+meta-3+mission_carte`, toutes les autres entrées identiques.

## 7. Essayer en local (PowerShell, interrupteur allumé)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-config
# 0. Jonction node_modules (la VM n'a pu créer qu'un lien, renommé node_modules.lien-vm)
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
# 1. Tests du lot
$S = './supabase/functions/copilot-chat/__outils__/deno-node.mjs'
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/mission-carte/configurateur.test.ts supabase/functions/_shared/mission-carte/execution.test.ts supabase/functions/copilot-chat/agent/mission-carte.test.ts supabase/functions/copilot-chat/agent/mission-carte-interrupteur.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-golden.test.ts
node --experimental-transform-types --no-warnings --test src/spaces/copilot/rendu/configurateur.test.ts src/spaces/copilot/rendu/rendu.test.ts
# 2. Voir le composant (page de démonstration du rendu, données fictives) : rubrique « Configurateur de mission »
npm run dev
Start-Process "http://localhost:5173/src/spaces/copilot/rendu/demo/index.html"
# 3. Essai du chat avec l'interrupteur ALLUMÉ, fonctions servies EN LOCAL (jamais en production)
"COPILOT_MISSION_CARTE=actif" | Out-File -Encoding ascii .\supabase\.env.config1.local
supabase functions serve copilot-chat --env-file .\supabase\.env.config1.local
```
Retour arrière : retirer la ligne `COPILOT_MISSION_CARTE` (ou toute autre valeur que `actif`). En production, NE PAS poser
ce secret tant que les vrais exécutants (lot MC-6) et la migration MC-0 ne sont pas en place : l'exécution est une SIMULATION.

## 8. Limites honnêtes
- Exécution SIMULÉE (exécutants fictifs, port en mémoire, solde fictif 2 000 jetons) : aucun jeton réel réservé ni débité.
  Le port Supabase (RPC `mission_carte_enregistrer_devis`, `mission_module_*`, `mission_carte_cloturer`) n'est pas branché :
  la migration MC-0 n'est pas appliquée (vérifié en lecture). À faire au lot MC-6.
- Une mission validée n'est pas mémorisée : un configurateur relu dans l'historique redevient cochable (statut `validee`
  prévu dans le contrat, non encore posé par le serveur).
- Pas de pré-vol réel (DVF, PLU, risques) : `impossibles` est prévu dans le bloc mais l'outil n'en produit pas encore (MC-3).

## 9. Récapitulatif pour Codex
Voir la fin du rapport (bloc autonome identique ci-dessous).

```
CONFIG-1 — configurateur de mission à la carte dans le chat (Mimmoza, site mimmoza-front-v2)
Worktree C:\Users\maigr\Dev\mimmoza-front-v2-config, branche configurateur-mission (base mpp-integration-3 98000b4b). Rien poussé.
Interrupteur : secret COPILOT_MISSION_CARTE=actif (éteint par défaut ; éteint => TOOLS, golden T0.4 et registre.json inchangés).
Contrat : _shared/conversation/blocs.ts — bloc 'configurateur_mission' (SANS prix ni total), action 'valider_mission', objet 'mission'.
Pur : _shared/mission-carte/configurateur.ts (cases + dépendances, devis par calculerDevisMission, validation explicite
lue dans le message ```mimmoza-action```), execution.ts (moteur module par module, port = miroir des RPC MC-0, port
mémoire), simulation.ts (pack Faisabilité FICTIF), recapitulatif.ts (blocs du chat).
Outil : copilot-chat/agent/mission-carte.ts — mission_carte {proposer|devis|valider}, modes advanced/report ; métadonnées
dans META_INTERRUPTEURS (meta-copilot.ts), version de registre suffixée seulement si allumé.
index.ts : 7 lignes de code derrière l'interrupteur (import, TOOLS, garde dans executeToolBrut, consigne, sélection du tour,
validation lue dans payload.message). reponse-blocs.ts : consigneAction('valider_mission').
Front : rendu/composants/ConfigurateurMission.tsx + configurateur.css, registre fermé, démonstration fictive.
Règles testées : aucun débit avant validation ; débit au livrable module par module ; panne sans résultat visible = 0 débit
et remboursement (+ dépendants retirés) ; resultat_visible_le posé = pas de remboursement ; total débité <= devis.
Tests : nouveaux 7+8+5+3+11+6 verts ; golden éteint 17/17 sans régénération ; suite Deno 1152 ok / 13 anciens échecs ;
tsc et ESLint : aucune erreur nouvelle. Test modifié : blocs.test.ts (13 -> 14 types).
Reste : exécutants réels + port Supabase (MC-6, après application de la migration MC-0), pré-vol (MC-3), statut 'validee' persistant.
```
