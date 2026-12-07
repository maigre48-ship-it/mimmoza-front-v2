# AUDIT-PROD-1 — Audit en lecture seule de la production Supabase

Projet `fwvrqngbafqdaekbdfnm` · audit du 07/12/2026 (≈ 14 h 30 – 15 h 30 UTC) · dépôt comparé : `mimmoza-front-v2`, branche `main` au commit `3a1bc1c5`.
Aucune écriture en production : outils `list_edge_functions`, `execute_sql` (SELECT seulement), `get_advisors`, `query_logs`, `list_migrations`, `list_tables`. Aucune donnée personnelle ci-dessous : uniquement des agrégats.

## Résumé (une page)

| Thème | Constat | Gravité | Proposition |
|---|---|---|---|
| Fonctions | **152** fonctions en production, **toutes présentes** dans `main` (`supabase/functions/`). 5 dossiers de `main` ne sont **pas** déployés : `emails-cycle-vie`, `quick-function`, `stripe-create-checkout`, `stripe-webhook`, `trigger-create-user`. | — | — |
| Fonctions dormantes | **49** fonctions sans appelant vivant : 45 sans aucun appelant (site, Studio, fonction vivante, tâche planifiée) ni appel dans les journaux échantillonnés, + `apiKeyAuth` (module), + 3 appelées seulement par du code mort (`pages.bak-encoding`). Dont 26 déjà copiées dans `supabase/_archive/functions/`, 3 qui sont des **modules partagés déployés par erreur** (`apiKeyAuth`, `copilot-errors`, `copilot-supabaseAdmin` : aucun serveur HTTP), et `auth-bridge` (répond déjà 410). | Moyenne (surface d'attaque, confusion) | **41 suppressions en 4 lots** (§ 1.4), sauvegarde préalable et retour arrière par redéploiement. 8 dormantes à **garder** (§ 1.5). |
| Constats du brief non retrouvés | `copilot-credits`, `synthesis`, `synthese-promoteur` **ne sont pas déployées** (absentes de `list_edge_functions`) ; les « synthèse » n'existent que dans `supabase/_archive/functions/`. `dossier-terrain-v1` est bien déployée et dormante. `plu-ingest-from-storage` / `plu-ingest-rulesets` appellent bien `mimmoza-plu-parser.onrender.com` (Render arrêté). | — | Lot C. |
| Trafic réel | Sur 24 h : **1 445 appels, tous issus du cron** (`pg_net`) : 1 440 `copilot-chat` (tâche `agent-missions-tick`, chaque minute) + 5 tâches quotidiennes/hebdo. **Aucun appel navigateur.** Deux fenêtres de 24 h supplémentaires examinées (05-06/12 : idem ; 02-03/12 : 15 fonctions appelées). | Info | Les journaux ne suffisent pas à prouver qu'une fonction est morte : la classification s'appuie d'abord sur le code. |
| Sécurité — fonctions ouvertes | `dvf-comparables-v1` et `risk-study-v1` : `verify_jwt = false` **et aucun contrôle d'appelant** dans le code de `main` → appelables par n'importe qui sur Internet (coût, quotas des API externes). `smartscore-enriched-v2` et `smartscore-report-v1` : `verify_jwt = false` et contrôle « fail-open » si `API_SECRET_KEY` absent (dormantes → lots B/C). | **Haute** | Ajouter `identifierAppelant(req, ['service','utilisateur'])` (code, hors de cet audit). |
| Sécurité — base | `spatial_ref_sys` sans RLS **et** `anon`/`authenticated` y ont encore INSERT/UPDATE/DELETE/TRUNCATE (la révocation de `20261202090000_integration4_securite_anon.sql` est sans effet : propriétaire `supabase_admin`). Toutes les fonctions `SECURITY DEFINER` ont un `search_path` (0 trouvée sans). Les RPC « admin_* » et à `p_user_id` sont gardées (`_garde_admin_uniquement`, `_garde_utilisateur_courant`, vérifié dans le corps). 1 bucket public (`visites`, sans limite de taille). `maires_rne` lisible par `anon`. `proprietaires_personnes_morales` (18,7 M lignes) lisible en entier par tout compte connecté. | Haute (spatial_ref_sys) / Moyenne / Faible | Ticket support Supabase ; migrations proposées (§ 2). |
| Jetons orphelins | **0 réservation ouverte** (`copilot_reservations` : 580 lignes, uniquement `settled` 568 et `refunded` 12). 0 solde négatif. `rendu_commandes` : 0 ligne. **Mais** aucun balayage n'existe pour `copilot_reservations` (seul `rendu_commandes` en a un). | Moyenne (structurelle) | Migration de balayage proposée (§ 3), non appliquée. |
| `macro_rates` (406) | La table `macro_rates` est **vide** (0 ligne) ; le site lit la vue `macro_rates_latest` avec `.single()` → PostgREST répond **406** quand 0 ligne. La table est vide parce que le cron `refresh_macro_rates_daily` reçoit **HTTP 500** de `macro-rates-refresh-v1` chaque jour (18 s, corps de 354 octets). | Moyenne | Diagnostic ECB + `.maybeSingle()` côté site (§ 4.1). |
| Autres erreurs 24 h | `gtfs-ingest-v1` : **546 / « Memory limit exceeded »** (cron du lundi 03:00). Aucune erreur Postgres, aucun 4xx/5xx PostgREST sur 24 h. | Moyenne | § 4.2. |
| Migrations | 91 entrées dans l'historique distant, 83 fichiers dans `main`. **3 migrations du dépôt jamais appliquées** : `20260926_copilot_parcel_dossiers` (tables absentes alors que le site, `alertes-accueil-v1` et `parcel-dossier-watch-v1` les lisent), `20261106150000_interior_projects` (préparée, non appliquée volontairement), `20261202120000_dvf_mutations` (« NE PAS APPLIQUER sans… »). Une trentaine d'autres sont appliquées **hors historique** (objets présents, nom absent de l'historique). | Moyenne | § 4.3. |
| Performance | 121 politiques RLS qui réévaluent `auth.uid()` par ligne, 72 politiques permissives multiples, 15 index en double, 267 index jamais utilisés, 57 clés étrangères sans index. | Faible à ce volume | Migration des doublons d'index proposée (§ 2.4). |

Décisions attendues : § 6 (questions fermées).

---

## 1. Edge Functions

### 1.1 Méthode

- Production : `list_edge_functions` (version, date de mise à jour, `verify_jwt`, origine du déploiement lue dans `entrypoint_path` : `gh` = CI GitHub du dépôt `Mimmoza_backend`, `cli` = poste local).
- Dépôt : `git ls-tree -d main supabase/functions/` ; appelants : `git grep -P` des 157 noms (avec bornes de mot) dans `src/`, `supabase/functions/`, `supabase/migrations/`, `scripts/`, `middleware.ts`, `vercel.json`, `tools/`, hors tests et `.md`. Les références depuis le propre dossier de la fonction sont ignorées.
- MimmozIA Studio : `git grep` sur `mimmozia-studio` (`main`) → `projet-core-v1`, `copilot-chat`, `studio-ai`, `terrain-analysis-v1`, `import-plans-v1`, `commande-image-depot-v1`, `commande-image-v1`, `interior-architect-v1`, `dvf-comparables-v1`, `batiment-bdnb-v1`, `altimetrie-v1`.
- Cron : `cron.job` (8 tâches, toutes actives, toutes en `succeeded` sur 7 jours côté pg_cron ; secrets lus dans Vault, aucun JWT ni clé en clair dans les commandes).
- Journaux : `function_edge_logs` agrégés par fonction, une requête par fenêtre de 24 h (3 fenêtres : 06-07/12, 05-06/12, 02-03/12).
- « Vivante » = atteinte par le site, le Studio, le cron, les journaux, ou appelée par une fonction elle-même vivante (fermeture transitive ; `_shared` compté vivant).

Limites : (1) une référence dans `src/` peut être du code mort (cas avéré : `PluUploaderPanel.tsx` n'est importé que par `src/spaces/promoteur/pages.bak-encoding/`) ; (2) le code déployé peut différer de `main` (les fonctions `gh` datent du 07/08 depuis `Mimmoza_backend`, dont la CI est désactivée depuis le 21/10) — d'où la **sauvegarde du code déployé avant toute suppression** ; (3) appelants externes possibles non visibles dans le code (redirections OAuth, clients API).

### 1.2 Trafic observé (agrégats `function_edge_logs`)

| Fenêtre (UTC) | Appels | Détail |
|---|---|---|
| 06/12 14:40 → 07/12 14:40 | 1 445 | `copilot-chat` 1 440 (pg_net, cron chaque minute), `agent-proactif-v1` 1, `opportunity-watch-run` 1, `ao-watch-run-v1` 1, `macro-rates-refresh-v1` 1 (**500**), `gtfs-ingest-v1` 1 (**546**). 0 navigateur. |
| 05/12 14:40 → 06/12 14:40 | 1 443 | idem (sans gtfs) ; `macro-rates-refresh-v1` **500**. |
| 02/12 08:00 → 03/12 08:00 | 1 568 | `copilot-chat` 1 489 (50 navigateur), `alertes-accueil-v1` 40, `terrain-analysis-v1` 8, `plu-reglement-v1` 7, `gpu-parcelle-v1` 6, `risk-study-v1` 4, `ppr-detail-v1` 3, `servitudes-gpu-v1` 2, `etablissements-sirene-v1` 2, `patrimoine-merimee-v1` 2, `couts-construction-v1` 1, + crons ; `macro-rates-refresh-v1` **500**. |

### 1.3 Inventaire complet (152 fonctions)

Colonnes : version · date de dernière mise à jour · `verify_jwt` · origine du déploiement · classe · vu dans les journaux · copie dans `_archive` · appelants (site = nombre de fichiers `src/`, studio, cron, fn = fonctions appelantes).

| Fonction | v | MAJ | JWT | Déploiement | Classe | Journaux | Archive | Appelants |
|---|---|---|---|---|---|---|---|---|
| `admin-geocode-stats` | 127 | 2026-08-07 | True | gh | **lot D** (dormante) |  |  | — |
| `admin-society-agents` | 21 | 2026-10-18 | False | cli | vivante |  |  | site:1 |
| `agent-action-envoyer-v1` | 22 | 2026-10-30 | False | cli | vivante |  |  | site:3 |
| `agent-commercial-generate` | 69 | 2026-10-18 | False | cli | vivante |  |  | site:2 |
| `agent-commercial-health` | 66 | 2026-08-07 | False | gh | vivante |  |  | fn:agent-commercial-generate |
| `agent-commercial-integration-status` | 65 | 2026-08-07 | False | gh | vivante |  |  | site:1 |
| `agent-commercial-oauth-callback` | 65 | 2026-08-07 | False | gh | dormante — à garder |  |  | — |
| `agent-commercial-oauth-start` | 65 | 2026-08-07 | False | gh | vivante |  |  | site:1 |
| `agent-communication-campaign` | 22 | 2026-10-18 | False | cli | vivante |  |  | site:1 |
| `agent-proactif-v1` | 23 | 2026-12-02 | False | cli | vivante | oui |  | cron ; fn:_shared+copilot-chat |
| `alertes-accueil-v1` | 33 | 2026-09-26 | True | cli | vivante | oui |  | site:1 |
| `altimetrie-v1` | 52 | 2026-08-07 | True | gh | vivante |  |  | studio ; fn:api-gateway+cadastre-parcelle-by-id+copilot-chat+dossier-terrain-v1 |
| `analyze-rehab-plan` | 83 | 2026-11-17 | True | cli | vivante |  |  | site:2 ; fn:_shared |
| `ao-watch-run-v1` | 30 | 2026-12-01 | False | cli | vivante | oui |  | site:1 ; cron ; fn:alertes-accueil-v1 |
| `api-gateway` | 102 | 2026-12-02 | False | cli | vivante |  |  | site:2 ; fn:_shared+servitudes-gpu-v1 |
| `apiKeyAuth` | 68 | 2026-08-07 | True | gh | **lot A** (dormante) |  |  | fn:_shared+api-gateway |
| `appels-offres-v1` | 31 | 2026-08-07 | True | gh | vivante |  |  | fn:ao-watch-run-v1+copilot-chat |
| `assainissement-commune-v1` | 56 | 2026-08-07 | True | gh | vivante |  |  | fn:copilot-chat+dossier-terrain-v1 |
| `auth-bridge` | 170 | 2026-12-01 | False | cli | **lot A** (dormante) |  |  | — |
| `banque-committee-report-v1` | 95 | 2026-12-02 | False | cli | dormante — à garder |  |  | fn:banque-operation-enrich-v1 |
| `banque-market-v1` | 89 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `banque-operation-enrich-v1` | 92 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `banque-risques-v1` | 102 | 2026-12-07 | True | cli | vivante |  |  | site:7 ; fn:_shared+marchand-risques-v1+risks-refresh-v1 |
| `banque-smartscore-v1` | 90 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `batiment-bdnb-v1` | 63 | 2026-08-07 | True | gh | vivante |  |  | studio ; fn:_shared+api-gateway+copilot-chat+loyers-reference-v1 |
| `besoin-logements-sociaux` | 88 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:copilot-chat |
| `bpe-proxy` | 134 | 2026-12-01 | False | cli | vivante |  |  | fn:copilot-chat+market-study-v1 |
| `bpe-score-v1` | 82 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `bpe-score-v2` | 83 | 2026-08-07 | True | gh | vivante |  |  | site:2 |
| `bruit-classement-v1` | 51 | 2026-08-07 | True | gh | vivante |  |  | fn:api-gateway+cadastre-parcelle-by-id+copilot-chat+dossier-terrain-v1+etude-parcelle-v1 |
| `cadastre-from-commune` | 143 | 2026-08-07 | True | gh | vivante |  |  | fn:terrain-analysis-v1 |
| `cadastre-geojson-proxy` | 151 | 2026-08-07 | True | gh | vivante |  |  | site:1 |
| `cadastre-lite` | 154 | 2026-08-07 | True | gh | vivante |  |  | fn:plu-from-address |
| `cadastre-parcelle-by-id` | 92 | 2026-10-23 | True | cli | vivante |  |  | site:5 ; fn:api-gateway |
| `cadastre-parcelles-bbox-v1` | 120 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:rechercher-parcelles-v1 |
| `commande-image-depot-v1` | 3 | 2026-12-04 | False | cli | vivante |  |  | studio ; fn:_shared+commande-image-v1 |
| `commande-image-v1` | 6 | 2026-12-04 | True | cli | vivante |  |  | site:2 ; studio ; fn:_shared+copilot-chat |
| `contexte-commune-v1` | 48 | 2026-08-07 | True | gh | vivante |  |  | fn:copilot-chat |
| `copilot-chat` | 365 | 2026-12-07 | False | cli | vivante | oui |  | site:64 ; studio ; cron ; fn:_shared+agent-commercial-health+agent-proactif-v1+copilot-fn-health+couts-renovation-v1+dvf-comparables-v1+emails-cycle-vie+etude-parcelle-v1+gpu-parcelle-v1+import-plans-v1+interior-architect-v1+market-study-investisseur-v1+photo-rue-couverture+plu-reglement-v1+rechercher-parcelles-v1+relire-plan-v1+sitadel-commune-v1+smartscore-enriched-v3 |
| `copilot-errors` | 71 | 2026-08-07 | True | gh | **lot A** (dormante) |  |  | — |
| `copilot-fn-health` | 30 | 2026-08-07 | True | gh | dormante — à garder |  |  | fn:copilot-health-cases-v1 |
| `copilot-health-cases-v1` | 30 | 2026-08-07 | True | gh | dormante — à garder |  |  | — |
| `copilot-supabaseAdmin` | 71 | 2026-08-07 | True | gh | **lot A** (dormante) |  |  | — |
| `couts-construction-v1` | 38 | 2026-08-07 | True | gh | vivante | oui |  | site:1 ; fn:api-gateway+copilot-chat+couts-renovation-v1 |
| `couts-renovation-v1` | 43 | 2026-08-07 | True | gh | vivante |  |  | site:1 ; fn:api-gateway+copilot-chat |
| `delete-account-v1` | 70 | 2026-08-07 | True | gh | vivante |  |  | site:2 |
| `design-direction-v1` | 28 | 2026-09-28 | True | cli | vivante |  |  | site:3 ; fn:interior-architect-v1 |
| `dossier-terrain-v1` | 44 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `dpe-ademe-v1` | 70 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:api-gateway+copilot-chat+loyers-reference-v1 |
| `dvf-comparables-v1` | 75 | 2026-12-07 | False | cli | vivante |  |  | site:4 ; studio ; fn:_shared+copilot-chat+copilot-health-cases-v1+dossier-terrain-v1+dpe-ademe-v1+etude-parcelle-v1+smartscore-enriched-v3 |
| `etablissements-sirene-v1` | 35 | 2026-08-07 | True | gh | vivante | oui |  | site:4 ; fn:copilot-chat |
| `etude-parcelle-v1` | 63 | 2026-09-26 | True | cli | vivante |  |  | site:1 ; fn:_shared+api-gateway+copilot-chat+interior-architect-v1 |
| `export-report-v1` | 159 | 2026-12-02 | True | cli | vivante |  |  | site:3 |
| `facade-ai-render` | 112 | 2026-12-02 | True | cli | vivante |  |  | site:2 |
| `finess-supply-v1` | 23 | 2026-09-27 | True | cli | vivante |  |  | site:1 |
| `foncier-lookup-v1` | 117 | 2026-08-07 | True | gh | vivante |  |  | site:2 |
| `gpu-parcelle-v1` | 34 | 2026-12-02 | True | cli | vivante | oui |  | site:1 ; fn:_shared+copilot-chat |
| `gtfs-ingest-v1` | 68 | 2026-12-01 | False | cli | vivante | oui |  | cron |
| `import-maires-rne-v1` | 79 | 2026-08-07 | True | gh | dormante — à garder |  |  | — |
| `import-plans-v1` | 16 | 2026-12-07 | True | cli | vivante |  |  | site:7 ; studio ; fn:_shared+copilot-chat |
| `interior-architect-v1` | 16 | 2026-11-24 | True | cli | vivante |  |  | studio ; fn:_shared+copilot-chat |
| `loyers-reference-v1` | 62 | 2026-08-07 | True | gh | vivante |  |  | site:4 ; fn:_shared+api-gateway+copilot-chat+dossier-terrain-v1 |
| `macro-rates-refresh-v1` | 83 | 2026-12-01 | False | cli | vivante | oui |  | cron |
| `marchand-risques-v1` | 85 | 2026-12-07 | True | cli | vivante |  |  | site:1 |
| `market-context-v1` | 174 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:market-study-v1 |
| `market-dedupe-v1` | 91 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:market-refresh-zone-v1+market-veille-v1 |
| `market-metrics-zone-v1` | 78 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:copilot-chat+market-opportunity-refresh-v1+market-refresh-zone-v1 |
| `market-opportunity-refresh-v1` | 79 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:market-refresh-zone-v1 |
| `market-price-history-v1` | 80 | 2026-08-07 | True | gh | vivante |  |  | site:2 |
| `market-refresh-zone-v1` | 79 | 2026-08-07 | True | gh | vivante |  |  | site:1 |
| `market-segmentation-refresh-v1` | 81 | 2026-08-07 | True | gh | **lot D** (dormante) |  |  | — |
| `market-stock-history-v1` | 80 | 2026-08-07 | True | gh | vivante |  |  | site:2 |
| `market-study-investisseur-v1` | 146 | 2026-12-02 | True | cli | vivante |  |  | site:5 ; fn:_shared+copilot-chat |
| `market-study-promoteur-v1` | 147 | 2026-12-02 | True | cli | vivante |  |  | site:7 ; fn:banque-operation-enrich-v1+market-study-investisseur-v1+risk-study-v1 |
| `market-study-v1` | 134 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:_shared |
| `market-study-v2` | 117 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `market-trends-v1` | 80 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `market-veille-v1` | 80 | 2026-08-07 | True | gh | **lot D** (dormante) |  |  | — |
| `oap-parser` | 73 | 2026-10-21 | True | cli | vivante |  |  | site:2 |
| `opportunity-engine-v1` | 86 | 2026-08-07 | True | gh | vivante |  |  | site:1 |
| `opportunity-watch-run` | 66 | 2026-12-01 | False | cli | vivante | oui |  | site:1 ; cron ; fn:stream-estate-ingest-v1 |
| `org_api` | 167 | 2026-08-07 | True | gh | **lot D** (dormante) |  |  | — |
| `parcel-dossier-watch-v1` | 23 | 2026-09-26 | False | cli | vivante |  |  | site:1 |
| `parcelle-from-id` | 142 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `patrimoine-merimee-v1` | 68 | 2026-11-14 | True | cli | vivante | oui |  | fn:_shared+api-gateway+copilot-chat+copilot-health-cases-v1+loyers-reference-v1 |
| `photo-rue-couverture` | 15 | 2026-11-11 | True | cli | vivante |  |  | site:2 |
| `plu-documents-list-v1` | 119 | 2026-08-07 | True | gh | vivante |  |  | site:6 |
| `plu-extract-article-v1` | 144 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `plu-extract-ruleset` | 144 | 2026-10-21 | True | cli | **lot D** (dormante) |  |  | — |
| `plu-faisabilite-summary-v1` | 118 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `plu-from-address` | 160 | 2026-08-07 | True | gh | vivante |  |  | site:5 |
| `plu-from-parcelle` | 151 | 2026-08-07 | True | gh | vivante |  |  | site:10 |
| `plu-from-parcelle-v2` | 131 | 2026-12-01 | False | cli | vivante |  |  | site:13 ; fn:api-gateway+promoteur-from-parcelle-v3 |
| `plu-get-rules-for-zone` | 141 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `plu-ingest-from-storage` | 156 | 2026-08-07 | True | gh | **lot C** (code mort) |  |  | site:1 |
| `plu-ingest-rulesets` | 158 | 2026-08-07 | True | gh | **lot C** (code mort) |  |  | fn:plu-ingest-from-storage |
| `plu-parser` | 81 | 2026-10-21 | True | cli | vivante |  |  | site:6 ; fn:_shared+copilot-chat+dossier-terrain-v1 |
| `plu-reglement-v1` | 27 | 2026-12-07 | False | cli | vivante | oui |  | site:1 ; fn:_shared+copilot-chat |
| `plu-rules-by-zone-v1` | 65 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `plu-rules-engine-v1` | 66 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `plu-rules-list-v1` | 125 | 2026-08-07 | True | gh | vivante |  |  | site:6 |
| `plu-universal-parser` | 150 | 2026-10-21 | True | cli | **lot D** (dormante) |  |  | — |
| `plu-upload` | 142 | 2026-08-07 | True | gh | **lot C** (code mort) |  |  | site:1 |
| `populate-commune-cp-map-v1` | 82 | 2026-08-07 | True | gh | dormante — à garder |  |  | — |
| `potentiel-solaire-v1` | 60 | 2026-08-07 | True | gh | vivante |  |  | fn:api-gateway+copilot-chat+dossier-terrain-v1 |
| `ppr-detail-v1` | 63 | 2026-12-07 | True | cli | vivante | oui |  | fn:_shared+banque-risques-v1+copilot-chat+risk-study-v1+risks-refresh-v1+taxes-locales-v1 |
| `project-recommendation-v1` | 25 | 2026-09-27 | True | cli | vivante |  |  | site:2 |
| `projet-core-v1` | 13 | 2026-12-01 | True | cli | vivante |  |  | studio ; fn:_shared+copilot-chat+import-plans-v1 |
| `promoteur-from-parcelle` | 145 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `promoteur-from-parcelle-v3` | 131 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `promoteur-permis-construire` | 89 | 2026-08-07 | True | gh | vivante |  |  | site:3 ; fn:copilot-chat+copilot-health-cases-v1+smartscore-enriched-v3 |
| `promoteur-v1` | 162 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `recherche-contacts-mairies-v1` | 81 | 2026-08-29 | True | cli | vivante |  |  | site:2 ; fn:copilot-chat |
| `rechercher-parcelles-v1` | 23 | 2026-11-05 | False | cli | vivante |  |  | fn:_shared+copilot-chat |
| `relire-plan-v1` | 5 | 2026-12-03 | True | cli | vivante |  |  | site:4 ; fn:_shared |
| `rendu-travaux-v1` | 86 | 2026-12-02 | True | cli | vivante |  |  | site:2 |
| `revue-media-v1` | 15 | 2026-11-29 | False | cli | vivante |  |  | site:2 |
| `risk-study-v1` | 108 | 2026-12-07 | False | cli | vivante | oui |  | site:10 ; fn:_shared+banque-operation-enrich-v1+copilot-chat+dossier-terrain-v1+marchand-risques-v1+risks-refresh-v1+smartscore-enriched-v3 |
| `risks-refresh-v1` | 96 | 2026-12-07 | True | cli | dormante — à garder |  |  | fn:banque-committee-report-v1+banque-operation-enrich-v1 |
| `risques-v1` | 141 | 2026-12-07 | True | cli | vivante |  | archive | fn:_shared+copilot-chat+marchand-risques-v1+risk-study-v1+risks-refresh-v1 |
| `scan-portals-v1` | 80 | 2026-08-07 | True | gh | **lot D** (dormante) |  |  | — |
| `send-mails` | 74 | 2026-08-07 | True | gh | vivante |  |  | fn:agent-action-envoyer-v1+copilot-chat |
| `servitudes-gpu-v1` | 64 | 2026-12-02 | True | cli | vivante | oui |  | fn:_shared+api-gateway+copilot-chat+dossier-terrain-v1+gpu-parcelle-v1 |
| `sitadel-commune-v1` | 36 | 2026-08-07 | True | gh | vivante |  |  | site:1 ; fn:copilot-chat |
| `sitadel-v1` | 71 | 2026-08-07 | True | gh | vivante |  |  | site:2 ; fn:api-gateway |
| `smartscore-agent-v1` | 160 | 2026-08-07 | True | gh | vivante |  |  | fn:smartscore-enriched-v4 |
| `smartscore-agent-v2` | 146 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-enriched-v2` | 169 | 2026-08-07 | False | gh | **lot C** (code mort) |  |  | fn:smartscore-report-v1 |
| `smartscore-enriched-v3` | 303 | 2026-12-02 | True | cli | vivante |  |  | site:9 ; fn:_shared+api-gateway+copilot-chat+dvf-comparables-v1+transport-score-v1 |
| `smartscore-enriched-v4` | 152 | 2026-08-07 | True | gh | vivante |  |  | site:5 ; fn:smartscore-report-v2 |
| `smartscore-manual-v1` | 160 | 2025-12-09 | True | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-report-v1` | 164 | 2026-08-07 | False | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-report-v2` | 143 | 2026-06-09 | True | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-terrain-v1` | 164 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-ultra-v1` | 158 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-unified-v1` | 164 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `smartscore-v2` | 159 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `sncf-gares-ingest-v1` | 68 | 2026-08-07 | True | gh | dormante — à garder |  |  | — |
| `sourcing-analyze-v1` | 89 | 2026-08-07 | True | gh | vivante |  |  | site:1 |
| `sourcing-score-v1` | 89 | 2026-08-07 | True | gh | vivante |  |  | site:1 |
| `stream-estate-ingest-v1` | 101 | 2026-12-02 | True | cli | vivante |  |  | site:4 ; fn:copilot-chat+opportunity-watch-run |
| `stream-estate-test` | 80 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `studio-ai` | 24 | 2026-12-02 | True | cli | vivante |  |  | studio |
| `taxes-locales-v1` | 61 | 2026-08-07 | True | gh | vivante |  |  | fn:api-gateway+copilot-chat+dossier-terrain-v1 |
| `terrain-analysis-v1` | 128 | 2026-12-01 | False | cli | vivante | oui |  | site:4 ; studio |
| `transcribe-rehab-plan` | 75 | 2026-11-17 | True | cli | vivante |  |  | site:2 ; fn:_shared |
| `transport-nearby-v1` | 145 | 2026-08-07 | True | gh | vivante |  |  | fn:market-study-v1 |
| `transport-score` | 143 | 2026-08-07 | True | gh | vivante |  |  | fn:smartscore-enriched-v3+transport-score-gtfs-v1+transport-score-v1 |
| `transport-score-gtfs-v1` | 69 | 2026-08-07 | True | gh | vivante |  |  | site:5 ; fn:api-gateway+smartscore-enriched-v3 |
| `transport-score-v1` | 89 | 2026-08-07 | True | gh | **lot B** (dormante) |  | archive | — |
| `valuation-engine` | 69 | 2026-08-07 | True | gh | vivante |  |  | site:3 ; fn:_shared+api-gateway |
| `zonage-abc-v1` | 60 | 2026-08-07 | True | gh | vivante |  |  | fn:api-gateway+copilot-chat+dossier-terrain-v1 |

### 1.4 Propositions de suppression par lots (RIEN n'est supprimé)

Pré-requis commun à chaque lot (PowerShell, à lancer par Albé) — **sauvegarde du code réellement déployé** dans un dossier séparé du dépôt (la commande `download` écrit dans `.\supabase\functions\<nom>` du dossier courant : ne jamais la lancer dans `mimmoza-front-v2`) :

```powershell
New-Item -ItemType Directory -Force C:\Users\maigr\Dev\_sauvegarde-fonctions-2026-12-07 | Out-Null
cd C:\Users\maigr\Dev\_sauvegarde-fonctions-2026-12-07
$lot = @('auth-bridge','apiKeyAuth','copilot-errors','copilot-supabaseAdmin')   # remplacer par la liste du lot
foreach ($f in $lot) { npx supabase functions download $f --project-ref fwvrqngbafqdaekbdfnm }
```

Suppression (après relecture de la sauvegarde) :

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
foreach ($f in $lot) { npx supabase functions delete $f --project-ref fwvrqngbafqdaekbdfnm }
```

Retour arrière d'une fonction (depuis le dépôt, ou depuis la sauvegarde si le code déployé différait) ; ajouter `--no-verify-jwt` si la colonne JWT du tableau vaut `False` :

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions deploy <nom> --project-ref fwvrqngbafqdaekbdfnm
```

Après chaque lot : 24 h d'observation (`function_edge_logs` : aucun 404 sur les noms supprimés) avant le lot suivant.

| Lot | Fonctions | Justification | Risque |
|---|---|---|---|
| **A** (4) — sans risque | `auth-bridge`, `apiKeyAuth`, `copilot-errors`, `copilot-supabaseAdmin` | `auth-bridge` répond déjà 410 (journal SÉCURITÉ-P0, « à supprimer »). Les 3 autres : `index.ts` = module de `_shared/` sans `serve` (constaté par `git grep -L "serve(\|Deno.serve\|export default"`) ; le code partagé reste embarqué dans les fonctions qui l'importent. | Nul |
| **B** (26) — archivées et dormantes | `banque-market-v1`, `banque-operation-enrich-v1`, `banque-smartscore-v1`, `bpe-score-v1`, `dossier-terrain-v1`, `market-study-v2`, `market-trends-v1`, `parcelle-from-id`, `plu-extract-article-v1`, `plu-faisabilite-summary-v1`, `plu-get-rules-for-zone`, `plu-rules-by-zone-v1`, `plu-rules-engine-v1`, `promoteur-from-parcelle`, `promoteur-from-parcelle-v3`, `promoteur-v1`, `smartscore-agent-v2`, `smartscore-manual-v1`, `smartscore-report-v1`, `smartscore-report-v2`, `smartscore-terrain-v1`, `smartscore-ultra-v1`, `smartscore-unified-v1`, `smartscore-v2`, `stream-estate-test`, `transport-score-v1` | Copie déjà rangée dans `supabase/_archive/functions/` ; aucun appelant vivant ; 0 appel dans les 3 fenêtres. `smartscore-report-v1` : `verify_jwt=false` + contrôle « fail-open ». | Faible |
| **C** (4) — chaîne morte | `plu-upload`, `plu-ingest-from-storage`, `plu-ingest-rulesets`, `smartscore-enriched-v2` | Les 3 premières : seul appelant `src/spaces/promoteur/components/PluUploaderPanel.tsx`, importé uniquement par `pages.bak-encoding/` ; les deux « ingest » visent `https://mimmoza-plu-parser.onrender.com` (Render arrêté). `smartscore-enriched-v2` : seul appelant `smartscore-report-v1` (lot B), `verify_jwt=false` + « fail-open ». | Faible |
| **D** (7) — à confirmer | `admin-geocode-stats`, `market-segmentation-refresh-v1`, `market-veille-v1`, `org_api`, `plu-extract-ruleset`, `plu-universal-parser`, `scan-portals-v1` | Aucun appelant dans le code, 0 appel observé ; pas de copie d'archive (décision d'Albé jamais prise). Peuvent servir d'outils manuels. | Moyen (usage manuel inconnu) |

Total proposé : **41** suppressions → 111 fonctions restantes.

### 1.5 Dormantes à garder (ne pas supprimer)

| Fonction | Raison |
|---|---|
| `agent-commercial-oauth-callback` | Appelée par la redirection Google OAuth (aucun appelant dans le code par nature). |
| `copilot-fn-health`, `copilot-health-cases-v1` | Outils de diagnostic des secrets `COPILOT_FN_*` (§ 1.7) : utiles avant le lancement. |
| `import-maires-rne-v1`, `sncf-gares-ingest-v1`, `populate-commune-cp-map-v1` | Ingestions ponctuelles (la table `maires_rne` indique « refresh mensuel recommandé »). |
| `banque-committee-report-v1`, `risks-refresh-v1` | Redéployées le 02/12 et le 07/12 (travail en cours), malgré un seul appelant dormant (`banque-operation-enrich-v1`). |

### 1.6 Doublons probables parmi les vivantes (pas de suppression proposée, à consolider plus tard)

- SmartScore : `smartscore-enriched-v3` (chat, API, 9 fichiers site), `smartscore-enriched-v4` (5 fichiers site, page particulier), `smartscore-agent-v1` (appelée par v4).
- Transport : `transport-score`, `transport-score-gtfs-v1`, `transport-nearby-v1`.
- Marché : `market-study-v1`, `market-study-investisseur-v1`, `market-study-promoteur-v1`, `market-context-v1`.
- BPE : `bpe-proxy` (chat), `bpe-score-v2` (site).
- PLU : `plu-from-parcelle`, `plu-from-parcelle-v2`, `plu-from-address`, `plu-parser`, `gpu-parcelle-v1`, `plu-reglement-v1` ; `plu-documents-list-v1` et `plu-rules-list-v1` ne sont référencées que par `PluFaisabilite.tsx` et ses copies `.bak`.
- Cadastre : `cadastre-from-commune`, `cadastre-lite`, `cadastre-parcelle-by-id`, `cadastre-geojson-proxy`, `cadastre-parcelles-bbox-v1`.
- Risques : `risk-study-v1`, `risques-v1` (archivée mais encore appelée par `risk-study-v1`, `copilot-chat`, `marchand-risques-v1`, `risks-refresh-v1`), `banque-risques-v1`, `marchand-risques-v1`, `ppr-detail-v1`.
- Sitadel : `sitadel-v1`, `sitadel-commune-v1`, `promoteur-permis-construire`.

### 1.7 Secrets `COPILOT_FN_*` (valeurs non lisibles — correspondances déduites du code)

Table `INTERNAL_FUNCTIONS` de `supabase/functions/copilot-chat/index.ts` (l. 443-475). Sans secret, l'outil répond « non branché » (sauf `COPILOT_FN_INTERIOR`, défaut `interior-architect-v1`). Un nom **faux** provoque un appel vers une fonction inexistante.

| Secret | Valeur attendue (source) | En production |
|---|---|---|
| `COPILOT_FN_DVF` | `dvf-comparables-v1` (commentaire l. 445, LOT 4.1) | oui |
| `COPILOT_FN_RISKS` | `risk-study-v1` (commentaire l. 6051 « branché sur risk-study ») | oui |
| `COPILOT_FN_SMARTSCORE` | `smartscore-enriched-v3` (exemple l. 439) | oui |
| `COPILOT_FN_DPE` / `MERIMEE` / `BDNB` / `LOYERS` / `SERVITUDES` / `SOLAIRE` / `ZONAGE` / `TAXES` / `PPR` / `ASSAINISSEMENT` / `ALTIMETRIE` / `BRUIT` / `ETUDE` | `dpe-ademe-v1` / `patrimoine-merimee-v1` / `batiment-bdnb-v1` / `loyers-reference-v1` / `servitudes-gpu-v1` / `potentiel-solaire-v1` / `zonage-abc-v1` / `taxes-locales-v1` / `ppr-detail-v1` / `assainissement-commune-v1` / `altimetrie-v1` / `bruit-classement-v1` / `etude-parcelle-v1` | toutes oui |
| `COPILOT_FN_MARKET` | `market-study-investisseur-v1` | oui |
| `COPILOT_FN_COUTS` / `COUTS_RENOVATION` | `couts-construction-v1` / `couts-renovation-v1` | oui |
| `COPILOT_FN_SIRENE` / `BPE` / `SRU` / `CONTEXTE` / `GPU` / `APPELS_OFFRES` / `CONTACTS` / `METRICS_ZONE` / `PARCELLES` / `PLU_REGLEMENT` | `etablissements-sirene-v1` / `bpe-proxy` / `besoin-logements-sociaux` / `contexte-commune-v1` / `gpu-parcelle-v1` / `appels-offres-v1` / `recherche-contacts-mairies-v1` / `market-metrics-zone-v1` / `rechercher-parcelles-v1` / `plu-reglement-v1` | toutes oui |
| `COPILOT_FN_SITADEL` | **ambigu** : `promoteur-permis-construire` (l. 464 et `MARCHE-1-journal.md`) **ou** `sitadel-commune-v1` (commentaire l. 7308 et `sitadel-commune-v1/index.ts` l. 9) | les deux oui |
| `COPILOT_FN_PARCEL`, `COPILOT_FN_PLU` | **non documentés** dans le code (repli de `dossier-terrain-v1` : `plu-parser`) | à vérifier |
| `COPILOT_FN_DOSSIER` | `dossier-terrain-v1`, lu **uniquement** par `dossier-terrain-v1` (lot B) → secret orphelin s'il existe | — |
| `COPILOT_FN_TIMEOUT_MS` | nombre (défaut 25 000) | — |

Vérification proposée à Albé (n'affiche que les noms et empreintes, pas les valeurs) : `npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm`, puis un appel authentifié administrateur à `copilot-fn-health`.

---

## 2. Sécurité

### 2.1 Conseillers Supabase (`get_advisors`)

| Lint | Niveau | Nombre | Lecture |
|---|---|---|---|
| `rls_disabled_in_public` | ERROR | 1 | `public.spatial_ref_sys` (§ 2.2, S1). |
| `extension_in_public` | WARN | 4 | `unaccent`, `postgis`, `pg_net`, `pg_trgm` dans `public`. Déplacement risqué avant lancement ; à garder en dette. |
| `anon_security_definer_function_executable` | WARN | 8 | `_revue_est_proprietaire`, `_revue_job_courant`, `revue_lien_courant`, `revue_lien_info` (liens de relecture à jeton : voulu), `report_client_error` (journal d'erreurs du site : voulu), `st_estimatedextent` ×3 (PostGIS, propriétaire `supabase_admin` : révocation probablement sans effet). |
| `authenticated_security_definer_function_executable` | WARN | 89 | Contrôlé (§ 2.3) : les fonctions sensibles appellent une garde. |
| `rls_enabled_no_policy` | INFO | 82 | RLS active sans politique = refus total aux clients ; cohérent pour les tables réservées au serveur. |
| Performance : `auth_rls_initplan` 121, `multiple_permissive_policies` 72, `duplicate_index` 15, `unused_index` 267, `unindexed_foreign_keys` 57, `no_primary_key` 16 | WARN/INFO | — | § 2.4. |

Liens : https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public · https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable · https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan · https://supabase.com/docs/guides/database/database-linter?lint=0009_duplicate_index

### 2.2 Points relevés

| # | Gravité | Constat | Preuve (requête lecture seule) | Correction proposée |
|---|---|---|---|---|
| S1 | **Haute** | `spatial_ref_sys` : RLS désactivée et `anon` / `authenticated` ont `DELETE, INSERT, SELECT, TRUNCATE, UPDATE…` ; propriétaire `supabase_admin`, donc la révocation tentée par `20261202090000_integration4_securite_anon.sql` n'a pas eu d'effet. Avec la clé publique, n'importe qui peut modifier ou vider les définitions de projections PostGIS (toutes les transformations géographiques casseraient). | `select grantee, string_agg(privilege_type, ',') from information_schema.role_table_grants where table_schema='public' and table_name='spatial_ref_sys' and grantee in ('anon','authenticated') group by 1;` | Ticket au support Supabase (révocation par `supabase_admin`), déjà prévu dans le journal INTEGRATION-4. Pas de migration possible avec nos droits. |
| S2 | **Haute** | `dvf-comparables-v1` (v75, 07/12) et `risk-study-v1` (v108, 07/12) : `verify_jwt=false` et aucun contrôle d'appelant dans `main` (`index.ts` lit le corps et répond). | `list_edge_functions` + `git grep -c "identifierAppelant\|getUser\|estCleService" main -- supabase/functions/dvf-comparables-v1 supabase/functions/risk-study-v1` → 0 | Code (hors audit) : `if (!(await identifierAppelant(req, ['service','utilisateur']))) return reponseNonAutorise();` comme `macro-rates-refresh-v1`. Retour arrière : redéploiement de la version précédente. |
| S3 | Moyenne | `smartscore-enriched-v2`, `smartscore-report-v1` : `verify_jwt=false`, contrôle désactivé si `API_SECRET_KEY` absent (« aucune vérification stricte appliquée »). | `git show main:supabase/functions/smartscore-report-v1/index.ts` l. 10-32 | Suppression (lots B et C). |
| S4 | Moyenne (métier) | `proprietaires_personnes_morales` (18,7 M lignes) : politique `ppm_lecture` `USING (true)` pour `authenticated` → tout compte créé peut aspirer la base via PostgREST. La RPC du site `rechercher_proprietaires_parcelles` est `SECURITY INVOKER` (elle a donc besoin de cette politique) ; `copilot-chat` lit avec la clé de service. | `select polname, pg_get_expr(polqual, polrelid) from pg_policy where polrelid='public.proprietaires_personnes_morales'::regclass;` | Décision Q7 : passer la RPC en `SECURITY DEFINER` (avec plafond) puis retirer la politique. Non rédigé tant que la décision n'est pas prise. |
| S5 | Faible | `maires_rne` (34 873 lignes, noms d'élus, données publiques mais personnelles) : politique `maires_rne_read_all` pour `anon, authenticated`. Le site la lit depuis `rechercheContacts.service.ts` (espace promoteur, connecté). | `select polname, polroles::regrole[] from pg_policy where polrelid='public.maires_rne'::regclass;` | `supabase/migrations_propositions/20261207150300_audit1_maires_rne_sans_anon.sql` (+ retour arrière). |
| S6 | Faible | Bucket `visites` public (visites 360° partagées ; 242 objets, 127 MB, chemins `<uuid>/<fichier>`, pas de politique de listage pour `anon`), **sans limite de taille** (plus gros objet : 8,6 MB). | `select id, public, file_size_limit from storage.buckets;` | `20261207150200_audit1_bucket_visites_limite.sql` (limite 20 MB). Les 15 autres buckets sont privés et ont tous une limite sauf `studio-rendus`. |
| S7 | Faible | `generate_invoice_number()` / `generate_quote_number()` exécutables par tout compte connecté (consomment un numéro de la séquence). Utilisées par les pages admin. | `has_function_privilege('authenticated', ...)` | Ajouter `perform public._garde_admin_uniquement();` (migration à rédiger quand le code admin est touché). |
| S8 | Info | `sourcing_items` : insertion par `anon` autorisée si `user_id IS NULL` (risque de pollution). | `pg_policy` | Décision Q8. |
| S9 | Info (positif) | 0 fonction `SECURITY DEFINER` sans `search_path` ; les RPC `admin_*` appellent `_garde_admin_uniquement()`, celles à `p_user_id` appellent `_garde_utilisateur_courant(p_user_id)` ; `copilot_reserve/settle/refund_credits`, `rendu_commande_*` ne sont **pas** exécutables par `anon`/`authenticated`. Les commandes cron lisent leurs secrets dans Vault. | requêtes du § 2.3 | — |

### 2.3 Requêtes de preuve (lecture seule, rejouables)

```sql
-- SECURITY DEFINER exécutables par anon/authenticated, search_path, présence d'une garde
select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' f,
       has_function_privilege('anon',p.oid,'execute') anon,
       has_function_privilege('authenticated',p.oid,'execute') auth,
       coalesce(array_to_string(p.proconfig,';') ~ 'search_path',false) search_path_fixe
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef
  and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
order by 1;

-- Politiques USING (true) sur des tables ayant une colonne d'appartenance
select c.relname, string_agg(distinct a.attname, ',')
from pg_policy p join pg_class c on c.oid=p.polrelid join pg_namespace n on n.oid=c.relnamespace
join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and a.attname ~ '(user_id|owner_id|organisation_id)'
where n.nspname='public' and p.polcmd in ('r','*') and pg_get_expr(p.polqual,p.polrelid) in ('true','(true)')
group by 1;   -- résultat du 07/12 : aucune (sourcing_items n'est retournée que pour la politique service_role)
```

### 2.4 Performance

- Index en double : 15 paires ou groupes ; migration `20261207150100_audit1_index_doublons.sql` supprime 17 index non liés à une contrainte en gardant à chaque fois l'index de contrainte ou le plus utilisé (`idx_scan`), retour arrière = recréation à l'identique (`pg_get_indexdef`).
- `auth_rls_initplan` (121 politiques, 64 tables) : remplacer `auth.uid()` par `(select auth.uid())` ; volumineux, à faire en lot dédié après le lancement (gain nul aux volumes actuels).
- `multiple_permissive_policies` : surtout `promoteur_studies` (24), `admin_users` (9), `credit_accounts`/`credit_transactions` (6) : à fusionner dans le même lot.

---

## 3. Jetons orphelins

| Mesure (07/12, ~15 h UTC) | Valeur |
|---|---|
| `copilot_reservations` : lignes / statuts | 580 : `settled` 568, `refunded` 12, **`reserved` 0** |
| Jetons bloqués dans des réservations ouvertes | **0** |
| Réservations ouvertes de plus d'1 h | 0 |
| `agent_missions` (31) | `terminee` 16, `devis` 5, `annulee` 5, `budget_atteint` 3, `echec` 2 ; toutes les réservations liées sont réglées ou remboursées ; 3 missions annulées sans règlement n'ont aucune réservation (0 jeton) |
| `studio_jobs` avec `reservation_id` | 0 |
| `rendu_commandes` | 0 ligne ; balayage `rendu-commandes-orphelines` actif (*/5 min, 947 exécutions réussies depuis sa création) |
| `credit_accounts` négatifs | 0 |

Constat structurel : `copilot_reserve_credits` insère une ligne `reserved` et débite le solde ; si la fonction qui a réservé est tuée (délai, mémoire), rien ne rembourse. Le balayage existant ne couvre que `rendu_commandes` (`statut='reservee' and ref_executeur is null`) — une commande `soumise` dont la machine ne revient jamais n'est pas couverte non plus.

Proposition : `supabase/migrations_propositions/20261207150000_audit1_balayage_reservations_copilot.sql` (+ `.rollback.sql`) : fonction `copilot_reservations_balayer_orphelines(p_delai default 2 h, p_max default 200)` qui rembourse via `copilot_refund_credits` (idempotente : ne touche que `status='reserved'`) les réservations de plus de 2 h **non rattachées** à une mission active (`devis`, `en_attente`, `en_cours`, `attente_utilisateur`), à un `studio_jobs` / `moteur_jobs` actif (`en_attente`, `en_cours`) ou à une `rendu_commandes` `reservee`/`soumise` ; tâche cron toutes les 15 min ; `EXECUTE` retiré à `public, anon, authenticated`.

Requête de contrôle (lecture seule) à rejouer avant application :

```sql
select count(*) n, coalesce(sum(amount),0) jetons, min(created_at) plus_ancienne
from public.copilot_reservations where status='reserved' and created_at < now() - interval '2 hours';
```

---

## 4. Divers

### 4.1 `macro_rates` : cause du 406

1. `select count(*) from public.macro_rates;` → **0** ; `macro_rates_latest` (vue `security_invoker`, `DISTINCT ON (series_key)`) → 0 ligne. Politique `macro_rates_read_authenticated` présente : ce n'est pas un problème de droits.
2. `src/spaces/investisseur/services/macroRates.service.ts` l. 56-60 : `.from("macro_rates_latest")…eq("series_key", k).single()` ; PostgREST renvoie **406** (PGRST116) quand `.single()` reçoit 0 ligne ; le service retombe sur un taux par défaut (`getFallbackRate`).
3. La table est vide parce que le cron `refresh_macro_rates_daily` (06:10 UTC) obtient **HTTP 500** de `macro-rates-refresh-v1` (v83, déployée le 01/12) les 03/12, 06/12 et 07/12 (durée 18 s, corps de 354 octets, aucune ligne `console`). Dans `main`, le seul chemin 500 après le contrôle d'appelant est l'exception de `fetchSdmxLastN` (« ECB fetch failed … ») ou de l'`upsert`. La durée (≈ 15 s d'abandon + nouvel essai) et la taille du corps orientent vers l'appel à l'API BCE (`data-api.ecb.europa.eu`, paramètre `format=sdmx-json`). **Non vérifié** : l'hôte de la BCE n'est pas joignable depuis les environnements de cet audit.

Corrections proposées (code, hors audit) : (a) lire le corps de la réponse 500 en lançant la fonction à la main (PowerShell ci-dessous, clé de service à coller par Albé, jamais dans un fichier) ; (b) selon le message, corriger l'URL BCE (le format documenté par la BCE est à vérifier : `format=jsondata`) ; (c) côté site, `.maybeSingle()` au lieu de `.single()` pour supprimer le 406 ; (d) journaliser l'erreur dans `macro-rates-refresh-v1`.

```powershell
$cle = Read-Host -AsSecureString "Clé de service"
$c = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($cle))
Invoke-RestMethod -Method Post -Uri "https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/macro-rates-refresh-v1" -Headers @{ Authorization = "Bearer $c"; "Content-Type" = "application/json" } -Body "{}" -SkipHttpErrorCheck
```

### 4.2 Erreurs récurrentes (24 h)

| Source | Erreur | Nombre | Lecture |
|---|---|---|---|
| `function_edge_logs` | `macro-rates-refresh-v1` → 500 | 1/jour | § 4.1 |
| `function_edge_logs` + `function_logs` | `gtfs-ingest-v1` → **546**, « Memory limit exceeded » (11,6 s) | 1/semaine (lundi 03:00) | Ingestion GTFS trop grosse pour un worker. `gtfs_stops`/`gtfs_routes`/`gtfs_stop_times` = 0 ligne, `mobility_stops` = 59 511. Proposition : découper par jeu de données (paramètre `dataset_id` par appel) ou suspendre le cron si `mobility_stops` suffit (Q6). |
| `edge_logs` (PostgREST) | aucun 4xx/5xx | 0 | 5 491 requêtes, toutes 200/201/204. |
| `postgres_logs` | aucune ERROR/FATAL/PANIC | 0 | — |

Les autres fonctions n'ont eu aucun appel sur 24 h : pas de « top 10 » possible au-delà de ces deux lignes.

### 4.3 Migrations : dépôt `main` contre historique distant

- Historique distant (`list_migrations`) : 91 entrées, la dernière `20261204070459 c2_options_chaine_rendus`.
- Dépôt : 83 fichiers dans `supabase/migrations/`. Les noms ne correspondent pas un à un (beaucoup ont été appliqués via l'outil MCP avec un nouvel horodatage, ou à la main dans l'éditeur SQL). Contrôle par objet témoin (table, fonction, bucket ou tâche cron créés par chaque fichier sans équivalent nominal dans l'historique) :

| Fichier du dépôt | Objet témoin | Présent en prod |
|---|---|---|
| `20260926_copilot_parcel_dossiers.sql` | `public.copilot_parcel_dossiers` | **NON** |
| `20261106150000_interior_projects.sql` | `public.interior_projects` | **NON** (fichier marqué « préparé, non appliqué ») |
| `20261202120000_dvf_mutations.sql` | `public.dvf_mutations` | **NON** (fichier marqué « NE PAS APPLIQUER sans… ») |
| `20261006_project_followups`, `20261007_environnement_360`, `20261007_studio_transfert`, `20261010_studio_ai_daily_usage`, `20261012_copilot_studio3d_drafts`, `20261018_communication_campaigns`, `20261018150000_communication_campaign_visuals`, `20261018153000_admin_support_tickets`, `20261101_agent_conception_etude`, `20261101_gros_documents`, `20261102120000_studio_jobs_image`, `20261105090000_regles_plu_non_reglementee`, `20261105150000_studio_preparations`, `20261120150000_studio_temoins`, `20261201120000_mc0_catalogue_facturation`, `20261201130000_moteur_t15_file`, `20261201140000_mc0b_solde_unique`, `20261203100000_plan_relectures`, `20261203120000_images1_rendu_commandes`, `20261203130000_images2_balayage_commandes_orphelines` | table / fonction / bucket / cron correspondant | oui (appliqués hors historique) |
| `001_billing.sql`, `20260611_knowledge_graph.sql`, `20260831_baseline_*.sql` (3), `20260908_versionnage_rpc_credits_existantes.sql`, `20261104120000_settle_borne_au_solde.sql`, `20261120080000_studio_apercu_film_visite.sql`, `20261202090000_integration4_securite_anon.sql`, `20261203141500_lecture_plan_navigateur_depot.sql`, `api_keys.sql` | pas d'objet témoin simple (fichiers vides, `create or replace` de fonctions existantes, révocations) | non vérifié |

Conséquence de `copilot_parcel_dossiers` absente : `src/spaces/copilot/dossier/dossierRepository.ts`, `alertes-accueil-v1` (l. 168, lecture de `copilot_parcel_dossier_events`) et `parcel-dossier-watch-v1` lisent des tables inexistantes. `alertes-accueil-v1` a répondu 200 aux 40 appels du 02/12 (erreur probablement absorbée — non vérifié dans le code déployé).

---

## 5. Fichiers de cette branche

- `docs/mon-petit-promoteur/AUDIT-PROD-1.md` (ce rapport).
- `supabase/migrations_propositions/` — **NON appliquées**, chacune avec son retour arrière :
  - `20261207150000_audit1_balayage_reservations_copilot.sql` / `.rollback.sql`
  - `20261207150100_audit1_index_doublons.sql` / `.rollback.sql`
  - `20261207150200_audit1_bucket_visites_limite.sql` / `.rollback.sql`
  - `20261207150300_audit1_maires_rne_sans_anon.sql` / `.rollback.sql`

Aucun fichier de code modifié.

---

## 6. Décisions pour Albé (questions fermées)

1. Supprimer le **lot A** (4 fonctions : `auth-bridge` + 3 modules partagés déployés par erreur) ? **oui / non**
2. Supprimer le **lot B** (26 fonctions déjà archivées dans le dépôt) après sauvegarde du code déployé ? **oui / non**
3. Supprimer le **lot C** (chaîne PLU Render + `smartscore-enriched-v2`) ? **oui / non**
4. Supprimer le **lot D** (7 fonctions sans appelant, non archivées) ? **oui / non / au cas par cas**
5. Appliquer le **balayage des réservations** `copilot_reservations` (2 h, cron 15 min) ? **oui / non** — et étendre au cas `rendu_commandes` `soumise` sans retour ? **oui / non**
6. `gtfs-ingest-v1` : **découper** l'ingestion **ou** **suspendre** le cron hebdomadaire ?
7. `proprietaires_personnes_morales` : passer la RPC en `SECURITY DEFINER` et **retirer la lecture directe** aux comptes connectés ? **oui / non**
8. `sourcing_items` : retirer l'insertion anonyme ? **oui / non**
9. `maires_rne` : retirer la lecture anonyme (migration prête) ? **oui / non**
10. Bucket `visites` : limite de 20 MB (migration prête) ? **oui / non**
11. Index en double : appliquer la migration (17 index) ? **oui / non**
12. `COPILOT_FN_SITADEL` doit pointer vers **`promoteur-permis-construire`** ou **`sitadel-commune-v1`** ?
13. Appliquer `20260926_copilot_parcel_dossiers.sql` (dossiers de parcelle et alertes) **ou** retirer les appels du site et des deux fonctions ?
14. Ouvrir le ticket support Supabase pour `spatial_ref_sys` (droits d'écriture `anon`) ? **oui / non**
15. Paiements : `stripe-webhook` et `stripe-create-checkout` ne sont **pas déployées** (`stripe_webhook_logs` : 0 ligne). Sont-elles nécessaires au lancement commercial ? **oui / non**
