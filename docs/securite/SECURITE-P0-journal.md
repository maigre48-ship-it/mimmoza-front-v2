# SÉCURITÉ P0 — correctifs avant l'ouverture de « Mon petit promoteur »

Branche `securite-p0` (créée depuis `main` 1258d499), dépôt `C:\Users\maigr\Dev\mimmoza-front-v2`. Date : 30/11/2026.
Sources : `mimmozia-studio\docs\mon-petit-promoteur\audit\SECURITE-COUTS.md`, `AUDIT-donnees-infra.md`, `AUDIT-site.md`.

**Rien n'est appliqué en production.** Base `fwvrqngbafqdaekbdfnm` lue en lecture seule (SELECT sur le catalogue, comptages, `list_*`, `get_advisors`). Aucune migration appliquée, aucune fonction déployée, aucun push. Aucune donnée personnelle lue, aucun secret recopié.

| # | Faille | Statut | Commit |
|---|---|---|---|
| 1 | `get_bilan_promoteur` lit l'étude d'un autre compte | Corrigé (code) + revue des autres outils | 9d01f713 |
| 2 | `credit_transactions` modifiable par l'utilisateur | Migration + RPC admin + code | 9a2e13a3 |
| 3 | 4 jetons anon en clair dans `cron.job` | Migration Vault | f428062a |
| 4 | Edge Functions publiques sans contrôle | Code + config.toml | beff903d |
| 5 | Bucket `visites` public | **Laissé public, justifié** ; URL signées proposées (P1) | — |
| 6 | Avis Supabase ERROR/WARN | 8 vues corrigées ; reste listé avec la raison | 6fe53f4c |
| 7 | E-mail admin en dur dans 2 politiques | Migration | 6fe53f4c |

---

## 1. `get_bilan_promoteur` (copilot-chat)

### Preuve AVANT

Lecture du code (`supabase/functions/copilot-chat/index.ts`, l.7692 sur `main`, l.7732 sur `bim-chat`) : `toolBilanPromoteur` prend `studyId = input.study_id` (choisi par le **modèle**) ou `readChain(ctx).study_id` (contexte envoyé par le **navigateur**), puis lit avec `getAdmin()` (clé de service : la RLS `users_own_studies` est court-circuitée) en filtrant sur le seul `id`. Rien ne relie la ligne à l'utilisateur authentifié. En plus, l'outil est dans la liste blanche des missions de prospection (`OUTILS_CHAT_MISSION_PROSPECTION`), où `auth` vaut `null`.

Test qui simule l'appel sans base (`agent/securite-p0-bilan.test.ts`, test « PREUVE AVANT ») : un faux client « clé de service » (seuls les `.eq()` filtrent) reçoit la requête d'origine ; l'utilisateur A obtient le titre et le bilan de l'étude de B.

### Correctif

Nouveau module `supabase/functions/copilot-chat/agent/bilan-promoteur.ts` (`lireEtudePromoteurDuProprietaire` : `id` ET `user_id`, UUID obligatoires, aucune requête sans identité vérifiée ; `utilisateurDeMission`). Changements dans `index.ts` limités à 5 endroits (fusion avec `bim-chat` facilitée) :

AVANT
```ts
    case 'get_bilan_promoteur':      return await toolBilanPromoteur(input, ctx);
```
APRÈS
```ts
    case 'get_bilan_promoteur':      return await toolBilanPromoteur(input, ctx, auth?.userId ?? missionUserId);
```

AVANT
```ts
    const { data, error } = await getAdmin()
      .from('promoteur_studies')
      .select('id, title, bilan, foncier, updated_at')
      .eq('id', studyId)
      .maybeSingle();
```
APRÈS
```ts
    // SÉCURITÉ P0 : lecture bornée au propriétaire (id ET user_id) — voir agent/bilan-promoteur.ts.
    const lu = await lireEtudePromoteurDuProprietaire(getAdmin(), studyId, userId);
    if (lu.refus === 'identite') {
      return { status: 'error', source: 'Bilan promoteur', message: 'Lecture du bilan impossible : identité non vérifiée.' };
    }
    const { data, error } = lu;
```

AVANT (signatures)
```ts
async function executeTool(name, input, ctx, auth: AuthCtx | null = null): Promise<ToolResult>
async function toolBilanPromoteur(input, ctx): Promise<ToolResult>
    executeTool: (n, i, c) => executeTool(n, i, c as unknown as MimmozaContext, null),
```
APRÈS
```ts
async function executeTool(name, input, ctx, auth: AuthCtx | null = null, missionUserId: string | null = null): Promise<ToolResult>
async function toolBilanPromoteur(input, ctx, userId: string | null): Promise<ToolResult>
    executeTool: (n, i, c) => executeTool(n, i, c as unknown as MimmozaContext, null, utilisateurDeMission(c)),
```

`agent/mission.ts`, `contexteMission()` — AVANT
```ts
    vertical: 'promoteur', route: '/mimmozia/missions',
    ...(m.projet_id ? { projet_id: m.projet_id } : {}),
```
APRÈS
```ts
    vertical: 'promoteur', route: '/mimmozia/missions',
    // SÉCURITÉ P0 : propriétaire lu en base, seule identité des outils bornés à l'utilisateur (get_bilan_promoteur).
    mission_user_id: m.user_id,
    ...(m.projet_id ? { projet_id: m.projet_id } : {}),
```
`mission_user_id` n'est lu que par `depsMoteur()` (chemin du moteur de mission, contexte construit depuis la ligne `agent_missions`) ; le chemin du chat appelle `executeTool` avec 4 arguments, donc `missionUserId` y reste `null` et un `mission_user_id` envoyé par le navigateur est ignoré.

### Tests
- `supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts` : 7/7 (preuve AVANT, refus de l'étude d'autrui, lecture par le propriétaire, aucune requête sans identité, `study_id` non UUID refusé, identité de mission, câblage de index.ts et mission.ts).
- `agent/mission.test.ts` : 48/48 (non-régression de `contexteMission`).
- Deno n'est pas installé sur le PC ni dans le conteneur : les tests Deno ont été lancés avec Node 22 et le shim `docs/securite/outils/deno-test-shim.mjs` (les fichiers restent des tests Deno standard). Syntaxe des fichiers Edge vérifiée par le compilateur TypeScript (`docs/securite/outils/verifier-syntaxe.mjs`).

### Revue des autres lectures par clé de service (copilot-chat)

51 appels `getAdmin()` dans `index.ts` + dépôts `agent/*.ts` passés en revue. Règle : un identifiant venu du modèle ou du navigateur ne doit jamais servir seul de filtre.

| Lecture | Identifiant | Verdict |
|---|---|---|
| `toolBilanPromoteur` → `promoteur_studies` | `study_id` modèle / contexte | **Faille, corrigée** |
| `ensureConversation` → `copilot_conversations` | `conversation_id` client | OK : `id` ET `user_id` ; sinon une nouvelle conversation est créée. L'id vérifié remplace ensuite `ctx.conversation_id` |
| `buildMessages`, `buildPriorToolResultsBlock`, pièces jointes (`copilot_pieces_jointes`), `buildEtatMissionsBlock` (messages) | `conversation_id` | OK : id déjà vérifié par `ensureConversation` |
| `buildSavedStudioDraftBlock`, `buildParcoursBlock`, `buildEtatMissionsBlock` (missions, conceptions) | `conversation_id` | OK : filtre `user_id` en plus |
| Pièces jointes stockées (`storagePath`) | chemin client | OK : préfixe `<userId>/` et `..` refusé (`validerReference`, `photoDuTourExtension`) |
| `etat_mission` / `chargerMissionUtilisateur` | `mission_id` modèle | OK : `id` ET `user_id` |
| `mission_origine_id` (moteur) | critère de mission | OK : vérifié à la création (`chargerMissionUtilisateur`) et `o.user_id === m.user_id` à la lecture |
| Studio (`agent/studio.ts`) : `agent_conceptions`, `studio_preparations`, `studio_jobs`, `copilot_tool_calls`, `copilot_messages`, URL signées `studio-rendus` | id modèle / conversation | OK : toutes filtrées sur `user_id` ; les chemins signés viennent de travaux déjà filtrés |
| `causeEchec` (`client_errors` par `job_id`) | id d'un travail de l'utilisateur | OK : `t.id` issu d'une lecture filtrée |
| `extension.ts`, `maison-neuve.ts`, `dessin-batiment.ts`, `dossier-client.ts`, `grille-vente.ts`, `revue-commentaires.ts`, `studio-films.ts` | id / conversation | OK : filtre `user_id` |
| `quartier-vente.ts` → `studio_preparations` par `conversation_id` seul | `conversation_id` | OK en l'état (id vérifié par `ensureConversation`) ; ajouter `user_id` en défense en profondeur (P1) |
| `preparer3DDirect` (action directe) | `conversation_id` du corps, non vérifié | OK : toutes les lectures Studio en aval filtrent `user_id` |
| `get_proprietaire_parcelle`, `plafonds_loyer_locavantages`, `maires_rne`, `v_quick_questions_mvp`, `billing_profiles` (userId du JWT), crédits (RPC) | référentiels publics / userId vérifié | OK |
| Outils de veille (`watch_zones`, `user_watchlists`, `ao_watches`…) , suivi de projet | — | OK : client UTILISATEUR (`getUserClient`, RLS) |

---

## 2. `credit_transactions` modifiable par l'utilisateur

### Preuve AVANT (catalogue, 30/11/2026)
- Politiques : `credit_transactions_insert_own` (INSERT, rôle public, `auth.uid() = user_id`, type et montant libres) et `credit_transactions_insert_admin`.
- Privilèges (`information_schema.role_table_grants`) : `anon` ET `authenticated` ont INSERT, UPDATE, DELETE, TRUNCATE.
- 1 096 lignes ; propriétaire `postgres` (BYPASSRLS), RLS active, pas de FORCE RLS ; aucun trigger sur la table.

### Qui écrit (vérifié)
- **13 fonctions SECURITY DEFINER, propriétaire `postgres`** (pg_proc) : `copilot_reserve_credits`, `copilot_settle_credits`, `copilot_refund_credits`, `feature_spend_credits`, `feature_refund_credits`, `spend_credits`, `debit_quick_analysis`, `refund_quick_analysis`, `debloquer_apporteur_deal`, `unlock_project`, `purchase_credit_pack`, `handle_new_user_credits` (trigger `on_auth_user_created_credits` sur `auth.users`). Elles s'exécutent en `postgres` : ni les privilèges de `authenticated`/`anon` ni les politiques supprimées ne les concernent.
- **Clé de service** : `copilot-chat` (RPC), `delete-account-v1` (suppression), `_shared/billing/featureBilling.ts` (RPC). `service_role` garde ses privilèges et BYPASSRLS.
- **Navigateur** : une seule écriture directe, `src/spaces/admin/pages/Utilisateurs.tsx` (attribution admin : mise à jour de `credit_accounts` puis insertion du journal, non atomique, erreur ignorée). Les autres pages ne font que lire (`DashboardHomePage`, `JetonsPage`, `ComptePage`, `userHistory.service`) ou passent par `spend_credits` (`projectUnlock.ts`, `dealUnlock.ts`).

### Correctif
Migration `supabase/migrations/20261130230000_securite_p0_credit_transactions.sql` : DROP des 2 politiques d'écriture ; REVOKE INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER à `authenticated`, REVOKE ALL à `anon` ; GRANT SELECT conservé à `authenticated` (politiques de lecture de ses lignes inchangées) ; RPC `admin_attribuer_jetons(p_user_id, p_amount, p_description)` SECURITY DEFINER, `_garde_admin_uniquement()`, montant 1 à 100 000, solde + journal dans la même transaction, EXECUTE retiré à `public`/`anon`.

`Utilisateurs.tsx` — AVANT
```tsx
    const { data: existing, error: fetchError } = await supabase
      .from("credit_accounts").select("id, current_credits").eq("user_id", userId).maybeSingle();
    if (fetchError) throw new Error(fetchError.message);
    if (existing) {
      const { error } = await supabase.from("credit_accounts")
        .update({ current_credits: existing.current_credits + amount }).eq("id", existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from("credit_accounts").insert({ user_id: userId, current_credits: amount });
      if (error) throw new Error(error.message);
    }
    // Transaction log (non bloquant — on ignore l'erreur si RLS bloque aussi cette table)
    await supabase.from("credit_transactions").insert({
      user_id: userId, amount: amount, type: "admin_grant", description: "Attribution manuelle admin",
    });
```
APRÈS
```tsx
    // SÉCURITÉ P0 : plus d'écriture directe dans credit_accounts / credit_transactions
    // depuis le navigateur. La RPC SECURITY DEFINER vérifie le rôle admin, crédite le
    // solde et journalise dans la même transaction (migration 20261130230000).
    const { error } = await supabase.rpc("admin_attribuer_jetons", {
      p_user_id:     userId,
      p_amount:      amount,
      p_description: "Attribution manuelle admin",
    });
    if (error) throw new Error(error.message);
```
⚠ Déployer le site (Vercel) **avant ou en même temps** que la migration : l'ancien code admin écrirait le solde sans journal une fois la politique supprimée.

### Tests
`src/lib/securite/securiteP0.test.ts` (node --test, 7/7) : politiques et REVOKE présents, RPC gardée, plus aucune écriture `from("credit_transactions").insert/update/upsert/delete` dans `src/`, `Utilisateurs.tsx` passe par la RPC. tsc ciblé (Utilisateurs.tsx avec `tsconfig.app.json`, test avec types Node) et ESLint : 0 erreur.

---

## 3. Jetons anon en clair dans `cron.job`

### Preuve AVANT
`cron.job` (commande lue avec les jetons masqués par regexp ; rôle décodé dans le SQL, jamais affiché) : 4 tâches portent `Authorization: Bearer <JWT rôle anon>` en clair.

| jobid | jobname | fonction | horaire |
|---|---|---|---|
| 1 | `refresh_macro_rates_daily` | `macro-rates-refresh-v1` | 10 6 * * * |
| 3 | `gtfs-weekly-ingest` | `gtfs-ingest-v1` | 0 3 * * 1 |
| 4 | `opportunity-watch-daily` | `opportunity-watch-run` | 0 6 * * * |
| 5 | `ao-watch-daily` | `ao-watch-run-v1` | 17 7 * * * |

Les tâches 7 (`agent-missions-tick`) et 8 (`agent-proactif-nuit`) lisent déjà Vault (`agent_service_role_key`). Le jeton anon étant public (il est dans le bundle du site), ces 4 fonctions étaient déclenchables par n'importe qui (ingestion GTFS de 5 min, appels aux API tierces, run de toutes les veilles).

### Correctif
Méthode documentée par Supabase (« Scheduling Edge Functions » : secret dans Vault, lu au moment de l'exécution via `vault.decrypted_secrets`). Secret **dédié** au cron, envoyé dans l'en-tête `x-mimmoza-cron` et comparé en temps constant par les fonctions (faille 4). Migration `20261130230100_securite_p0_cron_vault.sql` : `cron.alter_job(...)` sur les 4 tâches (rejouable), arrêt si le secret Vault est absent ou fait moins de 32 caractères.

AVANT (jobid 3, jeton masqué)
```sql
  select net.http_post(
    url     := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/gtfs-ingest-v1',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <JWT anon EN CLAIR>'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
```
APRÈS (texte généré, vérifié par un SELECT format(...) en lecture seule)
```sql
  select net.http_post(
    url     := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/gtfs-ingest-v1',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-mimmoza-cron', s.decrypted_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  )
  from vault.decrypted_secrets s
  where s.name = 'cron_edge_secret';
```

### Ce qu'Albé doit créer AVANT d'appliquer (même valeur aux deux endroits)
1. Secret Vault **`cron_edge_secret`** : chaîne aléatoire de 48 octets en base64url (64 caractères).
2. Secret d'Edge Function **`MIMMOZA_CRON_SECRET`** : la même valeur.
Ne jamais coller cette valeur dans le chat, un fichier du dépôt ou un ticket. Si elle fuit : en générer une autre et refaire les deux étapes (aucune migration à rejouer).

### Test
`_shared/auth/appelant.test.ts` (cron : bon secret, faux secret, absent, trop court ; ancien appel Bearer anon refusé partout) et `src/lib/securite/securiteP0.test.ts` (4 tâches, lecture Vault, plus d'`Authorization`, garde sur le secret).

---

## 4. Edge Functions publiques sans contrôle

### Preuve AVANT
`list_edge_functions` : 25 fonctions en `verify_jwt = false`. Sans contrôle dans le code : `auth-bridge`, `bpe-proxy`, `plu-from-parcelle-v2` (déployées par la CI de `Mimmoza_backend` le 07/08 ; copies locales du site identiques au contenu déployé, vérifié par empreinte et par `get_edge_function` pour `auth-bridge` et `bpe-proxy`), `terrain-analysis-v1` (déployée depuis le poste le 03/11, = commit 9e7409ca de `main`). Les dossiers locaux existent tous.

| Fonction | Rôle | Voulu public ? | Appelants réels | Contrôle ajouté |
|---|---|---|---|---|
| `auth-bridge` | Modèle « Hello {name} » de la CLI | Non : code mort, aucun appelant | aucun (site, Edge, backend) | **410 Gone** pour tous ; à supprimer |
| `bpe-proxy` | Proxy OpenDataSoft BPE | Non. Pire : en `debug: true`, la réponse contenait les URL appelées **avec la clé ODS** | `market-study-v1` (clé de service), `copilot-chat` (clé de service) | Service ou utilisateur connecté ; clé ODS masquée (`api_key=***`) |
| `plu-from-parcelle-v2` | PLU d'une parcelle (clé de service, IGN) | Non | site (JWT utilisateur), `api-gateway` (clé sb_secret), `promoteur-from-parcelle-v3` (clé legacy) | Service ou utilisateur connecté |
| `terrain-analysis-v1` | Relief IGN (clé de service) | Non | site (JWT utilisateur via `functions.invoke`) | Service ou utilisateur connecté |

Les 4 fonctions du cron (faille 3) avaient `verify_jwt = true`, contrôle franchi avec la clé anon publique : elles reçoivent le même traitement (cron ou service ; `opportunity-watch-run` accepte aussi l'utilisateur pour le bouton « Lancer maintenant », mais seulement pour SA veille — avant, n'importe qui pouvait lancer toutes les veilles avec `force: true`).

### Correctif
Module partagé `supabase/functions/_shared/auth/appelant.ts` : `identifierAppelant(req, ['cron' | 'service' | 'utilisateur'])`.
- `cron` : en-tête `x-mimmoza-cron` = `MIMMOZA_CRON_SECRET` (≥ 32 caractères, temps constant).
- `service` : `Bearer` = une clé de `SUPABASE_SECRET_KEYS` ou la clé legacy `SUPABASE_SERVICE_ROLE_KEY` (les appels internes existants utilisent l'une ou l'autre).
- `utilisateur` : `Bearer` = JWT vérifié par GoTrue (`/auth/v1/user`), rôle `authenticated`. La clé anon est refusée.

AVANT (`bpe-proxy`, idem pour les autres)
```ts
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { success: false, error: "Method not allowed" });

  const payload = await req.json().catch(() => null);
```
APRÈS
```ts
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { success: false, error: "Method not allowed" });
  // SÉCURITÉ P0 : verify_jwt = false en production — l'appelant est vérifié ici (service, utilisateur).
  if (!(await identifierAppelant(req, ["service", "utilisateur"]))) return reponseNonAutorise(corsHeaders);

  const payload = await req.json().catch(() => null);
```

AVANT (`bpe-proxy`, journal de debug renvoyé au client)
```ts
    const entry: any = { url, status: null, recordCount: 0 };
```
APRÈS
```ts
    // SÉCURITÉ P0 : la clé ODS ne doit jamais sortir dans la réponse (mode debug public).
    const entry: any = { url: url.replace(/([?&]api_key=)[^&]*/, "$1***"), status: null, recordCount: 0 };
```

AVANT (`opportunity-watch-run`)
```ts
    if (body.watch_id) query = query.eq("id", body.watch_id);
```
APRÈS
```ts
    if (appelant.type === "utilisateur") {
      // Un utilisateur ne lance que SA veille, et une seule : jamais le run global ni celle d'un autre compte.
      if (typeof body.watch_id !== "string" || !body.watch_id) {
        return new Response(
          JSON.stringify({ ok: false, error: "watch_id requis", handler_version: HANDLER_VERSION }),
          { status: 400, headers: corsHeaders },
        );
      }
      query = query.eq("user_id", appelant.userId);
    }
    if (body.watch_id) query = query.eq("id", body.watch_id);
```

Listes acceptées : `bpe-proxy`, `plu-from-parcelle-v2`, `terrain-analysis-v1` → `["service", "utilisateur"]` ; `macro-rates-refresh-v1`, `gtfs-ingest-v1`, `ao-watch-run-v1` → `["cron", "service"]` ; `opportunity-watch-run` → `["cron", "service", "utilisateur"]`.

`supabase/config.toml` — AVANT : `verify_jwt = true` pour les 4 fonctions du cron et `terrain-analysis-v1` (alors que la production est à `false` pour cette dernière). APRÈS : `verify_jwt = false` partout où le code contrôle (une clé `sb_secret_…` n'est pas un JWT : la passerelle la refuserait), avec un commentaire `# SÉCURITÉ P0`.

### Tests
`supabase/functions/_shared/auth/appelant.test.ts` : 7/7 (cron, service sb_secret/legacy, JWT utilisateur accepté, JWT anon refusé, non-JWT refusé sans appel réseau, matrice par fonction, contrôle placé AVANT la lecture du corps dans les 7 fonctions, 410 d'`auth-bridge`, masquage ODS, borne utilisateur d'`opportunity-watch-run`, `config.toml`). Clés factices fabriquées dans le test.

### Impact à surveiller
Une page du site appelée **sans être connecté** qui utiliserait `plu-from-parcelle-v2`, `terrain-analysis-v1` ou `bpe-proxy` recevrait 401. Les appels repérés passent tous le JWT de session (`functions.invoke`, `buildAuthHeaders` avec `accessToken`).

---

## 5. Bucket `visites` public — laissé public, avec justification

Constat (comptages) : 242 objets, 11 dossiers, **11/11 dossiers nommés par un UUID v4** (122 bits aléatoires, `visite_id` généré par le Studio), **0 politique** sur `storage.objects` pour ce bucket (impossible de lister le bucket : seule une URL exacte donne accès), écriture réservée au worker (clé de service), types MIME limités (json, jpeg, png, webp). Usage voulu : la page publique `/visite/:visiteId` (sans connexion, `src/pages/visite/manifeste.ts`) est le lien de partage d'une visite 360° à un acquéreur ou un client ; la relecture VIS-84 renvoie vers `/visite/<id>?revue=<jeton>`.

Pourquoi ne pas le passer en privé dans ce lot : la visionneuse charge `manifest.json` puis chaque panorama par URL publique relative au dossier ; passer en privé casse les 11 visites partagées et demande (a) une Edge Function qui délivre des URL signées pour tout le dossier à partir d'un jeton de partage ou du JWT du propriétaire, (b) la réécriture de la visionneuse, (c) le Studio (`worker/src/visite.ts`) et le lien de revue de `copilot-chat`. Non testable de bout en bout ici.

Risque résiduel : un lien divulgué reste valable sans limite et n'est pas révocable. **Proposition P1** (non écrite) : bucket privé + fonction `visite-urls-v1` (entrée : `visite_id` + jeton de partage `revue_liens` ou JWT propriétaire ; sortie : URL signées 1 h pour le manifeste et les panoramas), visionneuse qui consomme ces URL, révocation par suppression du jeton.

---

## 6. Avis Supabase (sécurité), relevés le 30/11/2026 à 22 h 03 UTC

| Niveau | Avis | Nb | Décision |
|---|---|---|---|
| ERROR | `security_definer_view` | 8 | **Corrigé** (migration 20261130230200) : `security_invoker = on`. Vérifié : aucune lecture par le site ni par une fonction SQL ; seule `market-study-investisseur-v1` les lit, avec la clé de service ; `anon` n'a pas SELECT. |
| ERROR | `rls_disabled_in_public` : `spatial_ref_sys` | 1 | **Non corrigeable par le rôle `postgres`** : table de `supabase_admin`, privilèges accordés par `supabase_admin` (y compris INSERT/UPDATE/DELETE pour `anon`). La migration tente un REVOKE sans échec possible ; s'il est sans effet, ouvrir un ticket au support Supabase (ou réinstaller PostGIS dans `extensions`, opération lourde). |
| WARN | `extension_in_public` (postgis, pg_trgm, unaccent, pg_net) | 4 | Non traité : déplacer `pg_trgm`/`unaccent` casse les index et fonctions qui les appellent sans schéma ; `postgis` n'est pas déplaçable ; `pg_net` à traiter avec le support. P2. |
| WARN | `anon_security_definer_function_executable` | 9 | Laissé : `revue_*` et `_revue_*` (relecture anonyme VIS-84, voulue), `report_client_error` (signalement d'erreurs, voulu ; débit à limiter en P1), `is_current_user_admin` (renvoie faux pour anon ; utilisée dans des politiques), `st_estimatedextent` (PostGIS). |
| WARN | `authenticated_security_definer_function_executable` | 73 | Laissé : l'audit a vérifié que toutes celles qui prennent `p_user_id` ou touchent admin/crédits/factures appellent une garde ; les autres lisent des référentiels. |
| WARN | `auth_leaked_password_protection` | 1 | Réglage du tableau de bord (pas de migration) : Authentication → Providers → Email → « Prevent use of leaked passwords ». À activer par Albé. |

AVANT
```sql
-- 8 vues : reloptions = NULL (SECURITY DEFINER par défaut)
```
APRÈS
```sql
alter view public.<vue> set (security_invoker = on);   -- pour les 8 vues, dans un bloc DO qui ignore une vue absente
```

---

## 7. Adresse e-mail admin écrite en dur

Preuve AVANT (pg_policies, adresse non recopiée) : `public.admin_users` « admin only » (ALL, `auth.email() = '<adresse>'`) et `public.credit_accounts` « admin_credit_accounts » (ALL, idem en USING et WITH CHECK). Vérifié par comptage : l'adresse correspond au seul administrateur actif de `admin_users` ; aucune fonction SQL ne la contient.

Correctif (migration `20261130230300_securite_p0_admin_sans_email.sql`) : suppression des 2 politiques. La table de rôles `admin_users` et `is_current_user_admin()` existent déjà et couvrent tout : `admin_users` (SELECT/INSERT/UPDATE/DELETE via `is_current_user_admin()`), `credit_accounts` (SELECT/INSERT/UPDATE admin via `EXISTS admin_users actif`). Seul droit perdu : DELETE d'un compte de jetons par l'admin depuis le navigateur (aucun code ne le fait).

AVANT
```sql
create policy "admin only" on public.admin_users for all to public using (auth.email() = '<adresse>');
create policy admin_credit_accounts on public.credit_accounts for all to public
  using (auth.email() = '<adresse>') with check (auth.email() = '<adresse>');
```
APRÈS
```sql
drop policy if exists "admin only" on public.admin_users;
drop policy if exists admin_credit_accounts on public.credit_accounts;
-- reste : politiques fondées sur admin_users / is_current_user_admin()
```

---

## Migrations et retours arrière

Les retours arrière sont dans **`supabase/migrations_rollback/`** et non à côté dans `supabase/migrations/` : la CLI applique tout fichier `<horodatage>_nom.sql` de ce dossier lors d'un `supabase db push`, un `*_rollback.sql` y serait exécuté. Toutes sont idempotentes.

| Ordre | Migration | Retour arrière | Prérequis |
|---|---|---|---|
| 1 | `20261130230000_securite_p0_credit_transactions.sql` | `..._rollback.sql` (rétablit aussi la faille) | site déployé avec le nouveau `Utilisateurs.tsx` |
| 2 | `20261130230100_securite_p0_cron_vault.sql` | `..._rollback.sql` (via un secret Vault `cron_anon_key_rollback`, jamais de jeton en clair) | Vault `cron_edge_secret` + `MIMMOZA_CRON_SECRET` + 4 fonctions redéployées |
| 3 | `20261130230200_securite_p0_avis_supabase.sql` | `..._rollback.sql` | aucun |
| 4 | `20261130230300_securite_p0_admin_sans_email.sql` | `..._rollback.sql` (remplacer `:ADMIN_EMAIL`) | aucun |

### Requêtes de vérification après application
```sql
-- 1. credit_transactions : plus d'écriture client, lecture conservée
select policyname, cmd from pg_policies where schemaname='public' and tablename='credit_transactions' order by cmd;
-- attendu : uniquement des SELECT (3 politiques)
select grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
 where table_schema='public' and table_name='credit_transactions' group by grantee;
-- attendu : anon absent ; authenticated = SELECT ; service_role et postgres inchangés
select has_function_privilege('anon','public.admin_attribuer_jetons(uuid,integer,text)','execute') as anon_exec,
       has_function_privilege('authenticated','public.admin_attribuer_jetons(uuid,integer,text)','execute') as auth_exec;
-- attendu : false / true
select count(*) from public.credit_transactions where created_at > now() - interval '1 hour';
-- doit continuer d'augmenter avec l'usage du chat (RPC SECURITY DEFINER)

-- 2. cron : plus aucun JWT en clair, secret lu dans Vault
select jobname, command ~ 'eyJ[A-Za-z0-9_-]+\.' as jwt_en_clair, command like '%cron_edge_secret%' as vault
from cron.job order by jobid;
-- attendu : jwt_en_clair = false partout ; vault = true pour les 4 tâches
select j.jobname, d.status, d.start_time from cron.job_run_details d join cron.job j using (jobid)
 where j.jobname in ('refresh_macro_rates_daily','gtfs-weekly-ingest','opportunity-watch-daily','ao-watch-daily')
 order by d.start_time desc limit 8;
select id, status_code, created from net._http_response order by created desc limit 10;
-- attendu : 200 aux prochaines exécutions (401 = secret différent entre Vault et MIMMOZA_CRON_SECRET)

-- 3. vues et spatial_ref_sys
select relname, reloptions from pg_class where relnamespace='public'::regnamespace and relname in
 ('v_commune_population','market_stock_trend','dvf_mimmoza_24m_estimation','v_market_price_analysis',
  'v_market_dynamic_insights','v_quick_investor_insights','v_main_stations','dvf_2025_s2_typed');
-- attendu : {security_invoker=on} pour les 8
select has_table_privilege('anon','public.spatial_ref_sys','INSERT') as anon_insert;
-- si true : le REVOKE a été sans effet → ticket support Supabase

-- 4. plus d'adresse e-mail dans la RLS ; l'admin garde ses droits
select count(*) from pg_policies where qual ilike '%auth.email()%' or with_check ilike '%auth.email()%';  -- attendu : 0
select count(*) from public.admin_users where is_active;  -- attendu : 1
```
Puis relancer `get_advisors` (sécurité) : les 8 `security_definer_view` doivent disparaître.

Vérifications fonctionnelles : connecté en admin, attribuer 1 jeton à un compte de test depuis la page Utilisateurs (une ligne `admin_grant` apparaît, le solde monte de 1) ; connecté en utilisateur simple, une insertion directe `supabase.from('credit_transactions').insert(...)` dans la console doit échouer (`permission denied`).

---

## Ordre exact d'application (tout est soumis à l'accord d'Albé)

1. **Relire et fusionner** la branche `securite-p0`. `copilot-chat` en production (v340, 30/11 21 h 08 UTC) vient de `bim-chat` (BIM-17), pas de `main` : **ne pas déployer copilot-chat depuis `securite-p0`**, sinon BIM-17 disparaît. Reporter d'abord les commits sur `bim-chat` (vérifié : les 5 commits s'appliquent sans conflit sur `bim-chat` 0c639e02, contrôle `git apply --check` sur un index temporaire, sans toucher la branche).
2. **Secrets** : générer le secret, le mettre dans Vault (`cron_edge_secret`) et dans les secrets des Edge Functions (`MIMMOZA_CRON_SECRET`).
3. **Déployer le site** (Vercel) avec le nouveau `Utilisateurs.tsx`.
4. **Déployer les Edge Functions** : les 4 du cron, puis `bpe-proxy`, `plu-from-parcelle-v2`, `terrain-analysis-v1`, `auth-bridge`, puis `copilot-chat` (depuis `bim-chat` après report).
5. **Appliquer les migrations** dans l'ordre 1 → 4 (la 2 juste après l'étape 4 : entre les deux, les tâches cron envoient encore l'ancien jeton et reçoivent 401 ; elles sont quotidiennes ou hebdomadaires, appliquer dans la même session suffit).
6. **Vérifier** (requêtes ci-dessus, `get_advisors`), activer la protection des mots de passe compromis dans le tableau de bord.
7. Supprimer `auth-bridge` si Albé le confirme.

## Commandes PowerShell pour Albé

```powershell
# 0. Se placer dans le dépôt et vérifier la branche
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline main..securite-p0

# 1. Report sur bim-chat (dans le worktree de bim-chat), si Albé le décide
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2-chat
git cherry-pick 9d01f713 9a2e13a3 beff903d f428062a 6fe53f4c
# (+ le commit du journal, dernier commit de securite-p0 : git log -1 --format=%h securite-p0)

# 2. Générer le secret du cron (jamais affiché, jamais écrit sur disque)
$octets = New-Object byte[] 48
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($octets); $rng.Dispose()
$secret = [Convert]::ToBase64String($octets).Replace('+','-').Replace('/','_').TrimEnd('=')
# 2a. Secret des Edge Functions
npx supabase secrets set "MIMMOZA_CRON_SECRET=$secret" --project-ref fwvrqngbafqdaekbdfnm
# 2b. Requête Vault copiée dans le presse-papiers, à coller dans l'éditeur SQL du tableau de bord (puis Exécuter)
Set-Clipboard -Value "select vault.create_secret('$secret', 'cron_edge_secret', 'Secret partage pg_cron vers Edge Functions (securite P0)');"
# ... après exécution dans l'éditeur SQL :
Set-Clipboard -Value ' '; Remove-Variable secret, octets
# Vérifier sans afficher la valeur (éditeur SQL) :
#   select name, length(decrypted_secret) from vault.decrypted_secrets where name = 'cron_edge_secret';  -- attendu : 64

# 3. Déploiement des Edge Functions (depuis le dépôt qui porte les commits ; config.toml fixe verify_jwt)
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy gtfs-ingest-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy opportunity-watch-run --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy ao-watch-run-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy bpe-proxy --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy plu-from-parcelle-v2 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy terrain-analysis-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy auth-bridge --project-ref fwvrqngbafqdaekbdfnm
# copilot-chat : depuis le worktree bim-chat, après le cherry-pick
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2-chat
npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm

# 4. Migrations — au choix :
#  a) éditeur SQL du tableau de bord : coller le contenu de chaque fichier, dans l'ordre
Get-Content .\supabase\migrations\20261130230000_securite_p0_credit_transactions.sql -Raw | Set-Clipboard
Get-Content .\supabase\migrations\20261130230100_securite_p0_cron_vault.sql -Raw | Set-Clipboard
Get-Content .\supabase\migrations\20261130230200_securite_p0_avis_supabase.sql -Raw | Set-Clipboard
Get-Content .\supabase\migrations\20261130230300_securite_p0_admin_sans_email.sql -Raw | Set-Clipboard
#  b) ou demander à Claude « applique les migrations sécurité P0 1 à 4 via le MCP » (apply_migration),
#     après avoir créé le secret Vault (étape 2).
#  NE PAS utiliser « npx supabase db push » : l'historique distant diffère des fichiers locaux (audit R9).

# 5. Tests locaux
npm test
node --test src/lib/securite/securiteP0.test.ts
deno test --no-lock --no-check --node-modules-dir=none -A supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts supabase/functions/copilot-chat/agent/mission.test.ts
# sans Deno :
node --import ./docs/securite/outils/deno-test-shim.mjs --test supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts

# 6. Contrôle de bout en bout après déploiement (doit répondre 401, puis 410 pour auth-bridge)
$anon = (Get-Content .env.local -Raw | Select-String 'VITE_SUPABASE_ANON_KEY=(.+)').Matches[0].Groups[1].Value.Trim()
foreach ($f in 'bpe-proxy','plu-from-parcelle-v2','terrain-analysis-v1','macro-rates-refresh-v1','gtfs-ingest-v1','opportunity-watch-run','ao-watch-run-v1','auth-bridge') {
  try { Invoke-WebRequest -Method Post -Uri "https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/$f" -Headers @{ Authorization = "Bearer $anon"; apikey = $anon } -Body '{}' -ContentType 'application/json' | Out-Null; "$f : 2xx (ANORMAL)" }
  catch { "$f : $($_.Exception.Response.StatusCode.value__)" }
}
Remove-Variable anon
```
(La clé anon est lue dans `.env.local` ; elle est publique, mais on ne l'affiche pas pour autant.)

---

## Non traité (et pourquoi)
- **R1** clé `service_role` sur le PC worker, **R2** encaissement Stripe, débit des rendus, coûts en euros : hors périmètre de ce lot (P0 de l'audit, à traiter séparément).
- Bucket `visites` : laissé public (§ 5), URL signées proposées en P1.
- `spatial_ref_sys`, extensions dans `public` : nécessitent le support Supabase ou une opération lourde (§ 6).
- Protection des mots de passe compromis, MFA admin : réglages du tableau de bord.
- Limitation de débit des fonctions publiques (`bpe-proxy`, `plu-from-parcelle-v2`, `terrain-analysis-v1`, `report_client_error`) : pas d'infrastructure de débit en place ; P1.
- Les 21 autres fonctions `verify_jwt = false` n'ont pas été auditées ligne à ligne (l'audit y a vu un contrôle interne).
- Défense en profondeur `quartier-vente.ts` (filtre `user_id`) : P1.
- Tests Deno lancés via Node (Deno absent) : à relancer avec `deno test` sur un poste équipé ; aucun type-check Deno (`deno check`) n'a pu être fait sur les fonctions Edge (syntaxe vérifiée seulement).

---

## Récapitulatif pour Codex (autonome)

> Dépôt `C:\Users\maigr\Dev\mimmoza-front-v2`, branche `securite-p0` (depuis `main` 1258d499, 6 commits dont ce journal, non poussée). Projet Supabase `fwvrqngbafqdaekbdfnm`. Rien n'est appliqué ni déployé.
>
> 1. **copilot-chat / get_bilan_promoteur** : la lecture de `promoteur_studies` (clé de service) filtrait sur le seul `study_id` venu du modèle ou du navigateur. Nouveau module `supabase/functions/copilot-chat/agent/bilan-promoteur.ts` (`id` ET `user_id`, UUID, refus sans identité). `index.ts` : `executeTool(..., auth, missionUserId = null)`, `toolBilanPromoteur(input, ctx, auth?.userId ?? missionUserId)`, `depsMoteur().executeTool` passe `utilisateurDeMission(c)` ; `agent/mission.ts` `contexteMission()` ajoute `mission_user_id: m.user_id`. Test `agent/securite-p0-bilan.test.ts`. Les autres lectures par clé de service de copilot-chat ont été revues : toutes filtrent `user_id` ou un `conversation_id` déjà vérifié.
> 2. **credit_transactions** : migration `supabase/migrations/20261130230000_securite_p0_credit_transactions.sql` (drop `credit_transactions_insert_own` et `_insert_admin`, revoke INSERT/UPDATE/DELETE à authenticated, revoke all à anon, RPC `admin_attribuer_jetons` gardée par `_garde_admin_uniquement`). `src/spaces/admin/pages/Utilisateurs.tsx` appelle la RPC. Les 13 RPC SECURITY DEFINER (owner postgres) et la clé de service ne sont pas affectées.
> 3. **cron** : migration `20261130230100_securite_p0_cron_vault.sql` : jobs `refresh_macro_rates_daily`, `gtfs-weekly-ingest`, `opportunity-watch-daily`, `ao-watch-daily` envoient `x-mimmoza-cron` lu dans `vault.decrypted_secrets` (`cron_edge_secret`). Prérequis : secret Vault `cron_edge_secret` et secret Edge `MIMMOZA_CRON_SECRET` de même valeur (≥ 32 caractères).
> 4. **Edge Functions** : `supabase/functions/_shared/auth/appelant.ts` (`identifierAppelant(req, ['cron'|'service'|'utilisateur'])`). bpe-proxy / plu-from-parcelle-v2 / terrain-analysis-v1 : service ou utilisateur (bpe-proxy masque aussi la clé ODS en debug). macro-rates-refresh-v1 / gtfs-ingest-v1 / ao-watch-run-v1 : cron ou service. opportunity-watch-run : cron, service, ou utilisateur limité à SA veille (`watch_id` obligatoire + `eq('user_id')`). auth-bridge : 410. `supabase/config.toml` : `verify_jwt = false` pour ces 8 fonctions (contrôle dans le code). Test `_shared/auth/appelant.test.ts`.
> 5. **Bucket visites** : laissé public (UUID v4, pas de listing, lien de partage voulu) ; URL signées = P1.
> 6. **Avis** : migration `20261130230200_securite_p0_avis_supabase.sql` (8 vues en `security_invoker = on`, REVOKE best-effort sur `spatial_ref_sys`).
> 7. **Admin** : migration `20261130230300_securite_p0_admin_sans_email.sql` (drop des politiques `admin only` et `admin_credit_accounts` fondées sur une adresse ; `admin_users` + `is_current_user_admin()` couvrent).
>
> Retours arrière : `supabase/migrations_rollback/*_rollback.sql` (hors du dossier migrations pour que `db push` ne les applique pas). Ordre : secrets → site → Edge Functions (copilot-chat depuis `bim-chat` après cherry-pick, la prod vient de bim-chat) → migrations 1 à 4 → vérifications (voir journal). Tests : `node --test src/lib/securite/securiteP0.test.ts` ; tests Deno des deux fichiers `*.test.ts` ci-dessus (ou Node + `docs/securite/outils/deno-test-shim.mjs`). Ne jamais écrire un secret ou un JWT dans un fichier.

## Journal au fil de l'eau
- Branche `securite-p0` créée depuis `main` (1258d499). Les modifications non commitées déjà présentes sur `main` (VolumeParcelle3D.tsx, pontCommandesStudio.ts, fins de ligne CRLF de copilot-chat/index.ts, etc.) ne sont PAS incluses dans les commits de cette branche.
- Faille 1 : `toolBilanPromoteur` localisé l.7692 (branche main ; l.7732 sur bim-chat). Lecture `getAdmin()` de `promoteur_studies` filtrée sur `id` seul. L'outil est aussi autorisé en mission de prospection (`OUTILS_CHAT_MISSION_PROSPECTION`), où `auth` vaut `null`.
- Revue des 51 appels `getAdmin()` de index.ts et des dépôts `agent/*.ts` : en cours.
- Faille 2 : écrivains de `credit_transactions` = 13 RPC SECURITY DEFINER (propriétaire postgres, BYPASSRLS) + 1 écriture directe navigateur (`src/spaces/admin/pages/Utilisateurs.tsx`, attribution admin). Politiques `credit_transactions_insert_own` et `credit_transactions_insert_admin` ouvertes ; privilèges INSERT/UPDATE/DELETE accordés à `authenticated` ET `anon`.
- Faille 3 : jobs cron 1, 3, 4, 5 (JWT de rôle anon décodé, jamais recopié). Jobs 7 et 8 lisent déjà Vault (`agent_service_role_key`).
- Faille 4 : auth-bridge, bpe-proxy, plu-from-parcelle-v2 (déployées depuis Mimmoza_backend, CI 07/08) et terrain-analysis-v1 (déployée depuis le poste local) ont `verify_jwt=false` en production.
- `copilot-chat/index.ts` : la copie de travail de `main` était en CRLF (dépôt en LF, diff sans les CR = vide). Je l'ai remise en LF avant modification pour que le commit ne porte que les lignes changées. Copie AVANT : `_to_delete/securite-p0/copilot-chat.index.ts.AVANT`.
- Faille 1 corrigée : module `agent/bilan-promoteur.ts`, 4 points d'appel dans index.ts, 1 ligne dans `agent/mission.ts`. Tests : `agent/securite-p0-bilan.test.ts` 7/7 (Node + shim, Deno absent du poste), `agent/mission.test.ts` 48/48 (Node `--experimental-transform-types`).
