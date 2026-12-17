# MENAGE-3 — 17/12/2026

Branche `menage-3`, partie de `main` a9c3ab91 (MEP 49). Base de production `fwvrqngbafqdaekbdfnm` : **lecture seule**
(SELECT et conseillers Supabase). Aucune migration appliquée, aucun déploiement, aucun push, aucune installation.
`supabase/functions/copilot-chat` non touché.

## 1. État en base relevé le 17/12/2026 (vers 9 h 25 UTC)

| Constat | Valeur |
|---|---|
| `cron.job_run_details` | **74 257 lignes, 47 Mo**, depuis le 20/02/2026 ; **61 460** terminées depuis plus de 7 jours ; 0 sans fin |
| Exécutions par jour | ≈ 1 830, dont ≈ 1 440 pour `agent-missions-tick` (68 950 lignes sur 74 257) |
| Colonnes | `jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time` (timestamptz) |
| pg_cron | 1.6.4 ; table possédée par `supabase_admin`, `postgres` a le droit DELETE |
| Tâches (`cron.job`) | 9 : `refresh_macro_rates_daily` (6 h 10), `gtfs-weekly-ingest` (lundi 3 h), `opportunity-watch-daily` (6 h), `ao-watch-daily` (7 h 17), `api-keys-remise-a-zero-mensuelle` (le 1er, 0 h 05), `agent-missions-tick` (chaque minute), `agent-proactif-nuit` (8 h 13), `rendu-commandes-orphelines` (5 min), `copilot-reservations-orphelines` (15 min) — heures UTC. **Aucune ne purge l'historique.** Pas de `mission-carte-avancer` (PA-1 non appliquée) |
| `net._http_response` (pg_net) | 364 lignes mais **109 Mo** (gonflement : pg_net supprime ses réponses au bout de 6 h, la place n'est pas rendue) ; table de `supabase_admin` : hors de portée d'une migration |
| Taille de la base | 16 Go |
| Grille active | `2026-12-i` (`ffabbe20`), publiée depuis Administration › Tarifs le 15/12/2026 à 20 h 34 |

## 2. Lot 1 — purge de l'historique des tâches planifiées

Fichiers (`supabase/migrations_a_decider/`) :
- `20261217100000_menage3_purge_cron_historique.sql` — crée la tâche `menage3-purge-historique-cron`, **chaque jour à
  4 h 23 UTC** (5 h 23 à Paris en hiver : aucune autre tâche entre 3 h le lundi et 6 h), qui exécute
  `delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days'`, puis fait la même
  purge une première fois (≈ 61 000 lignes). Gardes : pg_cron présent, colonnes `start_time`/`end_time` présentes, tâche
  pas déjà créée, **aucune tâche existante qui purge déjà `job_run_details`** (sinon exception, pour ne pas doubler).
  Contrôle final : tâche active + plus aucune ligne de plus de 7 jours, sinon tout est annulé.
- `….verification.sql` (lecture seule), `…_rollback.sql` (retire la tâche ; les lignes purgées ne reviennent pas —
  ce n'est qu'un journal d'exécution).

Effet attendu : ≈ 13 000 lignes gardées (7 jours). Le fichier sur disque ne rétrécit pas tout de suite (la place est
réutilisée par les nouvelles lignes) ; un compactage (`VACUUM FULL`) n'est pas possible pour `postgres` sur une table de
`supabase_admin` et n'est pas nécessaire.

## 3. Lot 2 — marquage des migrations déjà appliquées

Preuve en base relue le 17/12/2026 ; 3 lignes `-- [APPLIQUÉE EN PRODUCTION] … NE PAS RÉAPPLIQUER.` ajoutées en tête,
la mention « À DÉCIDER / NON APPLIQUÉE » de l'en-tête remplacée, registre `MIGRATIONS-APPLIQUEES.md` mis à jour.

| Fichier | Appliquée | Preuve |
|---|---|---|
| `20261212200000_securite_definer_1.sql` | 14/12/2026 (MEP 30) | les 22 surcharges retirées au navigateur sont en `{postgres, service_role}` ; `_revue_est_proprietaire` = authenticated sans anon (voulu) ; corps de `spend_credits`, `apply_token_ledger_entry`, `moteur_job_avancer` = md5 du fichier |
| `20261212220100_secu_apporteur_1_etape2.sql` | 14/12/2026 (MEP 30) | `apporteur_deals_update` = `(auth.uid() = user_id)` en USING et WITH CHECK |
| `20261212220000_secu_apporteur_1.sql` (étape 1) | 12/12/2026 (déjà au registre, fichier non marqué) | `apporteur_deals_select` sans clause `depose` ; `own_unlocks_insert` absente ; vue `v_apporteur_deals_pool` `security_invoker=false, security_barrier=true`, anon retiré |
| `20261215180000_menage2_admin_adjust_copilot_credits.sql` | **entre le 16 et le 17/12/2026, non tracée** | corps en base = fichier (md5 `6ff06d28…`, fin de ligne CRLF) ; écrit dans `credit_accounts` |
| `20261215180100_menage2_admin_copilot_soldes_reels.sql` | **idem** | `admin_copilot_users` / `admin_copilot_stats` = fichier (md5 `6ea12888…`, `0c4e76e1…`) |
| `20261212120000_admin_missions_carte_tableau_bord.sql` | **entre le 15 et le 17/12/2026, non tracée** | fonction présente, md5 `2b6c270a…` = fichier, ACL `{postgres, authenticated, service_role}` |

Vérifiées **non appliquées** (objet absent) : PA-1, BILAN-BASE-1, FILM-MISSION-1 (index d'idempotence), IMAGES-MISSION-1,
STRIPE-TARIFS-1, STRIPE-SERVICE-1, GRILLE-UNIQUE-1 (`2026-12-h`), DVF-SUITE-1 M4, DVF-A2 M4, INSEE-POP-1.
**`20261210120000_offre_grille_2026_12_d.sql`** : une version `2026-12-d` existe, mais publiée depuis l'administration
(journal n° 1), pas par ce fichier → non marqué ; **ne peut plus être appliqué tel quel** (nom déjà pris).

## 4. Lot 3 — conseillers Supabase (17/12/2026)

### Sécurité
| Gravité | Alerte | Nombre | En français simple | Décision |
|---|---|---|---|---|
| ERREUR | `security_definer_view` | 1 | la vue `v_apporteur_deals_pool` s'exécute avec les droits de son propriétaire | **voulu** (SECU-APPORTEUR-1 : la vue filtre elle-même par `auth.uid()`, `security_barrier`, anon retiré). Rien à faire |
| ERREUR | `rls_disabled_in_public` | 1 | `spatial_ref_sys` (table des systèmes de coordonnées de PostGIS) sans RLS | table de PostGIS, données publiques, propriétaire `supabase_admin` : on ne peut pas la modifier. Rien à faire |
| ATTENTION | `anon_security_definer_function_executable` | 8 | 8 fonctions « à droits élevés » appelables sans être connecté | `report_client_error`, `revue_lien_info`, `revue_lien_courant`, `_revue_job_courant` : **voulu** (page d'erreur, liens de revue) ; `st_estimatedextent` ×3 : PostGIS, hors de portée ; `dvf_date_max` : donne seulement la date de la dernière vente DVF ; elle est appelée par 3 fonctions SECURITY INVOKER ouvertes à anon/authenticated (`dvf_market_kpis_depcom_v1`, `dvf_market_trend_depcom_v1`, `dvf_market_trend_commune_v1`) : la fermer pourrait casser ces appels → **pas de migration**, à laisser |
| ATTENTION | `authenticated_security_definer_function_executable` | 72 | 72 fonctions « à droits élevés » appelables par tout compte connecté | en très grande majorité **voulu** : RPC du site avec garde interne (`admin_*` : `is_current_user_admin`, `agent_*`, `moteur_*` : exécutant, `revue_*`, `unlock_project`, `debloquer_apporteur_deal`…) ou fonctions utilisées par les politiques RLS (`is_org_*`, `is_current_user_admin`, `moteur_bail_*`). À revoir un jour, **à décider** : `generate_invoice_number` / `generate_quote_number` (un compte peut faire avancer la numérotation), `get_dvf_comps_v1` / `get_dvf_estimate_v3` (appelées par le site : à garder). Aucune migration préparée : chaque retrait demande de relire l'appel du site |
| ATTENTION | `extension_in_public` | 4 | `unaccent`, `postgis`, `pg_net`, `pg_trgm` installées dans le schéma `public` | déplacer casserait des fonctions et des index existants ; risque > gain. **Non** |
| INFO | `rls_enabled_no_policy` | 88 | RLS active sans politique : seul le service_role lit et écrit | **voulu** (tables de référence et internes, 4 tables de `sauvegardes_securite`) |
| — | `function_search_path_mutable` | **0** | aucune fonction sans `search_path` fixé | rien à corriger (la proposition « search_path » de la demande est donc sans objet) |

### Performance
| Gravité | Alerte | Nombre | En français simple | Décision |
|---|---|---|---|---|
| ATTENTION | `auth_rls_initplan` | 125 (≈ 60 tables) | les politiques RLS appellent `auth.uid()` pour **chaque ligne** au lieu d'une fois ; correction = écrire `(select auth.uid())` | touche des **politiques RLS** : **à décider**, lot dédié avec tests (gain faible aujourd'hui : tables de quelques centaines de lignes) |
| ATTENTION | `multiple_permissive_policies` | 72 | plusieurs politiques « permissives » pour le même rôle et la même action : PostgreSQL les évalue toutes | fusionner = réécrire des politiques RLS : **à décider**, même lot |
| INFO | `unindexed_foreign_keys` | 61 | clés étrangères sans index : suppression du parent et jointures plus lentes | **3 index préparés** (§ 5) ; les 55 autres portent sur des tables de moins de 50 lignes : aucun gain |
| INFO | `unused_index` | 253 (≈ 62 Mo) | index jamais utilisés depuis le démarrage (29/01/2026) | **à décider** : beaucoup servent à des usages rares (administration, purges) ; ne rien supprimer à l'aveugle |
| INFO | `no_primary_key` | 19 | tables sans clé primaire (tables d'import brutes, `dvf_2025_s1`, `dvf_2025_s2`, `dvf_2026_s1`, `bpe_equipements`…) | **à décider** : ajouter une clé sur 1,7 M de lignes DVF = réécriture lourde ; tables d'import brutes supprimables plutôt (lot à part) |
| INFO | `auth_db_connections_absolute` | 1 | le service d'authentification est limité à 10 connexions fixes | réglage du tableau de bord Supabase (pas de SQL) ; utile seulement si l'instance grossit |

## 5. Lot 3 — index de clés étrangères préparés

`20261217100100_menage3_index_cles_etrangeres.sql` (+ `.verification.sql`, `_rollback.sql`) :
`mobility_stops(dataset_id)` (59 511 lignes, ingestion GTFS), `copilot_tool_calls(message_id)` (852 lignes, 217 suppressions
de messages), `copilot_tool_calls(user_id)` (suppression de compte). Gardes : tables et clés étrangères présentes, aucun index
déjà là (ni du même nom, ni commençant par la colonne). `lock_timeout` 5 s. Sans `CONCURRENTLY` (l'éditeur SQL travaille en
transaction) : construction < 1 s, verrou bref en écriture seulement. Aucun effet sur le site ni sur les droits.

## 6. Ordre d'application (Albé, éditeur SQL, UN fichier à la fois, jamais `supabase db push`)

Aucun ordre imposé entre les deux ; proposé :

1. **Purge de l'historique cron**
   ```powershell
   cd C:\Users\maigr\Dev\mimmoza-front-v2
   Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217100000_menage3_purge_cron_historique.verification.sql | Set-Clipboard
   ```
   Coller dans l'éditeur SQL → **AVANT** : 9 tâches, colonne `purge_historique` = false partout ; ≈ 74 000 lignes,
   ≈ 47 Mo, `plus_de_7_jours` ≈ 61 000 ; requête 3 vide.
   ```powershell
   Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217100000_menage3_purge_cron_historique.sql | Set-Clipboard
   ```
   Coller, exécuter → « Success », message `MENAGE-3 : purge initiale : ≈ 61 000 ligne(s) supprimée(s).`
   Relancer la vérification → **APRÈS** : 10 tâches dont `menage3-purge-historique-cron | 23 4 * * * | true | true` ;
   ≈ 13 000 lignes ; `plus_de_7_jours` = 0. **Le 18/12 après 5 h 23** : requête 3 = une ligne `succeeded`.
2. **Index des clés étrangères**
   ```powershell
   Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217100100_menage3_index_cles_etrangeres.verification.sql | Set-Clipboard
   ```
   **AVANT** : 1re requête 0 ligne ; 2e requête 3 lignes (les clés étrangères).
   ```powershell
   Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261217100100_menage3_index_cles_etrangeres.sql | Set-Clipboard
   ```
   Coller, exécuter → « Success ». **APRÈS** : 1re requête 3 lignes, `valide` = true.
3. Après chaque application : l'inscrire au registre `MIGRATIONS-APPLIQUEES.md` et ajouter les 3 lignes de marquage en tête
   du fichier (règle 2).

Toute garde qui ne trouve pas l'état attendu lève une exception `MENAGE-3 : …` et **rien n'est fait**.

## 7. Essais
- Banc PostgreSQL 16 jetable : `supabase/migrations_a_decider/essai/essai-menage3.sh` (schéma `cron` factice) — 22 contrôles
  OK : purge (14 jours → 7 jours, ligne sans heure gardée, rejeu refusé, purge existante refusée, pg_cron absent refusé,
  colonne absente refusée, retour arrière et son rejeu), index (3 valides, rejeu refusé, index équivalent refusé, clé
  étrangère absente refusée, retour arrière).
- `src/spaces/admin/lib/menage3Migrations.test.ts` (4 tests, lecture des fichiers) ; `npm test` : 2619 tests, 2603 réussis,
  0 échec, 16 ignorés (base 2615 / 2599 / 0) ; `npx tsc -b` : 0 erreur.

## 8. Décisions pour Albé
1. Appliquer la purge de l'historique cron (recommandé, sans risque).
2. Appliquer les 3 index (recommandé, gain modeste, sans risque).
3. Confirmer que MENAGE-2 et le tableau de bord des missions ont bien été appliqués par vous (constaté en base, date non tracée).
4. `offre_grille_2026_12_d.sql` : à classer « ne plus appliquer » (la grille `2026-12-d` existe déjà, publiée depuis l'administration).
5. Plus tard, lot dédié « RLS » : `(select auth.uid())` dans 125 politiques et fusion des politiques en double (à tester).
6. Plus tard : tables d'import brutes sans clé primaire / index inutilisés (62 Mo) / numérotation des factures et devis.
