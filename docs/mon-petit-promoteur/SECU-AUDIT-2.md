# SECU-AUDIT-2 — audit de sécurité (base, stockage, fonctions serveur) — 17/12/2026

Branche `secu-audit-2` (depuis `mep-54` = `fa1ab1fc`). Base de production `fwvrqngbafqdaekbdfnm` lue en **lecture seule**
(SELECT, conseillers, `list_edge_functions`, `get_edge_function`) le 17/12/2026 entre 20 h et 22 h. **Rien n'a été
appliqué, déployé ni poussé.** `supabase/functions/copilot-chat` : lu, **pas modifié**.
Point de départ : MENAGE-3, RLS-PERF-1, SECURITE-DEFINER-1, SECURITE-NETTOYAGE-1, SECU-ADMIN-1 (MEP 51, appliqués).

## 0. Résumé pour Albé

| # | Gravité | Problème, en clair | Ce qui est prêt | Décision |
|---|---|---|---|---|
| C1 | **CRITIQUE** | N'importe qui, **sans compte**, avec la clé publique du site, peut **effacer ou réécrire la table des projections géographiques** (`spatial_ref_sys` : Lambert-93, GPS…). Les calculs de parcelles / PLU casseraient, ou pire, donneraient des résultats **faux sans erreur**. | Migration 1 (déclencheurs « lecture seule »), testée | **Appliquer** |
| I1 | Important | Un visiteur sans compte peut **ajouter des lignes** dans `sourcing_items` et `analyses` (et lire les lignes sans propriétaire d'`analyses`). Le site n'utilise pas ces chemins. | Migration 2, testée | Appliquer |
| I2 | Important | Deux fonctions serveur **ouvertes à tout navigateur** (`smartscore-enriched-v2`, `smartscore-report-v1`) : il suffit d'un en-tête `Origin`. Elles interrogent la base avec la clé de service. Vous aviez décidé de les supprimer le 07/12 (lots B / C)… **elles sont toujours en ligne, comme les 34 fonctions des lots A, B, C.** | Correctif de code (si on les garde) + rappel du script de suppression | **Lancer la suppression des lots A, B, C** (ou déployer le correctif) |
| I3 | Important (connu) | Analyse rapide : c'est le **navigateur** qui décide du remboursement (`refund_quick_analysis`) → jusqu'à 10 analyses gratuites par jour en trichant. | Proposition (pas de SQL possible seul) | Lot dédié |
| S1 | À surveiller | `dvf_date_max` (date de la dernière vente DVF) appelable sans compte. | Migration 3, testée | Appliquer (sans risque) |
| S2 | À surveiller | 69 fonctions « à droits élevés » appelables par un compte connecté : **toutes ont une garde** (relu) ; `generate_invoice_number` / `generate_quote_number` : **à garder** (le site admin les appelle, garde administrateur). | Rien à fermer | Aucune |
| S3 | À surveiller | Stockage : 17 seaux, **tous privés sauf `visites`** (public voulu, noms en UUID) ; toutes les règles = « son dossier ». | Rien | Aucune |
| S4 | Performance | 24 alertes « politiques permissives multiples » : 13 supprimables sans changer aucun droit. | Migration 4 (RLS-PERF-3), testée, facultative | Au choix |
| S5–S10 | À surveiller | Organisations (insert d'un projet au nom d'un autre membre), comparaison non constante d'un secret cron, état OAuth réutilisable 10 min, `verify_jwt = true` ≠ « connecté »… | Propositions | Plus tard |

## 1. État des lieux relu (17/12/2026)

### 1.1 Conseillers Supabase
- **Sécurité** : `rls_enabled_no_policy` 88 (INFO), `security_definer_view` 1, `rls_disabled_in_public` 1, `extension_in_public` 4,
  `anon_security_definer_function_executable` **8**, `authenticated_security_definer_function_executable` **72**.
- **Performance** : `multiple_permissive_policies` **24**, `unindexed_foreign_keys` 58, `unused_index` 256, `no_primary_key` 19,
  `auth_db_connections_absolute` 1.
- Les 24 alertes restantes (après SECU-ADMIN-1 / RLS-PERF-2) : `credit_accounts` ×6 et `credit_transactions` ×6 (politiques
  en rôle PUBLIC → 6 rôles chacune), `usage_couts` ×1, `projects` ×3, `projet_versions` ×1, `revue_commentaires` ×3,
  `invoices`, `invoice_lines`, `quotes`, `quote_lines` ×1 chacune.

### 1.2 Fonctions serveur (Edge Functions)
153 fonctions en production, **29 en `verify_jwt = false`** (identique à `supabase/config.toml`). Code de production comparé
au dépôt pour les cas douteux (`get_edge_function`) : `smartscore-enriched-v2`, `smartscore-report-v1`,
`parcel-dossier-watch-v1` = dépôt à une ligne vide près.

## 2. Constats détaillés, par gravité

### C1 — CRITIQUE : `public.spatial_ref_sys` modifiable par tout le monde

**Preuve** (lecture seule, 17/12) :
```sql
select relacl, pg_get_userbyid(relowner), relrowsecurity from pg_class where oid = 'public.spatial_ref_sys'::regclass;
-- {supabase_admin=arwdDxtm/supabase_admin,postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,
--  authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin,=r/supabase_admin} | supabase_admin | false
select has_table_privilege('anon','public.spatial_ref_sys','DELETE');            -- true
select count(*) from public.spatial_ref_sys;                                     -- 8500 (dont 2154, 4326, 3857)
select count(*) from pg_proc where pronamespace='public'::regnamespace and prosrc ilike '%st_transform%';  -- 10
-- dont get_parcelle_for_point, get_plu_engine_parcelle, get_plu_rules_for_geom_v1 (Lambert-93 « 2154 » en dur)
```
`a` = INSERT, `w` = UPDATE, `d` = DELETE, `D` = TRUNCATE. La table est dans `public` (exposée par l'API REST), sans RLS.
Un `DELETE /rest/v1/spatial_ref_sys?srid=eq.2154` avec la clé publique (présente dans le site) suffirait
(non tenté : production en lecture seule). MENAGE-3 avait classé l'alerte « on ne peut rien faire » : c'est vrai pour la
RLS et les droits (propriétaire `supabase_admin`, `postgres` sans option de transmission), **mais `postgres` a le droit
TRIGGER** (`t` dans `arwdDxtm`) : il peut poser des déclencheurs.

**Correction** : migration 1 (`20261218090000_secu_audit_2_spatial_ref_sys.sql`) — fonction
`_spatial_ref_sys_lecture_seule()` + 2 déclencheurs (par ligne : INSERT / UPDATE / DELETE ; par instruction : TRUNCATE) qui
lèvent `42501` quand le rôle courant est `anon` ou `authenticated`. Lecture inchangée ; `postgres`, `service_role`,
`supabase_admin` (mises à jour de PostGIS) écrivent comme avant.

**Découverte au banc** : `postgres` peut **créer** ce déclencheur mais **pas le supprimer** (« must be owner of relation
spatial_ref_sys »). Le retour arrière **neutralise** donc la fonction (elle laisse tout passer) ; les 2 déclencheurs restent
inertes ; la migration peut être rejouée (elle réactive la fonction). Seul le support Supabase pourrait retirer les
déclencheurs. L'alerte `rls_disabled_in_public` restera affichée (le conseiller ne regarde pas les déclencheurs).

### I1 — Important : écritures anonymes dans `sourcing_items` et `analyses`

**Preuve** (`pg_policies`, droits de table) :

| Table | Politique | Rôles | Condition | Lignes en base |
|---|---|---|---|---|
| `sourcing_items` | `Anonymous can insert items` | anon | WITH CHECK `user_id IS NULL` | 3 (aucune sans propriétaire) |
| `sourcing_items` | `Users can insert their own items` | authenticated | `user_id = uid OR user_id IS NULL` | |
| `analyses` | `analyses_insert_own` / `_select_own` | **public** (donc anon) | `uid = user_id OR user_id IS NULL` | 0 |

anon a `INSERT, SELECT, UPDATE, DELETE` sur les deux tables. **Qui écrit vraiment** : `supabase/functions/sourcing-analyze-v1/index.ts:479`
et `sourcing-score-v1/index.ts:1529,1568` avec `SUPABASE_SERVICE_ROLE_KEY` (ignore la RLS) ; `delete-account-v1` purge
(service). Le site (`src/`) n'utilise **aucune** des deux tables (`git grep`).

**Correction** : migration 2 (`20261218090100_secu_audit_2_anon_ecritures.sql`) — suppression de la politique anonyme,
`revoke all … from anon` sur les 2 tables, plus de `OR user_id IS NULL`, politiques d'`analyses` réservées à
`authenticated`. Aucun effet sur le site ni sur les fonctions serveur.

### I2 — Important : `smartscore-enriched-v2` et `smartscore-report-v1` ouvertes à tout navigateur

**Preuve** : `verify_jwt = false` (production et `config.toml`) ; code de production = dépôt ;
`supabase/functions/smartscore-enriched-v2/index.ts` (avant correctif) lignes 8-31 :
```ts
  // 🔓 Mode "dev front" : requête venant d'un navigateur sans x-api-key → on autorise
  if (origin && !headerKey) { … return true; }
  // Si pas de secret défini côté Supabase, on n'applique pas de contrôle strict
  if (!secretKey) { … return true; }
```
N'importe quel site ou script qui envoie un en-tête `Origin` passe, puis la fonction appelle
`get_dvf_stats_for_cp_type` / `get_plu_context_for_address` **avec la clé de service**. Données DVF / PLU publiques, pas
d'IA payante : l'enjeu est la charge (base) et un point d'entrée inutile. `smartscore-report-v1` est une copie (même code).

Ces 2 fonctions font partie des lots B / C que vous avez décidé de supprimer le 07/12 (SECURITE-NETTOYAGE-1,
`docs/mon-petit-promoteur/suppression-fonctions-lots-ABC.ps1`). **Constat : les 34 fonctions des lots A, B, C sont
toujours déployées** (relu dans `list_edge_functions`). Aucun appelant (re-vérifié : `git grep` sur `mep-54` → seulement
`config.toml` et `_archive/`).

**Correction (au choix)** :
1. **Recommandé** : lancer le script de suppression (il sauvegarde d'abord) — commandes en § 7.
2. Si vous voulez les garder : correctif fait dans cette branche (déploiement des 2 fonctions, `verify_jwt` reste false).

AVANT (les deux fichiers, fin) :
```ts
Deno.serve(handlePost);
```
APRÈS :
```ts
Deno.serve(exigerAppelant(["service", "utilisateur"], corsHeaders, handlePost));
```
+ `import { exigerAppelant } from "../_shared/auth/exigerAppelant.ts";` ; la fonction `checkApiKey` (passe-droit
« Origin ») et son appel dans `handlePost` sont **supprimés** :
```ts
    // Vérif clé API (assouplie pour le front)
    if (!checkApiKey(req)) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
```
→ (bloc retiré). Même enveloppe que `dvf-comparables-v1` / `risk-study-v1` (SECURITE-NETTOYAGE-1) : 401 JSON pour un
anonyme ou la clé anon, compte connecté ou clé de service acceptés.

### I3 — Important (déjà connu, toujours ouvert) : remboursement de l'analyse rapide décidé par le navigateur

**Preuve** : `src/lib/billing/analyseRapideQuota.ts:121` appelle `refund_quick_analysis` depuis le navigateur ; corps SQL :
`if t.created_at < now() - interval '15 minutes' … if v_nb_24h >= 10 then … 'TROP_DE_REMBOURSEMENTS'` puis remboursement.
Un utilisateur peut obtenir son analyse puis appeler la RPC lui-même : jusqu'à **10 analyses gratuites / 24 h**.
Signalé par SECURITE-DEFINER-1 (classe C) ; aucune correction SQL seule possible (la base ne sait pas si l'analyse a réussi).

**Correction proposée** (lot dédié, à décider) : faire décider le remboursement par la fonction serveur qui produit
l'analyse (clé de service), puis `revoke execute on function public.refund_quick_analysis(uuid) from authenticated`.
`get_dvf_comps_v1` / `get_dvf_estimate_v3` restent aussi appelables directement par un compte connecté (contournement du
paiement par appel direct) : même lot.

### S1 — À surveiller : `dvf_date_max` ouverte à anon

**Preuve** : ACL `postgres=X, anon=X, authenticated=X, service_role=X`, SECURITY DEFINER ; corps :
`select coalesce((select f.date_max from public.dvf_fraicheur f where f.source = 'dvf'), current_date)`.
Appelée par 3 fonctions SECURITY INVOKER ouvertes à **anon et PUBLIC** (`dvf_market_kpis_depcom_v1`,
`dvf_market_trend_depcom_v1`, `dvf_market_trend_commune_v1`) et par 3 SECURITY DEFINER (`get_dvf_comps_v1`,
`get_dvf_estimate_v3`, `get_dvf_market_stats_commune`, exécutées en `postgres` → non concernées).
Appelants réels : `banque-market-v1`, `market-study-promoteur-v1`, `market-study-investisseur-v1`,
`smartscore-enriched-v3` (via `_shared/marche/periodeDvf.ts:76`) — **tous avec la clé de service**. Le site : aucun.

**Décision prise** : retirer anon et PUBLIC des 4 fonctions (migration 3), **pas** l'inverse : rendre les 3 fonctions
INVOKER « SECURITY DEFINER bornées » ajouterait 3 fonctions à droits élevés (contraire à la règle SECURITY-DEFINER-1).
authenticated garde EXECUTE (sinon les 3 fonctions INVOKER casseraient pour un compte connecté). Alertes anon : 8 → 7.

### S2 — À surveiller : fonctions SECURITY DEFINER exécutables par `authenticated` (alerte : 72)

Relu le 17/12 (corps en base, motif de garde) : 69 fonctions hors PostGIS (`st_estimatedextent` ×3).

| Garde trouvée dans le corps | Nb | Exemples |
|---|---|---|
| administrateur (`_garde_admin_uniquement`, `is_current_user_admin`, `admin_users`) | 24 | `admin_*`, `convert_quote_to_invoice`, `generate_invoice_number`, `generate_quote_number`, `spend_credits`, `unlock_project` |
| `auth.uid()` (sa ligne, son travail) | 37 | `agent_*`, `moteur_*`, `revue_creer_lien`, `rattacher_etude_apporteur_deal`, `refuser_apporteur_deal`… |
| jeton de revue (`revue_lien_courant`) | 3 | `_revue_job_courant`, `revue_lien_info`, `revue_lien_courant` |
| aucune garde (détail à droite) | 5 | `dvf_date_max` (S1), `get_dvf_comps_v1`, `get_dvf_estimate_v3` (I3), `moteur_bail_chemin` (appelle `moteur_bail_projet`, gardée), `studio_machine_etat` |

- 4 fonctions **nouvelles** depuis SECURITE-DEFINER-1 : `admin_missions_carte_tableau_bord` (garde `is_current_user_admin`,
  erreur 42501), `rattacher_etude_apporteur_deal` et `refuser_apporteur_deal` (appelant = destinataire / réservataire
  payant / propriétaire ; étude de l'appelant), `dvf_date_max` (S1). **Correctes.**
- **`generate_invoice_number` / `generate_quote_number` : à GARDER ouvertes à authenticated.** Appelants :
  `src/features/admin/billing/services/quotes.service.ts:150` et `invoices.service.ts:171` (site administrateur, JWT de
  l'administrateur) + `convert_quote_to_invoice` (DEFINER, exécutée en postgres). Leur corps commence par
  `perform public._garde_admin_uniquement();` (depuis le 22/10) : un compte ordinaire ne peut plus faire avancer la
  numérotation. Les fermer casserait la création de devis / factures depuis l'administration. **Aucune migration.**
- `studio_machine_etat()` : tout compte connecté voit l'état de la machine de rendu (vu le, état, diagnostic Unreal /
  disque, 200 caractères de raison). Information mineure ; à réserver aux administrateurs si elle n'est affichée que dans
  l'administration (non vérifié : pas de changement proposé).

### S3 — À surveiller : stockage

`storage.buckets` : 17 seaux, **16 privés**, `visites` **public** (voulu : page `/visite/<id>`, `src/spaces/copilot/rendu/medias.ts:16`) ;
242 objets, chemins `<uuid>/manifest.json`… (non devinables) ; aucune règle de liste → pas d'énumération. Limite : un lien
de visite ne s'expire pas et ne se révoque qu'en supprimant le fichier.
Politiques `storage.objects` (30) : toutes en `authenticated`, toutes bornées au dossier `<auth.uid()>/…` (maquettes,
bim-livrables, studio-transfert, environnement-360, agent-conception, copilot-pieces-jointes, projet-core, studio-rendus,
agent-courriers) ou au bail du moteur (`moteur_bail_chemin`, `moteur_bail_piece_jointe`) ou à l'administrateur
(`communication-campaigns`). **Aucune politique pour anon.** `plu`, `plu-reglements`, `plu_raw`, `cadastre`,
`listing-images`, `rendu-travaux-synthese`, `plans`… : aucune politique → serveur seul. Rien à corriger.
(Performance seulement : 10 politiques de stockage écrivent `auth.uid()` sans `(select …)`.)

### S4 — Performance : politiques permissives multiples (24)

| Tables | Alertes | Traitement |
|---|---|---|
| `credit_accounts`, `credit_transactions`, `usage_couts` | 13 | **Migration 4 (RLS-PERF-3)** : « sa ligne » OU « administrateur » fusionnées en UNE politique `to authenticated`, conditions d'origine reprises. **Aucun droit ne change** (90 relevés identiques au banc). |
| `projects` (INSERT, SELECT, UPDATE), `projet_versions` (SELECT) | 4 | **Laisser** : propriétaire / organisation / bail du moteur = trois publics différents |
| `revue_commentaires` (INSERT, SELECT, UPDATE) | 3 | **Laisser** : propriétaire connecté / relecteur par lien |
| `invoices`, `invoice_lines`, `quotes`, `quote_lines` (SELECT) | 4 | **Laisser** : client + `…_admin_all` (ALL) ; fusionner obligerait à découper ALL en 4 politiques |

### S5 — À surveiller : organisations (fonction non utilisée aujourd'hui)
`projects.org_members_insert` : WITH CHECK `is_org_member(organisation_id, ARRAY['owner','admin','member'])` **sans**
`user_id = auth.uid()` → un membre d'une organisation pourrait créer un projet « au nom » d'un autre compte (qui le
verrait dans sa liste). `org_admin_update` idem pour `user_id`. **0 organisation en base** : aucun risque actuel.
À corriger (ajouter `AND user_id = (select auth.uid())`) avant d'ouvrir les organisations.

### S6 — Tables sans RLS / sans politique
- Sans RLS dans les schémas exposés : **seulement `spatial_ref_sys`** (C1).
- RLS sans politique (88, INFO) : serveur seul, voulu (tables de référence, internes, `sauvegardes_securite`).
- Tables à écriture client protégées par déclencheur (relu) : `api_keys` (`_api_keys_proteger_quotas` fige plan / quotas /
  secret), `studio_jobs` (`_studio_jobs_proteger`, `_studio_jobs_core_proteger` figent statut, coûts, bail, réservation).
  `project_unlocks`, `deal_unlocks`, `quick_analysis_tickets`, `free_quick_analysis_usage`, `copilot_credit_ledger`,
  `billing_profiles` : droits de table présents mais **aucune politique d'écriture** → refus. Correct.
- `sourcing_items` / `analyses` : I1.

### S7 — Fonctions serveur `verify_jwt = false` : les 29, une par une

| Fonction | Qui peut appeler (lu dans le code) | Verdict |
|---|---|---|
| `admin-society-agents`, `agent-communication-campaign`, `agent-commercial-generate`, `-health`, `-integration-status`, `-oauth-start` | JWT vérifié (`auth.getUser`) **et** `is_current_user_admin` → 401 / 403 | OK |
| `agent-commercial-oauth-callback` | retour Google : `state` signé HMAC-SHA256 (clé = secret OAuth), âge ≤ 600 s, comparaison en temps constant ; `state` émis seulement pour un administrateur (`oauth-start`) | OK ; *à surveiller* : `state` réutilisable pendant 10 min (pas de nonce à usage unique) |
| `agent-action-envoyer-v1` | JWT utilisateur vérifié (`db.auth.getUser(jwt)`, `logique.ts:117`) | OK |
| `agent-proactif-v1`, `mission-plans-v1`, `plu-reglement-v1`, `rechercher-parcelles-v1` | clé de service seule (comparaison en temps constant) | OK |
| `ao-watch-run-v1`, `gtfs-ingest-v1`, `macro-rates-refresh-v1` | `identifierAppelant(['cron','service'])` | OK |
| `opportunity-watch-run` | cron / service / utilisateur — l'utilisateur ne lance que SA veille (`watch_id` obligatoire) | OK |
| `dvf-comparables-v1`, `risk-study-v1`, `terrain-analysis-v1`, `plu-from-parcelle-v2`, `bpe-proxy` | `identifierAppelant(['service','utilisateur'])` (clé anon refusée) | OK |
| `parcel-dossier-watch-v1` | lot : secret `x-dossier-cron-secret` ; unitaire : JWT + propriétaire du dossier | OK ; *à surveiller* : secret comparé avec `!==` (pas en temps constant) |
| `revue-media-v1` | jeton de revue (empreinte SHA-256, expiration, révocation) ; ne signe que les fichiers du travail relu | OK (public voulu) |
| `commande-image-depot-v1` | capacité signée `RENDU_DEVIS_SECRET` (machine louée, sans compte), corps ≤ 4 000 octets | OK (public voulu) |
| `api-gateway` | clé API client (empreinte), réservation de crédits atomique | OK (public voulu) |
| `auth-bridge` | 410 pour tous (lot A, à supprimer) | OK (inerte) |
| `copilot-chat` | `requireUserId` → `auth.getUser()` (`index.ts:13347`) ; non modifiée | OK |
| **`smartscore-enriched-v2`, `smartscore-report-v1`** | **tout navigateur** (passe-droit `Origin`) | **I2** |

Rappel (S9) : `verify_jwt = true` ne veut **pas** dire « compte connecté » : la clé anon publique est un JWT valide et
passe la passerelle. Les fonctions des lots A / B (verify_jwt = true, code mort, clé de service à l'intérieur) sont donc
joignables avec la clé du site : raison de plus pour lancer la suppression.

### S8 — Autres alertes relues, sans action
`security_definer_view` (`v_apporteur_deals_pool`, voulu, SECU-APPORTEUR-1), `extension_in_public` ×4 (déplacer casserait),
`st_estimatedextent` ×3 (PostGIS), `report_client_error` / `revue_lien_info` / `revue_lien_courant` / `_revue_job_courant`
(anon voulu : page d'erreur, liens de revue).

## 3. Les 4 migrations (dans `supabase/migrations_a_decider/`, chacune = UN bloc DO)

| # | Fichier | Change | Gardes | Contrôle final + sonde | Vérification AVANT (prod 17/12) → APRÈS |
|---|---|---|---|---|---|
| 1 | `20261218090000_secu_audit_2_spatial_ref_sys.sql` | fonction + 2 déclencheurs (refus 42501 pour anon / authenticated) | table présente ; 0 déclencheur (ou 2 neutralisés) ; droit TRIGGER | 2 déclencheurs actifs ; sonde : anon ne peut ni modifier ni ajouter, lit toujours ; authenticated ne peut pas modifier | `AVANT (non appliquée) \| 0 \| f \| t \| t \| 8500` → `APRÈS (appliquée) \| 2 \| t \| t \| t \| 8500` |
| 2 | `20261218090100_secu_audit_2_anon_ecritures.sql` | `drop policy "Anonymous can insert items"` ; `revoke all … from anon` (2 tables) ; plus de `user_id IS NULL` ; `analyses` → authenticated | texte exact des 9 politiques ; anon a INSERT | 8 politiques au texte attendu ; anon sans droit ; service_role intact ; sonde : anon et compte sans propriétaire refusés | `AVANT … \| 9 \| 1 \| t \| t \| 2` → `APRÈS … \| 8 \| 0 \| f \| f \| 0` |
| 3 | `20261218090200_secu_audit_2_dvf_anon.sql` | `revoke execute … from anon, public` sur 4 fonctions | 4 fonctions présentes, anon les exécute, `dvf_date_max` DEFINER, 3 autres INVOKER | anon 0 / authenticated 4 / service_role 4 ; sonde : compte connecté lit la date, anon refusé | `AVANT … \| 4 \| 4 \| 4 \| 3` → `APRÈS … \| 0 \| 4 \| 4 \| 0` |
| 4 | `20261218090300_rls_perf_3_fusion_lecture.sql` | 6 politiques de lecture → 3 (`…_select_own_or_admin`, `usage_couts_select_proprietaire_ou_admin`) | texte exact des 6 | 3 politiques au texte attendu | `AVANT … \| 6 \| 0 \| 13` → `APRÈS … \| 3 \| 3 \| 0` |

Les 4 vérifications « AVANT » ont été lancées en production le 17/12 (lecture seule) : **toutes « AVANT (non appliquée) »**.
Indépendantes ; ordre conseillé : 1 (critique), 2, 3, 4.

## 4. Banc (`supabase/migrations_a_decider/essai/essai-secu-audit-2.sh`, PostgreSQL 16 jetable)

Socle : `rls-perf-1-socle.sql` + RLS-PERF-1 + `secu-admin-1-socle/donnees` + SECU-ADMIN-1 + FACTURES-ADMIN-1 + RLS-PERF-2
(= production pour les tables touchées) + **`secu-audit-2-socle.sql`** : rôle `prod_postgres` **non superutilisateur, non
propriétaire** (comme `postgres` chez Supabase), `spatial_ref_sys` appartenant à `supabase_admin` avec la relacl de
production, fonctions DVF avec les ACL de production, `usage_couts`. Sonde : 5 profils (A, B, C administrateur, anonyme,
service_role) × 18 actions = 90 relevés. **Tout est passé** (« TOUT EST PASSÉ ») :
- vérifications AVANT identiques à la production ; failles reproduites (anonyme : modifier / effacer / ajouter / **vider**
  `spatial_ref_sys` ; ajouter dans `sourcing_items` et `analyses`) ;
- gardes : 4 retours refusés avant migration ; politique modifiée → 2 et 4 refusées ; sans droit TRIGGER → 1 refusée ;
- 1 : seules les 16 cases « srs modifier / effacer / ajouter / vider » de A, B, C, anonyme passent à « refus » ; lecture
  et service_role inchangés ; `prod_postgres` écrit toujours ; **`prod_postgres` ne peut pas supprimer le déclencheur**
  (d'où le retour par neutralisation) ; rejouée refusée ;
- 2 : seules les cases « ajouter sans propriétaire » (A, B, C, anonyme), « ajouter sa ligne » et « lire sourcing » de
  l'anonyme changent ; un compte écrit toujours SA ligne ; service_role tout ;
- 3 : seules les 4 cases DVF de l'anonyme changent ; comptes connectés : les 4 fonctions + `get_dvf_estimate_v3` OK ;
- 4 : **90 relevés identiques** (A lit 1 compte / 2 coûts, C administrateur 4 / 3, anonyme 0 / refus) ;
- retours dans l'ordre inverse : **90 relevés identiques à AVANT** ; 1 réappliquée après retour (départ « neutralisée »)
  → mêmes droits ; fichiers CRLF (Windows) : les 4 migrations et les 4 retours passent, mêmes droits ;
- sonde intégrée : avec un déclencheur rendu inopérant, la migration 1 est **annulée en entier** (sur base neuve et sur
  base neutralisée), aucune ligne écrite.

## 5. Tests

| Commande | Résultat |
|---|---|
| `npm test` | **2682 / 2666 / 0** (ligne de base 2676 / 2660 / 0 + 6 nouveaux : `src/spaces/admin/lib/secuAudit2Migrations.test.ts`) |
| `npx tsc -b` | **0 erreur** |
| `node --experimental-transform-types … --test supabase/functions/_shared/auth/secu-audit-2.test.ts securite-nettoyage-1.test.ts appelant.test.ts` | **18 / 18** (4 nouveaux : câblage, verify_jwt false, navigateur « Origin » → 401, connecté / service acceptés) |
| `bash supabase/migrations_a_decider/essai/essai-secu-audit-2.sh` | TOUT EST PASSÉ |
| `node scripts/preparer-deploiement.mjs smartscore-enriched-v2` | `copie 4 fichiers, 8066 octets` |
| `node scripts/preparer-deploiement.mjs smartscore-report-v1` | `copie 4 fichiers, 7302 octets` |

Aucun test existant modifié, aucun golden régénéré. Site inchangé (pas de `vite build` nécessaire).

## 6. Interrupteurs
Aucun : les migrations ne changent rien de visible pour le site ; le correctif des 2 fonctions smartscore ne concerne
aucun appelant (code mort, à supprimer).

## 7. Ce que verra Albé / commandes

```powershell
# Migration 1 (CRITIQUE) — vérification AVANT. Attendu : AVANT (non appliquée) | 0 | f | t | t | 8500
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090000_secu_audit_2_spatial_ref_sys.verification.sql' | Set-Clipboard
# Migration 1 — Attendu : Success (notice « spatial_ref_sys en lecture seule pour anon et authenticated (2 déclencheurs, départ : neuf) »)
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090000_secu_audit_2_spatial_ref_sys.sql' | Set-Clipboard
# Migration 1 — vérification APRÈS. Attendu : APRÈS (appliquée) | 2 | t | t | t | 8500
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090000_secu_audit_2_spatial_ref_sys.verification.sql' | Set-Clipboard

# Migration 2 — AVANT : AVANT (non appliquée) | 9 | 1 | t | t | 2 ; APRÈS : APRÈS (appliquée) | 8 | 0 | f | f | 0
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090100_secu_audit_2_anon_ecritures.verification.sql' | Set-Clipboard
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090100_secu_audit_2_anon_ecritures.sql' | Set-Clipboard
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090100_secu_audit_2_anon_ecritures.verification.sql' | Set-Clipboard

# Migration 3 — AVANT : AVANT (non appliquée) | 4 | 4 | 4 | 3 ; APRÈS : APRÈS (appliquée) | 0 | 4 | 4 | 0
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090200_secu_audit_2_dvf_anon.verification.sql' | Set-Clipboard
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090200_secu_audit_2_dvf_anon.sql' | Set-Clipboard
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090200_secu_audit_2_dvf_anon.verification.sql' | Set-Clipboard

# Migration 4 (facultative) — AVANT : AVANT (non appliquée) | 6 | 0 | 13 ; APRÈS : APRÈS (appliquée) | 3 | 3 | 0
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090300_rls_perf_3_fusion_lecture.verification.sql' | Set-Clipboard
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090300_rls_perf_3_fusion_lecture.sql' | Set-Clipboard
Get-Content -Raw -Encoding UTF8 'C:\Users\maigr\Dev\mimmoza-front-v2\supabase\migrations_a_decider\20261218090300_rls_perf_3_fusion_lecture.verification.sql' | Set-Clipboard

# I2 — suppression des lots A, B, C (décision du 07/12, jamais lancée) : script SECURITE-NETTOYAGE-1, sauvegarde vérifiée
# avant chaque suppression, arrêt au 1er échec ; un lot à la fois (24 h d'observation entre deux, comme prévu le 07/12)
cd C:\Users\maigr\Dev\mimmoza-front-v2
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A -SauvegardeSeulement
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot B
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot C
# … OU, si vous gardez smartscore-enriched-v2 / smartscore-report-v1 : déployer le correctif (verify_jwt reste false)
npx supabase functions deploy smartscore-enriched-v2 --no-verify-jwt --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy smartscore-report-v1 --no-verify-jwt --project-ref fwvrqngbafqdaekbdfnm
```
Paramètres du script relus dans son en-tête (`-Lot A|B|C`, `-SauvegardeSeulement`, `-Restaurer <nom> -Depuis Sauvegarde|Depot`).
Une restauration « -Depuis Depot » de `smartscore-report-v1` / `smartscore-enriched-v2` déploierait désormais la version corrigée.

Après la migration 1 : aucun changement visible ; le conseiller affichera **toujours** `rls_disabled_in_public` (normal).
Après 3 : alertes `anon_security_definer_function_executable` 8 → 7. Après 4 : `multiple_permissive_policies` 24 → 11.

## 8. Décisions pour Albé
1. Appliquer la migration 1 (critique) — oui / non.
2. Appliquer 2 et 3 — oui / non.
3. Appliquer 4 (performance pure) — oui / non.
4. Lots A, B, C : lancer enfin le script de suppression (recommandé) **ou** déployer le correctif des 2 fonctions smartscore.
5. Ouvrir un lot « analyse rapide côté serveur » (I3).
6. Plus tard : `studio_machine_etat` réservée aux administrateurs ? `projects` organisations (S5) avant d'ouvrir les
   organisations ; nonce à usage unique pour l'OAuth Gmail ; comparaison en temps constant du secret de `parcel-dossier-watch-v1`.
