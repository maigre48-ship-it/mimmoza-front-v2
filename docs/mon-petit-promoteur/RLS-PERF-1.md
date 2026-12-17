# RLS-PERF-1 — 17/12/2026

> **17/12/2026 — APPLIQUÉE EN PRODUCTION vers 15 h 03** (vérifiée « réécrite | 125 », 325 politiques). Incident : l'éditeur
> SQL a renvoyé « relation rls_perf_1_attendu does not exist » (table temporaire non partagée entre instructions). Le
> retour arrière a été **réécrit en un seul bloc DO** et la vérification ramenée à **une seule requête** par SECU-ADMIN-1
> (voir `SECU-ADMIN-1.md` et `MIGRATIONS-APPLIQUEES.md`, MEP 51). Les sections ci-dessous restent l'historique.

Branche `rls-perf-1`, partie de `main` 27315dd4 (MEP 50). Base de production `fwvrqngbafqdaekbdfnm` : **lecture seule**
(SELECT et conseillers Supabase). Aucune migration appliquée, aucun déploiement, aucun push, aucune installation.
`supabase/functions/` non touché. Suite du classement MENAGE-3 (§ 4, alertes laissées « à décider »).

## 1. Ce que dit le conseiller (relevé du 17/12/2026)

| Alerte | Nombre | En français simple |
|---|---|---|
| `auth_rls_initplan` (ATTENTION) | **125 politiques sur 66 tables** | ces politiques RLS appellent `auth.uid()` **pour chaque ligne examinée**. Écrite `( SELECT auth.uid() AS uid)`, la même valeur est calculée **une fois par requête** (« InitPlan »). Seule fonction en cause : `auth.uid()` (aucun `auth.jwt()`, `auth.role()` ni `current_setting()` dans les 125). Toutes en `public`, toutes PERMISSIVE, rôles `{public}` ou `{authenticated}` |
| `multiple_permissive_policies` (ATTENTION) | 72 (= 15 tables × rôles × actions) | plusieurs politiques « permissives » pour le même rôle et la même action : Postgres les évalue **toutes** et garde la ligne si l'une dit oui. **Non réécrit ici** (§ 5) |

Les 61 politiques plus récentes (agent_missions, maquettes_3d, projects, studio_*, organisations, marchand_deals…) sont
**déjà** écrites `( SELECT auth.uid() AS uid)` : elles ne sont pas concernées.

## 2. Les tables qui comptent

Base petite : la plus grosse des 66 tables a 2 285 lignes. Les plus sollicitées (lectures depuis la dernière remise à
zéro des statistiques) :

| Table | Lignes | Lectures | Commentaire |
|---|---:|---:|---|
| `copilot_conversations` | 361 | **1 142 612** | la plus lue de tout le site (chaque message du copilot) |
| `opportunity_watch_events` | 0 | 65 411 | veille ; vide, mais souvent lue |
| `admin_users` | 1 | 47 020 | lue à chaque contrôle « est-ce un administrateur ? » |
| `promoteur_studies` | 8 | 8 042 | 11 574 mises à jour (sauvegardes d'étude) |
| `billing_profiles`, `credit_accounts` | 13 | ≈ 7 000 / 6 000 | soldes de jetons |
| `copilot_messages` | 1 223 | 3 541 | grossit avec chaque conversation |
| `user_events`, `copilot_tool_calls`, `credit_transactions`, `copilot_usage_daily` | 850 à 2 285 | 1 000 à 2 000 | tables qui grossissent le plus vite |

`agent_missions`, `maquettes_3d`, `projects`, `studio_jobs` : déjà au bon format, rien à faire.

**Gain attendu** : aujourd'hui **faible** (moins d'une milliseconde par requête : les tables sont petites et les
lectures passent par un index sur `user_id`). Il devient réel quand une table grossit : sur le banc, lire
200 000 messages en tant qu'utilisateur passe de **66 à 91 ms à 13 à 17 ms** selon les passages (÷ 4 à 7, médiane de 5). C'est surtout une mise en
ordre préventive, qui fait disparaître 125 des 197 alertes « ATTENTION » de performance.

## 3. Fichiers (`supabase/migrations_a_decider/`)

- `20261217140000_rls_perf_1_initplan.sql` — **la** migration. Contient le texte exact des 125 politiques relu en
  base (`pg_policies`) le 17/12/2026, puis :
  - **garde avant** : chacune des 125 politiques doit exister avec ce texte exact (USING et WITH CHECK), la même
    commande, les mêmes rôles, PERMISSIVE ; sinon exception « différente du relevé », **rien n'est fait** ;
  - **réécriture** par `ALTER POLICY … USING (…) WITH CHECK (…)` (pas de DROP/CREATE : nom, commande, rôles,
    permissive restent ceux de Postgres) en remplaçant uniquement `auth.uid()` par `( SELECT auth.uid() AS uid)` ;
  - **contrôle après** : même nom / commande / rôles ; expression identique au caractère près une fois
    `( SELECT auth.uid() AS uid)` ramené à `auth.uid()` ; plus aucune des 125 ne répond au critère de l'alerte ;
    même nombre de politiques par table et au total ; sinon **tout est annulé**. Message final :
    `RLS-PERF-1 : 125 politiques réécrites sur 66 tables, sens inchangé.`
  - fins de ligne : si Git a converti le fichier en CRLF (Windows), les retours chariot sont retirés des textes
    attendus avant comparaison (le texte en base n'en contient aucun) ; éprouvé sur le banc ;
  - `lock_timeout = 5 s` : `ALTER POLICY` verrouille brièvement chaque table jusqu'au COMMIT (< 1 s en tout). Si une
    table est occupée, échec propre (rien n'est fait) : relancer.
- `20261217140000_rls_perf_1_initplan.verification.sql` — lecture seule ; compte l'état des 125 politiques.
- `20261217140000_rls_perf_1_initplan_rollback.sql` — remet **exactement** le texte d'origine (garde : les 125 doivent
  être dans l'état « après migration », sinon rien n'est fait ; contrôle final au caractère près).
- Banc : `essai/essai-rls-perf-1.sh` + `essai/rls-perf-1-socle.sql` (les 68 tables concernées avec leurs colonnes et
  **leurs 151 politiques recréées depuis `pg_policies`**, `auth.uid()` de production, les 4 fonctions
  `is_current_user_admin` / `is_org_admin` / `is_org_member` ×2), `essai/rls-perf-1-donnees.sql` (64 lignes générées par
  table), `essai/rls-perf-1-sonde.sql` (relevé des droits).

## 4. Banc d'essai (PostgreSQL 16 jetable ; la production est en 17.6)

Le texte des 151 politiques recréées sur le banc ressort de `pg_policies` **identique au caractère près** à la
production : les gardes « texte exact » sont donc éprouvées pour de vrai. La sonde relève, pour 4 profils
(utilisateur A, utilisateur B, connecté sans identifiant, anonyme) × 68 tables × 4 actions (lire : nombre + empreinte
md5 des lignes visibles ; modifier ; effacer ; ajouter : liste des 64 insertions acceptées) = **1 088 relevés**, tout
étant annulé après chaque essai.

```
OK  politiques recréées (151)
OK  vérification avant (origine 125;)
OK  lignes du relevé (4 profils × 68 tables × 4 actions) (1088)
OK  A ne voit que ses conversations (16/16)
OK  B ne voit que ses conversations (16/16)
OK  anonyme ne voit rien (0)
OK  plan AVANT : pas d'InitPlan (0)
OK  texte modifié refusé
OK  rien n'a été fait (autre 1;origine 124;)
OK  retour arrière sans migration refusé
OK  politique remise (origine 125;)
OK  migration appliquée (notice)
OK  vérification après (réécrite 125;)
OK  toujours 151 politiques (151)
OK  plus aucune alerte initplan sur le banc (0)
OK  plan APRÈS : InitPlan (auth.uid() calculé une fois) (1)
OK  droits identiques AVANT / APRÈS (1088 relevés)
OK  rejeu refusé
OK  retour arrière appliqué (notice)
OK  vérification après retour (origine 125;)
OK  droits identiques AVANT / RETOUR
OK  retour arrière rejoué refusé
OK  vérification CRLF avant (origine 125)
OK  migration CRLF appliquée
OK  vérification CRLF après (réécrite 125)
OK  vérification LF après (réécrite 125;)
OK  droits identiques AVANT / APRÈS (CRLF)
OK  retour arrière CRLF appliqué
OK  vérification après retour CRLF (origine 125;)
INFO lecture de 200 000 messages : avant 91 ms, après 13 ms (médiane de 5)
=== tout est passé
```

**Contrôle en production (lecture seule, 17/12/2026)** : empreinte md5 des 125 politiques concernées (table, nom,
commande, rôles, USING, WITH CHECK) en base = `72ad332c…` = empreinte du texte inscrit dans la migration ; 325 politiques
au total dans `public`. La garde « texte exact » passera donc telle quelle si rien ne bouge d'ici l'application.

Relancer : `createdb essai_r1 ; PGHOST=… PGPORT=… bash supabase/migrations_a_decider/essai/essai-rls-perf-1.sh`.

## 5. `multiple_permissive_policies` — NON réécrit : à décider table par table

Rappel : entre politiques **permissives**, Postgres fait un **OU**. Une politique `false` (« no_delete ») n'interdit
donc **rien** ; deux politiques identiques ne coûtent qu'une évaluation en plus. Fusionner = supprimer / réécrire des
politiques : un oubli peut **ouvrir** ou **fermer** un accès. Rien n'est fait ici.

| Table | Ce qui se chevauche | Ce qu'il faudrait faire | Risque |
|---|---|---|---|
| `admin_users` | SELECT : 4 politiques (`admin_users_select_own_row`, `user can read own admin row`, `users can read own admin row` = toutes `auth.uid() = user_id`, + `admin_users_select_self_or_admin`) ; INSERT / UPDATE / DELETE : `…_admin_only` (= administrateur) + `…_service_only` et `…_no_…` (= `false`) | garder 1 politique « sa ligne » + 1 « administrateur » ; supprimer les doublons et les 6 politiques `false` (elles ne bloquent rien) | **faible** pour les doublons ; attention : les noms « no_delete » laissent croire à une interdiction qui **n'existe pas** — aujourd'hui un administrateur peut bien insérer / modifier / supprimer dans `admin_users` (par `…_admin_only`). À confirmer que c'est voulu |
| `credit_accounts`, `credit_transactions` | SELECT : 2 politiques identiques « sa ligne » + 1 « administrateur actif » | supprimer un des deux doublons ; éventuellement fusionner « sa ligne OU administrateur » | faible (doublons exacts) |
| `promoteur_studies` | ALL : `promoteur_studies_owner` et `users_own_studies` **identiques** | en supprimer une | faible (doublon exact) |
| `logements_sociaux_sne`, `logements_sociaux_sru` | SELECT authenticated : 2 politiques `true` | en supprimer une | nul (lecture publique de toute façon) |
| `invoices`, `invoice_lines`, `quotes`, `quote_lines` | ALL : `admin full …` (administrateur dont `is_active IS NOT FALSE`) + `…_admin_all` (`is_current_user_admin()` = `is_active = true`) ; SELECT : + « le client lit ses factures / devis » | garder une seule règle administrateur | **moyen** : les deux règles ne sont pas strictement identiques (un administrateur avec `is_active` vide passe l'une, pas l'autre). Aujourd'hui sans effet (1 administrateur, actif) mais il faut choisir laquelle garder |
| `projects`, `projet_versions` | propriétaire + membre d'organisation + « moteur bail » | rien : ce sont **trois droits différents** voulus | fusionner en une seule politique OU n'apporte presque rien et rend la relecture plus dure. **Laisser** |
| `revue_commentaires` | propriétaire du job + relecteur par lien | rien : deux publics différents (propriétaire connecté / relecteur anonyme) | **Laisser** |
| `usage_couts`, `sources_donnees_reference` | propriétaire + administrateur ; ALL admin + SELECT admin | `usage_couts` : laisser ; `sources_donnees_reference` : la politique SELECT est incluse dans la ALL → peut être supprimée | faible |

Proposition : un lot ultérieur « RLS-PERF-2 » limité aux **doublons exacts** (`admin_users` ×2, `credit_accounts`,
`credit_transactions`, `promoteur_studies`, `logements_sociaux_*`, `sources_donnees_reference` SELECT) et aux politiques
`false`, avec le même banc (1 088 relevés identiques avant / après). Les factures / devis : décision d'Albé d'abord.

## 6. Ordre d'application pour Albé (un fichier à la fois, éditeur SQL de Supabase, jamais `supabase db push`)

Indépendant des migrations MEP 50 (purge cron, index, mission sans amont). De préférence à une heure calme.

```powershell
# 1) Vérification AVANT — attendu : une ligne « origine | 125 | (vide) », puis politiques_public = 325
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217140000_rls_perf_1_initplan.verification.sql' | Set-Clipboard
```
→ coller dans l'éditeur SQL, Run. Toute ligne « absente » ou « autre » : **ne pas continuer**.

```powershell
# 2) Migration — attendu : « Success. No rows returned » (notice : 125 politiques réécrites sur 66 tables, sens inchangé)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217140000_rls_perf_1_initplan.sql' | Set-Clipboard
```
Si erreur « différente du relevé » : rien n'a été fait, me donner le nom de la politique. Si « lock timeout » : relancer.

```powershell
# 3) Vérification APRÈS — attendu : une ligne « réécrite | 125 | (vide) », politiques_public = 325 (inchangé)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217140000_rls_perf_1_initplan.verification.sql' | Set-Clipboard
```
Puis Advisors › Performance : l'alerte « Auth RLS Initialization Plan » doit tomber de 125 à 0. Essai rapide sur le site :
ouvrir le copilot (conversations visibles), le solde de jetons, une étude promoteur.

**Retour arrière** (si un écran ne montre plus ses données) :
```powershell
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261217140000_rls_perf_1_initplan_rollback.sql' | Set-Clipboard
```
attendu : « Success » (notice : 125 politiques remises au texte d'origine) ; la vérification redonne « origine | 125 ».

## 7. Décisions pour Albé

1. **Appliquer RLS-PERF-1** (125 politiques, sens prouvé identique sur le banc) ? Gain faible aujourd'hui, préventif. Recommandé : oui.
2. **Doublons `multiple_permissive_policies`** : lancer un lot RLS-PERF-2 limité aux doublons exacts et aux politiques `false` ?
3. **Factures / devis** : quelle règle administrateur garder (`is_active = true` strict, recommandé, ou `is_active IS NOT FALSE`) ?
4. **`admin_users`** : un administrateur peut aujourd'hui ajouter / modifier / supprimer des administrateurs depuis le site (les politiques « no_… » / « service_only » à `false` ne l'empêchent pas). Voulu ?

## 8. Liste des 125 politiques réécrites (par table, de la plus lue à la moins lue)

| Table | Lignes | Lectures (seq + index) | Politiques réécrites (commande) |
|---|---:|---:|---|
| `copilot_conversations` | 361 | 1142612 | `copilot_conv_owner_delete` (DELETE), `copilot_conv_owner_insert` (INSERT), `copilot_conv_owner_select` (SELECT), `copilot_conv_owner_update` (UPDATE) |
| `opportunity_watch_events` | 0 | 65411 | `oevents_select` (SELECT), `oevents_update` (UPDATE) |
| `admin_users` | 1 | 47020 | `admin_users_select_own_row` (SELECT), `user can read own admin row` (SELECT), `users can read own admin row` (SELECT) |
| `promoteur_studies` | 8 | 8042 | `promoteur_studies_owner` (ALL), `users_own_studies` (ALL) |
| `billing_profiles` | 13 | 6955 | `User: own profile` (SELECT) |
| `credit_accounts` | 13 | 6055 | `User can read own credit account` (SELECT), `credit_accounts_select_admin` (SELECT), `credit_accounts_select_own` (SELECT) |
| `copilot_messages` | 1223 | 3541 | `copilot_msg_owner_select` (SELECT) |
| `user_ai_preferences` | 1 | 2874 | `uap_delete_own` (DELETE), `uap_insert_own` (INSERT), `uap_select_own` (SELECT), `uap_update_own` (UPDATE) |
| `copilot_usage_daily` | 92 | 1705 | `copilot_usage_owner_select` (SELECT) |
| `organisation_members` | 0 | 1569 | `memberships: select my orgs` (SELECT) |
| `user_events` | 2285 | 1457 | `ue_delete_own` (DELETE), `ue_insert_own` (INSERT), `ue_select_own` (SELECT) |
| `copilot_tool_calls` | 852 | 1325 | `copilot_tool_owner_select` (SELECT) |
| `project_followups` | 0 | 1192 | `project_followups_owner` (ALL) |
| `users_profiles` | 0 | 1062 | `user_can_select_own_profile` (SELECT) |
| `copilot_credit_ledger` | 0 | 935 | `copilot_credit_owner_select` (SELECT) |
| `ao_watch_events` | 1 | 828 | `ao_watch_events_select_own` (SELECT), `ao_watch_events_update_own` (UPDATE) |
| `ao_watches` | 1 | 736 | `ao_watches_delete_own` (DELETE), `ao_watches_insert_own` (INSERT), `ao_watches_select_own` (SELECT), `ao_watches_update_own` (UPDATE) |
| `credit_transactions` | 1295 | 732 | `User can read own credit transactions` (SELECT), `credit_transactions_select_admin` (SELECT), `credit_transactions_select_own` (SELECT) |
| `user_watchlists` | 12 | 719 | `user_watchlists_owner_rw` (ALL) |
| `banque_dossiers` | 2 | 685 | `banque_dossiers_delete_own` (DELETE), `banque_dossiers_insert_own` (INSERT), `banque_dossiers_select_own` (SELECT), `banque_dossiers_update_own` (UPDATE) |
| `apporteur_deals` | 8 | 664 | `apporteur_deals_delete` (DELETE), `apporteur_deals_insert` (INSERT), `apporteur_deals_select` (SELECT), `apporteur_deals_update` (UPDATE) |
| `copilot_studio3d_drafts` | 11 | 572 | `studio3d_draft_read_owner` (SELECT) |
| `analyses` | 0 | 509 | `analyses_insert_own` (INSERT), `analyses_select_own` (SELECT), `analyses_update_own` (UPDATE) |
| `api_keys` | 7 | 485 | `api_keys_insert_own` (INSERT), `api_keys_select_own` (SELECT), `api_keys_update_own` (UPDATE) |
| `opportunity_watches` | 0 | 392 | `owatches_delete` (DELETE), `owatches_insert` (INSERT), `owatches_select` (SELECT), `owatches_update` (UPDATE) |
| `copilot_analyses` | 0 | 334 | `copilot_analysis_owner_select` (SELECT) |
| `copilot_action_runs` | 28 | 301 | `copilot_action_runs_owner_insert` (INSERT), `copilot_action_runs_owner_select` (SELECT) |
| `plu_user_overrides_v1` | 1 | 291 | `plu_user_overrides_v1_owner_rw` (ALL) |
| `free_quick_analysis_usage` | 0 | 280 | `lecture de son quota d'analyses gratuites` (SELECT) |
| `user_onboarding` | 1 | 280 | `user_onboarding création de la sienne` (INSERT), `user_onboarding lecture de la sienne` (SELECT), `user_onboarding modification de la sienne` (UPDATE) |
| `project_unlocks` | 6 | 235 | `own_unlocks_select` (SELECT) |
| `invoices` | 1 | 131 | `admin full invoices` (ALL), `client reads own invoices` (SELECT) |
| `promoteur_profiles` | 3 | 131 | `promoteur_profiles_owner_delete` (DELETE), `promoteur_profiles_owner_insert` (INSERT), `promoteur_profiles_owner_update` (UPDATE), `promoteur_profiles_select` (SELECT) |
| `listing_photos` | 0 | 124 | `Uploader photo seulement pour ses listings` (INSERT) |
| `quotes` | 1 | 105 | `admin full quotes` (ALL), `client reads own quotes` (SELECT) |
| `user_watchlist_matches` | 1 | 100 | `user_watchlist_matches_owner_ro` (SELECT) |
| `deal_unlocks` | 5 | 91 | `deal_unlocks_select` (SELECT) |
| `promoteur_study_steps` | 6 | 88 | `promoteur_study_steps_owner_rw` (ALL) |
| `api_usage_logs` | 9 | 85 | `api_usage_select_own` (SELECT) |
| `implantation_sessions` | 0 | 70 | `insert_own_sessions` (INSERT), `select_own_sessions` (SELECT), `update_own_sessions` (UPDATE) |
| `copilot_parcel_dossier_events` | 0 | 66 | `dossier events select owner` (SELECT) |
| `opportunities` | 1 | 46 | `opportunities_own` (ALL) |
| `token_ledger` | 0 | 44 | `User: own ledger` (SELECT) |
| `market_refresh_usage` | 2 | 43 | `market_refresh_usage_own` (ALL) |
| `api_comptes` | 1 | 33 | `api_comptes_select_own` (SELECT) |
| `watch_zones` | 3 | 28 | `watch_zones_delete_own` (DELETE), `watch_zones_insert_own` (INSERT), `watch_zones_select_own` (SELECT), `watch_zones_update_own` (UPDATE) |
| `invoice_lines` | 1 | 27 | `admin full invoice_lines` (ALL), `client reads own invoice_lines` (SELECT) |
| `market_zone_refresh_log` | 0 | 17 | `users_read_own_logs` (SELECT) |
| `sourcing_items` | 3 | 13 | `Users can delete their own items` (DELETE), `Users can insert their own items` (INSERT), `Users can update their own items` (UPDATE), `Users can view their own items` (SELECT) |
| `watchlist_alert_notifications` | 1 | 12 | `watchlist_alert_notifications_owner_ro` (SELECT) |
| `quote_lines` | 1 | 11 | `admin full quote_lines` (ALL), `client reads own quote_lines` (SELECT) |
| `copilot_parcel_dossiers` | 0 | 10 | `dossier delete owner` (DELETE), `dossier insert owner` (INSERT), `dossier select owner` (SELECT), `dossier update owner` (UPDATE) |
| `billing_invoices` | 0 | 9 | `User: own invoices` (SELECT) |
| `market_watch_zones` | 3 | 8 | `market_watch_zones_own` (ALL) |
| `smartscore_history` | 0 | 8 | `smartscore_history_owner_rw` (ALL) |
| `pipeline_alerts` | 0 | 7 | `pipeline_alerts_owner_rw` (ALL) |
| `user_opportunity_views` | 0 | 5 | `user_opportunity_views_insert_own` (INSERT), `user_opportunity_views_select_own` (SELECT), `user_opportunity_views_update_own` (UPDATE) |
| `comparison_sessions` | 0 | 4 | `comparison_sessions_owner_all` (ALL) |
| `plan_relectures` | 0 | 4 | `plan_relectures_select_proprietaire` (SELECT), `plan_relectures_update_proprietaire` (UPDATE) |
| `smartscore_user_weights` | 0 | 4 | `smartscore_user_weights_owner_rw` (ALL) |
| `email_envois` | 0 | 3 | `email_envois lecture des siens` (SELECT) |
| `opportunity_events` | 0 | 3 | `opportunity_events_own` (SELECT) |
| `copilot_free_message_usage` | 0 | 2 | `lecture de son quota de messages Mimmo` (SELECT) |
| `quick_analysis_tickets` | 0 | 2 | `lecture de ses tickets d'analyse rapide` (SELECT) |
| `user_zone_notifications` | 0 | 2 | `user_zone_notifications_owner_rw` (ALL) |
| `email_preferences` | 0 | 1 | `email_preferences création des siennes` (INSERT), `email_preferences lecture des siennes` (SELECT), `email_preferences modification des siennes` (UPDATE) |
