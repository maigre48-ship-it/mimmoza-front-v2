# MISSION-ASYNC-1 — préparer la mission à la carte en tâche de fond (migration PA-1 + `COPILOT_MISSION_ASYNC`)

Date : 16/12/2026 · Branche : `mission-async-1` (depuis `main` 3de15f87) · Agent : MISSION-ASYNC-1.
Rien n'a été appliqué, déployé, poussé ni payé. Base consultée en **lecture seule** (SELECT et journaux uniquement).
`supabase/functions/copilot-chat/` : **non modifié** (un autre agent y travaille ; une proposition est décrite au § 5).

## 1. Ce que fait la chaîne, en français simple

**Aujourd'hui (interrupteur éteint)** : quand l'utilisateur valide un devis de mission à la carte, copilot-chat exécute
tous les modules dans la même requête, jusqu'à 95 s. Si un module est plus long, il est coupé.

**Avec `COPILOT_MISSION_ASYNC=actif` et la migration PA-1** :

1. **Lancement (le chat)** — à la validation, copilot-chat réserve les jetons du devis entier (RPC `agent_mission_reserver`,
   comme aujourd'hui), crée un « point de reprise » dans `agent_missions.etat.mission_file` (avec `async = true`), puis
   exécute une **première tranche de 45 s au plus**. Si tout est fini (cas actuel : les modules M01–M07/M13 prennent
   0,1 à 28 s, mesuré en base), la réponse est la même qu'aujourd'hui. Sinon, la mission passe « à suivre » : le chat
   répond « mission lancée en tâche de fond » avec un bloc d'avancement, et rend la main.
2. **Qui avance la mission ensuite** — une tâche **pg_cron** `mission-carte-avancer`, **chaque minute**, envoie (via
   pg_net) `{"interne":"mission_carte_avancer"}` à copilot-chat. La route prend au plus 5 missions de fond « en cours »,
   les moins récemment touchées, et fait **une tranche de 60 s au plus par appel** (plus le module commencé).
3. **Avec quels droits** — la tâche tourne sous `postgres` (propriétaire de pg_cron). Elle envoie deux secrets lus dans
   Vault : la clé de service (`agent_service_role_key`, déjà présente, celle du tick existant) et un **secret interne**
   `mission_fond_secret` (à créer, ≥ 32 caractères), qui doit être **identique** au secret de fonction
   `COPILOT_MISSION_FOND_SECRET`. Sans les deux : 401 ou 403, rien n'est lu. La route agit **au nom du propriétaire de la
   mission**, lu en base et revérifié avant chaque tranche (jamais un champ de la requête) ; seuls 4 outils sont admis
   (`get_parcelle_depuis_adresse`, `synthese_urbanisme`, `get_risks_georisques`, `get_dvf_comparables`). Les RPC de
   facturation sont appelées avec le client service_role : depuis SECURITY-DEFINER-1 (14/12) elles sont « service_role
   seul » — c'est exactement ce dont la route a besoin (vérifié, § 2).
4. **Une seule tranche à la fois par mission** — « tenue » écrite dans `agent_missions.worker`
   (`mission-file:<porteur>:<fin>`, 170 s) par mise à jour conditionnelle ; deux appels qui se chevauchent ne travaillent
   jamais la même mission.
5. **Qui paie quoi et quand** — inchangé par rapport au mode synchrone : réservation du devis à la validation ; chaque
   module est **débité au moment où son résultat est montré** (sauvegardé d'abord, puis marqué visible, puis débité, de
   façon idempotente : rejoué sans recalcul ni double débit) ; à la clôture, le non-consommé est rendu. Le client ne paie
   rien de plus pour la tâche de fond. Côté Mimmoza : ~1 440 appels de fonction de plus par jour (≈ 43 000 / mois),
   chacun une lecture de `agent_missions` quand il n'y a rien à faire — coût négligeable (largement dans le quota
   d'invocations du plan) ; +1 440 lignes / jour dans `cron.job_run_details` (déjà 72 923 lignes, 46 Mo, aucune purge).
6. **Si un module échoue** — panne : le module est remboursé s'il n'a rien montré, dû s'il a déjà montré un résultat
   (règle d'Albé) ; une tranche coupée en plein module est retentée, **2 coupures au plus** puis panne (remboursé) ; un
   module en attente du moteur du PC est abandonné après **24 h** (remboursé s'il n'a rien montré).
   **Filet de sécurité** : chaque tranche repose un bail de 15 min. Si la tâche s'arrête (rollback, panne), le tick
   existant `agent-missions-tick` reprend la mission à l'expiration du bail et la clôt proprement (non démarrés
   remboursés, reste rendu).
7. **Comment l'utilisateur voit l'avancement** — (a) le bloc d'avancement affiché dans la réponse au lancement ;
   (b) s'il demande « où en est ma mission ? », le chat lit le point de reprise (bloc « AVANCEMENT RÉEL DES MISSIONS À LA
   CARTE EN TÂCHE DE FOND ») ; (c) à la fin (ou si une question est posée), un **nouveau message** est publié dans la
   conversation de la mission (récapitulatif + `projet_mission`). Ce message s'affiche à la réouverture / au rechargement
   de la conversation : aucun rafraîchissement automatique de la conversation n'a été trouvé côté site (l'abonnement
   temps réel existant concerne le panneau des missions longues). Pas de courriel (décision D-PA-6 toujours ouverte).

Lecteurs de l'interrupteur (code) : `_shared/mission-file/fond.ts` (`missionAsyncActive`, via `valeurInterrupteur` :
secret individuel prioritaire, sinon liste `COPILOT_INTERRUPTEURS`), `copilot-chat/agent/mission-fond.ts`
(`avecMissionDeFond`, `routeMissionDeFond`, `etatReelMissionsDeFond`), `copilot-chat/index.ts` (route interne l. 13542,
outil `mission_carte` l. 5298, ÉTAT RÉEL l. 11735, « Retenir ce bilan » l. 12537), `copilot-chat/agent/mission-carte.ts`
(valider l. 723, reprise l. 1023). Le secret `COPILOT_MISSION_FOND_SECRET` ne peut PAS aller dans la liste
`COPILOT_INTERRUPTEURS` (motif `SECRET` interdit) : secret individuel obligatoire.

## 2. État en base (16/12/2026 ~16 h UTC, lecture seule)

| Élément | État |
|---|---|
| Extensions | `pg_cron` 1.6.4, `pg_net` 0.19.5, `supabase_vault` 0.3.1 : **présentes** |
| Tâches cron | 8 tâches actives dont `agent-missions-tick` (chaque minute, 1 440 / 1 440 « succeeded » sur 24 h, réponses 200) ; **`mission-carte-avancer` absente** |
| Vault | `agent_service_role_key` **présente** (clé `sb_secret_…`), `cron_edge_secret` présente ; **`mission_fond_secret` ABSENTE** |
| Tables / colonnes | `agent_missions` (etat, worker, bail_jusqu_a, conversation_id, projet_id, criteres…) et `agent_mission_modules` (prix_jetons, jetons_debites, jetons_rembourses…) : **présentes** — la migration n'en crée aucune |
| RPC de facturation | `agent_mission_reserver`, `mission_carte_enregistrer_devis`, `mission_carte_cloturer`, `mission_module_demarrer`, `…_marquer_visible`, `…_terminer`, `…_attendre`, `agent_mission_prendre` : SECURITY DEFINER, **service_role = oui, authenticated = non, anon = non** |
| `mission_module_terminer_vues` | **absente** (migration à décider `20261211120100_images_mission_reglement_par_vue.sql`) ; non appelée tant que M14 passe par les bons (`COPILOT_MISSION_RENDUS_MAQUETTE` actif) |
| Missions | 5 `mission_carte` terminées, **0 en mode fond** ; contrôle anti double débit : 0 ligne |
| copilot-chat en production | 1 441 POST / 24 h, tous 200 (le tick) ; aucune trace d'appel `mission_carte_avancer` |

**Les gardes de la migration d'origine passaient-elles ?** Oui pour les extensions — mais elle aurait créé une tâche qui
**ne fait rien** (jointure Vault vide car `mission_fond_secret` absente), en « succeeded » chaque minute : faux
sentiment que la tâche de fond marche. D'où la correction ci-dessous.

## 3. Corrections (commit séparé e3e98efc)

`supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql` — **gardes bruyantes** :

AVANT
```sql
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
     and exists (select 1 from pg_namespace where nspname = 'net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    perform cron.schedule('mission-carte-avancer', '* * * * *', $cmd$
  …
  $cmd$);
  end if;
end;
$$;
```
APRÈS
```sql
do $$
begin
  if not (exists (select 1 from pg_namespace where nspname = 'cron')
          and exists (select 1 from pg_namespace where nspname = 'net')
          and exists (select 1 from pg_namespace where nspname = 'vault')) then
    raise exception 'PA-1 : pg_cron, pg_net ou Vault absent : rien n''est créé.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'agent_service_role_key' and length(coalesce(decrypted_secret, '')) >= 20) then
    raise exception 'PA-1 : secret Vault « agent_service_role_key » absent : rien n''est créé.';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'mission_fond_secret' and length(btrim(coalesce(decrypted_secret, ''))) >= 32) then
    raise exception 'PA-1 : secret Vault « mission_fond_secret » absent ou trop court (…) : créez-le d''abord, rien n''est créé.';
  end if;
  perform cron.schedule('mission-carte-avancer', '* * * * *', $cmd$
  …   (commande de la tâche INCHANGÉE)
  $cmd$);
end;
$$;
```

- **SECURITY-DEFINER-1** : la migration ne crée **aucune fonction, aucun GRANT** ; elle ne suppose pas `authenticated`.
  Rien à corriger de ce côté (contrairement à DVF M2 et INSEE-POP-2). La route utilise service_role : compatible.
- `…verification.sql` : ajout de la longueur du secret (sans afficher la valeur), présence de la clé de service, tick
  toujours actif, droits des RPC (service_role seul), réponses HTTP de copilot-chat (`net._http_response`). Toutes les
  requêtes de lecture ont été exécutées en base le 16/12 : syntaxe valide.
- `…rollback.sql` : inchangé dans son effet ; ajout, **commentée**, de la suppression du secret Vault (retour complet).
- Test ajouté : `src/spaces/copilot/missionAsync1Migration.test.ts` (7 tests : gardes, une seule tâche, aucune
  fonction / droit, rollback, vérification en lecture seule sans valeur de secret, UTF-8). Échoue sur l'ancienne
  migration (4 / 7), passe sur la nouvelle.
- `npm test` : 2615 / 2599 / 0 (ligne de base 2608 / 2592 / 0, +7) ; `npx tsc -b` : 0 erreur.

## 4. Procédure d'essai (Albé) — un fichier à la fois, jamais `supabase db push`

Prérequis : `copilot-chat` en production = `main` (route `mission_carte_avancer` présente depuis PARCOURS-INTEGRATION-1).
L'étape 3 le contrôle sans risque.

### Étape 0 — récupérer la branche dans un dossier de travail (PowerShell)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch <chemin-du-bundle>\mission-async-1.bundle mission-async-1:mission-async-1
git -c core.autocrlf=false worktree add ..\mimmoza-masync mission-async-1
cd ..\mimmoza-masync
```

### Étape 1 — créer le secret interne (même valeur côté fonction et côté Vault)
```powershell
$b = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$s = -join ($b | ForEach-Object { $_.ToString('x2') })
supabase secrets set "COPILOT_MISSION_FOND_SECRET=$s" --project-ref fwvrqngbafqdaekbdfnm
$s | Set-Clipboard
```
Puis tableau de bord Supabase › Integrations › **Vault** › « Add new secret » : nom `mission_fond_secret`, valeur = coller
(Ctrl+V). (Préféré à l'éditeur SQL, qui garde l'historique des requêtes.) Ensuite :
```powershell
Set-Clipboard -Value ' '
Remove-Variable s, b
```
Contrôle (éditeur SQL, lecture) — attendu `true, true, true` :
```sql
select count(*) = 1 as secret_interne_present,
       coalesce(bool_and(length(btrim(decrypted_secret)) >= 32), false) as assez_long,
       (select count(*) = 1 from vault.decrypted_secrets where name = 'agent_service_role_key') as cle_service
  from vault.decrypted_secrets where name = 'mission_fond_secret';
```

### Étape 2 — appliquer la migration (éditeur SQL, un seul fichier)
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209150000_pa1_mission_carte_avancer_cron.sql | Set-Clipboard
```
Coller, exécuter. Si un message « PA-1 : … » apparaît, rien n'a été créé : corriger ce qu'il dit.

### Étape 3 — contrôle à vide, interrupteur ÉTEINT (2 minutes après)
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209150000_pa1_mission_carte_avancer_cron.verification.sql | Set-Clipboard
```
Attendu : tâche présente (`* * * * *`, active, vise la route, envoie le secret) ; RPC service_role seul ; dans la requête
« 2 bis » : `200` et `{"ok":true,"eteint":true}`. **401** = copilot-chat déployé sans la route → retour arrière (§ 4.7).

### Étape 4 — allumer l'interrupteur
```powershell
supabase secrets set COPILOT_MISSION_ASYNC=actif --project-ref fwvrqngbafqdaekbdfnm
```
(Si la limite de 100 secrets bloque : l'ajouter plutôt à la liste `COPILOT_INTERRUPTEURS` en reposant la liste entière.)
2 minutes après, requête « 2 bis » : attendu `200` et `{"ok":true,"eteint":false,"avancees":[],"tenues":[],"erreurs":[]}`.
**403** (« secret interne absent ou invalide ») = valeurs différentes fonction / Vault → refaire l'étape 1.

### Étape 5 — UNE mission de test courte (compte d'Albé)
Dans MimmozIA : « Lance une mission à la carte M01 + M04 (cadastre + risques) sur <une adresse connue> », vérifier le
devis (≈ 111 jetons à la grille actuelle, soit ≈ 11,10 € HT en jetons internes ; le devis affiché fait foi), valider,
puis **fermer l'onglet** aussitôt. Rouvrir la conversation 2 minutes plus tard : le récapitulatif doit y être.

Suivi (lecture seule) :
```sql
-- a. la mission (mode fond, statut, tenue, bail, tranches)
select id, statut, worker, bail_jusqu_a, etat->'mission_file'->>'async' as async,
       etat->'mission_file'->>'statut' as statut_fond, (etat->'mission_file'->>'tranches')::int as tranches,
       etat->'mission_file'->>'publie' as publie, jetons_reserves, jetons_consommes, regle_le, cree_le
  from public.agent_missions where type = 'mission_carte' order by cree_le desc limit 3;
-- b. les modules et leurs débits (remplacer <id>)
select module_code, statut, prix_jetons, jetons_debites, jetons_rembourses, raison, demarre_le, termine_le
  from public.agent_mission_modules where mission_id = '<id>' order by ordre;
-- c. la réservation et le solde
select r.amount, r.status, r.settled_at, r.refunded_at, b.balance
  from public.agent_missions m
  join public.copilot_reservations r on r.id = m.reservation_id
  left join public.copilot_credits_balance b on b.user_id = m.user_id
 where m.id = '<id>';
-- d. anti double débit (attendu : aucune ligne)
select m.id, mm.module_code, mm.prix_jetons, mm.jetons_debites
  from public.agent_missions m join public.agent_mission_modules mm on mm.mission_id = m.id
 where m.etat->'mission_file'->>'async' = 'true' and mm.jetons_debites > mm.prix_jetons;
-- e. exécutions de la tâche
select status, start_time, left(return_message, 200) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
 where j.jobname = 'mission-carte-avancer' order by start_time desc limit 5;
```
Attendu : `async = true`, `statut = terminee`, `regle_le` rempli, modules « livre », débits = prix, réservation
`settled`, d. vide. **Limite honnête** : M01 + M04 finissent en ~2 s, donc dans la première tranche du chat (45 s) ; la
tâche cron n'aura rien à faire pour cette mission. L'essai prouve le lancement en mode fond, la facturation, les droits et
le raccordement de la route (étape 4) ; la reprise par la tâche d'une mission coupée est couverte par les tests
unitaires (`fond.test.ts`, `tranche.test.ts`) et ne s'observera en production que sur une tranche qui dépasse 45 s.

### Étape 6 — garder ou revenir
Garder : surveiller 24 h la requête « 2 bis » (aucun 401/403/500) et les échecs journalisés :
```sql
select created_at, left(message, 300) from public.client_errors
 where route = '/functions/copilot-chat' and message like 'mission_carte_avancer%' order by created_at desc limit 10;
```

### Étape 7 — retour arrière complet (dans cet ordre)
```powershell
supabase secrets unset COPILOT_MISSION_ASYNC --project-ref fwvrqngbafqdaekbdfnm
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209150000_pa1_mission_carte_avancer_cron.rollback.sql | Set-Clipboard
```
Coller et exécuter dans l'éditeur SQL (retire la tâche). Retour complet : décommenter puis exécuter la dernière ligne du
rollback (`delete from vault.secrets where name = 'mission_fond_secret';`) et :
```powershell
supabase secrets unset COPILOT_MISSION_FOND_SECRET --project-ref fwvrqngbafqdaekbdfnm
```
Une mission de fond en cours au moment du retour est close par `agent-missions-tick` 15 min après son dernier bail
(non démarrés remboursés, reste rendu). Nettoyage du dossier de travail :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove --force ..\mimmoza-masync
```

## 5. Risques, constats et proposition pour copilot-chat (NON appliquée)

1. **Gain réel plus faible qu'estimé (+12)** avec la configuration actuelle : M07 passe par la maquette proposée
   (`COPILOT_M07_MAQUETTE`) et M14 / M15 par des bons (`COPILOT_MISSION_RENDUS_MAQUETTE`) → **aucun exécutant long**
   n'est branché ; tous les modules vendus finissent en < 30 s, donc dans la première tranche. Allumer ASYNC apporte
   surtout : budget de 45 s au lieu de 95 s par réponse, robustesse si un module ralentit, et le socle pour le moteur
   (M08 / M09 / M12) et des rendus dans la mission plus tard. Film / Images +3 chacun : **non obtenus** par ASYNC seul.
2. **Fin de mission en tâche de fond sans la carte « Ouvrir la maquette 3D » ni ses bons** : `publierDansConversation`
   (copilot-chat/agent/mission-fond.ts) publie les blocs et `projet_mission`, pas `maquette_3d`. Sans effet tant que
   M07 finit dans la tranche du chat (cas actuel). Proposition pour l'agent copilot-chat :

   AVANT (`publierDansConversation`)
   ```ts
   const pm = projetMissionDeLIssue(issue);
   …
   const r = pm ? await insertion.select('id').single() : await insertion;
   if (r.error) throw new Error(`publication dans la conversation : ${r.error.message ?? 'erreur'}`);
   if (!pm) return;
   …
     const t = await db.from('copilot_tool_calls').insert(ligneOutilProjetMission(m, messageId, pm));
   ```
   APRÈS
   ```ts
   const pm = projetMissionDeLIssue(issue);
   // MISSION-ASYNC-1 : carte « Ouvrir la maquette 3D » (M07 maquette) et bons M14 / M15, comme le chemin synchrone.
   const maquette = issue.rapport.statut === 'terminee'
     ? carteAvecBons(carteMaquetteDuRapport(issue.rapport.donneesLivrees), bonsDuRapport(issue.rapport.aLaLivraison)) : null;
   …
   const r = pm || maquette ? await insertion.select('id').single() : await insertion;
   if (r.error) throw new Error(`publication dans la conversation : ${r.error.message ?? 'erreur'}`);
   if (!pm && !maquette) return;
   …
     const t = await db.from('copilot_tool_calls').insert(ligneOutilProjetMission(m, messageId, pm, maquette));
   // ligneOutilProjetMission : data = { …, ...(pm ? { projet_mission: pm } : {}), ...(maquette ? { maquette_3d: maquette } : {}) }
   ```
   À vérifier par cet agent : `donneesLivrees` / `aLaLivraison` du rapport d'une tranche contiennent-ils les modules
   livrés dans les tranches PRÉCÉDENTES (sinon les relire dans le point de reprise) ; test à ajouter dans
   `mission-fond.test.ts`.
3. Concurrence des deux tâches chaque minute sur copilot-chat (tick + avancer) : prévue (tenue compare-and-set ; le
   tick ne prend une mission qu'après expiration du bail de 15 min ; une mission prise par le tick n'est plus reprise
   par la route).
4. `cron.job_run_details` : 72 923 lignes / 46 Mo sans purge ; +1 440 lignes / jour. Pas urgent.
5. Limite de 100 secrets Supabase : +1 secret obligatoire (`COPILOT_MISSION_FOND_SECRET`), +1 si l'interrupteur est posé
   en secret individuel.
6. Coût : aucun achat. Essai ≈ 111 jetons internes du compte d'Albé (≈ 11,10 € HT en valeur de grille, pas de dépense
   réelle) ; invocations supplémentaires négligeables.

## 6. Décisions pour Albé

- **D-MA1-1** Appliquer PA-1 corrigée + allumer `COPILOT_MISSION_ASYNC` selon § 4 — oui / non / plus tard (recommandé :
  oui pour l'essai, le gain immédiat étant surtout la robustesse, cf. § 5.1).
- **D-MA1-2** Secret Vault créé par l'interface Vault (recommandé) ou par `vault.create_secret` dans l'éditeur SQL.
- **D-MA1-3** Interrupteur en secret individuel (essai, retour simple) ou dans `COPILOT_INTERRUPTEURS` (définitif).
- **D-MA1-4** Confier la proposition § 5.2 à l'agent copilot-chat — oui / non.
- **D-MA1-5** Tâche de purge de `cron.job_run_details` (ex. garder 7 jours) — plus tard / non.
- **D-PA-6** (toujours ouverte) : prévenir l'utilisateur hors du chat (courriel / notification) à la fin d'une mission de fond.

## 7. Récapitulatif pour Codex

```
MISSION-ASYNC-1 (16/12/2026) — dépôt mimmoza-front-v2, branche mission-async-1 depuis main 3de15f87.
Objet : préparer la mission à la carte en tâche de fond (migration à décider PA-1 + interrupteur COPILOT_MISSION_ASYNC).
Rien d'appliqué/déployé. copilot-chat NON modifié.
Chaîne : validation du devis → réservation (agent_mission_reserver) + point de reprise agent_missions.etat.mission_file
(async=true) + 1re tranche ≤ 45 s dans le chat ; reste : pg_cron « mission-carte-avancer » chaque minute → pg_net POST
copilot-chat {"interne":"mission_carte_avancer"} avec Authorization: Bearer <Vault agent_service_role_key> et
x-mimmoza-mission-fond: <Vault mission_fond_secret> (= secret de fonction COPILOT_MISSION_FOND_SECRET, ≥ 32 car.) ;
≤ 5 missions, tranche ≤ 60 s, tenue compare-and-set dans agent_missions.worker, bail 15 min ; filet : agent-missions-tick
clôt une mission abandonnée. Débit par module au moment où le résultat est montré ; panne sans résultat = remboursé.
État base 16/12 : pg_cron/pg_net/Vault présents ; tâche mission-carte-avancer absente ; Vault mission_fond_secret ABSENT ;
RPC de facturation SECURITY DEFINER service_role seul (OK pour la route) ; 0 mission de fond ; mission_module_terminer_vues
absente (non utilisée tant que M14 = bons).
Correction (commit e3e98efc) : supabase/migrations_a_decider/20261209150000_pa1_mission_carte_avancer_cron.sql — gardes
qui lèvent une exception (au lieu de ne rien faire / créer une tâche muette) si pg_cron/pg_net/Vault absents ou si les
secrets Vault agent_service_role_key / mission_fond_secret (≥ 32) manquent ; commande de la tâche inchangée ; aucune
fonction ni GRANT (rien à corriger pour SECURITY-DEFINER-1). .verification.sql enrichi (longueur du secret sans valeur,
droits RPC, net._http_response) ; .rollback.sql : suppression du secret Vault en commentaire.
Test : src/spaces/copilot/missionAsync1Migration.test.ts (7). npm test 2615/2599/0 ; npx tsc -b 0 erreur.
Procédure : secret (PowerShell RandomNumberGenerator → supabase secrets set COPILOT_MISSION_FOND_SECRET + Vault UI
mission_fond_secret) → migration (Get-Content -Raw -Encoding UTF8 … | Set-Clipboard, éditeur SQL) → vérif à vide
({"eteint":true}) → supabase secrets set COPILOT_MISSION_ASYNC=actif → vérif ({"eteint":false,…}) → mission M01+M04 →
requêtes de suivi. Retour : unset COPILOT_MISSION_ASYNC, .rollback.sql, (option) secret Vault + unset FOND_SECRET.
Constat : avec M07 maquette + M14/M15 en bons, aucun exécutant long → gain surtout de robustesse, pas Film/Images.
Proposition non appliquée (copilot-chat/agent/mission-fond.ts, publierDansConversation) : publier aussi maquette_3d +
bons en fin de mission de fond.
Journal : docs/mon-petit-promoteur/MISSION-ASYNC-1.md
```
