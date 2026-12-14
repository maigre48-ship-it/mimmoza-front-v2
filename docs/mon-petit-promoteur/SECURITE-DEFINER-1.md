# SECURITE-DEFINER-1 — fonctions SECURITY DEFINER appelables depuis le navigateur

*12/12/2026, agent SECURITE-DEFINER-1. Base `fwvrqngbafqdaekbdfnm` lue en lecture seule ; code lu sur `origin/main` = `1333ad25` (production). **Rien n'a été appliqué, poussé ni déployé.***

## 1. Synthèse

**Les 87 fonctions SECURITY DEFINER (hors postgis `st_*`) classées :**

| Classe | Nombre | Ce que propose la migration |
|---|---|---|
| **A** — correctement gardée (garde vérifiée, y compris son corps) | **57** | rien (sauf : EXECUTE retiré à **anon** sur `_revue_est_proprietaire`) |
| **B** — lecture de données publiques ou non sensibles | **4** | rien |
| **C** — risque réel (faible à moyen) | **4** | 3 gardes minimales ; 1 à corriger côté serveur (pas en SQL) |
| **D** — ne devrait pas être appelable depuis le navigateur | **22** | EXECUTE retiré à anon / authenticated (service_role le garde) |

**Les gardes du 22/10/2026 sont correctes.** `_garde_admin_uniquement()` et `_garde_utilisateur_courant(p_user_id)` laissent passer le service_role (`est_appel_service_role()` lit le rôle du JWT vérifié par PostgREST, ou `SET ROLE service_role`), refusent `auth.uid()` nul (anon, cron sans JWT) et refusent un autre utilisateur (`p_user_id is distinct from auth.uid()` → `FORBIDDEN_OTHER_USER`). Elles ne sont elles-mêmes exécutables ni par anon ni par authenticated. Dans les fonctions `LANGUAGE sql` (`admin_adjust_copilot_credits`, `admin_subscriptions_list`, `admin_users_list`, `get_unread_alerts`), la garde est la première instruction : son exception annule bien l'appel.

**Aucune fonction SECURITY DEFINER ne permet de se créditer des jetons ni de lire les données d'un autre utilisateur.** Les crédits sont réservés au service_role (`apply_token_ledger_entry` : `if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'`) ou aux administrateurs (`_admin_mouvement_jetons` : `perform public._garde_admin_uniquement()`).

### ⚠️ Failles graves trouvées EN DEHORS des fonctions, dans les politiques RLS (à traiter en premier)

L'examen de `debloquer_apporteur_deal` et `unlock_project` a montré que le paiement qu'elles encaissent se contourne par une écriture directe dans la table. Ces failles ne sont pas exploitées à ma connaissance (rien n'a été testé, aucun appel n'a été fait). La migration SECURITE-DEFINER-1 ne les corrige pas, car elle est limitée aux fonctions. Une proposition SQL séparée figure en section 5.

**G1 — `apporteur_deals` (GRAVE : données personnelles d'un tiers, modification des données d'un autre, paiement contourné).**
- Lecture : politique `apporteur_deals_select` = `((auth.uid() = user_id) OR (auth.uid() = transmis_a) OR (status = 'depose'::text))`, et toutes les colonnes sont lisibles par `authenticated` (`has_column_privilege` = true sur `apporteur_name`, `apporteur_email`, `apporteur_phone`, `adresse`, `commentaire`…). Tout compte connecté qui interroge directement `/rest/v1/apporteur_deals?status=eq.depose` obtient donc le nom, l'e-mail et le téléphone de l'apporteur ainsi que l'adresse du bien. Ce sont précisément les champs que `v_apporteur_deals_pool` masque et que `debloquer_apporteur_deal` fait payer de 20 à 150 jetons (`cout_deblocage_deal`). Aujourd'hui, 1 deal déposé est exposé, avec coordonnées.
- Écriture : politique `apporteur_deals_update` USING `(… OR (status = 'depose'::text))` WITH CHECK `((auth.uid() = user_id) OR (auth.uid() = transmis_a))`. Tout compte connecté peut faire un `PATCH` sur le deal déposé d'un autre, à condition de mettre `transmis_a = son propre id`. Il s'attribue ainsi le deal sans payer : `debloquer_apporteur_deal` le refuse ensuite aux autres (`DEAL_RESERVE`). Il peut aussi réécrire `prix_vendeur`, `commentaire`, `commission_pct` ou `status`. Rien ne l'en empêche : le seul déclencheur est `touch_apporteur_deals` (`updated_at`), et la contrainte `apporteur_deals_prise_en_charge_coherente` accepte `status='depose'` avec `transmis_a` renseigné.

**G2 — `project_unlocks` (MOYEN : déverrouillage payant contourné).** La politique `own_unlocks_insert` (WITH CHECK `auth.uid() = user_id`) et le droit INSERT accordé à `authenticated` permettent à un utilisateur d'insérer lui-même une ligne `(user_id, space, project_id)`. Ensuite, `unlock_project` répond `already_unlocked = true` sans débiter (`if v_recent_unlock is not null then … return query select true …`), et `isProjectUnlocked` (src/lib/billing/projectUnlock.ts:92) lit cette même table. Le navigateur n'insère jamais dans `project_unlocks` : seule la RPC le fait (`git grep` sur 1333ad25). Aujourd'hui, les 6 lignes ont toutes un `ledger_id` `tok_unlock_…` produit par la RPC : aucune trace d'abus.

### Les 4 risques réels (C) parmi les fonctions

| Fonction | Risque | Ligne clé | Traitement |
|---|---|---|---|
| `refund_quick_analysis` | **Moyen.** C'est le navigateur qui choisit entre rembourser et confirmer. Un utilisateur obtient l'analyse rapide puis se fait rembourser 10 jetons, ou récupère une analyse gratuite du quota (au plus 10 fois par 24 h). Aucun jeton n'est créé : le remboursement rend exactement `t.montant`. | `if t.source = 'gratuit' then update free_quick_analysis_usage set nb = greatest(nb - 1, 0)` / `elsif t.source = 'jetons' … current_credits + t.montant` | **Pas de garde SQL possible** sans changer le résultat : la base ignore si l'analyse a réussi. À corriger côté serveur : le moteur d'analyse (Edge Function) doit décider seul du remboursement. Noter aussi que `get_dvf_comps_v1` / `get_dvf_estimate_v3` sont appelables directement : le paiement de l'analyse rapide reste une barrière côté navigateur. |
| `spend_credits` | **Faible.** `p_type` est libre : un utilisateur peut écrire dans `credit_transactions` des lignes « signup_bonus », « copilot_settle_refund », « stripe_… » (montant négatif, sur son propre compte), ce qui fausse les tableaux de bord et le rapprochement. Les types `admin_*` sont déjà bloqués par la contrainte `credit_transactions_admin_motif`. | `values (v_user, p_type, -p_amount, p_description)` | Garde ajoutée (liste de mots interdits). |
| `apply_token_ledger_entry` | **Faible.** Même défaut avec `p_reason` dans la branche non privilégiée (débit de son propre compte seulement). | `v_type := coalesce(nullif(btrim(p_reason), ''), p_direction)` | Garde ajoutée, hors service_role uniquement. |
| `moteur_job_avancer` | **Faible.** C'est la seule fonction du moteur qui ne revérifie pas `moteur_est_executant()`. Un compte exécutant désactivé garde son bail en appelant `avancer` toutes les 120 s : le travail est bloqué, mais l'accès aux fichiers est déjà coupé par `moteur_bail_projet`. | `if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or … then return 'perdu'` | Garde ajoutée (`or not public.moteur_est_executant()`). |

### Fonctions appelables par anon (8 alertes)

| Fonction | Pourquoi anon | Décision |
|---|---|---|
| `revue_lien_courant()` | Utilisée par les politiques `{anon,authenticated}` de `revue_commentaires` (relecteur par lien) : jeton reçu dans l'en-tête `x-revue-jeton`, comparé à son empreinte SHA-256 | **garder** (A) |
| `_revue_job_courant()` | Mêmes politiques | **garder** (A) |
| `revue_lien_info()` | Appelée par la page de revue publique (`src/lib/revue/depot.ts`) ; ne renvoie rien sans jeton valide | **garder** (A) |
| `report_client_error(...)` | Remontée des erreurs avant connexion (`src/lib/monitoring`) ; plafonds de 600/min au total et 30/min par utilisateur ou par IP hachée ; contexte limité à 4 000 octets | **garder** (B). Limite : un anonyme peut saturer le plafond global et masquer de vraies erreurs pendant une minute ; le premier `x-forwarded-for` peut être falsifié. EXECUTE est aussi accordé à PUBLIC (`=X/postgres`). |
| `_revue_est_proprietaire(uuid)` | Inutile pour anon : ses 5 politiques sont `{authenticated}` ; pour anon, elle renvoie toujours false | **retirer à anon** |
| `st_estimatedextent` ×3 | Fonctions de l'extension postgis (SECURITY DEFINER) : elles révèlent l'emprise estimée d'une colonne géométrique de n'importe quelle table, privée comprise, d'après les statistiques | **non traité** (consigne : ne pas toucher aux extensions) — voir section 6 |

## 2. Tableau complet (87 fonctions)

Appelants recensés par `git grep -w` sur `1333ad25` dans `src/` et `supabase/functions/`, plus `scripts/`, `mimmozia-studio` (HEAD) et le catalogue de la base (politiques RLS, vues, autres fonctions). « EF » = Edge Function ; « service » = client créé avec la clé service_role.

| # | Fonction | Exéc. | Classe | Justification (ligne clé) | Appelants | Action |
|---|---|---|---|---|---|---|
| 1 | `_revue_est_proprietaire(uuid)` | anon, auth | A | `j.user_id = (select auth.uid())` : renvoie un booléen sur ses propres travaux | 5 politiques `{authenticated}` (revue_commentaires, revue_liens), déclencheur `_revue_commentaire_avant_maj` | retirer **anon** |
| 2 | `_revue_job_courant()` | anon, auth | A | `where l.id = public.revue_lien_courant()` : il faut le jeton | politiques `{anon,authenticated}` de revue_commentaires | garder |
| 3 | `admin_adjust_copilot_credits` | auth | A | `select public._garde_admin_uniquement();` en tête | src admin (AdminCopilotPage) | garder |
| 4 | `admin_api_definir_formule` | auth | A | `perform public._garde_admin_uniquement();` | aucun appelant dans src (préparé pour l'admin API) | garder |
| 5 | `admin_attribuer_formule` | auth | A | `if v_admin is null or not public.is_current_user_admin() then raise … '42501'` | aucun appelant dans src | garder |
| 6 | `admin_attribuer_jetons` | auth | A | `perform public._garde_admin_uniquement();` puis `_admin_mouvement_jetons` (regardée aussi, plafond 100 000) | src admin Utilisateurs | garder |
| 7 | `admin_copilot_stats` | auth | A | `PERFORM public._garde_admin_uniquement();` | src admin | garder |
| 8 | `admin_copilot_users` | auth | A | idem (lit les e-mails : la garde est indispensable et présente) | src admin | garder |
| 9 | `admin_corriger_solde` | auth | A | `perform public._garde_admin_uniquement();` | src admin | garder |
| 10 | `admin_dashboard_metrics` | auth | A | `select exists(… admin_users where user_id = auth.uid() and is_active) … raise exception 'forbidden'` | src admin Dashboard | garder |
| 11 | `admin_dashboard_organisations` | auth | A | même test admin | src admin | garder |
| 12 | `admin_dashboard_recent_analyses` | auth | A | même test admin | src admin | garder |
| 13 | `admin_dashboard_users` | auth | A | même test admin | src admin | garder |
| 14 | `admin_fraicheur_donnees` | auth | A | `if not public.is_current_user_admin() then raise exception 'forbidden'` | src admin | garder |
| 15 | `admin_retirer_jetons` | auth | A | `perform public._garde_admin_uniquement();` | src admin | garder |
| 16 | `admin_subscriptions_list` | auth | A | `select public._garde_admin_uniquement();` (1re instruction SQL) | src admin Abonnements | garder |
| 17 | `admin_top_clients_list` | auth | A | `if not coalesce(public.is_current_user_admin(), false) then raise 'FORBIDDEN_ADMIN_ONLY'` (remarque : refuse aussi le service_role, sans danger) | src billing/adminAnalytics | garder |
| 18 | `admin_users_list` | auth | A | `select public._garde_admin_uniquement();` | src admin | garder |
| 19 | `agent_action_refuser` | auth | A | `where id = p_id and user_id = v_uid for update` | src agentApi | garder |
| 20 | `agent_action_valider` | auth | A | idem | src agentApi ; EF agent-action-envoyer-v1 (commentaire) | garder |
| 21 | `agent_briefing_marquer_lu` | auth | A | `where id = p_id and user_id = auth.uid()` | src | garder |
| 22 | `agent_mission_annuler` | auth | A | `where id = p_id and user_id = v_uid for update` | src | garder |
| 23 | `agent_mission_repondre` | auth | A | idem ; longueur 1 à 4 000 | src | garder |
| 24 | `agent_mission_valider_devis` | auth | A | propre mission ; vérifie le solde sans débiter (le débit est fait côté serveur) | src | garder |
| 25 | `agent_preferences_proactif` | auth | A | `values (v_uid, …)` ; budget borné entre 0 et 20 000 | src | garder |
| 26 | `api_mon_compte` | auth | A | `return public._api_compte_json(auth.uid())` | src ApiKeysPage | garder |
| 27 | `apply_token_ledger_entry` | auth | **C** | client : débit de son propre compte seulement (`INTERDIT: un credit ne part pas du client`), mais `p_reason` libre devient le `type` du journal | src tokenLedger (`debitTokensForFeature`, sans appelant actif) ; EF stripe-webhook (service) | **garde p_reason** |
| 28 | `confirm_quick_analysis` | auth | A | `where id = p_ticket and user_id = auth.uid()` | src analyseRapideQuota | garder |
| 29 | `consume_free_quick_analysis` | auth | A | quota calculé côté serveur (`formule_active(v_user)`) | src | garder |
| 30 | `convert_quote_to_invoice` | auth | A | `perform public._garde_admin_uniquement();` | src admin billing | garder |
| 31 | `copilot_get_balance` | auth | D | propre solde (`where user_id = auth.uid()`), table `copilot_credits_balance` obsolète | **aucun** | retirer |
| 32 | `count_unread_alerts` | auth | D | gardée (`_garde_utilisateur_courant`) mais | **aucun** | retirer |
| 33 | `debit_quick_analysis` | auth | A | montant fixé côté serveur (`v_montant constant integer := 10`), solde verrouillé | src | garder |
| 34 | `debloquer_apporteur_deal` | auth | A | débite l'appelant (`where user_id = v_user_id for update`) ; refuse son propre deal et un deal réservé. Remarque : ne vérifie pas `status <> 'refuse'`. **Contournable par G1.** | src apporteurDeals.store | garder |
| 35 | `dismiss_alert` | auth | D | gardée mais | **aucun** | retirer |
| 36 | `generate_invoice_number` | auth | A | `perform public._garde_admin_uniquement();` | src admin billing | garder |
| 37 | `generate_quote_number` | auth | A | idem | src admin billing | garder |
| 38 | `get_commune_centroid` | auth | D | données publiques (communes) | **aucun** | retirer |
| 39 | `get_dvf_comps_v1` | auth | B | DVF (données ouvertes) ; `p_limit` borné par l'appelant | src dvfEstimateApi, useValuationEngine, opportunityMarket | garder |
| 40 | `get_dvf_estimate_v3` | auth | B | DVF agrégé | src dvfEstimateApi | garder |
| 41 | `get_dvf_market_stats_commune` | auth | D | DVF agrégé | EF banque-market-v1 (**service**) | retirer |
| 42 | `get_loyer_estime` | auth | D | loyers publics | **aucun** | retirer |
| 43 | `get_parcelle_by_id` | auth | D | cadastre public | EF plu-from-parcelle (**service**) | retirer |
| 44 | `get_plu_rules_for_geom_v1(text,json)` | auth | D | PLU public ; calcul PostGIS sur une géométrie fournie | appelée par `get_plu_rules_for_geom` (INVOKER) ← EF plu-from-parcelle-v2 (**service**) | retirer |
| 45 | `get_plu_rules_for_geom_v1(text,jsonb)` | auth | D | idem | idem | retirer |
| 46 | `get_population_trend` | auth | D | INSEE public | EF smartscore-enriched-v3 (**service**) | retirer |
| 47 | `get_projections_omphale` | auth | D | INSEE public | **aucun** | retirer |
| 48 | `get_reculs_for_parcel_geom_v1` | auth | D | PLU + PostGIS sur une géométrie fournie | **aucun** | retirer |
| 49 | `get_reculs_for_parcel_geom_v2(text,jsonb)` | auth | D | idem | **aucun** | retirer |
| 50 | `get_reculs_for_parcel_geom_v2(text,jsonb,integer)` | auth | D | idem | **aucun** | retirer |
| 51 | `get_sitadel_proches` | auth | D | Sitadel public (rayon fourni) | **aucun** | retirer |
| 52 | `get_smartscore_percentile` | auth | D | agrégat des SmartScores de **tous** les utilisateurs (seulement un percentile, échantillon d'au moins 20) | EF smartscore-enriched-v3 (**service**) | retirer |
| 53 | `get_unread_alerts` | auth | D | gardée mais | **aucun** | retirer |
| 54 | `get_user_weights` | auth | D | gardée mais | **aucun** | retirer |
| 55 | `is_current_user_admin` | auth | A | booléen sur soi-même (`a.user_id = auth.uid()`) | ~40 politiques RLS, src AdminGuard, EF | garder |
| 56 | `is_org_admin(uuid)` | auth | A | booléen sur soi | politiques organisation_members | garder |
| 57 | `is_org_member(uuid)` | auth | A | idem | politiques | garder |
| 58 | `is_org_member(uuid,text[])` | auth | A | idem | politiques projects, marchand_deals ; EF copilot-chat | garder |
| 59 | `lier_conception_etude` | auth | A | `if v_owner is distinct from v_user … raise` ; étude `e.user_id = v_user` | src liaisonEtudeService | garder |
| 60 | `mark_alerts_read` | auth | D | gardée mais | **aucun** | retirer |
| 61 | `mark_copilot_parcel_dossier_events_read` | auth | A | `and user_id = auth.uid()` | src dossierRepository | garder |
| 62 | `moteur_bail_chemin` | auth | A | `moteur_bail_projet(v_projet)` + propriétaire du chemin ; refuse `..` | politiques storage `moteur_depot_bail`, `moteur_lecture_bail` | garder |
| 63 | `moteur_bail_piece_jointe` | auth | A | exécutant + bail en cours + pièce listée dans le job | politique storage ; EF _shared | garder |
| 64 | `moteur_bail_projet` | auth | A | `moteur_est_executant() and … j.executant = auth.uid() and j.bail_jusqu_a > now()` | politiques projects / projet_versions | garder |
| 65 | `moteur_est_executant` | auth | A | booléen sur soi | moteur (compte exécutant) | garder |
| 66 | `moteur_executant_moi` | auth | A | renvoie son propre uid | moteur (diagnostic) | garder |
| 67 | `moteur_job_annuler` | auth | A | `where id = p_id and user_id = auth.uid()` | aucun dans src/EF (propre travail seulement) | garder |
| 68 | `moteur_job_avancer` | auth | **C** | ne revérifie pas `moteur_est_executant()` | service moteur (compte exécutant, JWT utilisateur) | **garde** |
| 69 | `moteur_job_demander` | auth | A | `p.user_id = v_uid` ; plafond de 5 travaux. Remarques : `p_cout_estime_jetons` est fourni par l'appelant mais ne sert à aucune facturation (vérifié dans src, EF et mimmozia-studio) ; `p_conversation` n'est pas contrôlé | EF _shared/moteur, import-plans-v1 (JWT utilisateur) | garder |
| 70 | `moteur_job_echouer` | auth | A | `executant = auth.uid() and worker_id = p_worker and public.moteur_est_executant()` | service moteur | garder |
| 71 | `moteur_job_inserer_version` | auth | A | même test + `modele_ref` / `graphe_ref` limités au préfixe du projet | service moteur | garder |
| 72 | `moteur_job_prendre` | auth | A | `if not public.moteur_est_executant() then raise` | service moteur | garder |
| 73 | `moteur_job_terminer` | auth | A | même test que `_echouer` | service moteur | garder |
| 74 | `plu_get_for_parcelle_any` | auth | D | PLU public | EF plu-from-parcelle, promoteur-from-parcelle (**service**) | retirer |
| 75 | `plu_get_for_parcelle_manual` | auth | D | PLU public | EF plu-from-parcelle (**service**) ; `plu_get_for_parcelle_any` (DEFINER) | retirer |
| 76 | `purge_my_ai_memory` | auth | A | `delete from public.user_events where user_id = auth.uid()` | src | garder |
| 77 | `refund_quick_analysis` | auth | **C** | le client choisit entre rembourser et confirmer (voir section 1) | src analyseRapideQuota | **côté serveur** |
| 78 | `report_client_error` | anon, auth, PUBLIC | B | plafonds 600/min et 30/min ; texte tronqué | src monitoring ; EF _shared | garder |
| 79 | `revue_creer_lien` | auth | A | `j.user_id = (select auth.uid())` ; jeton aléatoire de 24 octets, seule l'empreinte est stockée ; `role` validé par `revue_liens_role_check` | src lib/revue | garder |
| 80 | `revue_lien_courant` | anon, auth | A | empreinte SHA-256 du jeton reçu en en-tête ; lien non révoqué et non expiré | politiques revue_commentaires | garder |
| 81 | `revue_lien_info` | anon, auth | A | `where l.id = public.revue_lien_courant()` | src lib/revue (page publique) | garder |
| 82 | `save_copilot_studio3d_draft` | auth | A | conversation `user_id = v_user_id` ; écrit `user_id = v_user_id` | src jarvisDraftRepository | garder |
| 83 | `save_user_weights` | auth | D | gardée mais | **aucun** | retirer |
| 84 | `spend_credits` | auth | **C** | `p_type` libre écrit dans le journal | src projectUnlock, dealUnlock, OpportunitiesPage, analyseRapideQuota | **garde p_type** |
| 85 | `studio_job_cause_echec` | auth | A | `where j.user_id = auth.uid()` | src lib/studio | garder |
| 86 | `studio_machine_etat` | auth | B | état de la machine de rendu (aucune donnée personnelle ; diagnostic Unreal et disque tronqué) | src BandeauMachineRendu ; EF copilot-chat | garder |
| 87 | `unlock_project` | auth | A | débite l'appelant (1 jeton). **Contournable par G2.** | src projectUnlock | garder |

Les 22 fonctions de classe D ne sont appelées par aucune politique RLS ni par aucune vue. Une seule fonction exécutable par authenticated en appelle une : `get_plu_rules_for_geom` (INVOKER) appelle `get_plu_rules_for_geom_v1`, et cette fonction n'est appelée que par l'EF plu-from-parcelle-v2 en service_role. mimmozia-studio (HEAD) n'appelle aucune des 22.

## 3. « RLS activée sans politique » (85 alertes INFO) : échantillon vérifié

Sur le relevé du 12/12/2026, 82 tables de `public` ont RLS sans aucune politique. Je n'ai pas vérifié un simple échantillon de 10 tables : j'ai cherché les 82 dans `src/` (motif `.from("<table>")`, sur 1333ad25). Seules 8 d'entre elles sont lues ou écrites directement par le navigateur. Avec RLS active et aucune politique, toute lecture renvoie `[]` sans erreur et toute écriture est refusée : **aucune fuite, mais ces fonctionnalités ne font rien.**

| Table (échantillon) | Lue/écrite par src/ ? | Effet |
|---|---|---|
| `access_audit_log` | **oui** : `src/lib/access/audit.ts:93` (insert, « fire and forget ») | **le journal d'audit d'accès n'est jamais enregistré** (erreur ignorée) |
| `admin_usage_log` | **oui** : `src/lib/billing/adminBilling.ts:96` (insert, erreur ignorée) | journal d'usage admin jamais enregistré |
| `admin_companies` | **oui** : `src/spaces/admin/services/adminStorage.ts` (select/upsert/delete) | page admin Entreprises : rien n'est lu ni enregistré en base |
| `admin_settings` | **oui** : adminStorage.ts (select/upsert) | page admin Paramètres : idem |
| `admin_token_ledger` | **oui** : adminStorage.ts | idem (`admin_quotes`, `admin_subscriptions` : même fichier, même effet) |
| `cadastre_parcelles_cache` | non (EF plu-from-parcelle en service_role, et `plu_get_for_parcelle_*` en DEFINER) | normal |
| `loyers_reference` | non (EF `loyers-reference-v1`) | normal |
| `copilot_reservations` | non (EF copilot-chat en service_role) | normal |
| `studio_machines` | non (lue par `studio_machine_etat`, DEFINER) ; aucun droit pour authenticated | normal |
| `moteur_executants` | non (lue par `moteur_est_executant`, DEFINER) ; aucun droit pour authenticated | normal |
| `listings`, `insee_pop_historique` | non | normal |

À décider à part (hors périmètre) : soit ajouter des politiques « administrateur » (`is_current_user_admin()`) sur `admin_companies`, `admin_quotes`, `admin_settings`, `admin_subscriptions`, `admin_token_ledger` et une politique d'insertion « soi-même » sur `access_audit_log` / `admin_usage_log`, soit retirer ce code mort du navigateur.

## 4. Migration proposée

Branche **`securite-definer-1`** (créée sur `1333ad25`), fichiers dans `supabase/migrations_a_decider/` :
- `20261212200000_securite_definer_1.sql` — la migration ;
- `20261212200000_securite_definer_1.verification.sql` — contrôles en lecture seule ;
- `20261212200000_securite_definer_1_rollback.sql` — retour arrière.

Les mêmes fichiers sont recopiés dans `C:\Users\maigr\Dev\_mimmoza-agents\securite-definer-1\`, pour pouvoir les copier sans extraire la branche.

**Copier la migration dans le presse-papiers (à coller dans l'éditeur SQL Supabase) :**
```powershell
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\securite-definer-1\20261212200000_securite_definer_1.sql" | Set-Clipboard
```

**Ce qu'elle fait :**
0. **Garde-fou** : elle compare le `md5(prosrc)` des 26 fonctions touchées avec le relevé du 12/12/2026. Au moindre écart, elle lève une exception qui liste les fonctions concernées, et **rien n'est fait** (tout est dans une seule transaction `begin … commit`).
1. **`revoke execute … from public, anon, authenticated`** sur les 22 fonctions de classe D, puis `grant … to service_role` réaffirmé sur les 8 qu'appellent des EF en service_role. Retrait à **anon seulement** sur `_revue_est_proprietaire(uuid)`.
2. Trois gardes, chacune présentée AVANT / APRÈS ci-dessous. La signature et le résultat restent les mêmes pour un appelant légitime.

**2a. `spend_credits`**

AVANT
```sql
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  select current_credits into v_balance
```
APRÈS
```sql
  if p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;
  -- SECURITE-DEFINER-1 (12/12/2026) : un débit ne se fait pas passer pour un crédit ou un mouvement admin.
  if coalesce(p_type, '') ~* '(refund|rembours|bonus|grant|admin|achat|purchase|subscription|abonnement|settle|stripe|correction|retrait|signup)' then
    raise exception 'INVALID_TYPE';
  end if;
  select current_credits into v_balance
```
Types envoyés par le navigateur (src sur 1333ad25) : `analysis`, `quick_analysis`, `opportunity_scan`, `deal_unlock` ; types déjà en base pour des débits : `project_unlock`, `rendu_ia`, `copilot`. Aucun n'est touché par la garde.

**2b. `apply_token_ledger_entry`** (branche non service_role uniquement)

AVANT
```sql
    if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'; end if;
    v_cible := v_caller;
```
APRÈS
```sql
    if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'; end if;
    -- SECURITE-DEFINER-1 (12/12/2026) : un débit client ne se fait pas passer pour un crédit ou un mouvement admin.
    if coalesce(p_reason, '') ~* '(refund|rembours|bonus|grant|admin|achat|purchase|subscription|abonnement|settle|stripe|correction|retrait|signup)' then
      raise exception 'INTERDIT: motif reserve au serveur';
    end if;
    v_cible := v_caller;
```
Ce changement ne touche ni le webhook Stripe ni `appliquer_mouvement_stripe_unique` (migration STRIPE-SERVICE-1 en attente) : ils passent par la branche service_role, qui reste inchangée.

**2c. `moteur_job_avancer`**

AVANT
```sql
  if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker or v.bail_jusqu_a < now() then return 'perdu'; end if;
```
APRÈS
```sql
  if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker or v.bail_jusqu_a < now()
     or not public.moteur_est_executant() then return 'perdu'; end if;
```

**Effets de bord à connaître :**
- `CREATE OR REPLACE` conserve les droits existants, et `REVOKE` est durable. En revanche, une future migration qui ferait `DROP FUNCTION` puis `CREATE` sur l'une des 22 fonctions les rendrait de nouveau exécutables par anon et authenticated, à cause des privilèges par défaut de Supabase. Il faudrait alors répéter le `revoke`.
- Pour revoir l'analyse rapide ou les pages admin, rien ne change. Seuls des appels **directs** à l'API (`/rest/v1/rpc/get_sitadel_proches`…) répondront `42501 permission denied for function`.

## 5. Correctifs RLS proposés pour G1 et G2 (NON inclus dans la migration, à décider séparément)

**G2 — `project_unlocks`** (sans risque : le navigateur n'insère jamais dans cette table).

AVANT
```sql
-- politique existante
create policy own_unlocks_insert on public.project_unlocks for insert to public with check (auth.uid() = user_id);
```
APRÈS
```sql
drop policy if exists own_unlocks_insert on public.project_unlocks;
-- unlock_project (SECURITY DEFINER) continue d'insérer ; own_unlocks_select reste.
```

**G1 — `apporteur_deals`, écriture** (sans risque pour le code actuel : `updateApporteurDeal` et `transmettreApporteurDeal` sont appelées par le propriétaire du deal ou par son destinataire, et `debloquer_apporteur_deal` est SECURITY DEFINER).

AVANT
```sql
-- apporteur_deals_update : USING ((auth.uid() = user_id) OR (auth.uid() = transmis_a) OR (status = 'depose'))
--                          WITH CHECK ((auth.uid() = user_id) OR (auth.uid() = transmis_a))
```
APRÈS
```sql
alter policy apporteur_deals_update on public.apporteur_deals
  using ((select auth.uid()) = user_id or (select auth.uid()) = transmis_a)
  with check ((select auth.uid()) = user_id or (select auth.uid()) = transmis_a);
```

**G1 — `apporteur_deals`, lecture** (à **tester en préproduction**, car la vue du pool en dépend). Aujourd'hui, `v_apporteur_deals_pool` est en `security_invoker=true` : elle ne voit les deals déposés **que grâce** à la clause `status = 'depose'` de la politique de la table. Pour retirer cette clause, la vue doit s'exécuter avec les droits de son propriétaire. Son `WHERE` filtre déjà correctement : `d.user_id <> auth.uid() and d.status <> 'refuse' and (débloqué or libre or transmis_a = moi or reserve_par = moi)`, et masque les coordonnées tant que le deal n'est pas débloqué.

AVANT
```sql
-- apporteur_deals_select : USING ((auth.uid() = user_id) OR (auth.uid() = transmis_a) OR (status = 'depose'))
-- v_apporteur_deals_pool : WITH (security_invoker = true)
```
APRÈS
```sql
alter view public.v_apporteur_deals_pool set (security_invoker = false);
revoke all on public.v_apporteur_deals_pool from anon;
revoke insert, update, delete, truncate, references, trigger on public.v_apporteur_deals_pool from authenticated;
alter policy apporteur_deals_select on public.apporteur_deals
  using ((select auth.uid()) = user_id or (select auth.uid()) = transmis_a);
```
Contrepartie : le conseiller Supabase signalera la vue comme `security_definer_view`. C'est voulu et documenté : la vue filtre elle-même par `auth.uid()`. Une autre voie existe : une fonction SECURITY DEFINER `apporteur_pool()` qui remplacerait la vue côté front.

## 6. Recommandations (rien de fait)

- **`spatial_ref_sys` (ERROR rls_disabled_in_public)** : c'est une table de postgis, qui n'appartient pas à l'utilisateur `postgres` sur Supabase. Activer RLS dessus échoue ou casse les fonctions postgis. Ses données (les systèmes de coordonnées EPSG) sont publiques. **Recommandation : laisser en l'état et accepter l'alerte.** La seule vraie correction consiste à déplacer postgis.
- **Extensions dans `public` (postgis, pg_net, pg_trgm, unaccent)** : les déplacer vers `extensions` est risqué. `ALTER EXTENSION postgis SET SCHEMA` n'est pas pris en charge par postgis (il faut `DROP EXTENSION … CASCADE` puis recréer). Ce `CASCADE` **supprimerait toutes les colonnes `geometry`** (cadastre, PLU, DVF géolocalisé, Sitadel…), les index GiST et les fonctions qui en dépendent. Il faut aussi requalifier les `search_path` des ~90 fonctions qui appellent `ST_*` sans préfixe. Pour `pg_trgm` et `unaccent`, le déplacement est faisable, mais les index `gin_trgm_ops` et les appels `unaccent(...)` sans préfixe doivent être vérifiés un par un. **Recommandation : ne pas déplacer postgis.** Déplacer éventuellement `pg_trgm` / `unaccent` dans un lot dédié, avec inventaire des dépendances (`pg_depend`).
- **`st_estimatedextent` ×3 (anon)** : un `revoke execute … from anon` est possible. Il ne casse rien côté site (aucun appel), mais une mise à jour de postgis peut remettre le droit. À faire, si on le souhaite, dans le même lot que les extensions.
- **`refund_quick_analysis`** : déplacer la décision « rembourser / confirmer » dans l'Edge Function qui fait l'analyse (en service_role). Le navigateur ne doit plus pouvoir appeler `refund_quick_analysis`.
- **`report_client_error`** : remplacer le plafond global de 600/min par un plafond par empreinte et par IP, et ne pas se fier au premier `x-forwarded-for`, que le client peut fournir.
- **`debloquer_apporteur_deal`** : ajouter `if v_deal.status = 'refuse' then raise …` (aujourd'hui, un deal refusé reste payant si l'on connaît son id).

## 7. Vérification (après application)

```powershell
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\securite-definer-1\20261212200000_securite_definer_1.verification.sql" | Set-Clipboard
```
Collez le contenu dans l'éditeur SQL. Ce sont 5 requêtes en lecture seule, et la colonne `ok` doit valoir `true` partout :
(1) les 22 fonctions fermées à anon et authenticated, ouvertes au service_role ; (2) `_revue_est_proprietaire` fermée à anon et ouverte à authenticated ; (3) les fonctions qui doivent rester ouvertes (navigateur, moteur, politiques, revue anonyme) ; (4) les trois gardes présentes ; (5) extensions et `spatial_ref_sys` inchangés.
Relancez aussi le conseiller Supabase (Advisors → Security) : les alertes `authenticated_security_definer_function_executable` doivent passer de 90 à 68, et les alertes `anon_…` de 8 à 7.

## 8. Retour arrière

```powershell
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\securite-definer-1\20261212200000_securite_definer_1_rollback.sql" | Set-Clipboard
```
Collez le contenu dans l'éditeur SQL. Le script rend EXECUTE à `authenticated` sur les 22 fonctions, et à `anon` sur `_revue_est_proprietaire`. Il remet **à l'identique** les trois définitions du 12/12/2026 (texte recopié de `pg_get_functiondef`), puis vérifie leur empreinte en ignorant les fins de ligne, car l'éditeur SQL convertit CRLF en LF : si l'empreinte diffère, tout est annulé. Il n'a aucun effet sur les soldes ni sur les données.

## 9. Tests manuels après application

Aucune clé n'est écrite dans ce document. Les clés sont saisies au clavier (`Read-Host -AsSecureString`) et ne vivent que dans la session PowerShell. Utilisez un **compte de test non administrateur**, puis votre compte administrateur.

**Préparation (PowerShell) :**
```powershell
$url = "https://fwvrqngbafqdaekbdfnm.supabase.co"
$s = Read-Host "Clé anon (publishable) du projet" -AsSecureString
$env:SUPABASE_ANON_KEY = [System.Net.NetworkCredential]::new("", $s).Password
function Appel-Rpc([string]$nom, [hashtable]$corps = @{}, [string]$jeton = $env:SUPABASE_ANON_KEY, [string]$cle = $env:SUPABASE_ANON_KEY) {
  $h = @{ apikey = $cle; Authorization = "Bearer $jeton"; "Content-Type" = "application/json" }
  try { $r = Invoke-RestMethod -Method Post -Uri "$url/rest/v1/rpc/$nom" -Headers $h -Body ($corps | ConvertTo-Json -Depth 5 -Compress); "OK      $nom : " + ($r | ConvertTo-Json -Depth 5 -Compress) }
  catch { "REFUS   $nom : " + $_.ErrorDetails.Message }
}
function Jeton-Utilisateur([string]$email) {
  $m = Read-Host "Mot de passe de $email" -AsSecureString
  $corps = @{ email = $email; password = [System.Net.NetworkCredential]::new("", $m).Password } | ConvertTo-Json
  (Invoke-RestMethod -Method Post -Uri "$url/auth/v1/token?grant_type=password" -Headers @{ apikey = $env:SUPABASE_ANON_KEY; "Content-Type" = "application/json" } -Body $corps).access_token
}
$zero = "00000000-0000-0000-0000-000000000000"
```

**Anonyme (sans connexion) :**
```powershell
Appel-Rpc "get_sitadel_proches" @{ p_lat = 48.8566; p_lon = 2.3522; p_commune = "75056" }   # attendu : REFUS 42501 permission denied (avant : OK)
Appel-Rpc "_revue_est_proprietaire" @{ p_job = $zero }                                          # attendu : REFUS 42501 (avant : OK false)
Appel-Rpc "revue_lien_info"                                                                      # attendu : OK [] (inchangé)
Appel-Rpc "report_client_error" @{ p_source = "front"; p_route = "/test-securite-definer-1"; p_message = "test SECURITE-DEFINER-1 (a ignorer)" }   # attendu : OK (inchangé ; écrit 1 ligne de test dans client_errors)
Appel-Rpc "spend_credits" @{ p_amount = 1 }                                                      # attendu : REFUS NOT_AUTHENTICATED (inchangé)
```

**Utilisateur normal (compte de test) :**
```powershell
$u = Jeton-Utilisateur "adresse-du-compte-de-test@exemple.fr"
Appel-Rpc "get_dvf_market_stats_commune" @{ p_code_commune = "75056" } $u                        # attendu : REFUS 42501
Appel-Rpc "get_dvf_comps_v1" @{ p_commune_insee = "75056"; p_limit = 3 } $u                       # attendu : OK (inchangé)
Appel-Rpc "spend_credits" @{ p_amount = 1; p_type = "signup_bonus" } $u                           # attendu : REFUS INVALID_TYPE (aucun débit)
Appel-Rpc "apply_token_ledger_entry" @{ p_user_id = $null; p_direction = "debit"; p_amount = 1; p_reason = "copilot_settle_refund" } $u   # attendu : REFUS « INTERDIT: motif reserve au serveur » (aucun débit)
Appel-Rpc "apply_token_ledger_entry" @{ p_user_id = $null; p_direction = "credit"; p_amount = 1; p_reason = "test" } $u                    # attendu : REFUS « un credit ne part pas du client » (inchangé)
Appel-Rpc "admin_users_list" @{} $u                                                               # attendu : REFUS FORBIDDEN_ADMIN_ONLY (inchangé)
Appel-Rpc "_revue_est_proprietaire" @{ p_job = $zero } $u                                         # attendu : OK false (inchangé)
Appel-Rpc "moteur_job_avancer" @{ p_id = $zero; p_worker = "test"; p_progression = 1; p_etape = "x" } $u   # attendu : OK "perdu" (inchangé)
Invoke-RestMethod -Uri "$url/rest/v1/credit_accounts?select=current_credits" -Headers @{ apikey = $env:SUPABASE_ANON_KEY; Authorization = "Bearer $u" }   # solde identique avant / après les lignes ci-dessus
```

**Administrateur :**
```powershell
$a = Jeton-Utilisateur "votre-adresse-admin"
Appel-Rpc "is_current_user_admin" @{} $a                                                          # attendu : OK true
Appel-Rpc "admin_users_list" @{} $a                                                               # attendu : OK (liste)
Appel-Rpc "get_sitadel_proches" @{ p_lat = 48.8566; p_lon = 2.3522; p_commune = "75056" } $a      # attendu : REFUS 42501 (voulu, même pour un admin)
```

**service_role** (ce que font les Edge Functions). Ne lancez ce test que si vous en avez besoin ; la clé reste en mémoire :
```powershell
$k = Read-Host "Clé service_role (ne sera pas affichée)" -AsSecureString
$env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new("", $k).Password
Appel-Rpc "get_dvf_market_stats_commune" @{ p_code_commune = "75056" } $env:SUPABASE_SERVICE_ROLE_KEY $env:SUPABASE_SERVICE_ROLE_KEY   # attendu : OK
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
```

**Dans le navigateur (site de production, console F12 ouverte) :**
1. Analyse rapide (débit ou analyse gratuite, ticket) : le résultat s'affiche et le solde baisse de 10 jetons, ou le quota gratuit de 1.
2. Opportunités, « scanner » : débit `opportunity_scan`.
3. Espace marchand, déblocage d'un deal : débit `deal_unlock`.
4. Espace promoteur, déverrouillage d'un projet : `unlock_project`.
5. Banque, onglet marché (EF banque-market-v1) ; PLU depuis une parcelle (EF plu-from-parcelle) ; SmartScore enrichi (EF smartscore-enriched-v3 : percentile, population).
6. Admin : Dashboard, Utilisateurs (attribuer puis retirer 1 jeton à un compte de test), Copilot.
7. Lien de revue Studio ouvert en navigation privée (anonyme) : affichage et ajout d'un commentaire.
8. Studio : lancer une analyse de plan. La progression doit avancer (`moteur_job_avancer`) jusqu'à « terminé ».
9. Dans la console : aucune erreur `permission denied for function`.

## 10. Récapitulatif pour Codex (autonome, à copier tel quel)

```text
CONTEXTE — Mimmoza (SaaS PropTech, Supabase projet fwvrqngbafqdaekbdfnm, dépôt C:\Users\maigr\Dev\mimmoza-front-v2,
production = origin/main 1333ad25). Audit SECURITE-DEFINER-1 du 12/12/2026 des 87 fonctions SECURITY DEFINER de public
exécutables par anon/authenticated (hors postgis st_*). RIEN n'est appliqué : tout est dans la branche locale
securite-definer-1 (tête : git rev-parse securite-definer-1 ; créée sur 1333ad25, non poussée).

FICHIERS (branche securite-definer-1) :
- supabase/migrations_a_decider/20261212200000_securite_definer_1.sql            (migration, éditeur SQL, PAS db push)
- supabase/migrations_a_decider/20261212200000_securite_definer_1.verification.sql (5 contrôles lecture seule, colonne ok)
- supabase/migrations_a_decider/20261212200000_securite_definer_1_rollback.sql    (retour arrière exact)
- docs/mon-petit-promoteur/SECURITE-DEFINER-1.md                                  (rapport complet + tableau des 87)
Copies : C:\Users\maigr\Dev\_mimmoza-agents\securite-definer-1\

CLASSEMENT : A gardées 57 · B données publiques 4 · C risque réel 4 · D à fermer au navigateur 22.
Gardes du 22/10 (_garde_admin_uniquement, _garde_utilisateur_courant) vérifiées correctes (service_role accepté,
auth.uid() nul refusé, autre utilisateur refusé). Aucune fonction DEFINER ne permet de se créditer ni de lire un tiers.

LA MIGRATION :
0. garde-fou md5(prosrc) sur les 26 fonctions touchées (écart → exception, rien n'est fait) ;
1. REVOKE EXECUTE FROM public, anon, authenticated sur 22 fonctions non appelées par src/ (service_role garde) :
   get_dvf_market_stats_commune, get_population_trend, get_smartscore_percentile, get_parcelle_by_id,
   plu_get_for_parcelle_any, plu_get_for_parcelle_manual, get_plu_rules_for_geom_v1 (json, jsonb) [EF service_role] ;
   get_commune_centroid, get_loyer_estime, get_projections_omphale, get_reculs_for_parcel_geom_v1,
   get_reculs_for_parcel_geom_v2 (2 et 3 args), get_sitadel_proches, count_unread_alerts, dismiss_alert,
   get_unread_alerts, get_user_weights, mark_alerts_read, save_user_weights, copilot_get_balance [aucun appelant] ;
   + REVOKE anon seulement sur _revue_est_proprietaire(uuid) (politiques RLS « authenticated ») ;
2. gardes minimales, signature et résultat légitime inchangés :
   spend_credits : p_type ~* (refund|rembours|bonus|grant|admin|achat|purchase|subscription|abonnement|settle|stripe|
     correction|retrait|signup) → INVALID_TYPE ;
   apply_token_ledger_entry : même filtre sur p_reason, branche NON service_role seulement → 'INTERDIT: motif reserve au serveur' ;
   moteur_job_avancer : ajoute « or not public.moteur_est_executant() » au test qui renvoie 'perdu'.
NE TOUCHE PAS : extensions (postgis, pg_net, pg_trgm, unaccent dans public), spatial_ref_sys, st_estimatedextent,
fonctions utilisées par des politiques (is_current_user_admin, is_org_*, moteur_bail_*, revue_lien_courant,
_revue_job_courant), report_client_error et revue_lien_info (anon voulu).

FAILLES GRAVES HORS FONCTIONS (RLS) — NON corrigées par la migration, SQL proposé en section 5 du rapport :
G1 apporteur_deals : politique SELECT « OR status = 'depose' » + toutes colonnes lisibles → tout connecté lit nom,
   e-mail, téléphone de l'apporteur et adresse (ce que debloquer_apporteur_deal fait payer 20-150 jetons) ;
   politique UPDATE USING « OR status = 'depose' » / WITH CHECK (user_id ou transmis_a = moi) → tout connecté
   s'attribue un deal déposé d'autrui (transmis_a = soi) et peut réécrire prix/commission, sans payer.
   Correctif : UPDATE sans la clause depose (sûr) ; SELECT sans la clause depose + vue v_apporteur_deals_pool en
   security_invoker=false (à tester en préproduction, la vue filtre déjà par auth.uid()).
G2 project_unlocks : politique own_unlocks_insert → un utilisateur s'insère un déverrouillage sans payer
   (unlock_project répond already_unlocked). Le navigateur n'insère jamais : DROP POLICY own_unlocks_insert.
Risque C restant : refund_quick_analysis — le navigateur choisit rembourser/confirmer (≤10/24 h, aucun jeton créé) :
   déplacer la décision dans l'Edge Function d'analyse.
Fonctionnel (pas une fuite) : access_audit_log, admin_usage_log, admin_companies/quotes/settings/subscriptions/
   token_ledger sont écrites par src/ mais ont RLS sans politique → rien n'est enregistré.

APPLIQUER : Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\securite-definer-1\20261212200000_securite_definer_1.sql" | Set-Clipboard
            → éditeur SQL Supabase ; puis même commande avec .verification.sql (tout ok = true) ; Advisors : 90→68 (authenticated), 8→7 (anon).
ANNULER   : même commande avec _rollback.sql.
TESTS     : section 9 du rapport (PowerShell, clés saisies par Read-Host -AsSecureString, jamais écrites).
```
