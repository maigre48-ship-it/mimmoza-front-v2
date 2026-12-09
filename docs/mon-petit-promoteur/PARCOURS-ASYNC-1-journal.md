# PARCOURS-ASYNC-1 — Mission à la carte en tâche de fond (lot PC-E)

Date : 09/12/2026. Branche : `parcours-async-1`, partie de `mpp-integration-18` (4c572b59). Aucun push, aucun déploiement,
aucune dépense, aucune base touchée. Décision d'Albé du 09/12 : la mission passe en tâche de fond (D-4 = oui).

## 1. Le problème (rupture 3 de PARCOURS-COMPLET-1)

Aujourd'hui, la mission à la carte s'exécute PENDANT la requête du chat : 40 s par module au plus, **95 s au total**
(`DUREE_MAX_MISSION_MS`, `copilot-chat/agent/mission-carte.ts`). Au-delà, les modules non démarrés sont remboursés et la
mission est close. Impossible d'y loger le service moteur (≈ 52 s par maquette + file d'attente) ou un rendu.

### Limites de la fonction Edge (documentation Supabase, lue le 09/12/2026)

Source : https://supabase.com/docs/guides/functions/limits
- « Wall clock time » : 150 s (offre Free), 400 s (offre Pro) — « The duration an Edge Function worker stays active ».
- « CPU time » : 2 s par worker — « The amount of actual time spent on the CPU per worker ».
- « Request idle timeout » : 150 s — « If an Edge Function doesn't send a response before the timeout, it returns 504
  Gateway Timeout ».
- Mémoire : 256 Mo par worker.

Source : https://supabase.com/docs/guides/functions/background-tasks
- `EdgeRuntime.waitUntil` : « The Function instance continues to run until the promise provided to `waitUntil`
  completes », mais « The maximum duration is capped based on the wall-clock, CPU, and memory limits » : une tâche de
  fond dans la même fonction ne dépasse PAS ces limites. D'où le choix des TRANCHES plutôt qu'un `waitUntil`.

Conséquences retenues :
- une tranche lancée par le chat : budget **45 s** (le tour du modèle tourne dans la même requête) ;
- une tranche de la route planifiée : budget **60 s**, + au plus un module de 40 s démarré juste avant l'échéance
  = **≤ 100 s < 150 s** (horloge Free et délai d'inactivité) ;
- CPU 2 s : la tranche attend surtout le réseau (les attentes ne comptent pas en CPU) ; le seul travail CPU ajouté est la
  sérialisation du point de reprise, bornée à 400 Ko (`TAILLE_MAX_POINT`) ;
- une tranche coupée (limite atteinte, plantage) est REPRISE par la suivante (section 2).

## 2. Conception

```
chat « Valider la mission »  ──►  réservation (R1, inchangée) + tranche 1 (45 s)  ──►  réponse : avancement
                                        │ point de reprise : agent_missions.etat.mission_file
                                        ▼
cron « mission-carte-avancer » (chaque minute) ──► copilot-chat {"interne":"mission_carte_avancer"}
      └─ pour chaque mission de fond « en cours » : prendre la tenue → tranche (≤ 60 s) → rendre la tenue
            · module ordinaire : exécuté comme aujourd'hui (mêmes exécutants, mêmes règles de débit)
            · module LONG : travail déposé dans la file du service moteur → « en file » / « en attente du moteur »
              / « en cours (40 %) » → fini : livré ; échec : panne (remboursé si rien montré)
            · question : la mission s'arrête sur le module (mécanisme existant attente_utilisateur) ; la réponse
              dans le chat relance une tranche
            · fin : clôture (reste rendu) et récapitulatif publié UNE fois dans la conversation
```

- **Moteur d'exécution inchangé dans ses règles** : `executerMission` / `reprendreMission`
  (`_shared/mission-carte/execution.ts`) reçoivent une option `fond`. Sans elle (interrupteur éteint) : comportement
  identique, testé.
- **État persistant de chaque module** : l'état FACTURABLE reste en base (`agent_mission_modules`, RPC MC-0) ; le point de
  reprise (`agent_missions.etat.mission_file`, colonne jsonb existante, **aucune migration de schéma**) garde ce que la base
  ne sait pas : résultats (pour l'aval), tentatives, travail déposé dans la file, blocs produits, réponses.
  État affiché (`_shared/mission-file/etats.ts`) : `en_attente`, `en_cours`, `attente_moteur`, `question`, `fait`, `echec`,
  rendu par le bloc `progression_taches` DÉJÀ au contrat et déjà affiché par le site : **aucun changement côté
  navigateur**.
- **Jamais de double débit** : `mission_module_terminer` est idempotent en base (`regle_le`) ; un module livré n'est
  jamais relancé ; un résultat calculé est sauvé AVANT d'être marqué visible et débité, et la reprise le livre sans le
  recalculer ; `mission_module_demarrer` est idempotent sur « en_cours ».
- **Coupure** : la tentative est comptée et sauvée AVANT le calcul ; à la reprise, le module est relancé ; au-delà de
  2 exécutions coupées il est arrêté en panne → remboursé s'il n'avait rien montré, dû sinon (règle d'Albé, appliquée par
  la base).
- **Tenue exclusive** : `agent_missions.worker = « mission-file:<porteur>:<fin de tenue ms> »`, prise par mise à jour
  conditionnelle sur l'ancienne valeur (compare-and-set) ; tenue de 170 s ; une tenue expirée (fonction coupée) est
  reprise. **Bail** reposé à +15 min à chaque tranche : le tick existant (`agent-missions-tick`, qui clôt une mission à la
  carte dont le bail a expiré) ne touche pas une mission qui avance ; si la route s'arrête plus de 15 min, il la clôt
  proprement (filet existant).
- **Pas d'échec silencieux du moteur** : « en attente du moteur — Le calcul est fait par le service moteur de Mimmoza,
  installé sur un poste dédié… » (phrase existante `PHRASE_DEPEND_DU_PC`) ; au-delà de 24 h sans prise en charge, le module
  est arrêté (remboursé) avec la raison écrite.
- **Facturation** : règle existante, rien d'ajouté (pas de remboursement si l'utilisateur a pu voir une partie du
  résultat ; débit plafonné à la réservation, donc solde jamais négatif). Côté fond, l'affichage ne montre QUE les blocs des
  modules marqués visibles en base.

## 3. Fichiers

Nouveaux (`supabase/functions/_shared/mission-file/`) :
- `point.ts` — point de reprise (format, lecture tolérante, bornage de taille) ;
- `tranche.ts` — `avancerTranche` : tranche de fond, exécutants enveloppés (tentatives, parties montrées, résultat sauvé
  avant débit), exécutant de FILE (`ExecuteurLong` : enfiler / lire / finaliser) ;
- `etats.ts` — six états affichés, bloc d'avancement ;
- `supabase.ts` — missions de fond, tenue (compare-and-set), dépôt du point, port rattaché, lecture d'un travail moteur ;
- `fond.ts` — interrupteur `COPILOT_MISSION_ASYNC`, `lancerMissionDeFond` (chat), `reprendreMissionDeFond` (réponse),
  `avancerMissionsDeFond` (route planifiée), `sortieMissionDeFond` (sortie de l'outil) ;
- tests : `tranche.test.ts` (6), `fond.test.ts` (3).

Modifiés (le moins de lignes possible) :
- `_shared/mission-carte/execution.ts` (+45 / −2) — option `fond` ;
- `_shared/mission-carte/port-supabase.ts` (+2 / −1) — `recharger()` rendu public.

Migration À DÉCIDER : `supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql`
(+ `.rollback.sql`, `.verification.sql`) — tâche planifiée seulement, aucune table ni colonne ni fonction SQL.

Non touchés : `copilot-chat/index.ts`, `copilot-chat/agent/mission-carte*.ts` (exécutants M01/M06/M13 de
PARCOURS-MISSION-1), golden, registre, catalogue, Studio, site.

## 4. AVANT → APRÈS

### `_shared/mission-carte/execution.ts`

Nouveaux types (insérés avant `// ── Moteur`) :

AVANT
```ts
// ── Moteur ───────────────────────────────────────────────────────────────────
```
APRÈS
```ts
export class TravailEnFile extends Error {
  readonly attente: AttenteFile;
  constructor(attente: AttenteFile) { super(attente.libelle); this.name = 'TravailEnFile'; this.attente = attente; }
}
export interface AttenteFile {
  readonly code: CodeModule;
  readonly etat: 'en_file' | 'en_cours' | 'attente_moteur';
  readonly libelle: string;
  readonly travailId?: string | null;
  readonly progression?: number | null;
}
export interface ExecutionDeFond {
  avantLivraison(code: CodeModule, resultat: ResultatModule): Promise<void>;
}

// ── Moteur ───────────────────────────────────────────────────────────────────
```

Rapport et paramètres :

AVANT
```ts
  readonly statut: 'refusee' | 'terminee' | 'en_attente_saisie';
  …
  readonly enAttente?: readonly CodeModule[];
}
  …
  readonly saisies?: Readonly<Record<string, unknown>>;
}
```
APRÈS
```ts
  readonly statut: 'refusee' | 'terminee' | 'en_attente_saisie' | 'a_suivre';
  …
  readonly enAttente?: readonly CodeModule[];
  readonly enFile?: readonly AttenteFile[];
}
  …
  readonly saisies?: Readonly<Record<string, unknown>>;
  readonly fond?: ExecutionDeFond;
}
```

Boucle des modules (`executerLignes`) — échéance :

AVANT
```ts
  for (const ligne of lignes) {
    const code = ligne.code;
    if (p.echeance !== undefined && horloge() >= p.echeance) {
```
APRÈS
```ts
  const suite = new Set<CodeModule>(); // PARCOURS-ASYNC-1 : modules « à suivre » (file, ou tranche écoulée)
  const enFile: AttenteFile[] = [];
  for (const ligne of lignes) {
    const code = ligne.code;
    if (p.fond && p.echeance !== undefined && horloge() >= p.echeance && !p.port.etat(code)?.regle && !livres.has(code)) {
      suite.add(code); journal.push(`${code} : à suivre (tranche écoulée)`); continue;
    }
    if (!p.fond && p.echeance !== undefined && horloge() >= p.echeance) {
```

Dépendants d'un module « à suivre » :

AVANT
```ts
    if (amontEnAttente) { attente.add(code); journal.push(`${code} : en attente (dépend de ${amontEnAttente})`); continue; }
```
APRÈS
```ts
    if (amontEnAttente) { attente.add(code); journal.push(`${code} : en attente (dépend de ${amontEnAttente})`); continue; }
    const amontSuite = ligne.depend_de.find((d) => suite.has(d));
    if (amontSuite) { suite.add(code); journal.push(`${code} : à suivre (dépend de ${amontSuite})`); continue; }
```

Livraison (point de reprise AVANT « visible » et débit) et travail en file :

AVANT
```ts
      if (!res.artefacts.length) throw new PanneModule('livrable sans artefact vérifié');
      await p.port.marquerVisible(code);
      …
    } catch (err) {
      const raison = err instanceof Error ? err.message : 'panne inconnue';
```
APRÈS
```ts
      if (!res.artefacts.length) throw new PanneModule('livrable sans artefact vérifié');
      await p.fond?.avantLivraison(code, res);
      await p.port.marquerVisible(code);
      …
    } catch (err) {
      if (err instanceof TravailEnFile && p.fond) { suite.add(code); enFile.push(err.attente); journal.push(`${code} : ${err.attente.libelle}`); continue; }
      const raison = err instanceof Error ? err.message : 'panne inconnue';
```

Fin de tranche (pas de clôture tant qu'il reste du travail) :

AVANT
```ts
  const bilan = await p.port.cloturer();
```
APRÈS
```ts
  if (p.fond && suite.size) {
    journal.push(`à suivre : ${lignes.map((l) => l.code).filter((c) => suite.has(c)).join(', ')}`);
    return { statut: 'a_suivre', raison: null, emissions, bilan: bilanProvisoire(p.devis, p.port, attente), journal, donneesLivrees, enFile };
  }
  const bilan = await p.port.cloturer();
```

### `_shared/mission-carte/port-supabase.ts`

AVANT
```ts
  private async recharger(): Promise<void> {
```
APRÈS
```ts
  /** PARCOURS-ASYNC-1 : public (relecture des lignes par la tranche de fond, `_shared/mission-file`). */
  async recharger(): Promise<void> {
```

## 5. Tests

Nouveaux (exécutants SIMULÉS, aucune donnée réelle, aucun réseau) :
- `tranche.test.ts` (6/6) : parcours complet M01 (coupé une fois puis livré) → M03 LONG (en file → **en attente du
  moteur** visible → en cours 40 % → fini) → M04 **échec** remboursé → M06 **question** puis reprise avec la réponse ;
  coupure entre résultat sauvé et débit (livré sans recalcul) ; coupures répétées (remboursé si rien montré, dû une fois
  sinon) ; moteur jamais allumé > 24 h (arrêté, remboursé) ; tranche écoulée (« à suivre », rien remboursé, puis repris) ;
  **sans `fond` : comportement inchangé** (échéance → non démarrés remboursés ; travail en file → panne). Chaque test
  vérifie **aucun double débit** (un seul débit par module).
- `fond.test.ts` (3/3) : interrupteur **éteint par défaut** (aucune lecture de base, seule la valeur « actif » allume) ;
  lancement depuis le chat puis tranches planifiées contre le faux client Supabase existant (`baseFictive.ts`) : tenue
  rendue, bail à +15 min, tenue exclusive (une tranche concurrente ne prend pas la mission), reprise après tenue expirée,
  clôture, débit = devis une fois, récapitulatif publié une seule fois avec les résultats de toutes les tranches.

Existants lancés SANS modification (git grep « mission ») — tous verts :
execution 8/8, port-supabase 10/10, configurateur 7/7, billing/mission 21/21, mission-carte 5/5, mission-carte-reel 8/8,
mission-carte-documents 9/9, mission-carte-tick 2/2, mission-carte-interrupteur 3/3, mission 48/48,
banque-declenchement-1 14/14, banque-declenchement-1-phase2 13/13, banque-declenchement-1-phase3 10/10,
intention-mission 5/5, studio-mission 2/2, vis19-etat-missions 7/7, **mission-carte-golden 11/11**,
**taille-deploiement 5/5**. `tsc` de `copilot-chat/index.ts` (tsconfig QUALITE-1) : aucune erreur ; `tsc` strict du module
mission-file et de ses tests : aucune erreur. Aucune assertion existante ni golden modifiée.

## 6. Limites

1. **Rien n'est branché** : sans les raccordements (section 8), la mission reste synchrone (95 s) même interrupteur allumé.
2. **Exécutants en arrière-plan** : les exécutants réels appellent les outils du chat avec le JWT de l'utilisateur
   (`dependancesReelles`, « jamais d'identité de mission »). Une tranche planifiée n'a PAS de JWT : il faut la même
   identité de mission que le moteur des missions longues (5e argument d'`executeTool`), et vérifier que chaque outil des
   modules ouverts est autorisé en mission (`outilChatAutoriseEnMission`). Point SÉCURITÉ à valider au raccordement.
3. **Dépôt dans la file du moteur** : `moteur_job_demander` exige `auth.uid()` (JWT de l'utilisateur). Depuis une tranche
   planifiée (clé de service), il faut une variante réservée au service (`moteur_job_demander_pour(p_user, …)`) — lot
   PC-F. La LECTURE d'un travail par la clé de service est prête (`lireTravailMoteur`). Les modules longs (M07–M12) ne
   sont pas branchés ici (PC-F) : `ExecuteurLong` est l'interface qu'ils implémenteront.
4. **Coupure entre « sauvé » et « marqué visible »** : le point peut contenir un bloc d'un module non encore marqué
   visible ; il n'est PAS affiché (filtre `emissionsVisibles`) ; à la reprise le module est livré puis affiché.
5. **Affichage en direct** : l'avancement est montré au lancement (réponse de l'outil) puis à chaque question et à la fin
   (publication dans la conversation). Entre-temps, pas de rafraîchissement automatique de la page : l'utilisateur voit
   l'état en demandant « où en est ma mission ? » une fois le bloc ÉTAT RÉEL DES MISSIONS raccordé (section 8).
6. Point de reprise borné à 400 Ko : au-delà, les blocs les plus anciens sont remplacés par une ligne qui le dit (les
   données, nécessaires en aval, ne sont jamais retirées).
7. Une coupure juste après la réservation et avant la première écriture du point : la mission n'est pas reprise ; le
   tick la clôt après 15 min (rien n'a été montré : tout est rendu).
8. Pendant une attente du moteur, la réservation reste bloquée (le solde disponible de l'utilisateur est réduit d'autant).

## 7. Décisions pour Albé

- **D-PA-1** Appliquer la migration à décider `20261209150000_pa1_mission_carte_avancer_cron.sql` (tâche chaque minute)
  APRÈS le raccordement de la route ; retour arrière fourni.
- **D-PA-2** Attente maximale du moteur avant d'arrêter un module long : **24 h** proposé (`ATTENTE_MOTEUR_MAX_MS`) ;
  au-delà, remboursé si rien montré.
- **D-PA-3** Exécutions coupées tolérées pour un même module : **2** proposé (`TENTATIVES_MAX`).
- **D-PA-4** Identité des tranches planifiées : réutiliser l'identité de mission du moteur des missions longues (limite 2).
- **D-PA-5** Variante service de `moteur_job_demander` pour PC-F (limite 3).
- **D-PA-6** Notification de fin hors du chat (courriel / notification) : non faite ici ; à décider.

## 8. À raccorder (non fait : fichiers d'autres lots)

1. **`copilot-chat/index.ts`** — dans le bloc clé de service, à côté de `mission_tick` :
```ts
import { avancerMissionsDeFond, ROUTE_INTERNE_MISSION_FOND } from '../_shared/mission-file/fond.ts';
…
    if (corps?.interne === ROUTE_INTERNE_MISSION_FOND) {
      const bilan = await avancerMissionsDeFond({
        db: getAdmin(), lire: (k) => Deno.env.get(k),
        // Exécutants de la mission (mêmes que dependancesReelles), avec l'IDENTITÉ DE MISSION (limite 2) :
        construire: (m) => construireMissionDeFond(m),
        // Blocs de la question / du récapitulatif : message de l'assistant dans m.conversation_id (mimmoza_blocs).
        publier: (m, issue) => publierDansConversation(m, issue.blocs),
      });
      return new Response(JSON.stringify({ ok: true, ...bilan }), { status: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } });
    }
```
2. **`copilot-chat/agent/mission-carte.ts`** (`executerReel`, opération « valider ») — si `missionAsyncActive(lire)` :
   remplacer `executerMission(…)` par
   `lancerMissionDeFond({ db: admin, port: reel.creerPort(validation), validation, devis, construction: { executeurs: reel.executeurs(validation), prealables: reel.prealables?.(validation) }, horloge: o.horloge })` ;
   si `issue.rapport.statut === 'a_suivre'` → `return sortieMissionDeFond(issue, { missionId: validation.missionId, projetId: o.projetId, operation })` ;
   sinon, sorties existantes avec `issue.blocs`. Dans `reprendreReel` : après `reel.rattacher`, appeler
   `reprendreMissionDeFond({ …, saisies, remplacements: confirme ? { M06: confirme } : {} })` ; `null` → reprise
   synchrone existante.
3. **Bloc ÉTAT RÉEL DES MISSIONS** (VIS-16/VIS-19) : pour une mission de fond, ajouter `blocsAvancement(...)`.
4. **PC-F** : exécutants longs `ExecuteurLong` (enfiler par la variante service, `lireTravailMoteur`, finaliser).

## 9. Commandes À LANCER PAR ALBÉ (rien n'est déployé)

Vérifier la branche (lecture seule) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 parcours-async-1
git diff --stat mpp-integration-18 parcours-async-1
```
Tests (depuis un dossier de travail sur la branche, jamais le dossier principal) :
```powershell
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/tranche.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/fond.test.ts
```
Après raccordement ET décision D-PA-1 seulement (préproduction d'abord) :
```powershell
supabase functions deploy copilot-chat
supabase secrets set COPILOT_MISSION_ASYNC=actif
# migration : coller 20261209150000_pa1_mission_carte_avancer_cron.sql dans l'éditeur SQL, puis le .verification.sql
```
Retour arrière : `supabase secrets unset COPILOT_MISSION_ASYNC` (la mission redevient synchrone ; une mission de fond en
cours est close par le tick 15 min après son dernier bail, sans débit indu), puis le `.rollback.sql`.

## 10. Récapitulatif pour Codex

```
PARCOURS-ASYNC-1 (branche parcours-async-1, depuis mpp-integration-18 4c572b59) — mission à la carte en tâche de fond.
Interrupteur COPILOT_MISSION_ASYNC=actif (ÉTEINT par défaut ; éteint = comportement identique, testé). Rien n'est raccordé.
Nouveau module supabase/functions/_shared/mission-file/ :
  point.ts (point de reprise dans agent_missions.etat.mission_file, jsonb existant, borné 400 Ko),
  tranche.ts (avancerTranche : tranche ≤ 45 s chat / 60 s fond ; exécutants enveloppés : tentative sauvée avant calcul,
    2 coupures max puis panne ; résultat sauvé AVANT marquage visible et débit, rejoué sans recalcul ; ExecuteurLong
    enfiler/lire/finaliser pour la file du service moteur : en file / attente_moteur / en cours / fini / échec, 24 h max),
  etats.ts (6 états : en_attente, en_cours, attente_moteur, question, fait, echec ; bloc progression_taches existant),
  supabase.ts (missions de fond, tenue exclusive compare-and-set dans agent_missions.worker « mission-file:<porteur>:<fin ms> »,
    170 s ; bail reposé +15 min pour que le tick agent-missions-tick ne clôture pas ; dépôt du point ; port rattaché),
  fond.ts (lancerMissionDeFond, reprendreMissionDeFond, avancerMissionsDeFond pour la route interne
    {"interne":"mission_carte_avancer"}, sortieMissionDeFond).
Modifiés : _shared/mission-carte/execution.ts (option `fond` : statut 'a_suivre', TravailEnFile, avantLivraison avant
  marquerVisible ; sans `fond` rien ne change), port-supabase.ts (recharger() public).
Facturation inchangée (RPC MC-0 idempotentes ; pas de remboursement si une partie a été vue ; débit ≤ réservation).
Migration à décider : supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql (+ rollback,
  verification) : cron chaque minute vers copilot-chat {"interne":"mission_carte_avancer"}.
À raccorder : index.ts (route interne, identité de mission pour les outils en arrière-plan), mission-carte.ts (valider →
  lancerMissionDeFond ; reprise → reprendreMissionDeFond), bloc ÉTAT RÉEL DES MISSIONS, PC-F (exécutants longs +
  variante service de moteur_job_demander).
Tests : mission-file/tranche.test.ts 6/6, mission-file/fond.test.ts 3/3 ; tests mission existants, mission-carte-golden,
  taille-deploiement verts sans modification ; tsc index.ts sans erreur.
```
